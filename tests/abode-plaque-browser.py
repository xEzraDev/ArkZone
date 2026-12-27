"""Production-browser acceptance for the original, world-anchored Abode plaque."""
import argparse
import io
import json
import math
import os
from mimetypes import guess_type
from pathlib import Path
from urllib.parse import urlsplit
from PIL import Image
from playwright.sync_api import sync_playwright

p=argparse.ArgumentParser(description=__doc__)
p.add_argument('--dist',type=Path,required=True)
p.add_argument('--out-dir',type=Path,required=True)
p.add_argument('--browser',default=os.environ.get('CHROMIUM_EXECUTABLE'))
p.add_argument('--case',nargs='*',default=['desktop','phone','small-phone','compact'])
p.add_argument('--local-body-font',type=Path)
args=p.parse_args();dist=args.dist.resolve();out=args.out_dir.resolve();out.mkdir(parents=True,exist_ok=True)
asset=Image.open(dist/'art/abode/plaque-jade.webp').convert('RGBA')
assert asset.size==(400,879) and asset.getchannel('A').getextrema()==(0,255)
if args.local_body_font:assert args.local_body_font.is_file() and args.local_body_font.name=='ComicNeueSansID.ttf'

def stats(pg):
    return pg.evaluate("""()=>{const rect=e=>{const r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height]};
    const host=document.querySelector('#landscape'),pl=host.querySelector('.abode-plaque'),c=host.querySelector('.abode-cave'),l=host.querySelector('.abode-plaque-label'),s=getComputedStyle(l);
    return {host:rect(host),plaque:rect(pl),cave:rect(c),label:rect(l),glyphs:[...l.children].map(e=>({letter:e.textContent,box:rect(e)})),
      text:l.textContent,font:s.fontFamily,size:parseFloat(s.fontSize),pointer:s.pointerEvents,visible:s.visibility,display:s.display,
      art:pl.currentSrc||pl.src||null,renderer:host.dataset.renderer,hit:rect(host.querySelector('.abode-entrance')),source:rect(host.querySelector('.city-original-art')),scroll:Math.max(0,host.getBoundingClientRect().x-host.querySelector('.city-scroll-content').getBoundingClientRect().x),reach:Math.max(0,host.querySelector('.city-scroll-content').getBoundingClientRect().width-host.getBoundingClientRect().width)}}""")

def near(a,b,t=.65):assert abs(a-b)<t,(a,b,t)
def center(r):return r[0]+r[2]/2,r[1]+r[3]/2

def anchor(v,onscreen=True):
    box=v['plaque'];c=v['cave'];l=v['label'];host=v['host']
    assert v['text']=='ABODE' and [x['letter'] for x in v['glyphs']]==list('ABODE'),v
    assert v['font'].startswith('ComicNeueSansID') and v['pointer']=='none' and v['display']=='grid' and v['visible']=='visible',v
    assert 'plaque-jade.webp' in v['art'],v
    assert abs(box[2]/box[3]-400/879)<.006,('distorted art',v)
    near(center(box)[0],center(c)[0]);near(box[1]+box[3],c[1]+c[3]*.045)
    near(l[0],box[0]+box[2]*.20);near(l[1],box[1]+box[3]*.16);near(l[2],box[2]*.60);near(l[3],box[3]*.72)
    assert min(v['hit'][2:])>=44 and v['size']>=6,('unreadable sign or undersized accessible focus envelope',v)
    for i,glyph in enumerate(v['glyphs']):
        x,y=center(glyph['box']);near(x,center(box)[0]);near(y,l[1]+(i+.5)*l[3]/5,1.2)
    if onscreen:
        assert box[0]>=host[0]-.7 and box[1]>=host[1]+3 and box[0]+box[2]<=host[0]+host[2]+.7 and box[1]+box[3]<=host[1]+host[3]+.7,('clipped visible plaque',v)
    return [round(box[2],2),round(box[3],2),round(v['size'],2)]

def show(pg):
    pg.locator('.abode-entrance').focus();v=stats(pg);anchor(v)
    return v

def luminance(rgb):
    def chan(c):
        c=c/255
        return c/12.92 if c<=.04045 else ((c+.055)/1.055)**2.4
    return sum(a*chan(b) for a,b in zip((.2126,.7152,.0722),rgb))

def pixel_proof(pg,v,label):
    # A screenshot with the live DOM glyphs and a second capture with only
    # those glyphs hidden. Inspect each row on the actual composed art.
    im=Image.open(io.BytesIO(pg.screenshot(animations='allow'))).convert('RGB')
    im.save(out/(label+'-city.png'))
    patch=pg.add_style_tag(content='.abode-plaque-label{visibility:hidden!important}')
    try:
        pg.evaluate('()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
        bare=Image.open(io.BytesIO(pg.screenshot(animations='allow'))).convert('RGB')
    finally:patch.evaluate('e=>e.remove()')
    x,y,w,h=v['plaque']
    box=(math.floor(x),math.floor(y),math.ceil(x+w),math.ceil(y+h))
    im.crop(box).save(out/(label+'-plaque.png'));bare.crop(box).save(out/(label+'-plaque-unlettered.png'))
    lx,ly,lw,lh=v['label'];proof=[]
    for i,g in enumerate(v['glyphs']):
        bounds=(math.ceil(lx),math.ceil(ly+i*lh/5),math.floor(lx+lw),math.floor(ly+(i+1)*lh/5))
        ratios=[]
        for yy in range(bounds[1],bounds[3]):
            for xx in range(bounds[0],bounds[2]):
                bright=im.getpixel((xx,yy));dark=bare.getpixel((xx,yy))
                high,low=luminance(bright),luminance(dark)
                if high-low>.045:ratios.append((high+.05)/(low+.05))
        assert len(ratios)>=5 and max(ratios)>=4.5,('glyph invisible or low contrast',label,g['letter'],ratios)
        proof.append({'letter':g['letter'],'pixels':len(ratios),'peakContrast':round(max(ratios),2)})
    return proof

def run(browser,label,w,h,renderer,phase):
    mobile=h>w
    ctx=browser.new_context(viewport={'width':w,'height':h},device_scale_factor=1,is_mobile=mobile,has_touch=mobile,reduced_motion='reduce' if label=='compact' else 'no-preference')
    pg=ctx.new_page();errors=[];pg.on('pageerror',lambda e:errors.append(str(e)))
    def serve(route):
        rel=urlsplit(route.request.url).path.removeprefix('/ArkZone/').lstrip('/')
        if args.local_body_font and rel=='__qa/ComicNeueSansID.ttf':
            route.fulfill(content_type='font/ttf',body=args.local_body_font.read_bytes());return
        file=dist/(rel or 'index.html')
        if file.is_file():route.fulfill(content_type='text/javascript' if file.suffix=='.js' else guess_type(str(file))[0] or 'application/octet-stream',body=file.read_bytes())
        else:route.fulfill(status=404,body='')
    pg.route('http://arkzone.test/**',serve)
    result={}
    try:
        pg.goto(f'http://arkzone.test/ArkZone/?scenePhase={phase}'+('&sceneRenderer=paint' if renderer=='paint' else '&gpuQA=1'))
        pg.wait_for_function("document.querySelector('#asset-loader').hidden && document.querySelector('.abode-plaque-label') && !document.querySelector('.abode-plaque-label').hidden",timeout=30000)
        pg.wait_for_function("mode=>document.querySelector('#landscape').dataset.renderer===mode",arg='static',timeout=25000)
        if args.local_body_font:pg.add_style_tag(content="@font-face{font-family:'ComicNeueSansID';src:url('/ArkZone/__qa/ComicNeueSansID.ttf') format('truetype');font-weight:400}")
        pg.evaluate("async()=>{try{await document.fonts.load('400 16px ComicNeueSansID','ABODE')}catch{}}")
        ready=show(pg);result['size']=anchor(ready);result['initial']=ready
        cdp=ctx.new_cdp_session(pg);cdp.send('DOM.enable');cdp.send('CSS.enable')
        node=cdp.send('DOM.querySelector',{'nodeId':cdp.send('DOM.getDocument')['root']['nodeId'],'selector':'.abode-plaque-label span'})['nodeId']
        actual_fonts=cdp.send('CSS.getPlatformFontsForNode',{'nodeId':node})['fonts']
        assert actual_fonts,('no native rendered font',ready)
        if args.local_body_font:assert any('ComicNeueSansID' in f.get('familyName','')+f.get('postScriptName','') and f.get('isCustomFont') for f in actual_fonts),actual_fonts
        result['fonts']=actual_fonts;result['glyphPaint']=pixel_proof(pg,ready,label)
        if ready['reach']>0:
            pg.locator('#landscape').focus();pg.keyboard.press('ArrowLeft' if ready['scroll']>20 else 'ArrowRight');pg.wait_for_timeout(80);moved=stats(pg);anchor(moved,False)
            delta=ready['scroll']-moved['scroll'];assert abs(delta)>1
            for k in ['source','cave','plaque','label','hit']:near(moved[k][0]-ready[k][0],delta)
        else:
            pg.locator('#landscape').focus();pg.keyboard.press('ArrowRight');pg.wait_for_timeout(120)
            moved=stats(pg);anchor(moved);assert all(moved[k]==ready[k] for k in ['source','cave','plaque','label','hit'])
        result['registeredNativePosition']=True
        target={'desktop':(1366,768),'phone':(430,932),'small-phone':(390,844),'compact':(844,390)}[label]
        pg.set_viewport_size({'width':target[0],'height':target[1]})
        pg.wait_for_timeout(350);resized=show(pg);result['resize']=anchor(resized)
        # The native button keeps its keyboard focus envelope. Pointer
        # input, however, must hit the actual solid artwork, never padding.
        px,py,pw,ph=resized['plaque'];blank=(px+pw*.025,py+ph*.50)
        assert not pg.evaluate("p=>!!document.elementFromPoint(...p)?.closest('.abode-entrance')",blank),('transparent gutter steals hit',blank)
        if mobile:pg.touchscreen.tap(*blank)
        else:pg.mouse.click(*blank)
        pg.wait_for_timeout(120);assert pg.locator('#ark-app').get_attribute('data-view')=='city','transparent gutter entered Abode'
        x,y=center(resized['plaque'])
        hit=pg.evaluate("p=>!!document.elementFromPoint(...p)?.closest('.abode-entrance')",[x,y])
        assert hit,('solid plaque covered',x,y,resized)
        if mobile:pg.touchscreen.tap(x,y)
        else:pg.mouse.click(x,y)
        pg.wait_for_function("document.querySelector('#ark-app').dataset.view==='abode' && document.querySelector('#interior-landscape').dataset.sceneAssets==='ready'",timeout=25000)
        assert pg.get_by_role('button',name='Cultivate',exact=True).is_visible()
        pg.get_by_role('button',name='Back to city').click();show(pg)
        pg.locator('#landscape').focus();pg.keyboard.press('Enter')
        pg.wait_for_function("document.querySelector('#ark-app').dataset.view==='abode'",timeout=10000)
        assert not errors,errors
        result['pointerAndKeyboardEntry']=True
        print('PASS',label,json.dumps({k:v for k,v in result.items() if k!='initial'}),flush=True)
        return result
    finally:ctx.close()

cases=[('desktop',1919,970,'three',.5),('phone',390,844,'three',.5),('small-phone',320,568,'paint',.5),('compact',568,320,'paint',0)]
results={}
try:
    with sync_playwright() as pw:
        browser=pw.chromium.launch(headless=True,executable_path=args.browser,args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
        try:
            for case in cases:
                if case[0] in args.case:results[case[0]]=run(browser,*case)
        finally:browser.close()
finally:(out/'abode-plaque-results.json').write_text(json.dumps(results,indent=2)+'\n',encoding='utf8')
