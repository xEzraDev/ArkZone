"""Verify retained Qi paint between composites, across lifecycle/resize and renderer fallback."""
import argparse
import io
import json
import os
from pathlib import Path
from mimetypes import guess_type
from urllib.parse import urlsplit
from PIL import Image, ImageStat
from playwright.sync_api import sync_playwright
from qi_browser_fixture import normal_rate_bundle

ROOT=Path(__file__).resolve().parents[1]
p=argparse.ArgumentParser(description=__doc__)
p.add_argument('--browser',default=os.environ.get('CHROMIUM_EXECUTABLE'))
p.add_argument('--out-dir',type=Path,required=True)
p.add_argument('--dist',type=Path,help='Optional built game for game-phone/game-desktop cases')
p.add_argument('--case',nargs='*',default=['webgl-static','webgl-moving','canvas2d','dom'])
args=p.parse_args();out=args.out_dir;out.mkdir(parents=True,exist_ok=True)
url='http://arkzone.test/'
fixture="""<!doctype html><head><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="/src/ui.css"><style>
html,body{background:#101820!important;margin:0;color:white}
#backdrop{position:absolute;inset:0;background:linear-gradient(45deg,#172a30,#223b35);will-change:transform}
#stage{position:relative;margin:42px 8px;transform:translateX(0)}
.qi-gauge{width:320px;--qi-mask-art:url('/mask.webp');--qi-frame-art:url('/frame.webp')}
</style></head><body><div id="backdrop"></div><main id="stage"><div class="qi-gauge">
<div class="qi-empty-track"></div><div class="qi-material-fallback"></div>
<progress id="qi-progress" value="0" max="60"></progress></div></main>
<script type="module">
import {mountQiBarVfx,QI_CAVITY} from '/src/qi-bar-vfx.mjs';
const gauge=document.querySelector('.qi-gauge'), progress=document.querySelector('#qi-progress');
const maskImage=new Image();maskImage.src='/mask.webp';await maskImage.decode();
const renderer=mountQiBarVfx(gauge,progress,{maskImage});
let v=0,m=60,visible=true;
window.qaSetFill=(n,max=60)=>{v=n;m=max;progress.max=max;progress.value=n;
const ratio=n/max;gauge.style.setProperty('--qi-fill-clip',(ratio<=0?100:ratio>=1?0:100*(1-QI_CAVITY.x-QI_CAVITY.w*ratio))+'%');
renderer.observe({qi:n,hasCultivated:true,realm:{name:'Mortal',qiPerSecond:1}},visible)};
window.qaLeave=()=>{visible=false;renderer.reset();document.querySelector('#stage').hidden=true};
window.qaEnter=()=>{visible=true;document.querySelector('#stage').hidden=false;window.qaSetFill(v,m)};
window.qaResize=(width)=>{gauge.style.width=width+'px'};
window.qaBreak=()=>{window.qaSetFill(0,300);renderer.breakthrough('major')};
window.qaDispose=()=>renderer.dispose();
window.qaSetFill(0);window.qaRenderer=renderer;
</script></body>"""
files={
    '/src/ui.css':(ROOT/'src/ui.css','text/css'),
    '/src/qi-bar-vfx.mjs':(ROOT/'src/qi-bar-vfx.mjs','text/javascript'),
    '/src/qi-aspects.mjs':(ROOT/'src/qi-aspects.mjs','text/javascript'),
    '/src/qi-gain-vfx.mjs':(ROOT/'src/qi-gain-vfx.mjs','text/javascript'),
    '/src/render-quality.mjs':(ROOT/'src/render-quality.mjs','text/javascript'),
    '/mask.webp':(ROOT/'public/art/interior/qi-cavity-thin.webp','image/webp'),
    '/frame.webp':(ROOT/'public/art/interior/qi-frame-thin.webp','image/webp'),
}
PROBE="""(count)=>new Promise(resolve=>{
 const data=[];let i=0;
 function scan(t){
   const g=document.querySelector('.qi-gauge'),c=g.querySelector('.qi-fluid-vfx'),mode=g.dataset.qiRenderer;
   let alpha=null,keep=null,draws=window.qaDraws||0;
   if(c&&mode==='webgl'){
     const gl=c.getContext('webgl2');
     if(gl&&!gl.isContextLost()){
       const px=new Uint8Array(4);
       gl.readPixels(Math.round(c.width*.25),Math.round(c.height*.5),1,1,gl.RGBA,gl.UNSIGNED_BYTE,px);
       alpha=px[3];keep=gl.getContextAttributes().preserveDrawingBuffer;
     }
   }else if(c&&mode==='canvas2d'){
     alpha=c.getContext('2d').getImageData(Math.round(c.width*.25),Math.round(c.height*.5),1,1).data[3];
   }
   // Independently dirty the compositor without changing Qi or its renderer.
   const backdrop=document.querySelector('#backdrop');if(backdrop)backdrop.style.transform='translateX('+(i%2)+'px)';
   if(c)c.style.opacity=i%2?.999:1;
   data.push({alpha,keep,mode,draws,fill:Number(g.dataset.qiFill),target:Number(g.dataset.qiTarget),width:c?.width,height:c?.height,visible:c?getComputedStyle(c).visibility:null,time:t});
   if(++i<count)requestAnimationFrame(scan);
   else{if(c)c.style.removeProperty('opacity');resolve(data)}
 }
 requestAnimationFrame(scan)
})"""
def await_fill(page,n,mode=None,tol=.018):
    page.wait_for_function("""([r,m,t])=>{const g=document.querySelector('.qi-gauge');return Math.abs(Number(g.dataset.qiFill)-r)<t&&Math.abs(Number(g.dataset.qiTarget)-r)<.003&&(!m||g.dataset.qiRenderer===m)}""",arg=[n,mode,tol],timeout=12000)

def frames(page,n=2):
    page.evaluate("""n=>new Promise(resolve=>{function f(){if(--n<=0)resolve();else requestAnimationFrame(f)}requestAnimationFrame(f)})""",n)

def screenshot(page,name):
    im=Image.open(io.BytesIO(page.locator('.qi-gauge').screenshot(animations='allow'))).convert('RGB')
    im.save(out/(name+'.png'));return im

def core(im):
    w,h=im.size
    return ImageStat.Stat(im.crop((round(w*.17),round(h*.40),round(w*.34),round(h*.60)))).mean

def paint_samples(page,label,empty,count=5):
    samples=[]
    for n in range(count):
        page.evaluate("""i=>{let c=document.querySelector('.qi-fluid-vfx');const bg=document.querySelector('#backdrop');if(bg)bg.style.transform='translateX('+(i%2)+'px)';if(c)c.style.transform=i%2?'translateZ(0)':'none'}""",n)
        frames(page,2)
        im=screenshot(page,label+'-paint-'+str(n))
        samples.append(round(sum(core(im))/3,2))
    page.evaluate("""()=>document.querySelector('.qi-fluid-vfx')?.style.removeProperty('transform')""")
    assert min(samples)>empty+10,('visible filled Qi vanished or flashed dark',label,empty,samples)
    return samples

def retain(page,label,mode,count=16):
    data=page.evaluate(PROBE,count)
    with (out/(label+'-frames.json')).open('w',encoding='utf8') as f:json.dump(data,f,indent=2)
    # Backing pixels of every composited frame are needed, not just frames
    # that the renderer has freshly painted. Record actual samples before failing.
    if mode!='dom':
        bad=[x for x in data if x['alpha'] is None or x['alpha']<180 or x['visible']!='visible']
        print('FRAME SAMPLES',label,'blank',len(bad),'/',len(data),'alphas',[x['alpha'] for x in data],'draws',[x['draws'] for x in data],flush=True)
        assert not bad,('positive balance lost its committed backing pixels between composites',label,bad)
    return {'minAlpha':min((x['alpha'] for x in data if x['alpha'] is not None),default=None),'frames':len(data),'draws':data[-1]['draws']-data[0]['draws']}

def exercise(browser,label):
    mode='webgl' if label.startswith('webgl') else label
    reduce=label!='webgl-moving'
    ctx=browser.new_context(viewport={'width':640,'height':260},device_scale_factor=1,reduced_motion='reduce' if reduce else 'no-preference')
    page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.add_init_script("""window.qaDraws=0;const draw=WebGL2RenderingContext.prototype.drawArrays;
    WebGL2RenderingContext.prototype.drawArrays=function(...args){if(this.canvas.classList.contains('qi-fluid-vfx'))window.qaDraws++;return draw.apply(this,args)}""")
    if mode=='dom':page.add_init_script("const old=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(t,...a){if(this.classList.contains('qi-fluid-vfx')||this.classList.contains('qi-gain-vfx'))return null;return old.call(this,t,...a)}")
    if mode=='canvas2d':page.add_init_script("const old=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(t,...a){return this.classList.contains('qi-fluid-vfx')&&String(t).includes('webgl')?null:old.call(this,t,...a)}")
    def route(r):
        name='/'+r.request.url.removeprefix(url).split('?',1)[0]
        if name=='/':r.fulfill(content_type='text/html',body=fixture)
        elif name in files:
            file,mime=files[name];r.fulfill(content_type=mime,body=file.read_bytes())
        else:r.fulfill(status=404,body='')
    page.route('http://arkzone.test/**',route)
    result={}
    try:
        page.goto(url+('?gpuQA=1' if mode=='webgl' else ''));page.wait_for_function('Boolean(window.qaRenderer)')
        await_fill(page,0,mode)
        empty=sum(core(screenshot(page,label+'-empty')))/3
        page.evaluate('window.qaSetFill(30)');await_fill(page,.5,mode)
        frames(page,3)
        result['stablePaint']=paint_samples(page,label+'-stable',empty)
        result['stableBacking']=retain(page,label+'-stable',mode)
        if mode=='webgl' and reduce:
            draws=page.evaluate('window.qaDraws')
            for _ in range(4):
                page.evaluate('window.qaSetFill(30)');frames(page,2)
            assert page.evaluate('window.qaDraws')==draws,'unchanged static observations redrew the canvas'
        # A renderer selected while the element has no measurable width must
        # not announce a live canvas. It can only publish after the next paint.
        page.evaluate('window.qaLeave();window.qaResize(0);window.qaEnter()');frames(page,2)
        assert page.locator('.qi-gauge').get_attribute('data-qi-renderer')=='dom'
        page.evaluate('window.qaResize(320)');await_fill(page,.5,mode);frames(page,2)
        result['zeroSizeRecovery']=retain(page,label+'-zero-size',mode,8)
        # Re-entry at positive balance must paint immediately with no replayed gain.
        page.evaluate('window.qaLeave()');frames(page,2)
        page.evaluate('window.qaEnter()');await_fill(page,.5,mode);frames(page,2)
        result['entryBacking']=retain(page,label+'-entry',mode,8)
        # Alternate noninteger CSS sizes, then change backing DPR and sample.
        for w in (415.5,276.25,320):
            page.evaluate('w=>window.qaResize(w)',w);frames(page,3);await_fill(page,.5,mode)
            result['resize'+str(w)]=retain(page,label+'-resize-'+str(w),mode,8)
        cdp=ctx.new_cdp_session(page)
        cdp.send('Emulation.setDeviceMetricsOverride',{'width':640,'height':260,'deviceScaleFactor':2,'mobile':False})
        page.evaluate('window.dispatchEvent(new Event("resize"))');frames(page,3)
        result['dpr']=retain(page,label+'-dpr',mode,8)
        if mode!='dom':
            size=page.locator('.qi-fluid-vfx').evaluate('e=>[e.width,e.height]')
            d=page.locator('.qi-gauge').evaluate("e=>({tier:e.dataset.qiQuality,dpr:Number(e.dataset.qiDpr),device:devicePixelRatio})")
            cap={'low':1,'balanced':1.5,'high':1.75}[d['tier']]
            expected=min(d['device'],cap)
            assert abs(d['dpr']-expected)<.001 and size==[round(320*expected),round(20*expected)],('wrong adaptive DPR backing',label,size,d)
        cdp.send('Emulation.clearDeviceMetricsOverride');frames(page,3)
        # Repeated unchanged observations must retain the same balance; the
        # visible full bar remains full until a real explicit realm spend.
        page.evaluate('window.qaSetFill(60)');await_fill(page,1,mode)
        result['fullBacking']=retain(page,label+'-full',mode,8)
        result['fullPaint']=paint_samples(page,label+'-full',empty,3)
        page.evaluate('window.qaBreak()');await_fill(page,0,mode)
        page.wait_for_function("document.querySelector('.qi-gauge').dataset.qiEffect==='idle'",timeout=5000)
        after=sum(core(screenshot(page,label+'-spent')))/3
        assert abs(after-empty)<5,(label,'spent gauge retained false fill',after,empty)
        page.evaluate('window.qaSetFill(150,300)');await_fill(page,.5,mode)
        if mode=='webgl':
            page.locator('.qi-fluid-vfx').evaluate("e=>e.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext()")
            await_fill(page,.5,'canvas2d');frames(page,2)
            result['contextLoss']=retain(page,label+'-lost','canvas2d',8)
            result['afterLossPaint']=paint_samples(page,label+'-lost',empty,3)
        if mode=='canvas2d':
            # An unchanged static balance must still notice a lost 2D
            # context rather than retaining its now-unusable backing.
            page.locator('.qi-fluid-vfx').evaluate("e=>{e.getContext('2d').isContextLost=()=>true}")
            page.evaluate('window.qaSetFill(150,300)');await_fill(page,.5,'dom')
            result['after2dLossPaint']=paint_samples(page,label+'-dom',empty,3)
        assert not errors,errors
        print('PASS',label,json.dumps(result),flush=True);return result
    finally:ctx.close()

def game(browser,label):
    assert args.dist and (args.dist/'index.html').is_file(),'--dist must identify a built game'
    dist=args.dist.resolve();mobile=label=='game-phone'
    w,h=(390,844) if mobile else (1366,768)
    ctx=browser.new_context(viewport={'width':w,'height':h},device_scale_factor=1,is_mobile=mobile,has_touch=mobile)
    pg=ctx.new_page();errors=[];pg.on('pageerror',lambda e:errors.append(str(e)))
    pg.add_init_script("window.qaDraws=0;const draw=WebGL2RenderingContext.prototype.drawArrays;WebGL2RenderingContext.prototype.drawArrays=function(...a){if(this.canvas.classList.contains('qi-fluid-vfx'))window.qaDraws++;return draw.apply(this,a)}")
    def route(r):
        name=urlsplit(r.request.url).path.removeprefix('/ArkZone/').lstrip('/')
        f=dist/(name or 'index.html')
        if f.is_file():r.fulfill(content_type='text/javascript' if f.suffix=='.js' else guess_type(str(f))[0] or 'application/octet-stream',body=normal_rate_bundle(f.read_bytes()) if f.name.startswith('index-') and f.suffix=='.js' else f.read_bytes())
        else:r.fulfill(status=404,body='')
    pg.route('http://arkzone.test/**',route)
    def enter():
        world=pg.locator('#landscape');world.focus()
        for _ in range(30):
            x,y,width=pg.locator('.abode-plaque').evaluate("e=>{let r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2,innerWidth]}")
            if width*.13<x<width*.87:break
            pg.keyboard.press('ArrowRight' if x>width/2 else 'ArrowLeft');pg.wait_for_timeout(160)
        if mobile:pg.touchscreen.tap(x,y)
        else:pg.mouse.click(x,y)
        pg.wait_for_timeout(300)
        if pg.locator('#ark-app').get_attribute('data-view')!='abode':world.focus();pg.keyboard.press('Enter')
        pg.wait_for_function("document.querySelector('#ark-app').dataset.view==='abode'&&document.querySelector('#interior-landscape').dataset.sceneAssets==='ready'",timeout=25000)
    def progress(n,m):
        pg.wait_for_function("([n,m])=>{let p=document.querySelector('#qi-progress');return p.value===n&&p.max===m}",arg=[n,m],timeout=10000)
        assert pg.locator('#qi-progress-text').inner_text()==f'{n} / {m}'
    def advance(ms):pg.evaluate('ms=>window.__qaAdvance(ms)',ms)
    result={}
    try:
        pg.goto(url+'ArkZone/?scenePhase=.5&gpuQA=1')
        pg.wait_for_function("document.querySelector('#asset-loader').hidden",timeout=30000)
        enter();await_fill(pg,0,'webgl');progress(0,60)
        empty=sum(core(screenshot(pg,label+'-empty')))/3
        # Drive only the real simulation clock; browser RAF and GPU clocks remain real.
        entry=next((dist/'assets').glob('index-*.js'));js=entry.read_text(encoding='utf8')
        needle='now:()=>performance.now()';assert js.count(needle)==1
        i=js.index(needle)+len('now:()=>');line=js.count('\n',0,i)+1;col=i-js.rfind('\n',0,i)
        pg.evaluate("""([file,line,col])=>{const real=performance.now.bind(performance);let t=real();window.__qaSimulationReads=0;
          Object.defineProperty(performance,'now',{configurable:true,value:function(){
          const a=String(new Error().stack).split('\\n')[2]||'',prefix=file+':'+line+':';
          const n=a.includes(prefix)?parseInt(a.slice(a.indexOf(prefix)+prefix.length),10):NaN;
          if(Math.abs(n-col)<28){window.__qaSimulationReads++;return t}return real()
          }});window.__qaAdvance=ms=>{t+=ms}} """,[entry.name,line,col])
        pg.wait_for_function('window.__qaSimulationReads>0',timeout=8000)
        pg.get_by_role('button',name='Cultivate',exact=True).click()
        advance(30000);progress(30,60);await_fill(pg,.5,'webgl')
        result['halfPaint']=paint_samples(pg,label+'-half',empty,3)
        result['halfBacking']=retain(pg,label+'-half','webgl',24)
        pg.get_by_role('button',name='Back to city').click();enter()
        progress(30,60);await_fill(pg,.5,'webgl');assert pg.locator('.qi-gauge').get_attribute('data-qi-effect')=='idle'
        result['reentry']=retain(pg,label+'-reentry','webgl',8)
        pg.set_viewport_size({'width':844,'height':390} if mobile else {'width':1024,'height':640})
        frames(pg,4);await_fill(pg,.5,'webgl')
        box=pg.locator('.qi-gauge').bounding_box();assert abs(box['width']/box['height']-16)<.1,box
        result['resize']=retain(pg,label+'-resize','webgl',8)
        advance(30000);progress(60,60);await_fill(pg,1,'webgl')
        assert pg.get_by_role('button',name='Breakthrough').is_visible()
        result['threshold']=retain(pg,label+'-full','webgl',12)
        pg.screenshot(path=out/(label+'-ready.png'))
        pg.get_by_role('button',name='Breakthrough').click()
        progress(0,65);await_fill(pg,0,'webgl')
        pg.wait_for_function("document.querySelector('.qi-gauge').dataset.qiEffect==='idle'",timeout=8000)
        spent=pg.evaluate(PROBE,8)
        assert all(x['alpha']==0 and x['fill']==0 for x in spent),('stale earned material after spend',spent)
        assert pg.locator('#qi-rate').inner_text()=='+5/s Qi'
        advance(1000);progress(5,65)
        advance(5000);progress(30,65);await_fill(pg,30/65,'webgl')
        pg.locator('.qi-fluid-vfx').evaluate("e=>e.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext()")
        await_fill(pg,30/65,'canvas2d');frames(pg,3)
        result['contextLoss']=retain(pg,label+'-lost','canvas2d',8)
        result['lossPaint']=paint_samples(pg,label+'-lost',empty,3)
        assert not errors,errors
        print('PASS',label,json.dumps(result),flush=True);return result
    finally:ctx.close()

results={}
try:
    with sync_playwright() as pw:
        browser=pw.chromium.launch(headless=True,executable_path=args.browser,
            args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
        try:
            for label in args.case:results[label]=game(browser,label) if label.startswith('game-') else exercise(browser,label)
        finally:browser.close()
finally:
    (out/'qi-flicker.json').write_text(json.dumps(results,indent=2)+'\n',encoding='utf8')
