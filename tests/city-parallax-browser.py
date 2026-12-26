"""Actual fixed source rig: native painting registration, pan edges and Abode hitbox.

Run with Python Playwright and Pillow after `npm run build`; --dist may point
at a private candidate build or the exact packaged Pages release.
"""
import argparse, io, json, math, mimetypes, os
from pathlib import Path
from urllib.parse import unquote,urlparse
from PIL import Image,ImageChops,ImageStat
import numpy as np
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1];URL='http://arkzone.test/ArkZone/'
p=argparse.ArgumentParser(description=__doc__);p.add_argument('--dist',type=Path,default=ROOT/'dist');p.add_argument('--out-dir',type=Path,required=True);p.add_argument('--browser',default=os.environ.get('CHROMIUM_EXECUTABLE'));p.add_argument('--case',nargs='*',default=['desktop','phone','compact'])
args=p.parse_args();dist=args.dist.resolve();out=args.out_dir.resolve();out.mkdir(parents=True,exist_ok=True)
files={f.relative_to(dist).as_posix():f.read_bytes() for f in dist.rglob('*') if f.is_file()};assert 'index.html' in files
ART={'far':'city-sky.webp','distant':'city-distant.webp','panorama':'city-middle.webp','cityNearWest':'city-near-west.webp','cityNearEast':'city-near-east.webp','deck':'city-deck.webp','cave':'cave-match.webp','plaque':'plaque-jade.webp','fore':'fore-match.webp'}
LAYERS=list(ART);images={k:Image.open(io.BytesIO(files['art/abode/'+v])).convert('RGBA') for k,v in ART.items()}
source=Image.open(ROOT/'public/art/abode/city.jpg').convert('RGB')

def almost(a,b,t=.65):assert abs(a-b)<t,(a,b,t)

def state(pg):
 return pg.evaluate("""keys=>{const g=document.querySelector('#landscape'),box=n=>{const r=n.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}},ls={};
 for(const k of keys){const n=g.querySelector('.abode-'+k);ls[k]={...box(n),src:n.currentSrc?.split('/').pop(),natural:[n.naturalWidth,n.naturalHeight]};}
 const r=box(g),d=g.dataset;return {host:r,ls,pan:+d.pan,min:+d.panMin,max:+d.panMax,phase:+d.phase,renderer:d.renderer,rig:d.cityRig,
 view:document.querySelector('#ark-app').dataset.view,doc:[document.documentElement.scrollWidth,document.documentElement.scrollHeight],
 hud:[box(document.querySelector('.player-rail')),box(document.querySelector('.bottom-rail'))]}}""",LAYERS)

def geometry(v):
 h=v['host'];m=v['ls']['panorama'];nw=v['ls']['cityNearWest'];ne=v['ls']['cityNearEast'];d=v['ls']['deck'];c=v['ls']['cave'];s=v['ls']['plaque'];scale=m['w']/1536
 assert v['rig']=='layered' and v['view']=='city',v
 for k,b in v['ls'].items():
  assert b['src']==ART[k],(k,b);almost(b['w']/b['h'],b['natural'][0]/b['natural'][1],.01)
 for k in ['far','panorama']:
  b=v['ls'][k];assert b['x']<=h['x']+.6 and b['x']+b['w']>=h['x']+h['w']-.6 and b['y']<=h['y']+.6 and b['y']+b['h']>=h['y']+h['h']-.6,(k,b,h)
 assert nw['x']<=h['x']+.6 and ne['x']+ne['w']>=h['x']+h['w']-.6,(nw,ne,h)
 almost((ne['x']-nw['x'])/scale,810,.2);almost(nw['w']/scale,490,.2);almost(ne['w']/scale,726,.2)
 distant=v['ls']['distant'];almost((distant['x']-m['x'])/scale,345,.2);almost(distant['w']/scale,240,.2);almost(nw['x'],m['x']);almost(nw['y'],m['y']);almost(v['ls']['far']['x'],m['x']);almost(v['ls']['far']['y'],m['y'])
 almost((d['x']-m['x'])/scale,965,.2);almost((d['y']-m['y'])/scale,250,.2)
 almost((c['x']+c['w']/2-m['x'])/scale,1062,.2);almost((c['y']+c['h']*280/289-m['y'])/scale,302,.2)
 almost(s['x']+s['w']/2,c['x']+c['w']/2);almost(s['y']+s['h'],c['y']+c['h']*.045)
 return v

def center(q):return q['x']+q['w']/2,q['y']+q['h']/2

def image_check(pg,v,label):
 # Compare actual browser pixels to independent image-space composition at the
 # measured camera, not merely successful downloads or DOM geometry. At noon
 # the responsive sky has no grading; exclude celestial/header/plaque and the
 # low animated mist river from the comparison.
 actual=Image.open(io.BytesIO(pg.locator('#landscape').screenshot(timeout=30000))).convert('RGB');actual.save(out/(label+'.png'))
 w,h=actual.size;host=v['host'];comp=Image.new('RGBA',(w,h))
 for k in ('far','distant','panorama','cityNearWest','cityNearEast','deck','cave','plaque'):
  b=v['ls'][k];im=images[k];sx=im.width/b['w'];sy=im.height/b['h'];x=b['x']-host['x'];y=b['y']-host['y']
  layer=im.transform((w,h),Image.Transform.AFFINE,(sx,0,-x*sx,0,sy,-y*sy),resample=Image.Resampling.BILINEAR);comp.alpha_composite(layer)
 # Playwright rounds the element's fractional page rectangle to a screenshot
 # pixel. Affine reconstruction can have one transparent rounding column,
 # so assert the interior coverage and separately sample the actual edges.
 alpha=comp.getchannel('A').crop((2,2,w-2,h-2)).getextrema()
 assert alpha[0]>=250,('uncovered composited terrain',label,alpha,v['host'],v['ls']['far'],actual.size)
 # Visible side margins must not expose the clear/black framebuffer.
 strip=actual.crop((0,round(h*.25),w,round(h*.68)))
 for x in [0,1,w-2,w-1]:
  a=actual.crop((x,round(h*.25),x+1,round(h*.68)));black=sum(max(p)<12 for p in a.getdata());assert black<max(3,a.height*.05),(label,x,black)
 region=(round(w*.06),round(h*.25),round(w*.94),round(h*.68));error=sum(ImageStat.Stat(ImageChops.difference(actual.crop(region),comp.convert('RGB').crop(region))).mean)/3
 assert error<16,('actual painting differs from registered layer geometry',label,error)
 # Independent original flattened source pixels (not the layer renderer),
 # projected once using the one original panorama rect at this exact pan.
 b=v['ls']['panorama'];sx=source.width/b['w'];sy=source.height/b['h'];x=b['x']-host['x'];y=b['y']-host['y']
 original=source.transform((w,h),Image.Transform.AFFINE,(sx,0,-x*sx,0,sy,-y*sy),resample=Image.Resampling.BILINEAR)
 valid=np.zeros((h,w),bool);x0,y0,x1,y1=region;valid[y0:y1,x0:x1]=True
 # Exclude only separately added cave, native sign and their labels.
 for k in ('cave','plaque'):
  b=v['ls'][k];x0=max(0,int(b['x']-host['x'])-6);x1=min(w,int(b['x']+b['w']-host['x'])+8);y0=max(0,int(b['y']-host['y'])-6);y1=min(h,int(b['y']+b['h']-host['y'])+8)
  if x1>x0 and y1>y0:valid[y0:y1,x0:x1]=False
 deltas=np.abs(np.asarray(actual,dtype=np.int16)-np.asarray(original,dtype=np.int16))[valid]
 source_mae=float(deltas.mean());assert valid.sum()>w*h*.19 and source_mae<12,('actual camera pixels do not match source registration',label,source_mae,int(valid.sum()))
 return {'compositionMAE':round(error,2),'sourceMAE':round(source_mae,2),'registeredSamples':int(valid.sum())}

def waitpan(pg,goal):
 pg.wait_for_function("p=>Math.abs(Number(document.querySelector('#landscape').dataset.pan)-p)<.2",arg=goal,timeout=15000);return geometry(state(pg))

def goedge(pg,key):
 v=state(pg);goal=v['min' if key=='ArrowLeft' else 'max'];pg.locator('#landscape').focus()
 steps=math.ceil(abs(goal-v['pan'])/max(45,v['host']['w']*.19))+2
 for _ in range(steps):pg.keyboard.press(key)
 return waitpan(pg,goal)

def home(pg):pg.locator('#landscape').focus();pg.keyboard.press('Home');return waitpan(pg,0)

def run(browser,label,w,h,renderer):
 mobile=label!='desktop';ctx=browser.new_context(viewport={'width':w,'height':h},device_scale_factor=1,is_mobile=mobile,has_touch=mobile,reduced_motion='reduce');pg=ctx.new_page();errors=[]
 pg.on('pageerror',lambda e:errors.append(str(e)));pg.on('response',lambda r:errors.append(f'{r.status} {r.url}') if r.status>=400 else None)
 if renderer=='paint':pg.add_init_script("""const g=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(t,...a){return String(t).includes('webgl')?null:g.call(this,t,...a)};""")
 def route(r):
  if not r.request.url.startswith(URL):errors.append('unexpected request '+r.request.url);r.abort();return
  n=unquote(urlparse(r.request.url).path.removeprefix('/ArkZone/')).lstrip('/') or 'index.html';b=files.get(n);r.fulfill(status=200 if b is not None else 404,body=b or b'',content_type='text/javascript' if n.endswith('.js') else mimetypes.guess_type(n)[0] or 'application/octet-stream')
 pg.route('**/*',route)
 try:
  pg.goto(URL+'?scenePhase=0.5'+('&gpuQA=1' if renderer=='three' else '&sceneRenderer=paint'));pg.wait_for_function("document.querySelector('#asset-loader').hidden && document.querySelector('#landscape').dataset.sceneAssets==='ready'",timeout=35000)
  pg.wait_for_function("r=>document.querySelector('#landscape').dataset.renderer===r",arg=renderer,timeout=35000)
  a=home(pg);result={'centerMAE':image_check(pg,a,label+'-center')};assert a['doc']==[w,h];print('CENTER',label,result['centerMAE'],flush=True)
  # A real pointer swipe/drag must translate every registered original crop
  # together; no foreground scenery has an independent depth motion.
  delta=min(34,a['max']*.23);x=w*.6;y=a['host']['y']+a['host']['h']*.55
  if mobile:
   cdp=ctx.new_cdp_session(pg);cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':x,'y':y,'id':1}]})
   for i in range(1,7):cdp.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[{'x':x-delta*i/6,'y':y,'id':1}]})
   cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
  else:pg.mouse.move(x,y);pg.mouse.down();pg.mouse.move(x-delta,y,steps=8);pg.mouse.up()
  pg.wait_for_function("Number(document.querySelector('#landscape').dataset.pan)>8",timeout=10000);b=geometry(state(pg));d=b['pan']-a['pan']
  factors={k:round(-(b['ls'][k]['x']-a['ls'][k]['x'])/d,3) for k in ['far','distant','panorama','cityNearWest','cityNearEast','deck','cave','plaque','fore']}
  for k in factors:almost(factors[k],1,.02)
  result['factors']=factors;result['panMAE']=image_check(pg,b,label+'-pan');print('PAN',label,factors,flush=True)
  for edge,key in [('left','ArrowLeft'),('right','ArrowRight')]:
   v=goedge(pg,key);result[edge+'MAE']=image_check(pg,v,label+'-'+edge);assert v['hud']==a['hud'],('HUD moved with world',edge);print('EDGE',label,edge,result[edge+'MAE'],flush=True)
  # Navigate normally, keeping the original deck/plaque touch point aligned.
  home(pg)
  for _ in range(24):
   v=geometry(state(pg));x,y=center(v['ls']['plaque']);hh=v['host']
   if hh['x']+8<x<hh['x']+hh['w']-8:break
   pg.locator('#landscape').focus();pg.keyboard.press('ArrowRight' if x>hh['x']+hh['w']/2 else 'ArrowLeft');pg.wait_for_timeout(200)
  else:raise AssertionError('Abode inaccessible by panning')
  assert pg.evaluate("([x,y])=>document.querySelector('#landscape').contains(document.elementFromPoint(x,y))",[x,y])
  if mobile:pg.touchscreen.tap(x,y)
  else:pg.mouse.click(x,y)
  pg.wait_for_function("document.querySelector('#ark-app').dataset.view==='abode'&&document.querySelector('#interior-landscape').dataset.sceneAssets==='ready'",timeout=35000)
  assert pg.get_by_role('button',name='Cultivate',exact=True).is_visible()
  pg.get_by_role('button',name='Back to city').click();pg.wait_for_function("document.querySelector('#ark-app').dataset.view==='city'",timeout=15000)
  returned=waitpan(pg,v['pan']);result['returnedPan']=returned['pan'];result['plaqueMAE']=image_check(pg,returned,label+'-abode-platform')
  assert not errors,errors
  print('PASS',label,json.dumps(result),flush=True);return result
 finally:ctx.close()

results={}
try:
 with sync_playwright() as pw:
  browser=pw.chromium.launch(headless=True,executable_path=args.browser,args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
  try:
   for case in [('desktop',1366,768,'three'),('phone',390,844,'paint'),('compact',844,390,'paint')]:
    if case[0] in args.case:results[case[0]]=run(browser,*case)
  finally:browser.close()
finally:(out/'city-parallax.json').write_text(json.dumps(results,indent=2)+'\n',encoding='utf8')
