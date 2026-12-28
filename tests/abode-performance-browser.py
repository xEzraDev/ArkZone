"""Low-end Abode rendering/lifecycle regression against the real source bundle.

The low-end device hints and high device pixel ratio are emulated; headless
Chromium's explicit gpuQA fixture exercises the WebGL path, NOT a physical
low-end GPU benchmark. The live-effect QA variant also checks that paid animation reuses the tiny idle
Dantian context and returns to its resting crop. Production-default software caveat handling is tested
separately without the QA flag. Engine progression is untouched (only its real
clock is injected into an in-memory bundle, retaining live TEST income).
"""
import argparse,base64,io,json,math,mimetypes,os,subprocess
from pathlib import Path
from urllib.parse import unquote,urlparse
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1];URL='http://arkzone.test/ArkZone/'
PROBE="""(()=>{
  Object.defineProperty(navigator,'deviceMemory',{configurable:true,get:()=>2});
  Object.defineProperty(navigator,'hardwareConcurrency',{configurable:true,get:()=>2});
  window.__perfGameClock=0;window.__perf={raf:0,draws:{},clears:{},reads:{},contexts:[],uploads:[]};
  const perf=window.__perf,add=(obj,key)=>obj[key]=(obj[key]||0)+1;
  const raf=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>raf(t=>{perf.raf++;return fn(t)});
  const cls=c=>c.classList.contains('interior-webgl')?'interior':c.classList.contains('qi-fluid-vfx')?'fluid':c.classList.contains('qi-gain-vfx')?'particles':c.parentElement?.id==='landscape'?'city':'other';
  const context=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(k,opts,...rest){
    if(String(k).includes('webgl'))perf.contexts.push({kind:k,caveat:opts?.failIfMajorPerformanceCaveat===true,power:opts?.powerPreference??''});
    return context.call(this,k,opts,...rest);
  };
  for(const C of [globalThis.WebGLRenderingContext,globalThis.WebGL2RenderingContext])if(C){for(const m of ['drawArrays','drawElements']){const f=C.prototype[m];if(!f)continue;C.prototype[m]=function(...a){add(perf.draws,cls(this.canvas));return f.apply(this,a)}}
    const f=C.prototype.texImage2D;if(f)C.prototype.texImage2D=function(...a){if(cls(this.canvas)==='fluid')perf.uploads.push({internal:a[2],width:typeof a[3]==='number'?a[3]:null,height:typeof a[4]==='number'?a[4]:null,bytes:a[8]?.byteLength??null});return f.apply(this,a)};
  }
  const clear=CanvasRenderingContext2D.prototype.clearRect;CanvasRenderingContext2D.prototype.clearRect=function(...a){add(perf.clears,cls(this.canvas));return clear.apply(this,a)};
  const rect=Element.prototype.getBoundingClientRect;Element.prototype.getBoundingClientRect=function(){if(this.id==='interior-landscape'||this.classList.contains('qi-gauge'))add(perf.reads,this.id||'gauge');return rect.call(this)};
})()"""


def files_from_source():
    js="""import {build} from 'vite';const r=await build({base:'./',logLevel:'silent',build:{write:false}});const o={};for(const f of r.output)o[f.fileName]=Buffer.from(f.type==='chunk'?f.code:f.source).toString('base64');console.log(JSON.stringify(o));"""
    fs={k:base64.b64decode(v) for k,v in json.loads(subprocess.check_output(['node','--input-type=module','-e',js],cwd=ROOT)).items()}
    entry,=[k for k in fs if k.startswith('assets/index-') and k.endswith('.js')];needle=b'now:()=>performance.now()';assert fs[entry].count(needle)==1
    fs[entry]=fs[entry].replace(needle,b'now:()=>window.__perfGameClock')
    for p in (ROOT/'public').rglob('*'):
        if p.is_file():fs[p.relative_to(ROOT/'public').as_posix()]=p.read_bytes()
    return fs


def state(pg):
    return pg.evaluate("""()=>{const host=document.querySelector('#interior-landscape'),g=document.querySelector('.qi-gauge'),f=host.querySelector('.interior-meditator');
      const box=n=>n?{width:n.getBoundingClientRect().width,height:n.getBoundingClientRect().height,x:n.getBoundingClientRect().x,y:n.getBoundingClientRect().y,buffer:[n.width,n.height]}:null;
      return {view:document.querySelector('#ark-app').dataset.view,qi:Number(document.querySelector('#session-qi').dataset.value),test:document.querySelector('#ark-app').dataset.qiTestMode,
        host:box(host),character:box(f),figureAspect:f?f.naturalWidth/f.naturalHeight:null,renderer:host.dataset.renderer,tier:host.dataset.renderTier,dpr:host.dataset.renderDpr,interior:box(host.querySelector('.interior-webgl')),interiorPixels:Number(host.dataset.gpuBufferPixels||0),
        gauge:box(g),qiMode:g.dataset.qiRenderer,qiTier:g.dataset.qiQuality,qiDpr:g.dataset.qiDpr,fluid:box(g.querySelector('.qi-fluid-vfx')),particle:box(g.querySelector('.qi-gain-vfx')),maskBytes:Number(g.dataset.qiMaskBytes||0),target:Number(g.dataset.qiTarget),fill:Number(g.dataset.qiFill),effect:g.dataset.qiEffect};}""")


def enter(pg):
    pg.locator('#landscape').focus()
    for _ in range(30):
        x=pg.locator('.abode-plaque').evaluate('e=>{const b=e.getBoundingClientRect();return b.x+b.width/2}')
        if inner:=pg.evaluate('innerWidth'):
            if 8<x<inner-8:break
        pg.keyboard.press('ArrowRight' if x>inner/2 else 'ArrowLeft');pg.wait_for_timeout(120)
    else:raise AssertionError('Abode plaque not reachable by actual camera input')
    pg.keyboard.press('Enter')
    pg.wait_for_function("document.querySelector('#ark-app').dataset.view==='abode'&&document.querySelector('#interior-landscape').dataset.sceneAssets==='ready'",timeout=30000)


def counters(pg,ms=2100):
    # No test rAF/poll loop during measurement. Only a real setTimeout samples
    # application counters, and elapsed time is reported rather than assumed.
    return pg.evaluate("""ms=>new Promise(resolve=>{const a=JSON.parse(JSON.stringify(window.__perf)),t=performance.now();setTimeout(()=>{const b=window.__perf,d={};for(const k of ['draws','clears','reads']){d[k]={};for(const n of [...new Set([...Object.keys(a[k]),...Object.keys(b[k])])])d[k][n]=(b[k][n]||0)-(a[k][n]||0)}resolve({...d,raf:b.raf-a.raf,elapsed:performance.now()-t})},ms)})""",ms)


def run(browser,label,gpu,active_only,files,out):
    c=browser.new_context(viewport={'width':390,'height':844},device_scale_factor=3,is_mobile=True,has_touch=True,reduced_motion='no-preference');pg=c.new_page();errors=[];pg.on('pageerror',lambda e:errors.append(str(e)));pg.add_init_script(PROBE)
    def route(r):
        n=unquote(urlparse(r.request.url).path.removeprefix('/ArkZone/')).lstrip('/') or 'index.html';data=files.get(n);r.fulfill(status=200 if data is not None else 404,body=data or b'',content_type='text/javascript' if n.endswith('.js') else mimetypes.guess_type(n)[0] or 'application/octet-stream')
    pg.route(URL+'**',route)
    try:
        pg.goto(URL+'?'+('gpuQA=1' if gpu else '')+('&interiorActiveOnly=1' if active_only else ''));pg.wait_for_function("document.querySelector('#asset-loader').hidden&&document.querySelector('#landscape').dataset.sceneAssets==='ready'",timeout=45000)
        enter(pg);expected='three' if gpu else 'paint';pg.wait_for_function("r=>document.querySelector('#interior-landscape').dataset.renderer===r",arg=expected,timeout=30000)
        mode='webgl' if gpu else 'canvas2d';pg.wait_for_function("r=>document.querySelector('.qi-gauge').dataset.qiRenderer===r",arg=mode,timeout=20000)
        v=state(pg);assert v['tier']==v['qiTier']=='low' and float(v['dpr'])<=1.001 and float(v['qiDpr'])<=1.001,v
        assert abs(v['character']['width']/v['character']['height']-530/580)<.002,v
        assert v['test']=='true' and v['qi']==0,v
        if gpu:assert v['maskBytes']==1664*104,v
        if gpu:
            assert 0<v['interiorPixels']<v['host']['width']*v['host']['height']*.02,v
        else:assert not v['interior'],('resting production compositor must not allocate custom GL',v)
        init=pg.evaluate('window.__perf.contexts');assert init and all(x['power']=='low-power' and x['caveat']==(not gpu) for x in init),init
        idle=counters(pg)
        before_gain=pg.evaluate('JSON.parse(JSON.stringify(window.__perf))')
        pg.get_by_role('button',name='Cultivate',exact=True).click()
        pg.evaluate('window.__perfGameClock=1000;window.dispatchEvent(new Event("pageshow"))')
        pg.wait_for_function("Number(document.querySelector('#session-qi').dataset.value)===10000&&Number(document.querySelector('.qi-gauge').dataset.qiFill)===1",timeout=13000)
        pg.wait_for_function("document.querySelector('.qi-gauge').dataset.qiEffect==='idle'",timeout=10000)
        gained=pg.evaluate('window.__perf')
        layer='draws' if gpu else 'clears'
        assert gained[layer].get('fluid',0)>before_gain[layer].get('fluid',0),('real earned fill never rendered',before_gain,gained)
        assert gained['clears'].get('particles',0)>before_gain['clears'].get('particles',0),('real gain flecks never rendered',before_gain,gained)
        full=counters(pg);filled=state(pg);assert filled['qi']==10000 and filled['target']==filled['fill']==1,filled
        # Freeze only the settled low-tier material; the prior real gain
        # and fleck assertions ensure a static idle frame wasn't faked.
        raf_rate=full['raf']*1000/full['elapsed'];assert raf_rate<24,('low-end RAF budget regressed',raf_rate,full)
        assert full[layer].get('fluid',0)==0 and full['clears'].get('particles',0)==0,('settled material still repaints',full)
        # One tiny, independently visible Dantian is sampled at 12 Hz on low
        # quality. Do not count this as idle gameplay simulation or a Qi redraw.
        assert full['raf']*1000/full['elapsed'] < 24, full
        if gpu:assert 0<full['draws'].get('interior',0)<=math.ceil(full['elapsed']*.02),full
        else:assert full['draws'].get('interior',0)==0,full
        paid=None
        if active_only:
            before_requests=len(pg.evaluate('window.__perf.contexts'));before_draws=pg.evaluate('window.__perf.draws.interior||0')
            pg.get_by_role('button',name='Breakthrough',exact=True).click()
            pg.wait_for_function("document.querySelector('#interior-landscape').dataset.breakthroughRenderer==='three'",timeout=2500)
            active=state(pg);assert active['qi']==9940 and active['interiorPixels']>1 and active['renderer']=='three',active
            assert len(pg.evaluate('window.__perf.contexts'))==before_requests
            pg.wait_for_function("document.querySelector('#interior-landscape').dataset.breakthroughVfx==='idle'&&document.querySelector('#interior-landscape').dataset.renderer==='three'",timeout=9000)
            rest=state(pg);assert rest['qi']==9940 and 0<rest['interiorPixels']<=v['interiorPixels']+150,rest
            assert pg.evaluate('window.__perf.draws.interior||0')>before_draws,'paid scene never actually rendered'
            pg.wait_for_timeout(700)
            quiet=counters(pg);assert quiet['raf']*1000/quiet['elapsed']<24 and quiet['draws'].get('fluid',0)==0,quiet
            paid={'active':active,'rest':rest,'quiet':quiet,'retired':state(pg)}
        pg.get_by_role('button',name='Back to city').click();hidden=state(pg)
        assert hidden['view']=='city' and hidden['fluid']['buffer'][0]*hidden['fluid']['buffer'][1]<=1 and hidden['particle']['buffer'][0]*hidden['particle']['buffer'][1]<=1,hidden
        if gpu:assert hidden['interiorPixels']<=4,hidden
        pg.wait_for_timeout(4600);retired=state(pg)
        if gpu:assert retired['interior'] is None and retired['maskBytes']==0,('inactive GL resources not retired',retired)
        enter(pg);pg.wait_for_function("r=>document.querySelector('#interior-landscape').dataset.renderer===r",arg=expected,timeout=30000)
        pg.wait_for_function("r=>document.querySelector('.qi-gauge').dataset.qiRenderer===r",arg=mode,timeout=20000)
        back=state(pg);assert back['qi']==(9940 if active_only else 10000) and back['fill']==1 and back['effect']=='idle',back
        assert not errors,errors
        pg.screenshot(path=out/(label+'-returned.png'),timeout=90000,scale='css')
        result={'initial':v,'idle':idle,'full':full,'fullRafPerSecond':round(raf_rate,2),'hidden':hidden,'retired':retired,'returned':back,'contextRequests':init,'textureUploads':pg.evaluate('window.__perf.uploads'),'paidActiveOnly':paid}
        print('PASS',label,'idle',json.dumps(idle),'full',json.dumps(full),'RAF/s',round(raf_rate,2),'crop',v['interiorPixels'],'mask bytes',v['maskBytes'],flush=True)
        return result
    finally:c.close()


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--out-dir',type=Path,required=True);p.add_argument('--case',nargs='*',default=['low-paint','low-gpu','low-active-gpu']);p.add_argument('--browser',default=os.environ.get('CHROMIUM_EXECUTABLE'));args=p.parse_args();out=args.out_dir.resolve();out.mkdir(parents=True,exist_ok=True);files=files_from_source();results={}
    try:
        with sync_playwright() as pw:
            b=pw.chromium.launch(headless=True,executable_path=args.browser,args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
            try:
                for case in [('low-paint',False,False),('low-gpu',True,False),('low-active-gpu',True,True)]:
                    if case[0] in args.case:results[case[0]]=run(b,*case,files,out)
            finally:b.close()
    finally:(out/'abode-performance.json').write_text(json.dumps(results,indent=2)+'\n',encoding='utf8')
