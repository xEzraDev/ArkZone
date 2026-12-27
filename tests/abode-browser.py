"""Production city-to-cave browser acceptance. Serves a built release under its real Pages subpath."""
import argparse,functools,hashlib,io,json,os,re,tempfile,threading
from PIL import Image, ImageChops, ImageStat
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from pathlib import Path
from playwright.sync_api import sync_playwright
from rail_alpha import assert_rail_geometry, visible_alpha
from qi_browser_fixture import normal_rate_route, realms, compact
p=argparse.ArgumentParser();p.add_argument('--dist',type=Path,default=Path(__file__).resolve().parents[1]/'dist');p.add_argument('--browser',default=os.environ.get('CHROMIUM_EXECUTABLE'),help='Chromium executable path (or set CHROMIUM_EXECUTABLE)');p.add_argument('--out-dir',type=Path,help='Screenshot and JSON evidence directory; defaults to a new temporary directory');p.add_argument('--case',nargs='*',default=['phone','desktop','large','fallback','small','notch','compact']);args=p.parse_args()
if not (args.dist/'index.html').is_file():raise SystemExit('Build the game with npm run build first.')
BASE=args.out_dir or Path(tempfile.mkdtemp(prefix='arkzone-abode-qa-'));BASE.mkdir(parents=True,exist_ok=True);print('Evidence:',BASE,flush=True)
class Quiet(SimpleHTTPRequestHandler):
 def log_message(self,*args): pass
 def do_GET(self):
  if not self.path.startswith('/ArkZone/'):
   self.send_error(404);return
  self.path=self.path[len('/ArkZone'):]
  return super().do_GET()
s=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=str(args.dist)));threading.Thread(target=s.serve_forever,daemon=True).start();url=f'http://127.0.0.1:{s.server_port}/ArkZone/';log=[]
# Independent approved release fixtures. Do not read expectations from the build.
APPROVED_UPSCALES={
 'city.jpg':((3072,1316),'96e55d008dcbdde2ffff7c60ce279caba2ba189a968e3fdf8872e8ced7ca18f6'),
 'cave-match.webp':((1236,578),'341cb2fe878b3610cd638d0175093d19faaa4a388539d8b11747009bb38d1411'),
 'plaque-jade.webp':((400,879),'888d708b3a898ade0d302f2a39bf522546eb61aaff9fb799662a9b257d6d2e20'),
}
CITY_SHA='96e55d008dcbdde2ffff7c60ce279caba2ba189a968e3fdf8872e8ced7ca18f6'
PORTRAIT_CAVE_SHA='f0b22a9c2c546034ddc3dc3bc11142dd25aa9e53411de4781c4e8e41950b52c7'
WIDE_CAVE_SHA='53bb2750c91ab7a667847493a454bbdb7f595eb96987e013716d5b66414a14c5'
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
 return pg.locator('#landscape').evaluate("""e=>{let r=a=>{if(!a)return null;let b=a.getBoundingClientRect();return {x:b.x,y:b.y,w:b.width,h:b.height}},ls={};for(let n of ['far','distant','panorama','cityNearWest','cityNearEast','deck','cave','plaque','fore'])ls[n]=r(e.querySelector('.abode-'+n)||e.querySelector('[data-layer="'+n+'"]'));return {scene:r(e),d:{...e.dataset},reserve:Math.max(0,-parseFloat(getComputedStyle(document.querySelector('.player-rail'),'::before').bottom)||0),scroll:Math.max(0,e.getBoundingClientRect().x-e.querySelector('.city-scroll-content').getBoundingClientRect().x),reach:Math.max(0,e.querySelector('.city-scroll-content').getBoundingClientRect().width-e.getBoundingClientRect().width),ls,where:location.href,x:scrollX,y:scrollY,doc:[document.documentElement.scrollWidth,document.documentElement.scrollHeight],viewport:[innerWidth,innerHeight],history:history.length}}""")
def capture(pg,name):
 pg.screenshot(path=str(BASE/(name+'.png')),timeout=20000)

def media(pg):
 return pg.evaluate("""()=>Array.from(performance.getEntriesByType('resource')).map(s=>new URL(s.name).pathname)""")
def bounds(loc):
 return loc.evaluate("e=>{let r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height]}")

def boot_ready(pg):
 pg.wait_for_function("document.querySelector('#asset-loader')?.hidden && document.querySelector('#asset-loader').dataset.state==='ready' && !document.querySelector('#ark-app').inert && document.querySelector('#ark-app').getAttribute('aria-busy')==='false'",timeout=30000)

def layout(pg,w,h,notch):
 rail=pg.locator('.player-rail');dock=pg.locator('.bottom-rail')
 top,bottom=bounds(rail),bounds(dock)
 assert all(v[0]>=-.6 and v[0]+v[2]<=w+.6 and v[2]>=w-1 and v[3]>0 for v in (top,bottom)), (top,bottom)
 assert 0<=top[1]<bottom[1] and bottom[1]+bottom[3]<=h+.6
 # Decorative rail overlays real world paint and never intercepts input.
 check(abs(bottom[1]+bottom[3]-h)<.65,'gap below bottom bar',bottom,h)
 hud=dock.evaluate("""e=>{const style=getComputedStyle(e,'::before'),top=getComputedStyle(document.querySelector('.player-rail'),'::before');return {art:style.borderImageSource,topArt:top.borderImageSource==='none'?top.backgroundImage:top.borderImageSource,slice:style.borderImageSlice,cut:parseFloat(style.bottom),pointer:getComputedStyle(e).pointerEvents,overlays:e.querySelectorAll('.bottom-rail-flow').length}}""")
 check('bottom-rail.webp' in hud['art'] and '/bottom-rail.webp' in hud['topArt'] and hud['slice']=='0 400 fill','wrong top/bottom artwork',hud)
 check(hud['pointer']=='none' and hud['overlays']==2 and hud['cut']<=.1,'inset or interactive ornament',hud)
 assert not dock.inner_text().strip() and dock.locator("button,a,[tabindex]").count()==0
 for css in ('[data-tab]','#panel-toggle','.pan-tip','#save-warning','#offline-note','nav.command-dock','#command-scroll'):
  assert pg.locator(css).count()==0,('stale UI remains in DOM',css)
 vis=pg.locator('body').inner_text().lower()
 assert all(n not in vis for n in ['swipe to explore','drag to explore','retreat','workshop','satchel','hunt','offline','save unavailable']),vis
 assert pg.locator('#ark-app').get_attribute('data-view')=='city'
 assert set(pg.locator('button:visible').evaluate_all('es=>es.map(e=>e.id||e.className)'))=={'open-character','abode-entrance'}, 'city should contain only avatar and entrance controls'
 for el in rail.locator('strong:visible').all():
  x,y,ww,hh=bounds(el)
  check(x>=-.6 and x+ww<=w+.6 and y>=-.6 and y+hh<=h+.6,'status out of viewport',x,y,ww,hh)
  if notch:check(y>=notch['top']-.6,'HUD inside notch',y,notch)
 return {'top':top,'bottom':bottom,'ornament':hud,'alphaGeometry':assert_rail_geometry(pg)}

def button_size(btn,w,h,notch):
 x,y,ww,hh=bounds(btn)
 assert ww>=43.9 and hh>=43.9 and x>=-.6 and x+ww<=w+.6 and y>=-.6 and y+hh<=h+.6,(x,y,ww,hh,w,h)
 if notch:assert y>=notch['top']-.6 and y+hh<=h-notch['bottom']+.6
 assert btn.evaluate('e=>{let r=e.getBoundingClientRect(),t=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return e===t||e.contains(t)}'),'covered button'

def req_guard(ctx):
 # Any access throws and leaves a recorded attempt; silently caught storage probes still fail this check.
 ctx.add_init_script("""for(const name of ['localStorage','sessionStorage','indexedDB','caches']){
  window.__qaStorageAttempts??=[];
  Object.defineProperty(window,name,{configurable:true,get(){window.__qaStorageAttempts.push(name);throw Error(name+' not permitted in stateless playtest')}})
 }
 Object.defineProperty(document,'cookie',{configurable:true,get(){window.__qaStorageAttempts.push('cookie.get');return ''},set(v){window.__qaStorageAttempts.push('cookie.set')}});""")

def cultivation_layout(pg,w,h,notch,action=None):
 back=pg.get_by_role('button',name='Back to city')
 backbox=bounds(back); top=bounds(pg.locator('.player-rail')); safeleft=(notch or {}).get('left',0)
 button_size(back,w,h,notch)
 assert safeleft-.6<=backbox[0]<=safeleft+32 and top[1]+top[3]-.6<=backbox[1]<=top[1]+top[3]+35,('Back not below the top rail at left',backbox,top)
 assert back.evaluate("e=>e.parentElement.id==='abode-interior'"),'Back is attached to the Qi controls, not the cave'
 assert not re.search(r'(?im)^\s*abode\s*$',pg.locator('#abode-interior').inner_text()),'visible Abode label still present'
 assert pg.locator('#cultivation-meter').is_visible() and pg.locator('#qi-progress').is_visible()
 char,bar,rate,threshold=(bounds(pg.locator(sel)) for sel in ('.interior-meditator','.qi-gauge','#qi-rate','#qi-progress-text'))
 dock_top=bounds(pg.locator('.bottom-rail'))[1]
 assert rate[1]+rate[3]<=dock_top+.65,('Qi rate occluded by bottom rail',rate,dock_top)
 center=lambda r:r[0]+r[2]/2
 assert abs(center(char)-center(bar))<=9 and abs(center(bar)-center(threshold))<=3 and abs(center(bar)-center(rate))<=3,('Qi controls off-center',char,bar,threshold,rate)
 assert abs(bar[2]/bar[3]-16)<.1,('long frame distorted',bar)
 assert char[1]+char[3]<=threshold[1]+1 and threshold[1]+threshold[3]<=bar[1]+1 and bar[1]+bar[3]<=rate[1]+1,('wrong Qi stack order',char,threshold,bar,rate)
 paint=pg.locator('.qi-gauge').evaluate("""g=>{let bg=(el,pseudo=null)=>[getComputedStyle(el,pseudo).backgroundColor,getComputedStyle(el,pseudo).backgroundImage];return {frame:bg(g,'::after'),container:bg(document.querySelector('#cultivation-meter')),gauge:bg(g),track:bg(document.querySelector('#qi-progress')),panel:bg(document.querySelector('#cultivation-panel'))}}""")
 assert 'qi-frame-thin.webp' in paint['frame'][1],('missing frame in actual paint',paint)
 for key in ['panel','container','gauge','track']:assert paint[key]==['rgba(0, 0, 0, 0)','none'],('unexpected baked gauge backdrop',key,paint)
 assert pg.locator('.qi-empty-track').evaluate("e=>{let s=getComputedStyle(e);return s.display!=='none'&&s.backgroundImage.includes('linear-gradient')&&(s.maskImage||s.webkitMaskImage).includes('qi-cavity-thin.webp')}"),'missing masked empty track'
 info={'back':backbox,'rail':top,'figure':char,'bar':bar,'rate':rate,'threshold':threshold,'gaugePaint':paint}
 if action:
  button=pg.locator(f'[data-action="{action}"]');button_size(button,w,h,notch);box=bounds(button)
  assert abs(center(bar)-center(box))<=3 and rate[1]+rate[3]<=box[1]+1,('action is not centered below rate',bar,rate,box)
  assert box[1]+box[3]<=dock_top+.65,('action intersects visible bottom dock',box,dock_top)
  assert button.get_attribute('type')=='button'
  # Require the requested generated raster in the visible button's paint tree, not only in the network log.
  srcs=button.evaluate("""e=>[e,...e.querySelectorAll('*')].flatMap(n=>[n.currentSrc,...[null,'::before','::after'].map(p=>getComputedStyle(n,p).backgroundImage)]).filter(Boolean)""")
  art_name='breakthrough-button-ink.webp' if action=='breakthrough' else 'cultivate-button-ink.webp'
  assert any(art_name in u for u in srcs),('button does not paint its own art',action,srcs)
  assert button.evaluate("e=>getComputedStyle(e).backgroundSize==='contain'"),'action artwork must scale uniformly'
  assert abs(box[2]/box[3]-3)<.06 and box[2]<=156.1,('noncompact or distorted action plaque',box)
  assert re.search(action,button.get_attribute('aria-label') or button.inner_text(),re.I),('missing accessible name',action)
  info['button']=box
 return info

def input_guard(pg,cdp,mobile):
 host=pg.locator('#ark-app')
 css=host.evaluate("""el=>{const check=n=>{const s=getComputedStyle(n);return [s.touchAction,s.userSelect,s.webkitTapHighlightColor]}; return {root:check(el),button:check(document.querySelector('#back-to-city')),art:check(document.querySelector('.abode-panorama')),overscroll:getComputedStyle(document.documentElement).overscrollBehavior, viewport:document.querySelector('meta[name=viewport]').content}}""")
 for k in ['root','button','art']:
  assert css[k][0]=='none' and css[k][1]=='none' and css[k][2] in ('rgba(0, 0, 0, 0)','transparent'),('selection, tap or touch not suppressed',k,css)
 assert css['overscroll']=='none',css
 # iOS user agents may ignore meta viewport zoom restrictions; test the page's own real gesture behavior.
 before=snap(pg); scale=lambda:pg.evaluate('visualViewport.scale'); origscale=scale()
 cancels=pg.locator('#landscape').evaluate("""e=>Object.fromEntries([...['selectstart','dragstart','dblclick'].map(type=>[type,new Event(type,{bubbles:true,cancelable:true})]),['wheel',new WheelEvent('wheel',{bubbles:true,cancelable:true,ctrlKey:true,deltaY:-120})]].map(([name,event])=>{e.dispatchEvent(event);return [name,event.defaultPrevented]}))""")
 assert all(cancels.values()),('cancelable app gesture escaped',cancels)
 if mobile:
  W,H=pg.viewport_size.values(); y=round(H*.43);cx=W/2
  points=lambda gap:[{'x':cx-gap,'y':y,'id':1},{'x':cx+gap,'y':y,'id':2}]
  cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':points(15)})
  for m in [25,40,55,70]:cdp.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':points(m)})
  cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
  pg.wait_for_timeout(250)
  # Double-tap painted terrain (not the active sign).
  pg.touchscreen.tap(round(W*.12),y);pg.touchscreen.tap(round(W*.12),y);pg.wait_for_timeout(330)
  assert abs(scale()-origscale)<.001 and snap(pg)['ls']['panorama']==before['ls']['panorama'],('pinch or double-tap moved/zoomed city',before,snap(pg),scale())
 assert pg.evaluate("!String(window.getSelection()) && document.querySelector('#ark-app').dataset.view==='city'")
 after=snap(pg);assert before['where']==after['where'] and before['history']==after['history'] and after['x']==after['y']==0
 return {'css':css,'eventsCanceled':cancels,'viewportScale':scale(),'historyUnchanged':True,'pinchAndDoubleTap':mobile}

def first_paint(pg,dist):
 # Confirm actual captured pixels as soon as the fallback reports ready. Element
 # load events or positive CSS boxes alone can report OK over a blank compositor.
 shot=Image.open(io.BytesIO(pg.screenshot(timeout=20000))).convert('RGB')
 host=pg.locator('#interior-landscape');bg=host.locator('.interior-background');ch=host.locator('.interior-meditator')
 geo=lambda loc:list(map(float,bounds(loc)))
 x,y,w,h=geo(bg);cx,cy,cw,chh=geo(ch);_,sy,_,sh=geo(host);W,H=shot.size
 name=bg.evaluate("e=>e.currentSrc.split('/').pop()")
 art=Image.open(dist/'art/interior'/name).convert('RGB')
 comp=art.transform((W,H),Image.Transform.AFFINE,(art.width/w,0,-x*art.width/w,0,art.height/h,-y*art.height/h),resample=Image.Resampling.BILINEAR)
 # The new platform framing raises the character; sample an unobstructed
 # region beside the sprite, not its actual pixels as part of bare artwork.
 x0,x1=round(W*.08),round(min(cx-8,W*.36));y0,y1=round(sy+sh*.18),round(sy+sh*.35)
 assert x1-x0>=8,(x0,x1,cx,W)
 def mae(compare,box):
  return sum(ImageStat.Stat(ImageChops.difference(shot.crop(box),compare.crop(box))).mean)/3
 bg_error=mae(comp,(x0,y0,x1,y1))
 assert bg_error<10,('interior marked ready before painted cave appeared',bg_error,name)
 # Browsers snap both destination edges when rasterizing CSS painted images. Rounding
 # the width independently of the edges changes thin ink contours at small viewports.
 person=Image.open(dist/'art/interior/meditator.webp').convert('RGBA')
 box=(round(cx+cw*.28),round(cy+chh*.34),round(cx+cw*.72),round(cy+chh*.85))
 absent=mae(comp,box)
 left,top,right,bottom=map(round,(cx,cy,cx+cw,cy+chh))
 person=person.resize((right-left,bottom-top),Image.Resampling.LANCZOS)
 comp.paste(person,(left,top),person)
 figure_error=mae(comp,box)
 if figure_error>=12:
  shot.save(BASE/f'pixel-diagnostic-{W}x{H}.png');comp.save(BASE/f'pixel-prediction-{W}x{H}.png')
  (BASE/f'pixel-geometry-{W}x{H}.json').write_text(json.dumps({'bg':[x,y,w,h],'char':[cx,cy,cw,chh],'crop':box,'name':name}))
 assert figure_error<12 and absent>figure_error+5,('missing painted meditator',figure_error,absent)
 return {'backgroundMeanRGBError':round(bg_error,3),'characterMeanRGBError':round(figure_error,3),'characterAbsentMeanRGBError':round(absent,3)}

def cave_registration(pg,portrait):
 room=pg.locator('.interior-background');char=pg.locator('.interior-meditator')
 art=room.evaluate("e=>[e.currentSrc.split('/').pop(),e.naturalWidth,e.naturalHeight]")
 if portrait:
  expected=['cave-portrait.jpg',864,1536];source_seat=[434,1070];dais_base=1190
 else:
  expected=['cave.webp',1672,941];source_seat=[1672*.496,941*.733];dais_base=941*.85
 assert art==expected,('wrong decoded interior art',art,expected)
 x,y,w,h=bounds(room);cx,cy,cw,ch=bounds(char);sx,sy=art[1:]
 seat=[(cx+cw*.5-x)*sx/w,(cy+ch*.995-y)*sy/h]
 check(max(abs(a-b) for a,b in zip(source_seat,seat))<.35,'meditator lost its painted seat',seat,source_seat,art)
 # HUD now occupies the top of the platform just beneath the seated figure.
 projected_base=y+h*dais_base/sy
 bar=bounds(pg.locator('.qi-gauge'))
 check(bar[1]>=cy+ch-1,'Qi bar overlaps the seated figure',bar,cy+ch)
 return {'file':art[0],'decodedSize':[sx,sy],'sourceSeat':seat,'projectedDaisBase':projected_base,'barY':bar[1]}

def journey(pg,cdp,w,h,mobile,notch,webgl,label,cave_responses):
 pg.locator('#landscape').focus();pg.wait_for_timeout(100)
 start=snap(pg);g=start['scene'];y=g['y']+g['h']*.38
 def current():return pg.locator('#ark-app').get_attribute('data-view')
 def qi():
  assert pg.locator('#hud-spirit-stones').inner_text()=='0'
  assert pg.locator('#hud-spirit-stones-full').text_content()=='0 Spirit Stones'
  return float(pg.locator('#session-qi').get_attribute('data-value'))
 def show_plaque():
  pg.locator('.abode-entrance').focus()
  st=snap(pg);pl=st['ls']['plaque'];center=pl['x']+pl['w']/2
  assert 0<center<w and current()=='city',(st,center)
  return st
 def enter(state,entrance=False):
  obj=state['ls']['cave' if entrance else 'plaque'];x=obj['x']+obj['w']/2;yy=obj['y']+obj['h']*(.68 if entrance else .5)
  if mobile:pg.touchscreen.tap(x,yy)
  else:pg.mouse.click(x,yy)
  pg.wait_for_function("document.querySelector('#ark-app').dataset.view==='abode'",timeout=3600)
  pg.wait_for_function("document.querySelector('#interior-landscape')?.dataset.sceneAssets==='ready'",timeout=15000)
  return pg.locator('#interior-landscape')
 back=pg.get_by_role('button',name='Back to city');activate=pg.locator('[data-action=cultivate]');bt=pg.locator('[data-action=breakthrough]');progress=pg.locator('#qi-progress')
 def press(button):
  if mobile:button.tap()
  else:button.focus();pg.keyboard.press('Space')
 def rate(expected):
  value=pg.locator('#qi-rate').inner_text();assert value==f'+{compact(expected)}/s Qi' and int(pg.locator('#qi-rate').get_attribute('data-value'))==expected,(expected,value)
 def meter(current,max_value):
  state=progress.evaluate('el=>[el.value,el.max]');assert state==[current,max_value],(state,[current,max_value])
 def advance(ms):
  # Control only the monotonic time sampled by the application. Actual browser input and interval/rAF execution continue.
  pg.evaluate("d=>{window.__qaAdvance(d);window.dispatchEvent(new Event('pageshow'))}",ms);pg.wait_for_timeout(65)
 ref=show_plaque();original_rect=ref['ls']['panorama']
 if label=='phone':capture(pg,'abode-revealed')
 assert qi()==0
 inner=enter(ref)
 pixel=first_paint(pg,args.dist) if not webgl else None
 alpha_cave=visible_alpha(pg,args.dist,BASE,label+'-abode-alpha') if label in ('phone','desktop','fallback','notch') else None
 check(pg.locator('#abode-interior').is_visible() and not pg.locator('#city-lobby').is_visible(),'not a separate interior')
 idle_layout=cultivation_layout(pg,w,h,notch,'cultivate')
 assert not bt.is_visible() and pg.locator('#abode-interior button:visible').count()==2
 rate(1);meter(0,60)
 assert activate.is_enabled() and 'cultivat' in activate.inner_text().lower()
 check(pg.locator('#cultivation-panel').is_visible(),'panel missing')
 # Wait for actual bitmap and confirm the whole room does not scroll.
 char=inner.locator('.interior-meditator')
 csrc=char.evaluate("e=>({src:e.currentSrc||e.getAttribute('src'),w:e.naturalWidth,h:e.naturalHeight})")
 check(csrc['w']>32 and csrc['h']>32,'unpainted character',csrc)
 expected_renderer='three' if webgl else 'paint'
 pg.wait_for_function("v=>document.querySelector('#interior-landscape').dataset.renderer===v",arg=expected_renderer,timeout=9000)
 room=inner.locator('.interior-background');charbox=bounds(char);bgbox=bounds(room);hostbox=bounds(inner);panelbox=bounds(pg.locator('#cultivation-panel'))
 x,y,cw,ch=charbox;hx,hy,hw,hh=hostbox;px,py,pw,ph=panelbox
 assert x>=hx-1 and y>=hy-1 and x+cw<=hx+hw+1 and y+ch<=hy+hh+1,('clipped meditator',charbox,hostbox)
 assert x+cw<=px or px+pw<=x or y+ch<=py+1 or py+ph<=y,('panel covers meditator',charbox,panelbox)
 art_name=room.evaluate('e=>e.currentSrc.split("/").pop()')
 assert art_name==('cave-portrait.jpg' if h>w else 'cave.webp'),(art_name,w,h)
 registration=cave_registration(pg,h>w)
 # Reduced motion must leave the seated figure planted and internally still.
 steady=lambda:char.evaluate('e=>getComputedStyle(e).transform')
 initial=steady();pg.wait_for_timeout(140);assert steady()==initial
 check(pg.evaluate('document.documentElement.scrollWidth===innerWidth&&document.documentElement.scrollHeight===innerHeight'),'cave overflows')
 if label=='phone':
  # iOS orientation changes while inside must select the matching plate without losing the session.
  pg.set_viewport_size({'width':844,'height':390})
  pg.wait_for_function("document.querySelector('#interior-landscape').dataset.painting==='cave.webp'")
  pg.wait_for_timeout(170);cultivation_layout(pg,844,390,None,'cultivate');cave_registration(pg,False)
  assert pg.evaluate("document.documentElement.scrollWidth===844 && document.documentElement.scrollHeight===390")
  pg.set_viewport_size({'width':w,'height':h})
  pg.wait_for_function("document.querySelector('#interior-landscape').dataset.painting==='cave-portrait.jpg'")
  assert qi()==0 and current()=='abode'
  pg.wait_for_timeout(170);cave_registration(pg,True)
 if label in ('phone','desktop'):
  # Real tap-and-hold / desktop mouse drag over the Qi label should not select text.
  x0,y0,w0,h0=bounds(pg.locator('#qi-rate'));yc=y0+h0*.5;cx=x0+w0*.5
  if mobile:
   cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':cx,'y':yc,'id':1}]})
   pg.wait_for_timeout(680)
   cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
   touch(pg,cdp,5,w*.42,hostbox[1]+hostbox[3]*.35)
  else:
   pg.mouse.move(cx-16,yc);pg.mouse.down();pg.mouse.move(cx+16,yc,steps=8);pg.mouse.up()
  assert pg.evaluate("!String(window.getSelection())") and current()=='abode'
  assert snap(pg)['where']==start['where'] and snap(pg)['history']==start['history']
 def storage():assert not pg.evaluate('window.__qaStorageAttempts'),pg.evaluate('window.__qaStorageAttempts')
 storage()
 if label in ('phone','desktop','small','large','notch','fallback','compact'):capture(pg,'cave-'+label)
 pg.evaluate("""()=>{const wall=performance.now.bind(performance);let now=wall();Object.defineProperty(performance,'now',{configurable:true,value:()=>now});window.__qaAdvance=dt=>{now+=dt}}""")
 advance(5000);assert qi()==0, 'passive Qi before one-time choice'
 press(activate);assert not activate.is_visible() and not bt.is_visible()
 advance(1000);assert qi()==1;rate(1);meter(1,60);first=qi()
 press(back);pg.wait_for_function("document.querySelector('#ark-app').dataset.view==='city'")
 pg.wait_for_timeout(180);returned=snap(pg);assert max(abs(returned['ls']['panorama'][k]-original_rect[k]) for k in original_rect)<1.1,('city registration changed',original_rect,returned['ls']['panorama'])
 advance(58000);assert qi()==59
 second=qi();enter(returned,True);assert not activate.is_visible() and not bt.is_visible()
 assert pg.locator('#abode-interior button:visible').count()==1;rate(1);meter(59,60)
 advance(1000);assert qi()==60 and bt.is_visible() and bt.is_enabled(),'not ready at exactly 60'
 ready_layout=cultivation_layout(pg,w,h,notch,'breakthrough');rate(1);meter(60,60)
 assert pg.locator('#abode-interior button:visible').count()==2
 if label in ('phone','desktop','small'):capture(pg,'breakthrough-'+label)
 press(bt);assert pg.locator('#record-realm').inner_text()=='Qi Gathering Realm I'
 assert qi()==0 and not bt.is_visible() and not activate.is_visible()
 meter(0,65);rate(5)
 advance(12999);assert qi()==60 and not bt.is_visible();meter(60,65)
 advance(1);assert qi()==65 and bt.is_visible();meter(65,65)
 if label=='phone':capture(pg,'next-realm-ready')
 final_verified=False
 if label=='fallback':
  for r in realms()[2:]:
   bt.press('Enter');assert pg.locator('#record-realm').inner_text()==r['name'] and not bt.is_visible()
   rate(r['baseQiGain']);assert qi()==0
   if r['requiredQi'] is not None:
    advance(r['targetSeconds']*1000);assert bt.is_visible() and qi()==r['requiredQi']
  advance(1000);assert not bt.is_visible() and not activate.is_visible() and qi()==r['baseQiGain']
  assert 'MAX REALM' in pg.locator('#qi-progress-text').inner_text()
  final_verified=True
 # The browser may discard resource response bodies on reload; verify the
 # actual bytes while their original document is still active.
 checks={}
 for response in cave_responses:
  name=response.url.split('?')[0].rsplit('/',1)[-1]
  check(name in ('cave-portrait.jpg','cave.webp'),'obsolete portrait texture requested',name)
  if name in checks:continue
  hsh=hashlib.sha256(response.body()).hexdigest()
  expected=PORTRAIT_CAVE_SHA if name=='cave-portrait.jpg' else WIDE_CAVE_SHA
  check(response.ok and hsh==expected,'altered cave bytes',name,hsh,expected)
  checks[name]=hsh
 check(('cave-portrait.jpg' if h>w else 'cave.webp') in checks,'no verified original cave image',checks)
 if label=='phone':check(len(checks)==2,'rotating did not load both real art plates',checks)
 storage();pg.reload(wait_until='networkidle');boot_ready(pg)
 pg.wait_for_function("document.querySelector('#landscape').dataset.sceneAssets==='ready'")
 assert current()=='city' and qi()==0,'reload kept progression'
 fresh=show_plaque();enter(fresh);assert activate.is_visible() and activate.is_enabled()
 storage();back.click();assert current()=='city'
 if not mobile:
  pg.locator('#landscape').focus();pg.keyboard.press('Enter');assert current()=='abode'
  check(back.evaluate('e=>document.activeElement===e'),'back lost entry focus')
  pg.keyboard.press('Escape');assert current()=='city'
  check(pg.locator('#landscape').evaluate('e=>document.activeElement===e'),'focus did not return to city')
 return {'caveHashes':checks,'caveRegistration':registration,'terminalRealmVerified':final_verified,'idleLayout':idle_layout,'readyLayout':ready_layout,'breakthroughStates':[{'realm':'Mortal Realm','Qi':[0,1,59,60],'rate':1},{'realm':'Qi Gathering Realm I','Qi':[0,60,65],'rate':5}],'sessionQi':[0,first,second,0],'returnedCityRect':returned['ls']['panorama'],'beforeEnterCityRect':original_rect,'meditator':csrc,'figureBox':charbox,'panelBox':panelbox,'interiorRenderer':expected_renderer,'interiorPlate':art_name,'firstReadyFallbackPixels':pixel,'alphaCave':alpha_cave,'storageAttempts':0}

def case(browser,label,w,h,webgl,phase,mobile,notch=None):
 c=browser.new_context(viewport={'width':w,'height':h},device_scale_factor=1,is_mobile=mobile,has_touch=mobile,reduced_motion=('no-preference' if label=='cycle' else 'reduce'))
 req_guard(c)
 c.route('**/assets/index-*.js',normal_rate_route)
 if not webgl:c.add_init_script("let g=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(t,...a){return String(t).includes('webgl')?null:g.call(this,t,...a)}")
 if notch:
  def css(route):
   res=route.fetch();ss=res.text()
   for k,v in notch.items():ss=re.sub(r'env\(safe-area-inset-'+k+r'(?:,\s*[^)]*)?\)',str(v)+'px',ss)
   route.fulfill(response=res,body=ss)
  c.route('**/*.css',css)
 pg=c.new_page();errs=[];req=[];fail=[];seen=[];art_responses=[];cave_responses=[]
 pg.on('pageerror',lambda err:errs.append(str(err)))
 pg.on('response',lambda r:req.append((r.url,r.status)) if r.status>=400 else None)
 pg.on('response',lambda r:seen.append(r.url.partition('?')[0]))
 pg.on('response',lambda r:art_responses.append(r) if r.url.partition('?')[0].endswith(tuple('/art/abode/'+n for n in APPROVED_UPSCALES)) else None)
 pg.on('response',lambda r:cave_responses.append(r) if '/art/interior/' in r.url and r.url.split('?')[0].rsplit('/',1)[-1] in ('cave-portrait.jpg','cave.webp','cave-portrait.webp') else None)
 pg.on('requestfailed',lambda r:fail.append([r.url,r.failure]))
 try:
  pg.goto(url+('?gpuQA=1' if webgl else '?sceneRenderer=paint'),wait_until='networkidle')
  boot_ready(pg)
  pg.wait_for_function("document.querySelector('#landscape').dataset.renderer==='static' && document.querySelector('.abode-plaque')?.getBoundingClientRect().width>1",timeout=25000)
  pg.wait_for_timeout(250)
  before=snap(pg);met=layout(pg,w,h,notch)
  check(before['d']['renderer']=='static','bad renderer',before['d'])
  check(before['doc']==[w,h],'viewport overflow',before)
  g=before['scene'];cdp=c.new_cdp_session(pg);info={'id':label,'viewport':[w,h],'renderer':before['d']['renderer'],'default':before,'layout':met,'assets':sorted(set(media(pg)+seen)),'states':{}}
  if label in ('phone','desktop','fallback'):info['inputGuards']=input_guard(pg,cdp,mobile)
  for suffix in ('city.jpg','cave-match.webp','plaque-jade.webp','bottom-rail.webp','circle.webp','circle-empty.webp','spirit-stones.webp'):check(any(i.endswith(suffix) for i in info['assets']),'missing art',suffix,info['assets'])
  verified={}
  for response in art_responses:
   name=response.url.partition('?')[0].rsplit('/',1)[-1];size,digest=APPROVED_UPSCALES[name]
   raw=response.body();actual=hashlib.sha256(raw).hexdigest()
   with Image.open(io.BytesIO(raw)) as im: dim=im.size
   check(response.ok and dim==size and actual==digest,'wrong runtime upscale',name,dim,actual)
   verified[name]={'size':dim,'sha256':actual}
  check(verified.keys()==APPROVED_UPSCALES.keys(),'not all selected upscales delivered',verified)
  info['upscaledRuntimeArt']=verified
  check(not any(i.endswith('/panorama.webp') or i.endswith('/art/abode/cave.webp') for i in info['assets']),'old generated city/cave still requested')
  decoded_city=pg.locator('.abode-panorama').evaluate("e=>[e.currentSrc||e.src,e.naturalWidth,e.naturalHeight]")
  check(decoded_city[0].endswith('/art/abode/city.jpg') and decoded_city[1:]==[3072,1316] and before['d'].get('citySource')=='city.jpg' and before['d'].get('cityRig')==('bounded-original' if before['reach']>0 else 'contained-original'),'wrong actual city texture',decoded_city)
  info['source_city_sha256']=CITY_SHA
  for name in ['cave','plaque']:
   check(before['ls'][name]['w']>4,'missing auxiliary world attachment',name)
  registered=before['ls']['panorama'];cv=before['ls']['cave']
  # The source registration basis is logically 1536x658 at every texture resolution.
  foot=[(cv['x']+.5*cv['w']-registered['x'])*1536/registered['w'],(cv['y']+(280/289)*cv['h']-registered['y'])*658/registered['h']]
  check(abs(foot[0]-1062)<.25 and abs(foot[1]-302)<.25,'wrong source platform',foot)
  info['source_platform_foot']=foot
  pre='after-'+str(w)+'x'+str(h)
  if label in ('phone','desktop'):capture(pg,pre)
  else:capture(pg,label+'-'+str(w)+'x'+str(h))
  # Desktop contains all four edges. Mobile retains full-height and
  # exposes the entire width through the one bounded viewport.
  check(abs(registered['y']-g['y']-before['reserve'])<1 and registered['y']+registered['h']<=g['y']+g['h']+.1,'vertical crop or gap before top bar',registered,g)
  check(abs(registered['w']/registered['h']-3072/1316)<.002,'distorted source')
  if before['reach']>0:
   check(mobile and abs(registered['h']-(g['h']-before['reserve']))<1 and abs(registered['w']-g['w']-before['reach'])<2,'wrong bounded geometry',before)
  else:
   check(registered['x']>=g['x']-.1 and registered['x']+registered['w']<=g['x']+g['w']+.1,'desktop cropped source',registered,g)
   pg.locator('#landscape').focus();pg.keyboard.press('ArrowRight');pg.wait_for_timeout(140)
   check(snap(pg)['ls']==before['ls'],'desktop arrow changed static registration')
  if label in ('phone','desktop','small','large','notch','fallback','compact'):
   info['journey']=journey(pg,cdp,w,h,mobile,notch,webgl,label,cave_responses)
  check(not pg.evaluate('window.__qaStorageAttempts'),'storage access even without cultivation')
  check(all(u.startswith(url) for u in seen),'request outside tested Pages subdirectory',seen,url)
  if 'journey' in info:
   for suffix in ['meditator.webp','cave-portrait.jpg' if h>w else 'cave.webp','qi-frame-thin.webp','qi-cavity-thin.webp','back.webp','cultivate-button-ink.webp','breakthrough-button-ink.webp']:
    check(any(u.endswith('/'+suffix) for u in seen),'not loaded real artwork',suffix,seen)
   check(not any(u.endswith('/panel.webp') or u.endswith('/cave-portrait.webp') or u.endswith('/art/interior/qi-frame.webp') for u in seen),'obsolete portrait requested')
   info['journey']['interiorAssetRequests']=sorted({u.split('/ArkZone/')[-1] for u in seen if '/art/interior/' in u})
  check(not errs and not req and not [r for r in fail if r[1]!='net::ERR_ABORTED'],'runtime or network errors',errs,req,fail)
  info['errors']=errs;info['failed_requests']=fail;log.append(info);print('PASS',label,'renderer',before['d']['renderer'],flush=True)
 finally:c.close()
with sync_playwright() as pw:
 b=pw.chromium.launch(headless=True,executable_path=args.browser,args=['--no-sandbox','--no-zygote','--in-process-gpu','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
 try:
  for v in [('phone',390,844,True,.5,True),('desktop',1366,768,True,.5,False),('large',430,932,True,.5,True),('fallback',390,844,False,.5,True),('small',320,568,False,.5,True),('notch',390,844,True,.5,True,{'top':47,'bottom':34,'left':0,'right':0}),('compact',568,320,False,.5,True)]:
   if v[0] in args.case:case(b,*v)
 finally:b.close();s.shutdown();(BASE/('observations-'+','.join(args.case)+'.json')).write_text(json.dumps(log,indent=2))
