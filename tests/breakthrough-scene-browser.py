"""Real paid Abode breakthrough visual integration (desktop, phone, compact).

The source production build is served in-memory. The engine clock alone uses a
controlled receipt clock (live 10,000x test mode stays enabled), and Playwright's
browser clock steps the unmodified animation/timer callbacks for reproducible
filmstrips and lifecycle assertions. No VFX drawing routine is replaced.
Headless WebGL with explicit gpuQA is not a physical GPU speed measurement.
"""
import argparse,base64,io,json,mimetypes,os,subprocess
from datetime import datetime,timezone
from pathlib import Path
from urllib.parse import unquote,urlparse
import numpy as np
from PIL import Image,ImageDraw
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1];URL='http://arkzone.test/ArkZone/'


def built_files():
    js="""import {build} from 'vite';const r=await build({base:'./',logLevel:'silent',build:{write:false}});let o={};for(const f of r.output)o[f.fileName]=Buffer.from(f.type==='chunk'?f.code:f.source).toString('base64');console.log(JSON.stringify(o));"""
    files={k:base64.b64decode(v) for k,v in json.loads(subprocess.check_output(['node','--input-type=module','-e',js],cwd=ROOT)).items()}
    entry,=[k for k in files if k.startswith('assets/index-') and k.endswith('.js')];needle=b'now:()=>performance.now()';assert files[entry].count(needle)==1
    files[entry]=files[entry].replace(needle,b'now:()=>window.__fxQiClock')
    for p in (ROOT/'public').rglob('*'):
        if p.is_file():files[p.relative_to(ROOT/'public').as_posix()]=p.read_bytes()
    return files


PROBE="""(dom)=>{Object.defineProperty(navigator,'deviceMemory',{configurable:true,get:()=>2});Object.defineProperty(navigator,'hardwareConcurrency',{configurable:true,get:()=>4});window.__fxQiClock=0;window.__fxStats={glRequests:0,raf:0,draws:0};
const ctx=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(k,...a){if(String(k).includes('webgl'))window.__fxStats.glRequests++;if(dom&&k==='2d'&&this.classList.contains('interior-unity-canvas'))return null;return ctx.call(this,k,...a)};
const raf=requestAnimationFrame.bind(window);window.requestAnimationFrame=f=>raf(t=>{window.__fxStats.raf++;return f(t)});
for(const C of [window.WebGLRenderingContext,window.WebGL2RenderingContext].filter(Boolean))for(const m of ['drawElements','drawArrays']){const f=C.prototype[m];if(f)C.prototype[m]=function(...a){if(this.canvas.classList.contains('interior-webgl'))window.__fxStats.draws++;return f.apply(this,a)}}
}"""


def state(pg):
    return pg.evaluate("""()=>{const h=document.querySelector('#interior-landscape'),f=h.querySelector('.interior-meditator'),g=document.querySelector('.qi-gauge'),q=document.querySelector('#qi-progress'),b=document.querySelector('[data-action=breakthrough]');
    const box=n=>{if(!n)return null;const r=n.getBoundingClientRect();return [r.x,r.y,r.width,r.height]};const gpu=h.querySelector('.interior-webgl'),nodes=[...h.querySelectorAll('.interior-vfx-rig>canvas,.interior-dom-divine')].filter(n=>getComputedStyle(n).display!=='none'&&getComputedStyle(n).visibility==='visible');
    return {view:document.querySelector('#ark-app').dataset.view,realm:document.querySelector('#record-realm').textContent,qi:Number(document.querySelector('#session-qi').dataset.value),currency:Number(document.querySelector('#hud-spirit-stones').dataset.value),rate:Number(document.querySelector('#qi-rate').dataset.value),required:Number(q.dataset.requiredQi),test:document.querySelector('#ark-app').dataset.qiTestMode,
    core:h.dataset.dantian,coreMode:h.dataset.dantianRenderer,tier:Number(h.dataset.dantianTier),unityAssets:h.dataset.unityVfxAssets,effect:h.dataset.breakthroughVfx,seq:Number(h.dataset.breakthroughSequence||0),mode:h.dataset.breakthroughRenderer,buffer:Number(h.dataset.breakthroughBufferPixels),gpuPixels:Number(h.dataset.gpuBufferPixels||0),renderer:h.dataset.renderer,aspect:f?f.naturalWidth/f.naturalHeight:0,host:box(h),figure:box(f),shadow:box(h.querySelector('.interior-shadow')),cave:box(h.querySelector('.interior-background')),gauge:box(g),panel:box(document.querySelector('#cultivation-panel')),button:box(b),gpu:box(gpu),nodes:nodes.map(n=>({box:box(n),size:[n.width||0,n.height||0],pointer:getComputedStyle(n).pointerEvents,visible:getComputedStyle(n).visibility,layer:n.dataset.layer})),stats:window.__fxStats,ready:!b.hidden};}""")


def enter(pg):
    pg.locator('#landscape').focus()
    for _ in range(30):
        x=pg.locator('.abode-plaque').evaluate('e=>{const r=e.getBoundingClientRect();return r.x+r.width/2}')
        w=pg.evaluate('innerWidth')
        if 8<x<w-8:break
        pg.keyboard.press('ArrowRight' if x>w/2 else 'ArrowLeft');pg.wait_for_timeout(120)
    else:raise AssertionError('Unreachable Abode')
    pg.keyboard.press('Enter');pg.wait_for_function("document.querySelector('#ark-app').dataset.view==='abode'&&document.querySelector('#interior-landscape').dataset.sceneAssets==='ready'",timeout=30000)


def click_button(pg,name):
    b=pg.get_by_role('button',name=name,exact=True);r=b.bounding_box();assert r is not None,name
    x=r['x']+r['width']/2;y=r['y']+r['height']/2
    # Pointer hit testing is real and must still reach the intended control.
    assert b.evaluate('(e,p)=>e.contains(document.elementFromPoint(...p))',[x,y]),name
    pg.mouse.click(x,y)


def capture(pg,path):
    b=pg.screenshot(path=str(path),scale='css',timeout=90000);return np.asarray(Image.open(io.BytesIO(b)).convert('RGB'),dtype=np.int16)


def bounded(s):
    x,y,w,h=s['host'];f=s['figure'];assert abs(f[2]/f[3]-530/580)<.002,s
    assert s['currency']==0 and s['test']=='true',s
    assert s['buffer']>=0 and s['buffer']<=2*w*h+2,('excess visual buffer',s)
    assert s['unityAssets']=='ready' and s['core']=='idle' and len(s['nodes'])==1,s
    n=s['nodes'][0];assert n['pointer']=='none',s
    if s['mode'] in ('three','canvas2d'):
        assert s['mode']==s['coreMode'] and n['size'][0]*n['size'][1]==s['buffer']>0,s
    if s['mode']=='dom':assert s['buffer']==0 and s['coreMode']=='dom',s


def mask_audit(pg,s,out,path):
    """Compare two compositor screenshots of the same pose/clock. Disable only the
    VFX overlay for the reference, never the underlying original body or cave."""
    # Pause compositor breathing only during a reference pair (Playwright's
    # clock virtualizes JS, but compositor-driven Web Animations use real time).
    reg=pg.add_style_tag(content='*,*::before,*::after{animation-play-state:paused!important;transition-duration:0s!important}.interior-vfx-rig{transform:translateZ(0) scale(1.002)!important}.interior-vfx-rig>canvas,.interior-dom-divine{will-change:opacity!important}')
    style=pg.add_style_tag(content='.interior-vfx-rig>canvas,.interior-dom-divine{opacity:.0001!important}')
    baseline=np.asarray(Image.open(io.BytesIO(pg.screenshot(scale='css'))).convert('RGB'),dtype=np.int16)
    repeat=np.asarray(Image.open(io.BytesIO(pg.screenshot(scale='css'))).convert('RGB'),dtype=np.int16)
    style.evaluate('e=>e.remove()')
    sample=capture(pg,out/path)
    f=state(pg)['figure']
    reg.evaluate('e=>e.remove()')
    Image.fromarray(baseline.astype('uint8')).save(out/path.replace('.png','-reference.png'))
    d=np.max(np.abs(sample-baseline),axis=2)
    yy,xx=np.indices(d.shape);u=(xx+.5-f[0])*530/f[2];v=(yy+.5-f[1])*580/f[3]
    orig=np.asarray(Image.open(ROOT/'public/art/interior/meditator.webp').convert('RGBA'))[:,:,3];ok=(u>=0)&(u<530)&(v>=0)&(v<580)
    alpha=np.where(ok,orig[np.clip(v.astype(int),0,579),np.clip(u.astype(int),0,529)],0)
    # Radius30 is the native artwork bound. Add 2 CSS samples for composite
    # linear reconstruction; interior, including antialias, is audited separately.
    core=np.hypot(u-265,v-399)<(30+2*530/f[2])
    hx,hy,hw,hh=s['host'];inside=(yy>=hy+2)&(yy<hy+hh-2)&(xx>=hx+2)&(xx<hx+hw-2)
    px,py,pw,ph=s['panel'];hud=(xx>=px)&(xx<px+pw)&(yy>=py)&(yy<py+ph)
    protected=inside&(~hud)&(~core)&(alpha>0)
    realroi=inside&(~hud)&(~core)
    change=(d>2)
    m={'referenceDrift':int(((np.abs(baseline-repeat).max(2)>2)&protected).sum()),'core':int((change&inside&core).sum()),'peak':int(d[core].max()) if core.any() else 0,'bodyChanges':int((change&protected).sum()),'bodyAudited':int(protected.sum()),'hardBodyChanges':int((change&protected&(alpha>=250)).sum()),'edgeChanges':int((change&protected&(alpha<250)).sum()),'rear':int((change&realroi&(alpha==0)).sum()),'hudChanges':int((change&hud).sum())}
    if m['bodyChanges']:
        sel=change&protected; cy,cx=np.where(sel);worst=np.argsort(-d[sel])[:12]
        m.update(figure=f,camera=s['host'],edgeExamples=[[int(cx[i]),int(cy[i]),round(float(u[cy[i],cx[i]]),1),round(float(v[cy[i],cx[i]]),1),int(alpha[cy[i],cx[i]]),int(d[cy[i],cx[i]])] for i in worst])
    return m


def compare(base,sample,s):
    # Real screenshot differences outside the cultivator, shadow, HUD and
    # cave's outer margin cannot be caused by breathing or numeric labels.
    yy,xx=np.indices(base.shape[:2]);f=s['figure'];h=s['host'];
    boxes=[s['gpu']] if s['mode']=='three' else [n['box'] for n in s['nodes']]
    if s['mode']=='dom':boxes=[s['host']]  # DOM wings extend outside the figure-sized cosmetic wrapper.
    roi=np.zeros(xx.shape,dtype=bool)
    for x,y,w,hh in boxes:roi|=(xx>=x)&(xx<x+w)&(yy>=y)&(yy<y+hh)
    for x,y,w,hh in [f,s['shadow'],s['panel']]:roi&=~((xx>=x-4)&(xx<x+w+4)&(yy>=y-4)&(yy<y+hh+4))
    roi&=(yy>=h[1]+8)&(yy<h[1]+h[3]-8)
    diff=np.max(np.abs(sample-base),axis=2);changed=roi&(diff>=12);ys,xs=np.where(changed)
    return {'changed':int(changed.sum()),'roi':int(roi.sum()),'meanDelta':float(diff[roi].mean()) if roi.any() else 0,'extent':[int(xs.max()-xs.min()+1),int(ys.max()-ys.min()+1)] if len(xs) else [0,0]}


def showcase(pg,label,kind,seq,expected,startqi,base,out):
    click_button(pg,'Breakthrough');s=state(pg);assert s['seq']==seq and s['effect']==kind and s['qi']==startqi-expected,s
    # Advance only actual browser callbacks. Screenshots capture composited
    # frames at the selected times, rather than asking an authoring helper.
    duration=4500 if kind=='major' else 2400
    reduced=pg.evaluate("matchMedia('(prefers-reduced-motion: reduce)').matches")
    times=[180,500] if reduced else ([440,1680,2870,3830] if kind=='major' else [220,820,1410,2050]);prev=0;frames=[]
    for t in times:
        pg.clock.run_for(t-prev);prev=t;s=state(pg);assert s['seq']==seq and s['effect']==kind,s;bounded(s)
        frame=capture(pg,out/f'{label}-{kind}-{t}.png');m=compare(base,frame,s);ap=mask_audit(pg,s,out,f'{label}-{kind}-{t}-isolated.png');frames.append({'time':t,'pixels':m,'alpha':ap,'state':s});assert ap['hardBodyChanges']==0 and ap['edgeChanges']==0,(label,kind,t,ap)
    assert max(v['pixels']['changed'] for v in frames)>=max(8,int(s['figure'][2]*s['figure'][3]*.002)),('no scene-scale visible aura',label,kind,frames)
    # A native real breakout is paid exactly once. The authoritative new
    # ratio remains valid and no transient decoration steals the hitbox.
    pg.clock.run_for(((1150 if kind=='major' else 850) if reduced else duration)+170-prev);end=state(pg);assert end['effect']=='idle' and end['mode']=='none' and end['buffer']==0 and end['core']=='idle' and end['tier']==1 and end['seq']==seq,end
    return frames,end


def run(browser,label,w,h,gpu,dom,reduced,files,out):
    ctx=browser.new_context(viewport={'width':w,'height':h},device_scale_factor=2 if w<h else 1,is_mobile=w<h,has_touch=w<h,reduced_motion='reduce' if reduced else 'no-preference');pg=ctx.new_page();errors=[];pg.on('pageerror',lambda e:errors.append(str(e)))
    pg.add_init_script('('+PROBE+')('+str(dom).lower()+')')
    def route(r):
        n=unquote(urlparse(r.request.url).path.removeprefix('/ArkZone/')).lstrip('/') or 'index.html';data=files.get(n)
        r.fulfill(status=200 if data is not None else 404,body=data or b'',content_type='text/javascript' if n.endswith('.js') else mimetypes.guess_type(n)[0] or 'application/octet-stream')
    pg.route(URL+'**',route);pg.clock.install()
    try:
        pg.goto(URL+'?scenePhase=.5'+('&gpuQA=1' if gpu else '&sceneRenderer=paint&qiRenderer=canvas2d'));pg.wait_for_function("document.querySelector('#asset-loader').hidden&&document.querySelector('#landscape').dataset.sceneAssets==='ready'",timeout=45000)
        enter(pg);pg.wait_for_function("r=>document.querySelector('#interior-landscape').dataset.renderer===r",arg='three' if gpu else 'paint',timeout=30000)
        pg.wait_for_function("m=>document.querySelector('#interior-landscape').dataset.dantianRenderer===m",arg='three' if gpu else 'dom' if dom else 'canvas2d',timeout=25000);idle=state(pg);assert idle['realm']=='Mortal Realm' and idle['qi']==idle['tier']==0 and idle['core']=='idle',idle
        cold=mask_audit(pg,idle,out,f'{label}-mortal-idle.png');assert cold['core']>0 and cold['rear']==0 and cold['bodyChanges']==0,(label,cold)
        click_button(pg,'Cultivate');pg.evaluate('window.__fxQiClock=1000;window.dispatchEvent(new Event("pageshow"))');pg.wait_for_function("Number(document.querySelector('#session-qi').dataset.value)===10000&&document.querySelector('.qi-gauge').dataset.qiEffect==='idle'",timeout=20000)
        pg.clock.pause_at(datetime.fromtimestamp((pg.evaluate('Date.now()')+1000)/1000,tz=timezone.utc))
        before=state(pg);assert before['realm']=='Mortal Realm' and before['effect']=='idle' and before['ready'] and before['required']==60,before
        first=capture(pg,out/f'{label}-before.png');major,end=showcase(pg,label,'major',1,60,10000,first,out);assert end['realm']=='Qi Gathering Realm I' and end['qi']==9940 and end['rate']==50000,end
        second=capture(pg,out/f'{label}-after-major.png');minor,end=showcase(pg,label,'minor',2,65,9940,second,out);assert end['realm']=='Qi Gathering Realm II' and end['qi']==9875 and end['rate']==60000,end
        assert all(f['state']['mode']==('three' if gpu else 'dom' if dom else 'canvas2d') for f in major+minor),(label,major,minor)
        assert end['stats']['glRequests']==before['stats']['glRequests'],('new GPU context during breakthrough',before,end)
        if not reduced:
            assert max(v['pixels']['changed'] for v in major)>max(v['pixels']['changed'] for v in minor),('major must be stronger than minor',label,major,minor)
        if gpu:assert end['gpuPixels']==before['gpuPixels'],('GPU crop did not return to idle',before,end)
        # Real next paid event, duplicate-click guard, then a distinct paid
        # event replaces the still-running minor instead of stacking.
        click_button(pg,'Breakthrough');third=state(pg);assert third['seq']==3 and third['qi']==9875-90,third
        pg.locator('[data-action=breakthrough]').evaluate("e=>e.dispatchEvent(new MouseEvent('click',{bubbles:true,detail:2}))");assert state(pg)['seq']==3 and state(pg)['qi']==third['qi']
        pg.clock.run_for(120);click_button(pg,'Breakthrough');fourth=state(pg);assert fourth['seq']==4 and fourth['effect']=='minor' and fourth['qi']==third['qi']-third['required'],fourth
        pg.clock.run_for(120);rot=None;lost=None
        if not reduced:
            pg.set_viewport_size({'width':h,'height':w});pg.clock.run_for(150);rot=state(pg);assert rot['seq']==4 and rot['effect']=='minor',rot;bounded(rot)
            capture(pg,out/f'{label}-rotated.png')
        if gpu:
            pg.locator('.interior-webgl').evaluate("c=>{const gl=c.getContext('webgl2');gl.getExtension('WEBGL_lose_context').loseContext()}");pg.clock.run_for(300);lost=state(pg);assert lost['seq']==4 and lost['effect']=='minor' and lost['mode']=='canvas2d',lost;bounded(lost)
            capture(pg,out/f'{label}-context-loss.png')
        # Hidden document cancels the effect and all temporary buffers. No
        # re-entry, visibility restoration or old receipt can replay it.
        pg.evaluate("Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});document.dispatchEvent(new Event('visibilitychange'))");hidden=state(pg);assert hidden['effect']=='idle' and hidden['buffer']==0 and hidden['core']=='hidden',hidden
        pg.evaluate("delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))");pg.clock.run_for(250);assert state(pg)['effect']=='idle'
        # Active new paid effect is also cancelled by real navigation.
        click_button(pg,'Breakthrough');pg.clock.run_for(90);assert state(pg)['seq']==5 and state(pg)['effect']=='minor';click_button(pg,'Back to city');pg.clock.run_for(120);assert state(pg)['effect']=='idle' and state(pg)['buffer']==0
        pg.clock.resume();enter(pg);pg.wait_for_timeout(110);returned=state(pg);assert returned['effect']=='idle' and returned['seq']==5 and returned['buffer']==0 and returned['core']=='idle' and returned['currency']==0,returned
        assert not errors,errors
        result={'cold':cold,'idle':idle,'before':before,'major':major,'minor':minor,'after':end,'rotation':rot,'contextLoss':lost,'hidden':hidden,'returned':returned};print('PASS',label,'major',[(f['time'],f['pixels']['changed']) for f in major],'minor',[(f['time'],f['pixels']['changed']) for f in minor],'crop',before['gpuPixels'],'peak',max(f['state']['buffer'] for f in major+minor),'contexts',before['stats']['glRequests'],end['stats']['glRequests'],flush=True)
        # Readable contact sheet of actual composited frames; full originals
        # stay beside it in the explicitly selected private evidence folder.
        thumbs=[]
        for fx in major+minor:
            kind=fx['state']['effect'];im=Image.open(out/f"{label}-{kind}-{fx['time']}.png").convert('RGB');im.thumbnail((390,340));thumbs.append((im,f"{kind}  {fx['time']} ms"))
        tw,th=max(i.width for i,_ in thumbs),max(i.height for i,_ in thumbs)+25;sheet=Image.new('RGB',(tw*((len(thumbs)+1)//2),th*2),(22,25,25));draw=ImageDraw.Draw(sheet)
        for i,(im,title) in enumerate(thumbs):cols=(len(thumbs)+1)//2;x=tw*(i%cols);y=th*(i//cols);sheet.paste(im,(x+(tw-im.width)//2,y+22));draw.text((x+8,y+4),title,fill='white')
        sheet.save(out/f'{label}-filmstrip.png');return result
    finally:ctx.close()


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--out-dir',type=Path,required=True);p.add_argument('--case',nargs='*',default=['desktop','phone','compact-reduced']);p.add_argument('--browser',default=os.environ.get('CHROMIUM_EXECUTABLE'));args=p.parse_args();out=args.out_dir.resolve();out.mkdir(parents=True,exist_ok=True);files=built_files();results={}
    try:
        with sync_playwright() as pw:
            b=pw.chromium.launch(headless=True,executable_path=args.browser,args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
            try:
                for case in [('desktop',1366,768,True,False,False),('phone',390,844,False,False,False),('compact-reduced',844,390,False,True,True)]:
                    if case[0] in args.case:results[case[0]]=run(b,*case,files,out)
            finally:b.close()
    finally:(out/'breakthrough-scene.json').write_text(json.dumps(results,indent=2)+'\n',encoding='utf8')
