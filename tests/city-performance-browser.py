"""Actual city workload regression, not a physical-device FPS claim.

Counts real scene GL draws and texture sources, 2D atmospheric clears, DOM
mutations and active/hidden buffer dimensions on a simulated 2-GB/4-core phone.
Software SwiftShader is explicitly opted in only for the GPU QA case; the
separate production-context case verifies the hardware caveat/fallback policy.
"""
import argparse,json,mimetypes,os
from pathlib import Path
from urllib.parse import unquote,urlparse
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1];URL='http://arkzone.test/ArkZone/'
p=argparse.ArgumentParser(description=__doc__);p.add_argument('--dist',type=Path,required=True);p.add_argument('--out-dir',type=Path,required=True);p.add_argument('--browser',default=os.environ.get('CHROMIUM_EXECUTABLE'));p.add_argument('--case',nargs='*',default=['phone-gpu','paint','production']);args=p.parse_args();out=args.out_dir.resolve();out.mkdir(parents=True,exist_ok=True)
files={f.relative_to(args.dist).as_posix():f.read_bytes() for f in args.dist.rglob('*') if f.is_file()};assert 'index.html' in files
INIT="""(()=>{Object.defineProperty(navigator,'deviceMemory',{configurable:true,get:()=>2});Object.defineProperty(navigator,'hardwareConcurrency',{configurable:true,get:()=>4});
window.__cityPerf={draws:0,skyUploads:0,allUploads:0,skyClears:0,staticStyle:0,contexts:[]};window.__visHidden=false;
Object.defineProperty(document,'hidden',{configurable:true,get:()=>window.__visHidden});
const city=c=>c?.parentElement?.id==='landscape';const context=HTMLCanvasElement.prototype.getContext;
HTMLCanvasElement.prototype.getContext=function(t,o,...args){if(String(t).includes('webgl'))window.__cityPerf.contexts.push({type:t,caveat:o?.failIfMajorPerformanceCaveat});return context.call(this,t,o,...args)};
for(const proto of [globalThis.WebGLRenderingContext?.prototype,globalThis.WebGL2RenderingContext?.prototype]){if(!proto)continue;
 for(const n of ['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced']){const old=proto[n];if(typeof old==='function')proto[n]=function(...a){if(city(this.canvas))window.__cityPerf.draws++;return old.apply(this,a)}}
 for(const n of ['texImage2D','texSubImage2D']){const old=proto[n];if(typeof old==='function')proto[n]=function(...a){if(city(this.canvas)){window.__cityPerf.allUploads++;if(a.some(x=>x instanceof HTMLCanvasElement&&x.classList.contains('abode-sky')))window.__cityPerf.skyUploads++}return old.apply(this,a)}}}
const clear=CanvasRenderingContext2D.prototype.clearRect;CanvasRenderingContext2D.prototype.clearRect=function(...a){if(this.canvas.classList.contains('abode-sky'))window.__cityPerf.skyClears++;return clear.apply(this,a)};
window.__cityPerfWatch=()=>{const root=document.querySelector('#landscape');new MutationObserver(es=>{for(const e of es)if(e.target.matches('.abode-far,.abode-distant,.abode-panorama,.abode-cityNearWest,.abode-cityNearEast,.abode-deck,.abode-cave,.abode-plaque,.abode-fore'))window.__cityPerf.staticStyle++}).observe(root,{subtree:true,attributes:true,attributeFilter:['style']});};
})()"""
def snapshot(pg):
 return pg.evaluate("""()=>{const h=document.querySelector('#landscape'),b=h.getBoundingClientRect(),r=e=>{const a=e.getBoundingClientRect();return [a.x-b.x,a.y-b.y,a.width,a.height]},g=h.querySelector('.abode-webgl'),sky=h.querySelector('.abode-sky');return {counts:{...window.__cityPerf},renderer:h.dataset.renderer,quality:h.dataset.renderQuality,dpr:+h.dataset.renderDpr,idle:+h.dataset.renderIdleHz,interactive:+h.dataset.renderInteractiveHz,pan:+h.dataset.pan,phase:+h.dataset.phase,min:+h.dataset.panMin,max:+h.dataset.panMax,host:[b.width,b.height],buffer:g?[g.width,g.height]:null,sky:sky?[sky.width,sky.height]:null,skyRect:r(sky),world:r(h.querySelector('.abode-panorama')),cave:r(h.querySelector('.abode-cave')),plaque:r(h.querySelector('.abode-plaque')),view:document.querySelector('#ark-app').dataset.view}}""")
def delta(a,b):return {k:b['counts'][k]-a['counts'][k] for k in ['draws','skyUploads','allUploads','skyClears','staticStyle']}
def ready(pg,renderer):
 pg.wait_for_function("document.querySelector('#asset-loader').hidden&&document.querySelector('#landscape').dataset.sceneAssets==='ready'",timeout=40000)
 pg.wait_for_function("r=>document.querySelector('#landscape').dataset.renderer===r",arg=renderer,timeout=30000)
def pan(pg,key):
 old=snapshot(pg);goal=old['max'] if key=='ArrowRight' else old['min'];pg.locator('#landscape').focus()
 for _ in range(30):
  s=snapshot(pg)
  if abs(s['pan']-goal)<.15:break
  pg.keyboard.press(key);pg.wait_for_timeout(40)
 pg.wait_for_function("x=>Math.abs(+document.querySelector('#landscape').dataset.pan-x)<.15",arg=goal,timeout=8000);return snapshot(pg)
def recenter(pg):
 # A fresh city is already centered; do not queue a redundant input frame
 # immediately before an idle measurement on a slow QA software renderer.
 v=snapshot(pg)
 if abs(v['pan'])<.1:return v
 pg.locator('#landscape').focus();pg.keyboard.press('Home');pg.wait_for_function("Math.abs(+document.querySelector('#landscape').dataset.pan)<.1",timeout=8000);return snapshot(pg)
def enter(pg):
 pg.locator('#landscape').focus()
 for _ in range(30):
  v=snapshot(pg);x=v['plaque'][0]+v['plaque'][2]/2
  if 8<x<v['host'][0]-8:break
  pg.keyboard.press('ArrowRight' if x>v['host'][0]/2 else 'ArrowLeft');pg.wait_for_timeout(95)
 else:raise AssertionError('Abode unreachable')
 pg.keyboard.press('Enter');pg.wait_for_function("document.querySelector('#ark-app').dataset.view==='abode'&&document.querySelector('#interior-landscape').dataset.sceneAssets==='ready'",timeout=40000)
def close_sample(a,b):
 assert abs((b['world'][0]-a['world'][0])+(b['pan']-a['pan']))<.15,(a,b)
 assert abs(b['skyRect'][0]-b['world'][0])<.1 and abs(b['skyRect'][2]-b['world'][2])<.1,b
 # Camera position changes the screen, never the original local cave offset.
 assert abs((a['cave'][0]-a['world'][0])-(b['cave'][0]-b['world'][0]))<.1,(a,b)

def run(b,label,renderer):
 ctx=b.new_context(viewport={'width':390,'height':844},device_scale_factor=2,is_mobile=True,has_touch=True,reduced_motion='reduce');pg=ctx.new_page();errors=[];pg.on('pageerror',lambda e:errors.append(str(e)));pg.add_init_script(INIT)
 if label=='production':pg.add_init_script("const old=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(t,o,...a){if(String(t).includes('webgl')&&o?.failIfMajorPerformanceCaveat!==true)throw Error('production bypassed hardware caveat');if(String(t).includes('webgl')){window.__cityPerf.contexts.push({type:t,caveat:o.failIfMajorPerformanceCaveat});return null}return old.call(this,t,o,...a)}")
 def route(r):
  n=unquote(urlparse(r.request.url).path.removeprefix('/ArkZone/')).lstrip('/') or 'index.html';data=files.get(n);r.fulfill(status=200 if data is not None else 404,body=data or b'',content_type='text/javascript' if n.endswith('.js') else mimetypes.guess_type(n)[0] or 'application/octet-stream')
 pg.route(URL+'**',route);result={}
 try:
  suffix='&gpuQA=1' if renderer=='three' else '&sceneRenderer=paint' if label!='production' else ''
  for phase in ([.5,0] if label!='production' else [.5]):
   pg.goto(URL+'?scenePhase='+str(phase)+suffix);ready(pg,renderer);pg.evaluate('window.__cityPerfWatch()');a=recenter(pg);assert a['quality']=='low' and a['dpr']<=1 and a['idle']==10 and a['interactive']==30 and max(a['sky'])<=512,a
   if renderer=='three':assert a['buffer'][0]<=a['host'][0]+1 and a['buffer'][1]<=a['host'][1]+1,a
   if label=='production':assert a['counts']['contexts'] and all(k['caveat'] for k in a['counts']['contexts']),a
   # Fixed-phase reduced motion is fully still: no GPU draws, sky clears or
   # terrain style mutations during a genuine idle window.
   # Wait for the last input/startup compositor frame to finish before
   # measuring true idle; software GPU readback on CI can delay one frame.
   quiet=0;previous=snapshot(pg)
   for _ in range(12):
    pg.wait_for_timeout(200);current=snapshot(pg)
    quiet=quiet+1 if all(v==0 for v in delta(previous,current).values()) else 0;previous=current
    if quiet>=2:break
   assert quiet>=2,('scene never became idle',previous)
   start=previous;pg.wait_for_timeout(500);idle=snapshot(pg);d=delta(start,idle);assert all(v==0 for v in d.values()),('fixed reduced idle woke',d)
   left=pan(pg,'ArrowLeft');right=pan(pg,'ArrowRight');close_sample(a,left);close_sample(a,right);moves=delta(idle,right)
   assert moves['skyClears']==0 and moves['skyUploads']==0 and moves['staticStyle']==0,('world pan repainted or repositioned stationary scenery',phase,moves)
   result[str(phase)]={'idle':d,'pan':moves,'buffer':a['buffer'],'sky':a['sky'],'world':a['world']}
   pg.locator('#landscape').screenshot(path=str(out/(label+'-'+str(phase)+'-right.png')),scale='css')
  if renderer=='three':
   # The constrained device preserves artwork textures but parks the inactive
   # framebuffer while the cave owns the screen, then redraws at real size.
   enter(pg);parked=snapshot(pg);assert parked['buffer']==[1,1],parked
   before=snapshot(pg);pg.wait_for_timeout(500);after=snapshot(pg);assert delta(before,after)['draws']==0,('hidden city kept submitting',before,after)
   pg.get_by_role('button',name='Back to city').click();pg.wait_for_function("document.querySelector('#landscape .abode-webgl').width>1",timeout=12000);resumed=snapshot(pg);assert resumed['renderer']=='three' and resumed['buffer']==a['buffer'],resumed
   result['parked']=parked['buffer'];result['restored']=resumed['buffer'];result['hiddenDraws']=delta(before,after)['draws']
   pg.locator('.abode-webgl').evaluate("c=>c.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext()")
   ready(pg,'paint');fall=pan(pg,'ArrowLeft');close_sample(resumed,fall);result['contextLossFallback']=fall['renderer']
  assert not errors,errors
  print('PASS',label,json.dumps(result),flush=True);return result
 finally:ctx.close()
results={}
try:
 with sync_playwright() as pw:
  b=pw.chromium.launch(headless=True,executable_path=args.browser,args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
  try:
   for label,renderer in [('phone-gpu','three'),('paint','paint'),('production','paint')]:
    if label in args.case:results[label]=run(b,label,renderer)
  finally:b.close()
finally:(out/'city-performance.json').write_text(json.dumps(results,indent=2)+'\n',encoding='utf8')
