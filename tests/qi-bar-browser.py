"""Qi gauge: actual release artwork, masked fill, genuine receipts and manual breakthroughs.
Run against a freshly packaged docs/ folder; state advances only through the real engine.
"""
import argparse,base64,functools,io,json,os,threading
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from pathlib import Path
from PIL import Image,ImageChops
from playwright.sync_api import sync_playwright
from rail_alpha import assert_rail_geometry
from qi_browser_fixture import normal_rate_route

p=argparse.ArgumentParser(description=__doc__)
p.add_argument('--dist',type=Path,required=True)
p.add_argument('--out-dir',type=Path,required=True)
p.add_argument('--browser',default=os.environ.get('CHROMIUM_EXECUTABLE'))
p.add_argument('--case',nargs='*',default=['gpu-phone','fallback-desktop','reduced-compact'])
args=p.parse_args()
out=args.out_dir;out.mkdir(parents=True,exist_ok=True)
frame=Image.open(args.dist/'art/interior/qi-frame-thin.webp').convert('RGBA')
mask=Image.open(args.dist/'art/interior/qi-cavity-thin.webp').convert('RGBA').getchannel('A')
assert frame.size==mask.size==(3328,208),('unaligned frame and mask',frame.size,mask.size)
a=frame.getchannel('A')
assert max(a.getpixel((x,y)) for x in [0,a.width-1] for y in [0,a.height-1])==0
assert mask.getbbox() and mask.getpixel((0,0))==0 and 0<sum(mask.histogram()[200:])<mask.width*mask.height*.5
solid=[fa for fa,ma in zip(a.getdata(),mask.getdata()) if ma>=250]
assert len(solid)>1000 and sum(v<=3 for v in solid)/len(solid)>.98,('cavity obstructed by painted matte',len(solid))

class Source(SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
 def do_GET(self):
  if not self.path.startswith('/ArkZone/'):self.send_error(404);return
  self.path=self.path[len('/ArkZone'):];return super().do_GET()

server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Source,directory=str(args.dist)))
threading.Thread(target=server.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{server.server_port}/ArkZone/?scenePhase=.5'

def state(pg):
 return pg.locator('.qi-gauge').evaluate("""g=>({renderer:g.dataset.qiRenderer,fill:Number(g.dataset.qiFill),target:Number(g.dataset.qiTarget),effect:g.dataset.qiEffect,progress:document.querySelector('#qi-progress').value,max:document.querySelector('#qi-progress').max})""")

def wait_ratio(pg,ratio,tol=.018):
 pg.wait_for_function("""([r,t])=>{const g=document.querySelector('.qi-gauge');return Math.abs(Number(g.dataset.qiTarget)-r)<.003 && Math.abs(Number(g.dataset.qiFill)-r)<t}""",arg=[ratio,tol],timeout=12000)
 return state(pg)

def enter(pg):
 pg.locator('#landscape').focus()
 for i in range(30):
  x,y,w=pg.locator('.abode-plaque').evaluate("e=>{let r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2,innerWidth]}")
  if w*.13<x<w*.87:break
  pg.keyboard.press('ArrowRight' if x>w/2 else 'ArrowLeft');pg.wait_for_timeout(150)
 else:raise AssertionError(('plaque inaccessible',x,y,w))
 pg.mouse.click(x,y)
 pg.wait_for_function("document.querySelector('#ark-app').dataset.view==='abode' && document.querySelector('#interior-landscape').dataset.sceneAssets==='ready'",timeout=30000)

def check_clearance(pg):
 g=assert_rail_geometry(pg)
 rows=pg.evaluate("""()=>Object.fromEntries(['.qi-gauge','#qi-progress-text','#qi-rate','.action-row'].map(s=>{let n=document.querySelector(s),r=n.getBoundingClientRect();return [s,[r.x,r.y,r.width,r.height]]}))""")
 for k,(x,y,w,h) in rows.items():
  if h:assert 0<=x and x+w<=g['viewport'][0]+.7 and y+h<=g['rect'][1]+.65,('HUD/controls hidden behind footer',k,rows,g)
 return rows

def progress(pg,value,maximum):
 pg.wait_for_function("""([n,m])=>{let p=document.querySelector('#qi-progress');return Math.abs(p.value-n)<.005&&p.max===m}""",arg=[value,maximum],timeout=5000)
 expect=min(1,value/maximum)
 pg.wait_for_function("(r)=>Math.abs(Number(document.querySelector('.qi-gauge').dataset.qiTarget)-r)<.003",arg=expect)

def isolated_paint(pg,name,ratio):
 # Isolate actual rendered fluid over a test-only constant underlay. Production
 # geometry, shader, mask, native canvas and width remain unchanged.
 g=pg.locator('.qi-gauge')
 css=pg.add_style_tag(content=".qi-gauge{background-color:rgb(11,17,23)!important}.qi-gauge::after,#qi-progress,#qi-progress-text,.qi-gain-vfx{visibility:hidden!important}")
 try:
  def snap():return Image.open(io.BytesIO(g.screenshot(animations='allow',timeout=20000))).convert('RGB')
  painted=snap()
  hidden=pg.add_style_tag(content='.qi-fluid-vfx{visibility:hidden!important}')
  try:bare=snap()
  finally:hidden.evaluate('e=>e.remove()')
 finally:css.evaluate('e=>e.remove()')
 painted.save(out/(name+'-fluid.png'))
 d=ImageChops.difference(painted,bare)
 m=mask.resize(d.size,Image.Resampling.BOX)
 bbox=m.point(lambda a:255 if a>=180 else 0).getbbox()
 points=[(x,y) for y in range(d.height) for x in range(d.width) if max(d.getpixel((x,y)))>6]
 exposed=sum(m.getpixel((x,y))<=2 for x,y in points)
 assert not exposed or exposed<=max(2,round(len(points)*.01)),('masked fluid spills outside frame cavity',name,exposed,len(points),bbox)
 if ratio==0:
  assert len(points)<=2,('empty Qi gauge paints false fluid',name,len(points))
  return {'pixels':len(points),'outside':exposed,'front':0}
 assert len(points)>6,('positive Qi gauge invisible',name,ratio)
 left,_,right,_=bbox
 leading=max(x for x,y in points)
 front=(leading-left+1)/max(1,right-left)
 assert abs(front-ratio)<.15,('fluid front does not track engine ratio',name,front,ratio,bbox)
 return {'pixels':len(points),'outside':exposed,'front':round(front,3)}

def sample_effects(pg):
 pg.evaluate("""()=>{window.__qaQiEffects=[];window.__qaSpring=[];window.__qaSampling=true;
 let last=0;function scan(t){if(!window.__qaSampling)return;let g=document.querySelector('.qi-gauge');if(g){let state=g.dataset.qiEffect||'idle';window.__qaSpring.push({time:t,fill:Number(g.dataset.qiFill),target:Number(g.dataset.qiTarget),effect:state});let c=g.querySelector('.qi-gain-vfx');
 if(c&&state!=='idle'&&t-last>48&&window.__qaQiEffects.length<120){last=t;let d=c.getContext('2d').getImageData(0,0,c.width,c.height).data,n=0;for(let i=3;i<d.length;i+=4)if(d[i]>5)n++;if(n>0)window.__qaQiEffects.push({state,qi:document.querySelector('#qi-progress').value,time:t,pixels:n,image:c.toDataURL('image/png')})}}
 requestAnimationFrame(scan)}requestAnimationFrame(scan)}""")

def particle_proof(pg,kind,required=True):
 effects=pg.evaluate("kind=>window.__qaQiEffects.filter(q=>q.state===kind)",kind)
 if not required:
  assert not effects,(kind,'unexpected effect');return {'frames':0}
 assert len(effects)>=1,('no actual masked effect pixels',kind,pg.evaluate('window.__qaQiEffects.map(x=>[x.state,x.pixels])'))
 records=[]
 for q in effects:
  im=Image.open(io.BytesIO(base64.b64decode(q['image'].split(',',1)[1]))).convert('RGBA')
  a=im.getchannel('A');m=mask.resize(a.size,Image.Resampling.BOX)
  values=list(zip(a.getdata(),m.getdata()));n=sum(v>5 for v,b in values);leak=sum(v>5 and b<=2 for v,b in values)
  assert leak<=max(2,round(n*.01)),('particle leaks outside cavity',kind,leak,n)
  records.append((n,leak))
 best=max(effects,key=lambda q:q['pixels']);(out/(kind+'-'+str(best['time']).replace('.','-')+'.png')).write_bytes(base64.b64decode(best['image'].split(',',1)[1]))
 return {'frames':len(effects),'maxPixels':max(n for n,l in records),'maxLeak':max(l for n,l in records)}

def play(browser,label,w,h,webgl,reduce):
 ctx=browser.new_context(viewport={'width':w,'height':h},device_scale_factor=1,has_touch=h>w,is_mobile=h>w,reduced_motion='reduce' if reduce else 'no-preference')
 ctx.add_init_script("""window.__qaStorage=[];for(const name of ['localStorage','sessionStorage','indexedDB','caches']){Object.defineProperty(window,name,{configurable:true,get(){window.__qaStorage.push(name);throw Error(name+' not allowed')}})};Object.defineProperty(document,'cookie',{configurable:true,get(){window.__qaStorage.push('cookie');return ''},set(v){window.__qaStorage.push('cookie')}})""")
 if not webgl:ctx.add_init_script("let old=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(t,...a){return String(t).includes('webgl')?null:old.call(this,t,...a)}")
 pg=ctx.new_page();pg.route('**/assets/index-*.js',normal_rate_route);errs=[];pg.on('pageerror',lambda e:errs.append(str(e)))
 result={}
 try:
  pg.goto(url+('&gpuQA=1' if webgl else ''),wait_until='networkidle')
  pg.wait_for_function("document.querySelector('#asset-loader').hidden",timeout=30000)
  enter(pg)
  pg.wait_for_function("!!document.querySelector('.qi-gauge').dataset.qiRenderer",timeout=30000)
  expected='webgl' if webgl else 'canvas2d'
  assert state(pg)['renderer']==expected,('wrong renderer',state(pg))
  # Drive the actual engine's injected clock via its unique packaged call
  # site, leaving native RAF and all shader/particle clocks in real time.
  # This avoids faking a gain's timestamp into the future.
  entry=next((args.dist/'assets').glob('index-*.js'))
  js=entry.read_text(encoding='utf8');needle='now:()=>performance.now()'
  assert js.count(needle)==1,('engine clock callsite changed; update fixture',entry)
  i=js.index(needle)+len('now:()=>');line=js.count('\n',0,i)+1;col=i-js.rfind('\n',0,i)
  pg.evaluate("""([file,line,col])=>{const real=performance.now.bind(performance);let t=real();window.__qaSimulationReads=0;
   Object.defineProperty(performance,'now',{configurable:true,value:function(){
    const a=String(new Error().stack).split('\\n')[2]||'',prefix=file+':'+line+':';
    const n=a.includes(prefix)?parseInt(a.slice(a.indexOf(prefix)+prefix.length),10):NaN;
    if(Math.abs(n-col)<28){window.__qaSimulationReads++;return t}return real()
   }});
   window.__qaAdvance=ms=>{t+=ms}
  }""",[entry.name,line,col])
  pg.wait_for_function("window.__qaSimulationReads>0",timeout=4000)
  def advance(ms):pg.evaluate('ms=>window.__qaAdvance(ms)',ms)
  sample_effects(pg)
  advance(5000);pg.wait_for_timeout(350)
  progress(pg,0,60);wait_ratio(pg,0);result['initial']=isolated_paint(pg,label+'-zero',0)
  assert not pg.get_by_role('button',name='Breakthrough').is_visible()
  pg.get_by_role('button',name='Cultivate',exact=True).click()
  # Click a hidden, ineligible breakthrough action only as a deliberate QA
  # negative fixture: even accidental event dispatch cannot buy progression.
  pg.locator('[data-action=breakthrough]').evaluate('e=>e.click()');progress(pg,0,60)
  assert state(pg)['effect']!='breakthrough'
  result['steps']=[]
  for cur,prior in [(15,0),(30,15),(59,30),(60,59)]:
   advance((cur-prior)*1000);progress(pg,cur,60);ratio=cur/60
   wait_ratio(pg,ratio);r=isolated_paint(pg,label+'-'+str(cur),ratio)
   result['steps'].append(r)
   if cur==30:
    pg.screenshot(path=out/(label+'-half.png'))
    pg.wait_for_timeout(220)
    result['halfSecondFrame']=isolated_paint(pg,label+'-30-b',.5)
    x=Image.open(out/(label+'-30-fluid.png')).convert('RGB');y=Image.open(out/(label+'-30-b-fluid.png')).convert('RGB')
    moving=ImageChops.difference(x,y).getbbox() is not None
    assert moving!=reduce,('fluid must animate at fixed real fill only when motion permitted',label,moving)
    assert abs(state(pg)['fill']-.5)<.025 and abs(state(pg)['target']-.5)<.003
    result['fluidTextureMovesAtFixedBalance']=moving
   if cur<60:assert not pg.get_by_role('button',name='Breakthrough').is_visible()
  assert pg.get_by_role('button',name='Breakthrough').is_visible()
  spring=pg.evaluate("window.__qaSpring.slice()")
  assert reduce or any(.02<q['fill']<.23 and abs(q['target']-.25)<.003 for q in spring),('normal motion did not tween actual ratio',spring[-20:])
  result['gainVfx']=particle_proof(pg,'gain',not reduce)
  assert not pg.evaluate("window.__qaQiEffects.some(q=>q.state==='breakthrough')"),'premature breakthrough surge'
  pg.screenshot(path=out/(label+'-full.png'))
  pg.get_by_role('button',name='Breakthrough').click();progress(pg,0,65)
  if not reduce:
   pg.wait_for_function("window.__qaQiEffects.some(q=>q.state==='breakthrough')",timeout=5000)
   pg.wait_for_timeout(250)
   pg.screenshot(path=out/(label+'-surge.png'))
   pg.wait_for_function("document.querySelector('.qi-gauge').dataset.qiEffect==='idle'",timeout=8000)
  result['breakthroughVfx']=particle_proof(pg,'breakthrough',not reduce)
  if not reduce:
   assert result['breakthroughVfx']['frames']>=3 and result['breakthroughVfx']['maxPixels']>20,('surge did not produce a visible animated burst',result['breakthroughVfx'])
  assert pg.locator('#record-realm').inner_text()=='Qi Gathering Realm I'
  wait_ratio(pg,0);pg.wait_for_timeout(1500)
  assert state(pg)['effect']=='idle'
  result['emptyAfterSpend']=isolated_paint(pg,label+'-spent',0)
  assert state(pg)['target']==0
  # Normal fill remains meaningful in fallback even after losing GL context.
  advance(6000);progress(pg,30,65);wait_ratio(pg,30/65)
  if webgl:
   pg.locator('.qi-fluid-vfx').evaluate("""e=>{const g=e.getContext('webgl2')||e.getContext('webgl');const ex=g&&g.getExtension('WEBGL_lose_context');if(!ex)throw Error('no context loss fixture');ex.loseContext()}""")
   pg.wait_for_function("document.querySelector('.qi-gauge').dataset.qiRenderer==='canvas2d'",timeout=8000)
   wait_ratio(pg,30/65);result['afterGLloss']=isolated_paint(pg,label+'-lost',30/65)
  # Deterministic visibility event fixture: the browser may not actually
  # foreground/background headless tabs. Trigger the same DOM visibility
  # contract while granting real passive Qi; visual receipts must be dropped,
  # not replayed on return.
  pg.wait_for_timeout(1500)
  before=pg.evaluate('window.__qaQiEffects.length')
  pg.evaluate('''()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));}''')
  advance(5000);pg.wait_for_timeout(450)
  assert state(pg)['progress']==55 and state(pg)['effect']=='idle',('hidden page continued to animate a receipt',state(pg))
  pg.evaluate('''()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'));}''')
  progress(pg,55,65);wait_ratio(pg,55/65)
  pg.wait_for_timeout(200)
  assert state(pg)['effect']=='idle' and pg.evaluate('window.__qaQiEffects.length')==before,'catch-up particles after visibility return'
  result['simulatedHiddenAndReturn']=True
  pg.get_by_role('button',name='Back to city').click();advance(1000);pg.wait_for_timeout(350)
  enter(pg);progress(pg,60,65);wait_ratio(pg,60/65)
  assert state(pg)['effect']=='idle','fabricated burst on return'
  assert not pg.evaluate('window.__qaStorage')
  result['layout']=check_clearance(pg)
  pg.screenshot(path=out/(label+'-final.png'))
  pg.evaluate('window.__qaSampling=false')
  pg.reload(wait_until='networkidle')
  pg.wait_for_function("document.querySelector('#asset-loader').hidden",timeout=30000)
  enter(pg);progress(pg,0,60)
  assert state(pg)['target']==0 and pg.get_by_role('button',name='Cultivate',exact=True).is_visible()
  assert not pg.evaluate('window.__qaStorage') and not errs,(errs,pg.evaluate('window.__qaStorage'))
  return result
 finally:ctx.close()

results={}
try:
 with sync_playwright() as pw:
  b=pw.chromium.launch(headless=True,executable_path=args.browser,args=['--no-sandbox','--no-zygote','--in-process-gpu','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
  try:
   for c in [('gpu-phone',390,844,True,False),('fallback-desktop',1366,768,False,False),('reduced-compact',568,320,False,True)]:
    if c[0] not in args.case:continue
    results[c[0]]=play(b,*c)
    print('PASS',c[0],json.dumps(results[c[0]]),flush=True)
  finally:b.close()
finally:
 server.shutdown();server.server_close()
 (out/'qi-bar-acceptance.json').write_text(json.dumps(results,indent=2)+'\n')

