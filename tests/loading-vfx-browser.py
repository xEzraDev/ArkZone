"""Acceptance for the packaged game's true decode gate, retry, earned Qi paint and alpha.
Run after packaging with --dist docs. Browser input and the production renderer are used;
one required image is intentionally held or failed by an isolated local fixture."""
import argparse, base64, functools, hashlib, io, json, os, threading
from collections import Counter
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
from PIL import Image, ImageChops, ImageStat
from playwright.sync_api import sync_playwright
from rail_alpha import assert_rail_geometry, rail_alpha_map, visible_alpha

p=argparse.ArgumentParser(description=__doc__)
p.add_argument('--dist',type=Path,required=True);p.add_argument('--out-dir',type=Path,required=True)
p.add_argument('--browser',default=os.environ.get('CHROMIUM_EXECUTABLE'));args=p.parse_args()
out=args.out_dir;out.mkdir(parents=True,exist_ok=True)
target='art/interior/qi-cavity-thin.webp'
manifest=['art/abode/'+s for s in ('city.jpg','cave-match.webp','plaque-jade.webp')]+['art/hud/bottom-rail.webp','art/hud/circle.webp','art/hud/circle-empty.webp','art/hud/spirit-stones.webp']+['art/interior/'+s for s in ('cave-portrait.jpg','cave.webp','meditator.webp','back.webp','qi-frame-thin.webp','qi-cavity-thin.webp','cultivate-button-ink.webp','breakthrough-button-ink.webp')]
gate="[data-state=ready]#asset-loader[hidden]"
class Source(SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
 def do_GET(self):
  name=urlsplit(self.path).path.removeprefix('/ArkZone/')
  if not self.path.startswith('/ArkZone/'):self.send_error(404);return
  self.server.requests[name]+=1
  if self.server.fail_once and name==target:
   self.server.fail_once=False;self.send_error(503,'Intentional QA asset outage');return
  self.path='/'+name;return super().do_GET()

def boot_status(pg):
 return pg.evaluate("""()=>({state:document.querySelector('#asset-loader').dataset.state,hidden:document.querySelector('#asset-loader').hidden,busy:document.querySelector('#ark-app').getAttribute('aria-busy'),inert:document.querySelector('#ark-app').inert,sim:document.querySelector('#ark-app').dataset.activity||null,city:!!document.querySelector('.abode-panorama'),value:document.querySelector('#asset-load-progress').value,max:document.querySelector('#asset-load-progress').max,display:document.querySelector('#asset-load-count').textContent})""")
def ok(pg):
 pg.wait_for_selector(gate,state='attached',timeout=30000);st=boot_status(pg);assert not st['inert'] and st['busy']=='false' and st['city'] and st['sim']=='lobby' and st['value']==st['max']==len(manifest),st
 return st
def down(pg,state):
 s=boot_status(pg);assert s['state']==state and not s['hidden'] and s['inert'] and s['busy']=='true' and not s['city'] and s['sim'] is None and s['value']==s['max']-1,s
 return s
def enter(pg):
 world=pg.locator('#landscape');world.focus()
 for _ in range(30):
  geo = pg.locator('.abode-plaque').evaluate("e=>{let g=e.getBoundingClientRect();return [g.x+g.width/2,g.y+g.height/2,innerWidth]}")
  x,y,w=geo
  if w*.12<x<w*.88:break
  pg.keyboard.press('ArrowRight' if x>w*.5 else 'ArrowLeft');pg.wait_for_timeout(110)
 else:raise AssertionError(('plaque not reached',geo))
 pg.touchscreen.tap(x,y);pg.wait_for_function("document.querySelector('#ark-app').dataset.view==='abode' && document.querySelector('#interior-landscape').dataset.sceneAssets==='ready'")
def alpha_checks():
 result={}
 for name in ['art/hud/bottom-rail.webp','art/abode/cave-match.webp','art/abode/plaque-jade.webp','art/hud/circle.webp','art/hud/circle-empty.webp','art/hud/spirit-stones.webp','art/interior/back.webp','art/interior/qi-frame-thin.webp',target,'art/interior/cultivate-button-ink.webp','art/interior/breakthrough-button-ink.webp']:
  raw=(args.dist/name).read_bytes();im=Image.open(io.BytesIO(raw));assert 'A' in im.getbands(),name
  a=im.getchannel('A');w,h=a.size;hist=a.histogram();corners=[a.getpixel((x,y)) for x in [0,w-1] for y in [0,h-1]]
  assert max(corners)==0 and hist[0] and sum(hist[220:])>10,(name,corners,hist[0])
  d={'size':[w,h],'sha256':hashlib.sha256(raw).hexdigest(),'corners':corners,'alphaZeroPct':round(hist[0]*100/(w*h),2)}
  if name=='art/interior/qi-frame-thin.webp':
   roi=a.crop((round(w*.19),round(h*.39),round(w*.81),round(h*.60)))
   prop=roi.histogram()[0]/(roi.width*roi.height)
   assert prop>.75,('frame has a baked solid field',prop);d['centralOpeningZeroAlphaPct']=round(prop*100,2)
  result[name]=d
 return result
def dock_paint(pg,reduced):
 # Real CSS keyframes on the actual rendered rail. Seek the *production*
 # animations so exact extrema are sampled even on slow software renderers.
 dock=pg.locator('.bottom-rail')
 geometry=assert_rail_geometry(pg)
 pg.wait_for_function("document.querySelector('#landscape').dataset.renderer==='static'")
 def shot(name):
  data=dock.screenshot(animations='allow')
  (out/('rail-'+name+'.png')).write_bytes(data)
  return Image.open(io.BytesIO(data)).convert('RGB')
 def index():return dock.evaluate("e=>e.getAnimations({subtree:true}).filter(a=>a.animationName==='rail-flow-breath').map(a=>a.currentTime)")
 def count(diff,box):return sum(max(px)>2 for px in diff.crop(box).getdata())
 assert dock.evaluate("e=>getComputedStyle(e,'::before').borderImageSource.includes('/art/hud/bottom-rail.webp') && e.querySelectorAll('canvas,button,a').length===0")
 static=dock.get_attribute('data-vfx')=='static'
 assert reduced==static,(reduced,static)
 if reduced:
  assert not index() and dock.locator('.bottom-rail-flow').count()==2
  a=shot('static-a');pg.wait_for_timeout(170);b=shot('static-b')
  assert ImageChops.difference(a,b).getbbox() is None,'reduced motion still animates the rail'
  alpha=visible_alpha(pg,args.dist,out,'reduced-alpha')
  return {'staticEqualPixels':a.width*a.height,'noWebGL':True,'terrainAlpha':alpha}
 ticks=index();assert len(ticks)==2,ticks
 pg.wait_for_function('''ticks=>{const a=[...document.querySelector('.bottom-rail').getAnimations({subtree:true})].filter(x=>x.animationName==='rail-flow-breath').map(x=>x.currentTime);return a.length===2&&a.every((v,i)=>v>ticks[i])}''',arg=ticks,timeout=6000)
 later=index();assert len(later)==2 and all(b>a for a,b in zip(ticks,later)),(ticks,later)
 def seek(t):dock.evaluate("(e,t)=>{for(const a of e.getAnimations({subtree:true}).filter(x=>x.animationName==='rail-flow-breath')){a.pause();a.currentTime=t}return new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))}",t)
 # Preserve one actually rendered terrain frame behind the HUD to isolate
 # energy from intentional city atmospheric movement during the sample.
 # The separate reduced-motion scenario and every main layout independently
 # prove live underlying world geometry and alpha; no production code changed.
 x,y,w,h=geometry['rect'];clip={k:round(v) for k,v in zip(('x','y','width','height'),(x,y,w,h))}
 hide=pg.add_style_tag(content='.bottom-rail{visibility:hidden!important}')
 try:base=pg.screenshot(clip=clip)
 finally:hide.evaluate('e=>e.remove()')
 encoded='data:image/png;base64,'+base64.b64encode(base).decode('ascii')
 pg.evaluate("""([src,r])=>{let n=document.createElement('img');n.id='qa-motion-underlay';n.src=src;n.style.cssText='position:absolute;pointer-events:none;z-index:2;left:'+r.x+'px;top:'+r.y+'px;width:'+r.width+'px;height:'+r.height+'px';document.querySelector('#ark-app').append(n)}""",[encoded,clip])
 pg.locator('#qa-motion-underlay').evaluate('e=>e.decode()')
 try:seek(0);a=shot('flow-a');seek(2400);b=shot('flow-b')
 finally:pg.locator('#qa-motion-underlay').evaluate('e=>e.remove()')
 diff=ImageChops.difference(a,b);w,h=a.size
 d={'left':count(diff,(0,0,w//3,h)),'middle':count(diff,(w//3,0,w*2//3,h)),'right':count(diff,(w*2//3,0,w,h))}
 assert d['left']>10 and d['right']>10 and d['middle']==0,('rendered edge energy missing or bleeding across center',d)
 mask=rail_alpha_map(args.dist/'art/hud/bottom-rail.webp',geometry,diff.size)
 exposed=[max(rgb) for a,rgb in zip(mask.getdata(),diff.getdata()) if a<=2]
 spill=sum(v>3 for v in exposed)
 assert exposed and spill/len(exposed)<.02,('motion leaks into source-alpha openings',spill,len(exposed))
 d['alphaLeakSamples']=spill;d['alphaSamples']=len(exposed)
 dock.evaluate("e=>e.getAnimations({subtree:true}).forEach(a=>a.play())")
 pg.emulate_media(reduced_motion='reduce');pg.wait_for_selector('.bottom-rail[data-vfx=static]');assert not index()
 pg.emulate_media(reduced_motion='no-preference');pg.wait_for_selector('.bottom-rail[data-vfx=active]')
 return {'noWebGL':True,'changedPixels':d,'clockAdvanced':True,'liveMotionChange':True}

def frame_paint(pg):
 # At Qi=0 the separate dark material must appear INSIDE the cavity mask,
 # while the outer surroundings of the supplied raster remain transparent.
 el=pg.locator('.qi-gauge');assert pg.locator('#qi-progress').evaluate('e=>e.value')==0
 def image():return Image.open(io.BytesIO(el.screenshot())).convert('RGB')
 a=image();handle=pg.add_style_tag(content='.qi-empty-track {visibility:hidden !important}')
 try:b=image()
 finally:handle.evaluate('e=>e.remove()')
 d=ImageChops.difference(a,b);mask=Image.open(args.dist/target).convert('RGBA').getchannel('A').resize(a.size,Image.Resampling.BOX)
 points=[(x,y) for y in range(a.height) for x in range(a.width) if max(d.getpixel((x,y)))>4]
 outside=sum(mask.getpixel(p)<=2 for p in points)
 core=(round(a.width*.20),round(a.height*.40),round(a.width*.80),round(a.height*.60))
 altered=sum(max(rgb)>5 for rgb in d.crop(core).getdata())/(max(1,(core[2]-core[0])*(core[3]-core[1])))
 assert altered>.9 and outside<=max(2,round(len(points)*.01)),('empty track missing or leaks beyond cavity',altered,outside,len(points))
 brightness=sum(ImageStat.Stat(a.crop(core)).mean)/3
 assert brightness<100,('empty rail should be restrained dark ink',brightness)
 return {'insideChangedPct':round(100*altered,2),'outsideChangedPixels':outside,'emptyBrightness':round(brightness,2)}
def render_marks(pg):
 return pg.locator('.qi-gain-vfx').evaluate("""e=>{let a=e.getContext('2d').getImageData(0,0,e.width,e.height).data,count=0,hash=0;for(let i=3;i<a.length;i+=4)if(a[i]>2){count++;hash=(Math.imul(hash,31)+Math.imul(i,a[i]))>>>0}return {visible:getComputedStyle(e).visibility==='visible',pixels:count,digest:hash}}""")
def vfx(pg,reduce=False):
 pg.wait_for_timeout(70);enter(pg)
 meter=pg.locator('#qi-progress');canvas=pg.locator('.qi-gain-vfx')
 assert not render_marks(pg)['visible'] and canvas.get_attribute('aria-hidden')=='true'
 zero=frame_paint(pg) if reduce else None
 # Observe the native canvas/animation clock, not mocked game input or rAF.
 # Keep the historical samples in-page because an RPC can outlive a short pulse.
 pg.evaluate("""()=>{const e=document.querySelector('.qi-gain-vfx'),g=document.querySelector('#qi-progress');window.__fxHistory=[];window.__showBalances=[];let painting=true;window.__stopSampling=()=>painting=false;
 new MutationObserver(()=>{if(getComputedStyle(e).visibility==='visible')window.__showBalances.push(g.value)}).observe(e,{attributes:true,attributeFilter:['style']});
 const sample=t=>{if(!painting)return;if(getComputedStyle(e).visibility==='visible'){
 let d=e.getContext('2d').getImageData(0,0,e.width,e.height).data,n=0,h=0;
 for(let i=3;i<d.length;i+=4)if(d[i]>6){n++;h=(Math.imul(h,31)+Math.imul(i,d[i]))>>>0}
 if(n>2){const q={pixels:n,digest:h,Qi:g.value,stamp:t};window.__fxHistory.push(q);if(!window.__bestFx||window.__bestFx.pixels<n)window.__bestFx={...q,image:e.toDataURL('image/png')};}}
 requestAnimationFrame(sample)};requestAnimationFrame(sample)}""")
 pg.wait_for_timeout(1150)
 assert meter.evaluate('e=>e.value')==0 and not render_marks(pg)['visible'] and not pg.evaluate('window.__showBalances.length')
 pg.get_by_role('button',name='Cultivate',exact=True).tap()
 if reduce:
  pg.wait_for_function("document.querySelector('#qi-progress').value>=2",timeout=12000)
  assert not render_marks(pg)['visible'] and not render_marks(pg)['pixels'] and not pg.evaluate('window.__showBalances.length')
  return {'prefersReducedMotion':True,'QiAfterTick':meter.evaluate('e=>e.value'),'noParticles':True,'zeroFillOutput':zero}
 try:pg.wait_for_function("new Set(window.__fxHistory.map(d=>d.digest)).size>=3",timeout=30000)
 except Exception:
  print('Qi VFX sample diagnostic:',pg.evaluate("""()=>({balances:window.__showBalances,frames:window.__fxHistory,meter:document.querySelector('#qi-progress').value,view:document.querySelector('#ark-app').dataset.view,reduce:matchMedia('(prefers-reduced-motion: reduce)').matches,hidden:document.hidden,canvas:document.querySelector('.qi-gain-vfx').getBoundingClientRect().toJSON()})"""),flush=True)
  raise
 # Capture an entire visual cycle for the evidence image, not just the faint opening particles.
 pg.wait_for_timeout(1100)
 obs=pg.evaluate('window.__fxHistory.slice()');first,other=obs[0],next(q for q in reversed(obs) if q['digest']!=obs[0]['digest'])
 gains=pg.evaluate('window.__showBalances.slice()')
 assert gains and min(gains)>=1 and first['Qi']>=1 and first['pixels']>2 and other['pixels']>2,(gains,obs)
 # Freeze only for the still: copy the best *actually drawn* alpha frame into the
 # same screen location; keep the game itself and the snapshot scene untouched.
 pg.evaluate("""()=>{const c=document.querySelector('.qi-gain-vfx'),r=c.getBoundingClientRect(),i=document.createElement('img');i.id='qa-recorded-vfx';i.src=window.__bestFx.image;i.style.cssText='position:fixed;pointer-events:none;z-index:5;left:'+r.x+'px;top:'+r.y+'px;width:'+r.width+'px;height:'+r.height+'px';document.body.append(i)}""")
 waitimg=pg.locator('#qa-recorded-vfx');waitimg.evaluate('e=>e.decode()');hide=pg.add_style_tag(content='.qi-gain-vfx {visibility:hidden!important}')
 try:pg.screenshot(path=str(out/'qi-gain-phone.png'))
 finally:hide.evaluate('e=>e.remove()');waitimg.evaluate('e=>e.remove()')
 pg.get_by_role('button',name='Back to city').tap();assert not render_marks(pg)['visible'] and render_marks(pg)['pixels']==0
 pg.wait_for_timeout(1500)
 # Re-entry is not itself a receipt. Pause the clock read by the engine so the
 # no-catch-up condition and a live reduced-motion switch are deterministic.
 pg.evaluate("""()=>{let t=performance.now();Object.defineProperty(performance,'now',{configurable:true,value:()=>t});window.__advance=ms=>{t+=ms}}""")
 pg.wait_for_timeout(350);before=pg.evaluate('window.__showBalances.length')
 enter(pg);pg.wait_for_timeout(350);assert not render_marks(pg)['visible'] and pg.evaluate('window.__showBalances.length')==before
 pg.emulate_media(reduced_motion='reduce');start=meter.evaluate('e=>e.value');pg.evaluate('window.__advance(1500)')
 pg.wait_for_function('s=>document.querySelector("#qi-progress").value>s',arg=start)
 assert not render_marks(pg)['visible'];pg.evaluate('window.__stopSampling()')
 return {'prefersReducedMotion':False,'noBurstBeforeStart':True,'firstObservedReceiptQi':min(gains),'frameA':first,'frameB':other,'clearsOnBack':True,'noCityCatchupBurst':True,'liveReducedMotionSwitch':True}

server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Source,directory=str(args.dist)))
server.requests=Counter();server.fail_once=False
threading.Thread(target=server.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{server.server_port}/ArkZone/'
results={'assets':alpha_checks()}
try:
 with sync_playwright() as pw:
  b=pw.chromium.launch(headless=True,executable_path=args.browser,args=['--no-sandbox','--no-zygote','--in-process-gpu','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
  try:
   for mode in ['held','retry']:
    # Painted fallback gives deterministic captured cave pixels. The ordinary seven
    # journeys separately exercise both real Three WebGL and this fallback.
    ctx=b.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,device_scale_factor=1,reduced_motion='reduce' if mode=='retry' else 'no-preference')
    ctx.add_init_script("let old=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(k,...a){return k.includes('webgl')?null:old.call(this,k,...a)}")
    ctx.add_init_script("""window.__decoded=[];const decode=HTMLImageElement.prototype.decode;HTMLImageElement.prototype.decode=async function(){const r=await decode.call(this);const path=new URL(this.src,location.href).pathname; if(path.includes('/art/'))window.__decoded.push(path);"""
      + ("""if(path.endsWith('/art/interior/qi-cavity-thin.webp')){window.__releaseKnownDecodeReady=true; await new Promise(resolve=>{window.__releaseKnownDecode=resolve});}""" if mode=='held' else '')
      + """return r}""")
    pg=ctx.new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)))
    server.fail_once=mode=='retry';server.requests.clear()
    pg.goto(url+'?scenePhase=.5',wait_until='domcontentloaded')
    if mode=='held':
     pg.wait_for_function("!!window.__releaseKnownDecode && document.querySelector('#asset-load-progress').value===document.querySelector('#asset-load-progress').max-1")
     before=down(pg,'loading');pg.keyboard.press('Enter');pg.touchscreen.tap(150,320)
     assert down(pg,'loading')==before;pg.screenshot(path=str(out/'loading-phone.png'))
     pg.evaluate('window.__releaseKnownDecode()');after=ok(pg)
    else:
     pg.wait_for_selector('#asset-loader[data-state=error]');before=down(pg,'error')
     retry=pg.get_by_role('button',name='Retry loading');assert retry.is_visible() and retry.evaluate('e=>document.activeElement===e')
     assert 'retry' in pg.locator('#asset-load-note').inner_text().lower()
     decoded_before=pg.evaluate('window.__decoded.slice()');requests_before=dict(server.requests)
     assert not any(s.endswith(target) for s in decoded_before) and all(requests_before.get(n,0)==1 for n in manifest),requests_before
     pg.screenshot(path=str(out/'retry-phone.png'));retry.click();after=ok(pg)
     assert server.requests[target]==2
    decoded=pg.evaluate('window.__decoded.slice()')
    assert not [n for n in manifest if '/ArkZone/'+n not in decoded],decoded
    assert not any(s.endswith('panel.webp') for s in server.requests)
    results[mode]={'whileBlocked':before,'after':after,'decodedAtReady':len(set(decoded)),'maskRequests':server.requests[target]}
    assert pg.locator('.bottom-rail').get_attribute('data-vfx')=='static' and not pg.locator('.bottom-rail').evaluate('e=>e.getAnimations({subtree:true}).length')
    enter(pg);results[mode]['bottomRail']=dock_paint(pg,mode=='retry');pg.get_by_role('button',name='Back to city').tap()
    results[mode]['motion']=vfx(pg,mode=='retry');assert not errs,errs
    ctx.close();print('PASS',mode,results[mode],flush=True)
  finally:b.close()
finally:
 server.shutdown();(out/'loading-vfx.json').write_text(json.dumps(results,indent=2)+'\n')
