"""Independent source-city production browser checks. DIST is a production build, not a dev server."""
import argparse,functools,hashlib,json,os,re,tempfile,threading
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from pathlib import Path
from playwright.sync_api import sync_playwright
p=argparse.ArgumentParser();p.add_argument('--dist',type=Path,default=Path(__file__).resolve().parents[1]/'dist');p.add_argument('--browser',default=os.environ.get('CHROMIUM_EXECUTABLE'),help='Chromium executable path (or set CHROMIUM_EXECUTABLE)');p.add_argument('--out-dir',type=Path,help='Screenshot and JSON evidence directory; defaults to a new temporary directory');p.add_argument('--case',nargs='*',default=['phone','desktop','night','fallback','small','notch','cycle','loss']);args=p.parse_args()
if not (args.dist/'index.html').is_file():raise SystemExit('Build the game with npm run build first.')
BASE=args.out_dir or Path(tempfile.mkdtemp(prefix='arkzone-abode-qa-'));BASE.mkdir(parents=True,exist_ok=True);print('Evidence:',BASE,flush=True)
class Quiet(SimpleHTTPRequestHandler):
 def log_message(self,*args): pass
s=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=str(args.dist)));threading.Thread(target=s.serve_forever,daemon=True).start();url=f'http://127.0.0.1:{s.server_port}/';log=[]
CITY_SHA='dc2eef8004eac1a9999ae55221ca796639d47bfc19a548caa88db9758c946ad9'
def check(condition,*data):
 if not condition:raise AssertionError(data)
def touch(pg,cdp,x1,x2,y):
 # Genuine browser touchscreen input: pointer events and hit testing travel through Chromium.
 cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':x1,'y':y,'id':1}]})
 for t in range(1,9):
  cdp.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[{'x':x1+(x2-x1)*t/8,'y':y,'id':1}]})
  pg.wait_for_timeout(10)
 cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
 pg.wait_for_timeout(350)
def snap(pg):
 return pg.locator('#landscape').evaluate("""e=>{let r=a=>{if(!a)return null;let b=a.getBoundingClientRect();return {x:b.x,y:b.y,w:b.width,h:b.height}},ls={};for(let n of ['far','panorama','cave','plaque','fore'])ls[n]=r(e.querySelector('.abode-'+n)||e.querySelector('[data-layer="'+n+'"]'));return {scene:r(e),d:{...e.dataset},ls,where:location.href,x:scrollX,y:scrollY,doc:[document.documentElement.scrollWidth,document.documentElement.scrollHeight],viewport:[innerWidth,innerHeight],history:history.length}}""")
def capture(pg,name):
 pg.screenshot(path=str(BASE/(name+'.png')),timeout=20000)
def samples(before,after):
 a,b=before['ls'],after['ls'];d=abs(float(after['d']['pan'])-float(before['d']['pan']))
 check(d>20,'not a real pan',before,after)
 vals={}
 if any(not a[k] or not b[k] for k in ['far','panorama','cave','plaque','fore']):raise AssertionError(('geometry mirrors absent',a,b))
 for k in a:
  if a[k] and b[k]:vals[k]=(b[k]['x']-a[k]['x'])/d
 for k in ['cave','plaque']:
  check(k in vals and abs(abs(vals[k])-1)<.025,'cave/plaque displacement not unit factor',k,d,vals)
 check(abs(vals['cave']-vals['plaque'])<.007,'plaque drift',vals)
 check(abs(a['plaque']['y']-b['plaque']['y'])<1,'vertical plaque drift',a,b)
 if all(k in vals for k in ('far','panorama','fore')):
  check(.1<abs(vals['far'])<.45 and .99<abs(vals['panorama'])<1.01 and 1.1<abs(vals['fore'])<1.51,'layer depth factors wrong',vals)
 return vals
def media(pg):
 return pg.evaluate("""()=>Array.from(performance.getEntriesByType('resource')).map(s=>new URL(s.name).pathname)""")
def layout(pg):
 return pg.evaluate("""()=>{let b=e=>{let r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height]};let hit=e=>{let [x,y,w,h]=b(e);let child=document.elementFromPoint(x+w/2,y+h/2);return child===e||e.contains(child)};return {rail:b(document.querySelector('.player-rail')),dock:b(document.querySelector('.command-dock')),hud:[...document.querySelectorAll('.player-id,.resources,[data-tab],#panel-toggle')].map(e=>[e.getAttribute('data-tab')||e.className,b(e),hit(e)]),svg:document.querySelectorAll('nav svg,header.player-rail svg').length,buttons:[...document.querySelectorAll('[data-tab] .nav-art')].map(e=>{let st=getComputedStyle(e);return [st.backgroundImage,st.backgroundPosition,st.backgroundSize,st.width,st.height]})}}""")
def case(browser,label,w,h,webgl,phase,mobile,notch=None):
 c=browser.new_context(viewport={'width':w,'height':h},device_scale_factor=1,is_mobile=mobile,has_touch=mobile,reduced_motion=('no-preference' if label=='cycle' else 'reduce'))
 if not webgl:c.add_init_script("let g=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(t,...a){return String(t).includes('webgl')?null:g.call(this,t,...a)}")
 if notch:
  def css(route):
   res=route.fetch();ss=res.text()
   for k,v in notch.items():ss=re.sub(r'env\(safe-area-inset-'+k+r'(?:,\s*[^)]*)?\)',str(v)+'px',ss)
   route.fulfill(response=res,body=ss)
  c.route('**/*.css',css)
 pg=c.new_page();errs=[];req=[];fail=[];seen=[];city_responses=[]
 pg.on('pageerror',lambda err:errs.append(str(err)))
 pg.on('response',lambda r:req.append((r.url,r.status)) if r.status>=400 else None)
 pg.on('response',lambda r:seen.append(r.url.partition('?')[0]))
 pg.on('response',lambda r:city_responses.append(r) if r.url.split('?')[0].endswith('/art/abode/city.jpg') else None)
 pg.on('requestfailed',lambda r:fail.append([r.url,r.failure]))
 try:
  if label=='cycle':pg.clock.install(time=1730000000000)
  pg.goto(url+('?sceneCycle=180' if label=='cycle' else '?scenePhase='+str(phase)),wait_until='networkidle')
  pg.wait_for_function("document.querySelector('#landscape').dataset.renderer==='"+("three" if webgl else "paint")+"' && document.querySelector('.abode-plaque')?.getBoundingClientRect().width>1",timeout=25000)
  pg.wait_for_timeout(250)
  before=snap(pg);met=layout(pg)
  check(before['d']['renderer']==('three' if webgl else 'paint'),'bad renderer',before['d'])
  check(before['doc']==[w,h],'viewport overflow',before)
  check(met['svg']==0,'SVG controls',met)
  check(len(met['buttons'])==4 and all(any('.webp' in str(v) for v in it) for it in met['buttons']),'nav artwork absent',met)
  check(len(set(r[1] for r in met['buttons']))==4,'same atlas position',met)
  for role,(x,y,ww,hh),hit in met['hud']:
   check(x>=-.6 and x+ww<=w+.6 and y>=-.6 and y+hh<=h+.6,'HUD out of viewport',role,[x,y,ww,hh],w,h)
   if role in ('retreat','hunt','workshop','satchel','panel-toggle'):
    check(ww>=43.9 and hh>=43.9 and hit,'target too small or occluded',role,ww,hh,hit)
   if notch:
    check(y>=notch['top']-.6 and y+hh<=h-notch['bottom']+.6,'unsafe HUD',role,[x,y,ww,hh],notch)
  g=before['scene'];cdp=c.new_cdp_session(pg);info={'id':label,'viewport':[w,h],'renderer':before['d']['renderer'],'default':before,'layout':met,'assets':sorted(set(media(pg)+seen)),'states':{}}
  for suffix in ('far-match.webp','city.jpg','cave-match.webp','fore-match.webp','plaque.webp','icons.webp','bar.webp'):check(any(i.endswith(suffix) for i in info['assets']),'missing art',suffix,info['assets'])
  check(city_responses and all(r.ok and hashlib.sha256(r.body()).hexdigest()==CITY_SHA for r in city_responses),'city response bytes must equal the owner-selected original')
  check(not any(i.endswith('/panorama.webp') or i.endswith('/cave.webp') for i in info['assets']),'old generated city/cave still requested')
  decoded_city=pg.locator('.abode-panorama').evaluate("e=>[e.currentSrc||e.src,e.naturalWidth,e.naturalHeight]")
  check(decoded_city[0].endswith('/art/abode/city.jpg') and decoded_city[1:]==[1536,658] and before['d'].get('citySource')=='city.jpg','wrong actual city texture',decoded_city)
  info['source_city_sha256']=CITY_SHA
  for name in ['cave','plaque']:
   check(before['ls'][name]['w']>4,'missing auxiliary world attachment',name)
  registered=before['ls']['panorama'];cv=before['ls']['cave']
  foot=[(cv['x']+.5*cv['w']-registered['x'])*1536/registered['w'],(cv['y']+(280/289)*cv['h']-registered['y'])*658/registered['h']]
  check(abs(foot[0]-1062)<.25 and abs(foot[1]-302)<.25,'wrong source platform',foot)
  info['source_platform_foot']=foot
  pre='after-'+str(w)+'x'+str(h)
  if label in ('phone','desktop'):capture(pg,pre)
  else:capture(pg,label+'-'+str(w)+'x'+str(h))
  if label in ('phone','desktop','fallback'):
   y=g['y']+g['h']*.31; x1=w*.72;x2=w*.3
   if mobile:touch(pg,cdp,x1,x2,y)
   else:
    pg.mouse.move(x1,y);pg.mouse.down();pg.mouse.move(x2,y,steps=12);pg.mouse.up();pg.wait_for_timeout(600)
   after=snap(pg);vals=samples(before,after);info['states']['one_drag']={'geom':after,'depth_displacement_per_px':vals}
   check(before['x']==after['x']==0 and before['y']==after['y']==0 and before['history']==after['history'] and before['where']==after['where'],'scroll/history changed',before,after)
   if label=='phone':
    capture(pg,'pan-one-drag')
    touch(pg,cdp,x2,x1,y);opposite=snap(pg);back=samples(after,opposite);check(abs(float(opposite['d']['pan'])-float(before['d']['pan']))<2,'real opposite swipe did not undo first swipe',opposite['d'],before['d']);info['states']['reverse_drag']={'geom':opposite,'depth_displacement_per_px':back}
    touch(pg,cdp,6,w*.42,y);edgeprobe=snap(pg);check(edgeprobe['history']==before['history'] and edgeprobe['where']==before['where'] and edgeprobe['doc']==[w,h] and edgeprobe['x']==edgeprobe['y']==0,'edge swipe navigated or scrolled',edgeprobe);info['states']['edge_touch']=edgeprobe
    pg.locator('#landscape').focus();pg.keyboard.press('Home');pg.wait_for_timeout(350);touch(pg,cdp,x1,x2,y)

   # Register independent local mount coordinates, then resize with nonzero camera.
   for v in [before,after]:
    cave=v['ls']['cave'];pl=v['ls']['plaque'];v['local']=[(pl['x']+pl['w']/2-cave['x'])/cave['w'], (pl['y']+pl['h']-cave['y'])/cave['h']]
   check(max(abs(a-b) for a,b in zip(before['local'],after['local']))<.002,'mount slides',before,after)
   if label=='phone':
    for ww,hh in [(430,932),(844,390),(390,844)]:
     pg.set_viewport_size({'width':ww,'height':hh});pg.wait_for_timeout(320);ss=snap(pg);a=ss['ls']['cave'];b=ss['ls']['plaque'];anchor=[(b['x']+b['w']/2-a['x'])/a['w'],(b['y']+b['h']-a['y'])/a['h']];info['states']['resize-'+str(ww)]={'anchor':anchor,'size':[ww,hh]}
     check(max(abs(i-j) for i,j in zip(anchor,before['local']))<.003,'mount not invariant under resize',anchor,before['local'])
   if label in ('phone','desktop'):
    # User-driven keyboard control traverses each pan edge; an extra input must leave the camera clamped.
    # Real touch previously verified; keyboard sweep makes wide-world edge QA faster.
    pan=pg.locator('#landscape');pan.focus()
    for direction in ['ArrowRight','ArrowLeft']:
     if label=='phone':
      for _ in range(16):
       probe=snap(pg)['d'];bound=float(probe['panMax' if direction=='ArrowRight' else 'panMin'])
       if abs(float(probe['pan'])-bound)<.75:break
       aa,bb=(w*.82,w*.18) if direction=='ArrowRight' else (w*.18,w*.82)
       touch(pg,cdp,aa,bb,y)
     else:
      for _ in range(45):pg.keyboard.press(direction)
     pg.wait_for_timeout(850);edge=snap(pg);d=edge['d'];lo=float(d['panMin']);hi=float(d['panMax']);pp=float(d['pan']);check(min(abs(pp-lo),abs(pp-hi))<1.5,'no clamp reached',d)
     for _ in range(3):pg.keyboard.press(direction)
     pg.wait_for_timeout(450);same=snap(pg);check(abs(pp-float(same['d']['pan']))<1,'unclamped',d,same['d'])
     for k in ['far','panorama']:
      layer=edge['ls'].get(k)
      if layer:
       rect=edge['scene'];check(layer['x']<=rect['x']+.5 and layer['x']+layer['w']>=rect['x']+rect['w']-.5,'edge seam geometry',direction,k,layer,rect)
     info['states'][direction]=edge
     if label=='phone':capture(pg,'edge-'+direction)
    edgegeom=[q['d']['pan'] for k,q in info['states'].items() if k.startswith('Arrow')];check(len(set(edgegeom))==2,'edges identical',edgegeom)
  if label=='loss':
   host='#landscape'
   pg.evaluate("""()=>{let c=document.querySelector('#landscape>canvas'),g=c.getContext('webgl2')||c.getContext('webgl');let ex=g.getExtension('WEBGL_lose_context');if(!ex)throw Error('extension missing');ex.loseContext()}""")
   pg.wait_for_function("document.querySelector('#landscape').dataset.renderer==='paint'",timeout=6000);pg.wait_for_timeout(300);capture(pg,'context-loss-paint')
   pg.locator(host).focus();pg.keyboard.press('ArrowLeft');pg.wait_for_timeout(350);l=snap(pg);check(abs(float(l['d']['pan'])-float(before['d']['pan']))>25,'no control after WebGL context loss');info['states']['loss']=l
  if label=='cycle':
   start=float(before['d']['phase']);pg.clock.fast_forward(11000);pg.wait_for_timeout(150);later=snap(pg);advance=(float(later['d']['phase'])-start)%1;info['advance']=advance
   check(.045<advance<.1,'accelerated sun clock failed',start,later)
  # Gameplay actions remain reachable; panel contents may scroll but not the document.
  if label in ('phone','desktop','small','notch','fallback'):
   if label=='phone':
    # A city-first arrival is intentional: travel to the structure, then open it.
    pg.locator('#landscape').focus();pg.keyboard.press('Home');pg.wait_for_timeout(350)
    for _ in range(8):
     ss=snap(pg);tap=ss['ls']['plaque'];center=tap['x']+tap['w']/2
     if w*.15<=center<=w*.85:break
     direction=1 if center>w/2 else -1
     distance=min(w*.52,abs(center-w/2))
     touch(pg,cdp,w/2+direction*distance/2,w/2-direction*distance/2,g['y']+g['h']*.38)
    check(w*.15<=center<=w*.85,'user could not swipe to Abode',tap)
    capture(pg,'abode-revealed');info['states']['abode_revealed']=ss
    pg.touchscreen.tap(tap['x']+tap['w']/2,tap['y']+tap['h']/2);pg.wait_for_function("document.querySelector('#panel-toggle').getAttribute('aria-expanded')==='true'",timeout=2000)
    pg.locator('#panel-toggle').click()
   for tab in ['retreat','workshop','hunt','satchel']:
    ctl=pg.locator('[data-tab="'+tab+'"]');ctl.click()
    check(ctl.get_attribute('aria-current')=='page' and pg.locator('#panel-toggle').get_attribute('aria-expanded')=='true','tab not opened',tab)
    items=[]
    for btn in pg.locator('[data-action],select').all():
     if not btn.is_visible():continue
     btn.scroll_into_view_if_needed();r=btn.evaluate("""e=>{let r=e.getBoundingClientRect(),child=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {label:(e.getAttribute('aria-label')||e.innerText?.trim()||e.labels?.[0]?.innerText),width:r.width,height:r.height,hit:e===child||e.contains(child)}}""")
     check(r['label'] and r['width']>=43.9 and r['height']>=43.9 and r['hit'],'action inaccessible',tab,r);items.append(r)
    check(pg.evaluate("scrollX===0&&scrollY===0&&innerHeight===document.documentElement.scrollHeight"),'document scrolled',tab);info['states']['controls-'+tab]=items
  check(not errs and not req and not [r for r in fail if r[1]!='net::ERR_ABORTED'],'runtime or network errors',errs,req,fail)
  info['errors']=errs;info['failed_requests']=fail;log.append(info);print('PASS',label,'renderer',before['d']['renderer'],flush=True)
 finally:c.close()
with sync_playwright() as pw:
 b=pw.chromium.launch(headless=True,executable_path=args.browser,args=['--no-sandbox','--no-zygote','--in-process-gpu','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
 try:
  for v in [('phone',390,844,True,.5,True),('desktop',1366,768,True,.5,False),('night',390,844,True,0,True),('fallback',390,844,False,.5,True),('small',320,568,False,.5,True),('notch',390,844,True,.5,True,{'top':47,'bottom':34,'left':0,'right':0}),('cycle',390,844,False,None,True),('loss',390,844,True,.5,True)]:
   if v[0] in args.case:case(b,*v)
 finally:b.close();s.shutdown();(BASE/('observations-'+','.join(args.case)+'.json')).write_text(json.dumps(log,indent=2))
