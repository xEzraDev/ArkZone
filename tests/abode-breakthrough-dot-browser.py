"""Live city Abode plaque breakthrough marker browser acceptance.

Uses the real production bundle and session engine's normal-rate constructor
fixture plus an injected clock. The live-multiplier journey is tested separately.
No test sets readiness or balances.
"""
import argparse
import base64
import io
import json
import mimetypes
import os
import subprocess
from pathlib import Path
from urllib.parse import unquote,urlparse
from PIL import Image
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1]
URL='http://arkzone.test/ArkZone/'
p=argparse.ArgumentParser(description=__doc__)
p.add_argument('--browser',default=os.environ.get('CHROMIUM_EXECUTABLE'))
p.add_argument('--out-dir',type=Path,required=True)
p.add_argument('--case',nargs='*',default=['desktop','phone','compact'])
p.add_argument('--dist',type=Path,help='Optional actual built release; otherwise Vite builds only in memory')
args=p.parse_args();out=args.out_dir.resolve();out.mkdir(parents=True,exist_ok=True)

def built_files():
    if args.dist:
        dist=args.dist.resolve()
        files={f.relative_to(dist).as_posix():f.read_bytes() for f in dist.rglob('*') if f.is_file()}
    else:
        js="""import {build} from 'vite';const result=await build({base:'./',logLevel:'silent',build:{write:false}});
        const files={};for(const f of result.output)files[f.fileName]=Buffer.from(f.type==='chunk'?f.code:f.source).toString('base64');
        console.log(JSON.stringify(files));"""
        files={k:base64.b64decode(v) for k,v in json.loads(subprocess.check_output(['node','--input-type=module','-e',js],cwd=ROOT)).items()}
        for f in (ROOT/'public').rglob('*'):
            if f.is_file():files[f.relative_to(ROOT/'public').as_posix()]=f.read_bytes()
    entry,=[k for k in files if k.startswith('assets/index-') and k.endswith('.js')]
    needle=b'now:()=>performance.now()';assert files[entry].count(needle)==1,'engine clock fixture changed'
    files[entry]=files[entry].replace(needle,b'now:()=>window.__qaBadgeClock,qiMultiplier:1')
    return files

FILES=built_files()
def state(pg):
    return pg.evaluate("""()=>{const rect=e=>{let r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height]};
    const g=document.querySelector('#landscape'),p=g.querySelector('.abode-plaque'),d=g.querySelector('.abode-breakthrough-dot'),
      label=g.querySelector('.abode-plaque-label'),a=g.querySelector('#landscape-breakthrough-status'),q=document.querySelector('#qi-progress'),css=getComputedStyle(d);
    return {view:document.querySelector('#ark-app').dataset.view,ready:g.dataset.breakthroughReady,qi:q.value,max:q.max,
      badgeHidden:d.hidden,display:css.display,color:css.backgroundColor,pointer:css.pointerEvents,animation:css.animationName,transition:css.transitionDuration,
      status:a.textContent,statusRole:a.getAttribute('role'),statusLive:a.getAttribute('aria-live'),
      statusClip:getComputedStyle(a).clipPath,description:g.getAttribute('aria-describedby'),label:label.textContent,font:getComputedStyle(label).fontFamily,
      host:rect(g),plaque:rect(p),badge:rect(d),header:rect(document.querySelector('.player-rail')),
      renderer:g.dataset.renderer,scroll:Math.max(0,g.getBoundingClientRect().x-g.querySelector('.city-scroll-content').getBoundingClientRect().x),reach:Math.max(0,g.querySelector('.city-scroll-content').getBoundingClientRect().width-g.getBoundingClientRect().width)}}""")

def expect(pg,qi,maximum,ready,shown):
    pg.wait_for_function("""([q,m,r,v])=>{const n=document.querySelector('#qi-progress'),host=document.querySelector('#landscape'),dot=host.querySelector('.abode-breakthrough-dot');
        return n.value===q&&n.max===m&&host.dataset.breakthroughReady===String(r)&&dot.hidden===!v}""",arg=[qi,maximum,ready,shown],timeout=12000)
    v=state(pg);dot=pg.locator('.abode-breakthrough-dot')
    assert dot.is_visible()==shown,(shown,v)
    assert v['status']==('Breakthrough ready at the Abode.' if shown else ''),v
    assert v['statusRole']=='status' and v['statusLive']=='polite' and v['statusClip']=='inset(50%)' and 'city-instructions' in v['description'] and 'landscape-breakthrough-status' in v['description'],v
    assert v['label']=='ABODE' and v['font'].startswith('ComicNeueSansID'),v
    return v

def center(r):return r[0]+r[2]/2,r[1]+r[3]/2
def near(a,b,t=.8):assert abs(a-b)<t,(a,b,t)
def geometry(v):
    x,y,w,h=v['plaque'];dx,dy,dw,dh=v['badge'];cx,cy=center(v['badge'])
    near(dw,dh,.09);near(dw,min(max(9,min(12,h*.095)),w*.65,h*.23),.1)
    near(cx,max(x+dw/2,min(x+w-dw/2,x+w*.87)));near(cy,max(y+dh/2,min(y+h-dh/2,y+h*.12)))
    assert dx>=x-.5 and dx+dw<=x+w+.5 and dy>=y-.5 and dy+dh<=y+h+.5,v
    assert v['pointer']=='none' and v['color']=='rgb(216, 59, 52)' and v['animation']=='none' and v['transition']=='0s',v
    return [round(dw,2),round(cx,2),round(cy,2)]

def show(pg):
    pg.locator('.abode-entrance').focus();v=state(pg);x,y,w,h=v['host'];px,py,pw,ph=v['plaque']
    assert x<=px and px+pw<=x+w+.1 and y<=py and py+ph<=y+h+.1,v
    return v

def enter(pg,mobile,at_badge=False):
    v=show(pg);x,y=center(v['badge'] if at_badge else v['plaque'])
    assert pg.evaluate("([x,y])=>document.querySelector('#landscape').contains(document.elementFromPoint(x,y))",[x,y]),('covered marker/cave',v)
    if mobile:pg.touchscreen.tap(x,y)
    else:pg.mouse.click(x,y)
    pg.wait_for_function("document.querySelector('#ark-app').dataset.view==='abode'&&document.querySelector('#interior-landscape').dataset.sceneAssets==='ready'",timeout=25000)

def back(pg):
    pg.get_by_role('button',name='Back to city').click()
    pg.wait_for_function("document.querySelector('#ark-app').dataset.view==='city'",timeout=8000)

def red_pixels(pg,v,label,shown):
    image=Image.open(io.BytesIO(pg.screenshot(animations='allow'))).convert('RGB')
    plaque=v['plaque']
    x,y,w,h=plaque
    # A tiny retained crop makes it easy to review the actual badge and native label.
    image.crop((int(x),int(y),int(x+w+1),int(y+h+1))).save(out/(label+'-plaque.png'))
    image.save(out/(label+'-city.png'))
    if shown:
        dx,dy,dw,dh=v['badge'];cx,cy=center(v['badge']);rgb=image.getpixel((round(cx),round(cy)))
        assert rgb[0]>165 and rgb[0]>rgb[1]+85 and rgb[0]>rgb[2]+85,('actual badge pixels not red',label,rgb,v)
        crop=image.crop((int(dx),int(dy),int(dx+dw+1),int(dy+dh+1)))
        n=sum(r>165 and r>g+85 and r>b+85 for r,g,b in crop.getdata())
        assert n>dw*dh*.25,('red dot invisible or too faint',label,n)
        return {'rgb':rgb,'redPixels':n}
    # The unlettered corner contains no red notification pixels after spend.
    cx,cy=x+w*.87,y+h*.12;rgb=image.getpixel((round(cx),round(cy)))
    assert not(rgb[0]>165 and rgb[0]>rgb[1]+85 and rgb[0]>rgb[2]+85),('stale red dot after spend',label,rgb)
    return {'rgb':rgb}

def run(browser,label,w,h,renderer):
    mobile=h>w
    ctx=browser.new_context(viewport={'width':w,'height':h},device_scale_factor=1,is_mobile=mobile,has_touch=mobile,reduced_motion='reduce' if renderer=='paint' else 'no-preference')
    pg=ctx.new_page();errors=[];pg.on('pageerror',lambda e:errors.append(str(e)))
    pg.add_init_script('window.__qaBadgeClock=0')
    def route(r):
        name=unquote(urlparse(r.request.url).path.removeprefix('/ArkZone/')).lstrip('/') or 'index.html'
        data=FILES.get(name)
        if data is None:r.fulfill(status=404,body='')
        else:r.fulfill(content_type='text/javascript' if name.endswith('.js') else mimetypes.guess_type(name)[0] or 'application/octet-stream',body=data)
    pg.route('http://arkzone.test/**',route)
    def advance(ms):pg.evaluate("ms=>{window.__qaBadgeClock+=ms;window.dispatchEvent(new Event('pageshow'))}",ms)
    result={}
    try:
        pg.goto(URL+'?scenePhase='+('0' if renderer=='paint' else '.5')+('&sceneRenderer=paint' if renderer=='paint' else '&gpuQA=1'))
        pg.wait_for_function("document.querySelector('#asset-loader').hidden && !!document.querySelector('.abode-breakthrough-dot')",timeout=30000)
        pg.wait_for_function("m=>document.querySelector('#landscape').dataset.renderer===m",arg='static',timeout=25000)
        show(pg);initial=expect(pg,0,60,False,False)
        enter(pg,mobile)
        pg.get_by_role('button',name='Cultivate',exact=True).click();back(pg)
        expect(pg,0,60,False,False)
        advance(59000);expect(pg,59,60,False,False)
        advance(999);pg.wait_for_timeout(350);expect(pg,59,60,False,False)
        advance(1);ready=expect(pg,60,60,True,True);show(pg);ready=expect(pg,60,60,True,True)
        result['size']=geometry(ready);result['redPaint']=red_pixels(pg,ready,label+'-ready',True)
        assert initial['header'][2:]==ready['header'][2:],('marker changed HUD size',initial,ready)
        # Crossing the threshold must not cause a flashing or intermittent
        # marker; the real engine clock remains fixed at exact full Qi.
        for _ in range(6):
            pg.evaluate('()=>new Promise(r=>requestAnimationFrame(r))')
            v=state(pg);assert v['ready']=='true' and not v['badgeHidden'] and v['animation']=='none',v
        # Desktop stays still; touch content moves as a single native
        # scroll plane when overflow exists, including the readiness badge.
        if ready['reach']>0:
            pg.locator('#landscape').focus();pg.keyboard.press('ArrowLeft' if ready['scroll']>20 else 'ArrowRight')
            pg.wait_for_timeout(80);moved=state(pg);delta=ready['scroll']-moved['scroll']
            assert abs(delta)>1;near(moved['badge'][0]-ready['badge'][0],delta);near(moved['plaque'][0]-ready['plaque'][0],delta)
        else:
            pg.locator('#landscape').focus();pg.keyboard.press('ArrowRight');pg.wait_for_timeout(120)
            moved=state(pg);assert moved['badge']==ready['badge'] and moved['plaque']==ready['plaque']
        result['registeredNativePosition']=True
        target={'desktop':(1024,640),'phone':(430,932),'compact':(844,390)}[label]
        pg.set_viewport_size({'width':target[0],'height':target[1]})
        pg.wait_for_timeout(350);show(pg);resized=expect(pg,60,60,True,True);result['resize']=geometry(resized)
        # Mouse/touch the actual red dot: it must never intercept the plaque.
        enter(pg,mobile,at_badge=True)
        expect(pg,60,60,True,False)
        pg.get_by_role('button',name='Breakthrough',exact=True).click()
        expect(pg,0,65,False,False)
        back(pg);show(pg);spent=expect(pg,0,65,False,False)
        result['spentPaint']=red_pixels(pg,spent,label+'-spent',False)
        # Second requirement is different; never hardcode first threshold.
        advance(12999);expect(pg,60,65,False,False)
        advance(1);again=expect(pg,65,65,True,True)
        result['secondThreshold']=geometry(again)
        assert not errors,errors
        print('PASS',label,json.dumps(result),flush=True);return result
    finally:ctx.close()

cases=[('desktop',1366,768,'three'),('phone',390,844,'three'),('compact',568,320,'paint')]
results={}
try:
    with sync_playwright() as pw:
        browser=pw.chromium.launch(headless=True,executable_path=args.browser,args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
        try:
            for case in cases:
                if case[0] in args.case:results[case[0]]=run(browser,*case)
        finally:browser.close()
finally:(out/'abode-breakthrough-dot.json').write_text(json.dumps(results,indent=2)+'\n',encoding='utf8')
