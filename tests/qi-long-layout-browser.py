"""Visual regression for the long Qi bar and its ordered platform HUD."""
import argparse
import io
import json
import math
import os
from mimetypes import guess_type
from pathlib import Path
from urllib.parse import urlsplit
from PIL import Image, ImageChops, ImageStat
from playwright.sync_api import sync_playwright
from qi_browser_fixture import normal_rate_bundle

parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--dist',type=Path,required=True)
parser.add_argument('--out-dir',type=Path,required=True)
parser.add_argument('--browser',default=os.environ.get('CHROMIUM_EXECUTABLE'))
parser.add_argument('--local-body-font',type=Path,help='Optional private preview of the owner-provided personal-use TTF; never a public artifact.')
parser.add_argument('--case',nargs='*',default=['desktop','phone','phone-fallback','phone-dom','compact'])
args=parser.parse_args();dist=args.dist.resolve();out=args.out_dir.resolve();out.mkdir(parents=True,exist_ok=True)
if args.local_body_font:assert args.local_body_font.is_file() and args.local_body_font.name=='ComicNeueSansID.ttf'
mask=Image.open(dist/'art/interior/qi-cavity-thin.webp').convert('RGBA').getchannel('A')
frame=Image.open(dist/'art/interior/qi-frame-thin.webp').convert('RGBA')
assert mask.size==frame.size==(3328,208)
action_art={name:Image.open(dist/f'art/interior/{name}-button-ink.webp').convert('RGBA') for name in ('cultivate','breakthrough')}
assert all(im.size==(768,256) and im.getchannel('A').getextrema()==(0,255) for im in action_art.values())
url='http://arkzone.test/ArkZone/?scenePhase=.5'
entry=next((dist/'assets').glob('index-*.js'))
js=entry.read_text(encoding='utf8');needle='now:()=>performance.now()'
assert js.count(needle)==1,('expected live session clock injection point',entry)
index=js.index(needle)+len('now:()=>');line=js.count('\n',0,index)+1;column=index-js.rfind('\n',0,index)

def geometry(pg,label,action=None):
    selectors={'char':'.interior-meditator','threshold':'#qi-progress-text','bar':'.qi-gauge','rate':'#qi-rate','action':'.action-row','footer':'.bottom-rail'}
    boxes=pg.evaluate("""sel=>Object.fromEntries(Object.entries(sel).map(([k,s])=>{let r=document.querySelector(s).getBoundingClientRect();return [k,[r.x,r.y,r.width,r.height]]}))""",selectors)
    b=boxes;bottom=lambda v:v[1]+v[3];center=lambda v:v[0]+v[2]/2
    assert abs(b['bar'][2]/b['bar'][3]-16)<.10,('stretched raster',label,b)
    assert bottom(b['char'])<=b['threshold'][1]+1 and bottom(b['threshold'])<=b['bar'][1]+.5 and bottom(b['bar'])<=b['rate'][1]+.5 and bottom(b['rate'])<=b['action'][1]+.5,('stack order/character overlap',label,b)
    for k in ['threshold','rate','action']:assert abs(center(b[k])-center(b['bar']))<3,(k,b)
    assert abs(center(b['char'])-center(b['bar']))<8,('character gauge misaligned',b)
    assert bottom(b['action'])<=b['footer'][1]+1,('button row covered by footer',b)
    if action:
        btn=pg.locator('[data-action="'+action+'"]')
        assert btn.is_visible() and btn.is_enabled()
        paint=btn.evaluate("""e=>{let s=getComputedStyle(e),r=e.getBoundingClientRect(),t=document.createRange();
          t.selectNodeContents(e);let l=t.getBoundingClientRect();return {image:s.backgroundImage,size:s.backgroundSize,position:s.backgroundPosition,
          box:[r.x,r.y,r.width,r.height],label:[l.x,l.y,l.width,l.height],font:s.fontFamily}}""")
        assert f'{action}-button-ink.webp' in paint['image'] and paint['size']=='contain' and paint['position']=='50% 50%',('wrong action artwork or nonuniform scaling',action,paint)
        bounds=btn.bounding_box();assert bounds['height']>=43.9 and bounds['width']>=43.9,bounds
        assert abs(bounds['width']/bounds['height']-3)<.03 and bounds['width']<=156.1,('not compact 3:1',label,paint)
        if label=='compact':assert bounds['width']<=144.1 and bounds['height']<=48.1,paint
        x,y,w,h=paint['box'];tx,ty,tw,th=paint['label']
        assert tw<=w*.76 and abs((tx+tw/2)-(x+w/2))<1.5 and abs((ty+th/2)-(y+h/2))<2.5,('action label exceeds clear central field',paint)
        assert paint['font'].startswith('ComicNeueSansID'),paint
        b['button']=paint
        assert btn.evaluate("""e=>{let r=e.getBoundingClientRect();return e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}"""),'covered action'
    if label=='desktop':
        # User's marked area is roughly x588-1337, y609-663. Account for
        # original transparent padding by projecting the actual frame alpha.
        box=b['bar'];edge=frame.getchannel('A').getbbox()
        visible=[box[0]+edge[0]/3328*box[2],box[1]+edge[1]/208*box[3],box[0]+edge[2]/3328*box[2],box[1]+edge[3]/208*box[3]]
        assert 560<=visible[0]<=620 and 1300<=visible[2]<=1365 and 615<=sum(visible[1::2])/2<=660,('bar misses marked desktop placement',visible)
        b['visibleFrame']=visible
    return b

def gauge_shot(pg,clip):
    # Reuse one fixed screenshot crop across comparisons: asking the locator
    # to scroll/round its subpixel box twice can shift an otherwise identical
    # raster by a pixel.
    return Image.open(io.BytesIO(pg.screenshot(animations='allow'))).convert('RGB').crop(clip)

def gauge_clip(pg):
    box=pg.locator('.qi-gauge').bounding_box()
    return tuple(map(round,(box['x'],box['y'],box['x']+box['width'],box['y']+box['height'])))

def composite(pg):
    pg.evaluate("()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")

def changed_pixels(a,b):
    d=ImageChops.difference(a,b)
    return [(x,y) for y in range(d.height) for x in range(d.width) if max(d.getpixel((x,y)))>5]

def empty_proof(pg):
    clip=gauge_clip(pg);composite(pg);a=gauge_shot(pg,clip);style=pg.add_style_tag(content='.qi-empty-track{visibility:hidden!important}')
    try:composite(pg);b=gauge_shot(pg,clip)
    finally:style.evaluate('e=>e.remove()');composite(pg)
    pts=changed_pixels(a,b);m=mask.resize(a.size,Image.Resampling.BOX)
    outside=sum(m.getpixel(p)<=2 for p in pts)
    core=(round(a.width*.23),round(a.height*.41),round(a.width*.77),round(a.height*.59))
    brightness=sum(ImageStat.Stat(a.crop(core)).mean)/3
    changed=sum(max(p)>5 for p in ImageChops.difference(a.crop(core),b.crop(core)).getdata())
    assert changed>.9*(core[2]-core[0])*(core[3]-core[1]) and brightness<100,('missing dark empty track',changed,brightness)
    assert outside<=max(2,round(len(pts)*.01)),('empty material spills',outside,len(pts))
    return {'brightness':round(brightness,2),'changedPixels':len(pts),'outside':outside}

def button_proof(pg,label,action):
    # Compare the actual browser-rendered artwork against an independently
    # composited proportional source over a known neutral underlay. Preserve
    # the real HUD size/placement; only suppress text for this paint sample.
    button=pg.locator(f'[data-action="{action}"]')
    style=pg.add_style_tag(content='.action-seal{background-color:rgb(20,29,37)!important;filter:none!important;color:transparent!important;text-shadow:none!important}')
    try:
        composite(pg)
        bounds=button.bounding_box()
        x,y,w,h=(bounds[k] for k in ('x','y','width','height'))
        clip=(math.ceil(x),math.ceil(y),math.floor(x+w),math.floor(y+h))
        # Capture only integer pixels fully inside the fractional CSS box:
        # locator screenshots may include a one-pixel strip of the cave.
        actual=Image.open(io.BytesIO(pg.screenshot(animations='allow'))).convert('RGB').crop(clip)
    finally:style.evaluate('e=>e.remove()');composite(pg)
    source=action_art[action].resize((round(w),round(h)),Image.Resampling.LANCZOS)
    expected=Image.new('RGBA',source.size,(20,29,37,255));expected.alpha_composite(source)
    projection=(1,0,clip[0]-x,0,1,clip[1]-y)
    expected=expected.convert('RGB').transform(actual.size,Image.Transform.AFFINE,projection,Image.Resampling.BILINEAR)
    diff=ImageStat.Stat(ImageChops.difference(actual,expected))
    mae=sum(diff.mean)/3
    painted=changed_pixels(actual,Image.new('RGB',actual.size,(20,29,37)))
    expected_alpha=source.getchannel('A').transform(actual.size,Image.Transform.AFFINE,projection,Image.Resampling.BILINEAR)
    spills=sum(expected_alpha.getpixel(p)<=3 for p in painted)
    actual.save(out/(label+'-'+action+'-paint.png'))
    expected.save(out/(label+'-'+action+'-reference.png'))
    assert mae<8 and len(painted)>actual.width*actual.height*.25,('button not actually painted or stretched',label,action,mae,len(painted))
    assert spills<=max(3,round(len(painted)*.03)),('button spills outside alpha',label,action,spills)
    return {'box':[w,h],'sample':list(actual.size),'meanRgbError':round(mae,3),'painted':len(painted),'outside':spills}

def fill_proof(pg,label,ratio):
    # Isolate the actual fluid on a fixed underlay. Hiding a WebGL layer can
    # change antialiasing of the overlaid raster even at zero fill, so exclude
    # the frame and backing from the fluid pixel comparison itself.
    clip=gauge_clip(pg);hide=pg.add_style_tag(content='.qi-gauge{background-color:rgb(11,17,23)!important}.qi-gain-vfx,.qi-empty-track,.qi-gauge::after{visibility:hidden!important}')
    try:
        composite(pg);a=gauge_shot(pg,clip);hide_fill=pg.add_style_tag(content='.qi-fluid-vfx,.qi-material-fallback{visibility:hidden!important}')
        try:composite(pg);b=gauge_shot(pg,clip)
        finally:hide_fill.evaluate('e=>e.remove()')
    finally:hide.evaluate('e=>e.remove()');composite(pg)
    a.save(out/(label+'-gauge.png'));b.save(out/(label+'-without-fluid.png'))
    pts=changed_pixels(a,b);m=mask.resize(a.size,Image.Resampling.BOX)
    outside=sum(m.getpixel(p)<=2 for p in pts)
    assert outside<=max(2,round(len(pts)*.01)),('fluid spills outside long mask',label,outside,len(pts))
    if ratio==0:
        assert len(pts)<=2,('empty track falsely appears filled',label,len(pts))
        return {'pixels':len(pts),'outside':outside}
    left,_,right,_=m.point(lambda n:255 if n>=180 else 0).getbbox()
    front=(max(x for x,y in pts)-left+1)/(right-left)
    assert abs(front-ratio)<.10 and len(pts)>8,('fill front misses actual Qi ratio',label,front,ratio)
    return {'pixels':len(pts),'outside':outside,'front':round(front,3)}

def play(browser,label,w,h,mode,reduce):
    ctx=browser.new_context(viewport={'width':w,'height':h},device_scale_factor=1,
        is_mobile=h>w,has_touch=h>w,reduced_motion='reduce' if reduce else 'no-preference')
    if mode=='dom':
        ctx.add_init_script("const original=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(t,...a){if(this.classList.contains('qi-fluid-vfx')||this.classList.contains('qi-gain-vfx'))return null;return original.call(this,t,...a)}")
    pg=ctx.new_page();errors=[];pg.on('pageerror',lambda e:errors.append(str(e)))
    def serve(route):
        rel=urlsplit(route.request.url).path.removeprefix('/ArkZone/').lstrip('/')
        if rel=='__qa/ComicNeueSansID.ttf' and args.local_body_font:
            route.fulfill(content_type='font/ttf',body=args.local_body_font.read_bytes());return
        f=dist/(rel or 'index.html')
        if f.is_file():route.fulfill(content_type=('text/javascript' if f.suffix=='.js' else guess_type(str(f))[0] or 'application/octet-stream'),body=normal_rate_bundle(f.read_bytes()) if f.name==entry.name else f.read_bytes())
        else:route.fulfill(status=404,body='')
    pg.route('http://arkzone.test/**',serve)
    ctx.add_init_script("""window.__qaStorage=[];for(const name of ['localStorage','sessionStorage','indexedDB','caches']){Object.defineProperty(window,name,{configurable:true,get(){window.__qaStorage.push(name);throw Error(name+' not allowed')}})};Object.defineProperty(document,'cookie',{configurable:true,get(){window.__qaStorage.push('cookie');return ''},set(v){window.__qaStorage.push('cookie')}})""")
    def enter():
        world=pg.locator('#landscape');world.focus()
        for _ in range(25):
            x,y,width=pg.locator('.abode-plaque').evaluate("e=>{let r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2,innerWidth]}")
            if width*.13<x<width*.87:break
            pg.keyboard.press('ArrowRight' if x>width/2 else 'ArrowLeft');pg.wait_for_timeout(220)
        if h>w:pg.touchscreen.tap(x,y)
        else:pg.mouse.click(x,y)
        pg.wait_for_timeout(450)
        if pg.locator('#ark-app').get_attribute('data-view')!='abode':world.focus();pg.keyboard.press('Enter')
        pg.wait_for_function("document.querySelector('#ark-app').dataset.view==='abode' && document.querySelector('#interior-landscape').dataset.sceneAssets==='ready'",timeout=20000)
    def progress(n,maximum,rate):
        pg.wait_for_function("""([n,m])=>{let p=document.querySelector('#qi-progress');return p.value===n&&p.max===m}""",arg=[n,maximum],timeout=6000)
        assert pg.locator('#qi-progress-text').inner_text()==f'{n:,} / {maximum:,}'
        assert pg.locator('#qi-rate').inner_text()==f'+{rate}/s Qi'
        ratio=n/maximum
        pg.wait_for_function("r=>Math.abs(Number(document.querySelector('.qi-gauge').dataset.qiFill)-r)<.018",arg=ratio,timeout=12000)
    def advance(ms):pg.evaluate('ms=>window.__qaAdvance(ms)',ms)
    try:
        pg.goto(url+('&sceneRenderer=paint' if mode in ('canvas2d','dom') else '&gpuQA=1'))
        pg.wait_for_function("document.querySelector('#asset-loader').hidden",timeout=25000)
        if args.local_body_font:
            pg.add_style_tag(content="@font-face{font-family:'ComicNeueSansID';src:url('/ArkZone/__qa/ComicNeueSansID.ttf') format('truetype');font-style:normal;font-weight:400;font-display:swap}")
        pg.evaluate("""async()=>{await document.fonts.load('400 22px "Ma Shan Zheng"','Wandering Cultivator');try{await document.fonts.load('400 16px "ComicNeueSansID"','Qi gained')}catch{}}""")
        enter();pg.wait_for_function("m=>document.querySelector('.qi-gauge').dataset.qiRenderer===m",arg=mode,timeout=10000)
        # CDP exposes actual rendered font faces, not only requested CSS.
        cdp=ctx.new_cdp_session(pg);cdp.send('DOM.enable');cdp.send('CSS.enable')
        root_id=cdp.send('DOM.getDocument')['root']['nodeId']
        def rendered(selector):
            node=cdp.send('DOM.querySelector',{'nodeId':root_id,'selector':selector})['nodeId']
            return cdp.send('CSS.getPlatformFontsForNode',{'nodeId':node})['fonts']
        heading=rendered('.player-title');body=rendered('#qi-progress-text')
        assert pg.locator('.player-title').evaluate("e=>getComputedStyle(e).fontFamily.startsWith('ComicNeueSansID')"),('Wandering Cultivator must use the local-first Comic face',heading)
        assert heading,('header text not rendered',heading)
        assert pg.locator('#qi-rate').evaluate("e=>getComputedStyle(e).fontFamily.startsWith('ComicNeueSansID')"),'body stack missing exact local face'
        if args.local_body_font:
            assert any('ComicNeueSansID' in f.get('familyName','')+f.get('postScriptName','') for f in body),('exact privately served body font not rendered',body)
            assert any('ComicNeueSansID' in f.get('familyName','')+f.get('postScriptName','') for f in heading),('exact privately served player-title font not rendered',heading)
        font_proof={'header':heading,'body':body,'privateBodyPreview':bool(args.local_body_font)}
        pg.evaluate("""([file,line,col])=>{const real=performance.now.bind(performance);let t=real();window.__qaSimulationReads=0;
          Object.defineProperty(performance,'now',{configurable:true,value:function(){
          const a=String(new Error().stack) .split('\\n')[2]||'',prefix=file+':'+line+':';
          const n=a.includes(prefix)?parseInt(a.slice(a.indexOf(prefix)+prefix.length),10):NaN;
          if(Math.abs(n-col)<28){window.__qaSimulationReads++;return t}return real()
          }});window.__qaAdvance=ms=>{t+=ms}}""",[entry.name,line,column])
        pg.wait_for_function('window.__qaSimulationReads>0',timeout=6000)
        progress(0,60,1);pg.screenshot(path=out/(label+'-empty.png'));result={'fonts':font_proof,'initialLayout':geometry(pg,label,'cultivate'),'cultivatePaint':button_proof(pg,label,'cultivate'),'emptyTrack':empty_proof(pg),'empty':fill_proof(pg,label+'-empty',0)}
        pg.screenshot(path=out/(label+'-empty.png'))
        pg.get_by_role('button',name='Cultivate',exact=True).click()
        advance(30000);progress(30,60,1);geometry(pg,label)
        assert not pg.get_by_role('button',name='Breakthrough').is_visible()
        result['half']=fill_proof(pg,label+'-half',.5);pg.screenshot(path=out/(label+'-half.png'))
        advance(30000);progress(60,60,1)
        result['readyLayout']=geometry(pg,label,'breakthrough');result['breakthroughPaint']=button_proof(pg,label,'breakthrough');result['full']=fill_proof(pg,label+'-full',1)
        pg.screenshot(path=out/(label+'-ready.png'))
        pg.get_by_role('button',name='Breakthrough').click();progress(0,65,5)
        assert pg.locator('#record-realm').inner_text()=='Qi Gathering Realm I'
        pg.wait_for_function("document.querySelector('.qi-gauge').dataset.qiEffect==='idle'",timeout=8000)
        result['spent']=fill_proof(pg,label+'-spent',0);result['afterPromotionLayout']=geometry(pg,label)
        pg.screenshot(path=out/(label+'-promoted.png'))
        advance(1000);progress(5,65,5)
        assert pg.locator('#session-qi').get_attribute('data-value')=='5'
        assert pg.locator('#hud-spirit-stones').inner_text()=='0' and pg.locator('#hud-spirit-stones-full').text_content()=='0 Spirit Stones'
        assert not errors and not pg.evaluate('window.__qaStorage'),(errors,pg.evaluate('window.__qaStorage'))
        pg.get_by_role('button',name='Back to city').click()
        assert pg.locator('#ark-app').get_attribute('data-view')=='city'
        pg.reload();pg.wait_for_function("document.querySelector('#asset-loader').hidden",timeout=20000)
        assert pg.locator('#record-realm').inner_text()=='Mortal Realm'
        print('PASS',label,json.dumps(result),flush=True)
        return result
    finally:ctx.close()

cases=[('desktop',1919,970,'webgl',False),('phone',390,844,'webgl',False),('phone-fallback',390,844,'canvas2d',False),('phone-dom',390,844,'dom',True),('compact',568,320,'canvas2d',True)]
results={}
with sync_playwright() as pw:
    browser=pw.chromium.launch(headless=True,executable_path=args.browser,args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    try:
        for case in cases:
            if case[0] in args.case:results[case[0]]=play(browser,*case)
    finally:
        browser.close();(out/'qi-long-layout.json').write_text(json.dumps(results,indent=2)+'\n',encoding='utf-8')
