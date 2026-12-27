"""Static original city production browser acceptance; real held bounded swipes, both edges, exact return, and no desktop scrolling. Simulated 120 Hz is not physical display performance."""
import argparse,io,json,hashlib,math,mimetypes,time,os,tempfile
from pathlib import Path
from urllib.parse import urlparse,unquote
from PIL import Image,ImageChops,ImageStat
from playwright.sync_api import sync_playwright
p=argparse.ArgumentParser();p.add_argument('--dist',type=Path,default=Path(__file__).resolve().parents[1]/'dist');p.add_argument('--out-dir','--out',dest='out',type=Path,default=Path(tempfile.mkdtemp(prefix='arkzone-static-city-qa-')));p.add_argument('--browser',default=os.environ.get('CHROMIUM_EXECUTABLE'));p.add_argument('--engine',choices=['chromium','webkit'],default='chromium');p.add_argument('--case','--cases',dest='cases',nargs='*',default=['wide','desktop','short-pc','ultrawide','phone','small','notch','sim120']);args=p.parse_args();args.out.mkdir(parents=True,exist_ok=True)
URL='http://arkzone.test/ArkZone/'
files={f.relative_to(args.dist).as_posix():f.read_bytes() for f in args.dist.rglob('*') if f.is_file()}
assert hashlib.sha256(files['art/abode/city.jpg']).hexdigest()=='96e55d008dcbdde2ffff7c60ce279caba2ba189a968e3fdf8872e8ced7ca18f6'
print('BUILD',[(f,hashlib.sha256(b).hexdigest()[:12]) for f,b in files.items() if f.startswith('assets/index-')],flush=True)
PROBE=r'''(({safe,hz})=>{
 const s=window.__qa={raf:0,requested:0,cityCtx:0,allGL:0,city2d:0,cityMut:0,timerFired:0,timerArmed:0,long:[]}; const nativeRAF=window.requestAnimationFrame.bind(window),nativeCAF=window.cancelAnimationFrame.bind(window);
 window.requestAnimationFrame=f=>{s.requested++;return hz?setTimeout(()=>{s.raf++;f(performance.now())},1000/hz):nativeRAF(t=>{s.raf++;f(t)})};window.cancelAnimationFrame=id=>hz?clearTimeout(id):nativeCAF(id);window.__nativeCadence=()=>new Promise(resolve=>{let t=[];const f=v=>{t.push(v);if(t.length<31)nativeRAF(f);else{let d=t.slice(1).map((v,i)=>v-t[i]).sort((a,b)=>a-b);resolve(d[Math.floor(d.length/2)])}};nativeRAF(f)});
 const nativeTimer=window.setTimeout;window.setTimeout=function(f,t,...a){s.timerArmed++;return nativeTimer.call(this,typeof f==='function'?((...x)=>{s.timerFired++;return f(...x)}):f,t,...a)};const get=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(k,...a){if(String(k).includes('webgl')){s.allGL++;if(this.closest('#landscape'))s.cityCtx++;return null}return get.call(this,k,...a)};
 for(const k of ['clearRect','drawImage','fillRect']){const f=CanvasRenderingContext2D.prototype[k];CanvasRenderingContext2D.prototype[k]=function(...a){if(this.canvas.closest('#landscape')||String(this.canvas.className).startsWith('abode-'))s.city2d++;return f.apply(this,a)}}
 addEventListener('DOMContentLoaded',()=>{for(const[k,v]of Object.entries(safe))document.documentElement.style.setProperty('--safe-'+k,v+'px');const c=document.querySelector('#city-lobby');new MutationObserver(r=>s.cityMut+=r.length).observe(c,{subtree:true,attributes:true,childList:true});});
 try{new PerformanceObserver(l=>{for(const e of l.getEntries())s.long.push(e.duration)}).observe({type:'longtask',buffered:false})}catch{}
})'''
def snapshot(pg):
 return pg.evaluate(r'''()=>{const l=document.querySelector('#landscape'),top=document.querySelector('.player-rail'),bottom=document.querySelector('.bottom-rail'),root=document.querySelector('#ark-app');const box=n=>{if(!n)return null;const r=n.getBoundingClientRect();return [r.x,r.y,r.width,r.height]},content=l.querySelector('.city-scroll-content'),c=content.getBoundingClientRect(),v=l.getBoundingClientRect();
 const imgs=[...l.querySelectorAll('img')].filter(n=>n.naturalWidth>0).map(n=>({src:n.currentSrc||n.src,natural:[n.naturalWidth,n.naturalHeight],box:box(n),fit:getComputedStyle(n).objectFit,pos:getComputedStyle(n).objectPosition,visible:getComputedStyle(n).visibility==='visible'}));
 const img=imgs.find(n=>/\/city\.(jpg|jpeg|webp|png)/i.test(n.src))||imgs.sort((a,b)=>b.natural[0]*b.natural[1]-a.natural[0]*a.natural[1])[0];const buttons=[...l.querySelectorAll('button,[role=button]')].map(n=>({id:n.id,cls:n.className,aria:n.getAttribute('aria-label'),box:box(n),name:n.textContent.trim(),disabled:!!n.disabled}));
 return {view:root.dataset.view,host:box(l),top:box(top),topBleed:Math.max(0,-parseFloat(getComputedStyle(top,'::before').bottom)||0),matte:box(l.querySelector('.city-head-matte')),sideMattes:[...l.querySelectorAll('.city-side-matte')].map(n=>({box:box(n),hidden:n.hidden,paint:getComputedStyle(n).backgroundImage})),sideCaps:[...l.querySelectorAll('.city-side-cap')].map(n=>({box:box(n),hidden:n.hidden})),bottom:box(bottom),bottomField:box(document.querySelector('.city-bottom-field')),bottomEdge:box(document.querySelector('.city-bottom-edge')),bottomWash:box(document.querySelector('.city-bottom-wash')),dockPlate:bottom.getBoundingClientRect().top+parseFloat(getComputedStyle(bottom,'::before').top),dockSlots:[...bottom.querySelectorAll('.dock-slots > span')].map(box),washPointer:getComputedStyle(document.querySelector('.city-bottom-wash')).pointerEvents,img,imgs,buttons,scroll:{x:Math.max(0,v.x-c.x),max:Math.max(0,c.width-v.width),native:l.scrollLeft,client:[v.width,v.height],dims:[c.width,c.height],overflow:getComputedStyle(l).overflowX,touch:getComputedStyle(l).touchAction},doc:[document.documentElement.scrollWidth,document.documentElement.scrollHeight],viewport:[innerWidth,innerHeight],dpr:devicePixelRatio,renderer:l.dataset.renderer,dataset:{...l.dataset},canvas:l.querySelectorAll('canvas').length,activeAnimations:l.getAnimations({subtree:true}).filter(a=>a.playState==='running').length,globalAnimations:document.getAnimations().filter(a=>a.playState==='running').length,perf:{...window.__qa},focus:document.activeElement.id};}''')
def contain_box(im):
 bx,by,bw,bh=im['box'];nw,nh=im['natural'];sc=min(bw/nw,bh/nh)
 if abs(bw/bh-nw/nh)<.01:return bx,by,bw,bh
 assert im['fit']=='contain',im
 return bx+(bw-nw*sc)/2,by+(bh-nh*sc)/2,nw*sc,nh*sc

def verify_layout(s,touch,prior=False):
 assert s['view']=='city' and s['doc']==s['viewport'],s
 assert s['img'],s
 im=s['img'];x,y,w,h=contain_box(im);lx,ly,lw,lh=s['host'];nw,nh=im['natural'];sw=s['scroll'];reserved=s['topBleed'];usable=lh-reserved;sx=usable/nh if touch else min(lw/nw,usable/nh)
 assert [nw,nh]==[3072,1316],s
 assert abs(w-nw*sx)<1.65 and abs(h-nh*sx)<1.65,(s,(x,y,w,h),sx)
 assert y>=ly-1 and y+h<=ly+lh+1 and abs((w/h)/(nw/nh)-1)<.003,s
 bx,by,bw,bh=s['bottomField'];ex,ey,ew,eh=s['bottomEdge'];assert s['washPointer']=='none' and max(abs(ex-x),abs(ew-w),abs(ey-y-h),abs(by-y-h))<1,('bottom matte/source misregistration',s)
 assert bx<=lx+.75 and bx+bw>=lx+lw-.75 and abs(by+bh-s['bottom'][1]-s['bottom'][3])<1 and abs(ey+eh-by-bh)<1,('bottom matte does not fill menu area',s)
 assert len(s['dockSlots'])==4 and all(q[1]>=s['bottom'][1]-.75 and q[1]+q[3]<=s['viewport'][1]+.75 for q in s['dockSlots']),('menu circles clipped',s)
 assert abs(ly-s['top'][1]-s['top'][3])<1 and abs(y-(ly+reserved))<1 and y+h<=s['bottom'][1]+1,('gap or art obscured by HUD',s,(x,y,w,h))
 mx,my,mw,mh=s['matte'];assert max(abs(mx-x),abs(mw-w),abs(my-ly),abs(my+mh-y))<1,('matte does not join the top rail or exact source edge',s)

 if w>lw+1:
  assert touch and s['dataset']['cityRig']=='bounded-original' and sw['overflow'] in ('hidden','clip') and sw['touch']=='none' and abs(sw['max']-(w-lw))<2.5,('bounded extent',s)
  assert abs(x-(lx-sw['x']))<2 and -1<=sw['x']<=sw['max']+1,('art versus scroll origin',s)
 else:
  assert sw['max']<=1 and abs(sw['x'])<1 and x>=lx-1 and x+w<=lx+lw+1,('whole image should not scroll',s)
 assert abs(sw['native'])<.01 and sw['dims'][1]<=sw['client'][1]+1,('native or vertical scroll exposed',s)
 if w<lw-1:
  for i,rect in enumerate([(lx,y,x-lx,h),(x+w,y,lx+lw-x-w,h)]):
   side=s['sideMattes'][i];assert not side['hidden'] and 'gradient' in side['paint'] and max(abs(a-b) for a,b in zip(side['box'],rect))<1,('unfilled desktop gutter',s)
   cap=s['sideCaps'][i];assert not cap['hidden'] and abs(cap['box'][1]+cap['box'][3]-y)<1,('gutter top does not meet HUD',s)
 else:
  assert all(q['hidden'] for q in s['sideMattes']),('unneeded matte',s)
 assert s['renderer']=='static' and 'phase' not in s['dataset'] and 'pan' not in s['dataset'],('old city camera/clock retained',s)
 assert s['canvas']==0 and s['activeAnimations']==0 and s['globalAnimations']==0,('city animation/canvas',s)
 if not prior:assert s['perf']['allGL']==0,('city acquired GPU context before entering other scenes',s)
 return [x,y,w,h]

def position(pg):
 return pg.evaluate("""()=>{const h=document.querySelector('#landscape'),c=h.querySelector('.city-scroll-content'),a=h.getBoundingClientRect(),b=c.getBoundingClientRect(),i=h.querySelector('.city-original-art').getBoundingClientRect();return {x:a.x-b.x,max:Math.max(0,b.width-a.width),native:h.scrollLeft,covered:i.x<=a.x+.75&&i.right>=a.right-.75,host:[a.x,a.width],image:[i.x,i.width]}}""")
def check_position(pg):
 p=position(pg);assert abs(p['native'])<.01 and -.1<=p['x']<=p['max']+.1,p
 if p['max']>1:assert p['covered'],('blank visible during held swipe',p)
 return p['x']

def touch_event(pg,cdp,kind,x,y):
 if cdp is not None:
  cdp.send('Input.dispatchTouchEvent',{'type':kind,'touchPoints':[] if kind=='touchEnd' else [{'x':x,'y':y,'id':1}]})
 else:
  # Linux WebKit exercises cancelable synthetic touch-list events in its actual engine, but
  # offers no CDP trusted drag injection. Real taps use touchscreen.
  return pg.evaluate("""([kind,x,y])=>{const host=document.querySelector('#landscape');if(kind==='touchStart')window.__qaTouchTarget=document.elementFromPoint(x,y)||host;const target=window.__qaTouchTarget||host,t={identifier:1,target,clientX:x,clientY:y,screenX:x,screenY:y,pageX:x,pageY:y};const end=kind==='touchEnd',event=new Event(kind.toLowerCase(),{bubbles:true,cancelable:true});Object.defineProperties(event,{touches:{value:end?[]:[t]},targetTouches:{value:end?[]:[t]},changedTouches:{value:[t]}});target.dispatchEvent(event);if(end)window.__qaTouchTarget=null;return event.defaultPrevented}""",[kind,x,y])

def swipe(pg,cdp,s,direction,distance=None,anchor=None,held_label=None):
 # Real browser touch stream in Chromium; engine-level synthetic touch-list events on
 # WebKit. Sample every held move before releasing, including overdrags.
 hx,hy,hw,hh=s['host'];y=hy+hh*.72
 if anchor:x,y=anchor
 else:x=hx+hw*(.85 if direction>0 else .15)
 amount=min(hw*.70,distance if distance is not None else hw*.70)
 end=max(hx+8,min(hx+hw-8,x-direction*amount));assert abs(end-x)>20
 start=s['scroll']['x'];touch_event(pg,cdp,'touchStart',x,y);series=[]
 for i in range(1,13):
  xx=x+(end-x)*i/12;prevented=touch_event(pg,cdp,'touchMove',xx,y);time.sleep(.018);series.append(check_position(pg))
  if cdp is None and s['scroll']['max']>1 and abs(xx-x)>=6:assert prevented,('WebKit touch move was not canceled',xx,x)
 at_release=check_position(pg)
 if held_label:
  held=snapshot(pg);assert abs(held['scroll']['x']-start)<.1
  source_check(pg,held,contain_box(held['img']),held_label)
 touch_event(pg,cdp,'touchEnd',end,y);time.sleep(.22);after=check_position(pg)
 assert abs(after-at_release)<.1,('unexpected post-release motion',at_release,after)
 return {'start':start,'atRelease':at_release,'settled':after,'heldSamples':len(series),'delta':after-start}

def edge(pg,cdp,direction):
 logs=[]
 for _ in range(15):
  s=snapshot(pg);goal=s['scroll']['max'] if direction>0 else 0
  if abs(s['scroll']['x']-goal)<=1:return s,logs
  logs.append(swipe(pg,cdp,s,direction))
 raise AssertionError(('touch swipe could not reach image edge',direction,logs,snapshot(pg)))

def bring_abode(pg,cdp,touch):
 for _ in range(10):
  s=snapshot(pg);b=next(b for b in s['buttons'] if 'abode' in str(b['aria']).lower());x,y,w,h=b['box'];hx,hy,hw,hh=s['host'];mid=x+w/2
  if hx+8<=mid<=hx+hw-8 and hy+8<=y+h/2<=hy+hh-8:return s,b
  assert touch and s['scroll']['max']>0,('entrance not visible',s)
  direction=1 if mid>hx+hw/2 else -1;swipe(pg,cdp,s,direction,distance=max(55,abs(mid-(hx+hw/2))))
 raise AssertionError(('Abode unreachable by real swipe',snapshot(pg)))

def source_check(pg,s,fit,label):
 shot=Image.open(io.BytesIO(pg.screenshot(scale='css'))).convert('RGB');shot.save(args.out/(label+'.png'))
 x,y,w,h=fit;im=s['img'];n=unquote(urlparse(im['src']).path.removeprefix('/ArkZone/')).lstrip('/');source=Image.open(io.BytesIO(files[n])).convert('RGB');
 hx,hy,hw,hh=s['host'];left=max(0,math.ceil(max(x,hx))+2);top=max(0,math.ceil(max(y,hy))+2);right=min(shot.width,math.floor(min(x+w,hx+hw))-2);bottom=min(shot.height,math.floor(min(y+h,hy+hh))-2);assert right>left and bottom>top
 a=shot.crop((left,top,right,bottom));scaleX=source.width/w;scaleY=source.height/h
 ref=source.transform(a.size,Image.Transform.AFFINE,(scaleX,0,(left-x)*scaleX,0,scaleY,(top-y)*scaleY),resample=Image.Resampling.BILINEAR)
 diff=ImageChops.difference(a,ref);ww,hh=a.size;pw=max(3,round(ww*.12));ph=max(3,round(hh*.12));corners=[]
 for b in [(0,0,pw,ph),(ww-pw,0,ww,ph),(0,hh-ph,pw,hh),(ww-pw,hh-ph,ww,hh)]:corners.append(round(sum(ImageStat.Stat(diff.crop(b)).mean)/3,2))
 mae=round(sum(ImageStat.Stat(diff).mean)/3,2);assert max(corners)<16 and mae<18,('native source pixel evidence',label,corners,mae,fit)
 # Compare actual RGB rows immediately above and below the original
 # source edge. The final matte row is registered to the source color ramp.
 # Skip the very outer 3 CSS px, where original side edges meet the matte.
 seam_top=math.floor(y)-2;source_top=math.ceil(y)+1;assert seam_top>=0 and source_top<shot.height
 diffs=[sum(abs(a-b) for a,b in zip(shot.getpixel((xx,seam_top)),shot.getpixel((xx,source_top))))/3 for xx in range(left+1,right-1)]
 seam_mean=round(sum(diffs)/len(diffs),2);seam_p95=round(sorted(diffs)[int(.95*(len(diffs)-1))],2)
 assert seam_mean<13 and seam_p95<30,('visible top-edge color discontinuity',label,seam_mean,seam_p95)
 sides={}
 for key,edge_x,direction in [('left',x,-1),('right',x+w,1)]:
  if (edge_x-hx if direction<0 else hx+hw-edge_x)>4:
   outside=math.floor(edge_x)-2 if direction<0 else math.ceil(edge_x)+1
   inside=math.ceil(edge_x)+1 if direction<0 else math.floor(edge_x)-2
   diffs=[sum(abs(a-b) for a,b in zip(shot.getpixel((outside,yy)),shot.getpixel((inside,yy))))/3 for yy in range(top,bottom)]
   mean=round(sum(diffs)/len(diffs),2);p95=round(sorted(diffs)[int(.95*(len(diffs)-1))],2)
   sides[key]={'mean':mean,'p95':p95};assert mean<24 and p95<65,('visible side-matte seam',label,key,mean,p95)
 # Sample actual original last row and the first continuation row.
 # Exclude the existing circular ornaments themselves; they intentionally
 # paint over the matte, not the original city image.
 slots=s['dockSlots']
 def under_circle(xx,yy):
  return any(bx-2<=xx<=bx+bw+2 and by-2<=yy<=by+bh+2 for bx,by,bw,bh in slots)
 bb=math.floor(y+h)-2;mt=math.ceil(y+h)+1
 vals=[sum(abs(a-b) for a,b in zip(shot.getpixel((xx,bb)),shot.getpixel((xx,mt))))/3 for xx in range(left+1,right-1) if not under_circle(xx,mt)]
 assert vals,('no lower seam samples',s)
 bottom_seam={'mean':round(sum(vals)/len(vals),2),'p95':round(sorted(vals)[int(.95*(len(vals)-1))],2)}
 assert bottom_seam['mean']<18 and bottom_seam['p95']<36,('visible lower-source color seam',label,bottom_seam)
 # The previously exposed solid green shell must not occupy the band
 # between source bottom and the ornamental rail. Exclude actual icons.
 dy0=math.ceil(s['bottom'][1])+2;dy1=min(shot.height,math.floor(s['dockPlate'])-2)
 pixels=[shot.getpixel((xx,yy)) for yy in range(dy0,dy1,2) for xx in range(2,shot.width-2,3) if not under_circle(xx,yy)]
 assert pixels,('no exposed menu-band samples',s)
 green=sum(max(abs(c-ref) for c,ref in zip(p,(41,62,53)))<=6 for p in pixels)
 lum=sum(sum(p)/3 for p in pixels)/len(pixels)
 assert green/len(pixels)<.005 and lum>120,('old solid green bar visible',label,green,len(pixels),lum)
 return shot,{'bottomSeam':bottom_seam,'greenPixels':green,'menuSamples':len(pixels),'menuMeanRGB':round(lum,2),'sideSeams':sides,'topSeamMean':seam_mean,'topSeamP95':seam_p95,'scroll':s['scroll']['x'],'maxScroll':s['scroll']['max'],'source':n,'fit':[round(v,2) for v in fit],'native':im['natural'],'cornerMAE':corners,'fullMAE':mae}

def inside_button(pg,selector,mobile):
 loc=pg.locator(selector);r=(pg.locator('.abode-plaque').bounding_box() if selector=='.abode-entrance' else loc.bounding_box());assert r,selector;x=r['x']+r['width']/2;y=r['y']+r['height']/2
 assert loc.evaluate('(e,p)=>e.contains(document.elementFromPoint(...p))',[x,y]),(selector,r)
 if mobile:pg.touchscreen.tap(x,y)
 else:pg.mouse.click(x,y)

def exact_hit_regression(pg,mobile,positive=False):
 """Use original physical tap positions near the actual transparent gutter.
 Browser touch target adjustment is not allowed to snap these onto a sign."""
 pg.evaluate("""()=>{if(window.__alphaEntries===undefined){window.__alphaEntries=0;document.querySelector('#landscape').addEventListener('abode:enter',()=>window.__alphaEntries++)}}""")
 start=pg.evaluate('window.__alphaEntries')
 def click(x,y):
  if mobile:pg.touchscreen.tap(x,y)
  else:pg.mouse.click(x,y)
 def point(selector,u,v,nw,nh):
  r=pg.locator(selector).bounding_box();assert r
  return r['x']+r['width']*u/nw,r['y']+r['height']*v/nh
 host=pg.locator('#landscape').bounding_box()
 samples=[]
 for selector,coords,shape in [
     ('.abode-plaque',[(10,400),(35,40),(365,40),(365,400),(20,700)],(400,879)),
     ('.abode-cave',[(30,30),(100,250),(1200,30),(600,20),(10,550)],(1236,578)),
     ('.city-original-art',[(2207,550),(2248,620),(2202,775),(1998,635),(2255,590)],(3072,1316))]:
  for u,v in coords:
   x,y=point(selector,u,v,*shape)
   if not(host['x']+2<x<host['x']+host['width']-2 and host['y']+2<y<host['y']+host['height']-2):continue
   # Some source-space gaps can be covered by another genuine artwork;
   # assert the clear SVG negatives, not covered pieces of the original.
   if pg.evaluate("p=>!!document.elementFromPoint(...p)?.closest('.abode-entrance')",[x,y]):continue
   click(x,y);pg.wait_for_timeout(45)
   assert pg.locator('#ark-app').get_attribute('data-view')=='city' and pg.evaluate('window.__alphaEntries')==start,('transparent tap was target-adjusted',selector,u,v,x,y)
   samples.append([selector,u,v])
 assert len(samples)>=3,('insufficient transparent samples',samples)
 if positive:
  # Actual clicks on the baked rock and alpha silhouettes; each must open
  # exactly once, and Back must retain the same world registration.
  for selector,u,v,nw,nh in [('.city-original-art',2128,685,3072,1316),('.abode-cave',618,289,1236,578),('.abode-plaque',200,400,400,879)]:
   x,y=point(selector,u,v,nw,nh)
   if not(host['x']+2<x<host['x']+host['width']-2 and host['y']+2<y<host['y']+host['height']-2):continue
   assert pg.evaluate("p=>!!document.elementFromPoint(...p)?.closest('.abode-entrance')",[x,y]),(selector,u,v,'solid source not hittable')
   prior=pg.evaluate('window.__alphaEntries');pos=position(pg)['x'];click(x,y);pg.wait_for_function("document.querySelector('#ark-app').dataset.view==='abode'&&document.querySelector('#interior-landscape').dataset.sceneAssets==='ready'",timeout=30000)
   assert pg.evaluate('window.__alphaEntries')==prior+1
   inside_button(pg,'#back-to-city',mobile);pg.wait_for_function("document.querySelector('#ark-app').dataset.view==='city'")
   assert abs(position(pg)['x']-pos)<.75
 return samples

def measure(pg,label,seconds=1.15):
 a=pg.evaluate('JSON.parse(JSON.stringify(window.__qa))');time.sleep(seconds);b=pg.evaluate('JSON.parse(JSON.stringify(window.__qa))');d={k:b[k]-a[k] for k in a if k!='long'};d['long']=b['long'][len(a['long']):];print('IDLE',label,d,flush=True)
 assert not d['long'] and d['raf']==0 and d['requested']==0 and d['city2d']==0 and d['cityCtx']==0 and d['allGL']==0 and d['cityMut']==0 and d['timerFired']==0 and d['timerArmed']==0,('idle city render work',label,d)
 return d

def run(browser,label,w,h,dpr,touch,safe,simulate=0):
 ctx=browser.new_context(viewport={'width':w,'height':h},device_scale_factor=dpr,is_mobile=touch,has_touch=touch,reduced_motion='no-preference');pg=ctx.new_page();errors=[];req=[]
 pg.on('pageerror',lambda e:errors.append(str(e)));pg.on('response',lambda r:errors.append(f'{r.status} {r.url}') if r.status>=400 else None)
 pg.add_init_script('('+PROBE+')('+json.dumps({'safe':safe,'hz':simulate})+')')
 def route(r):
  if not r.request.url.startswith(URL):errors.append('outside request '+r.request.url);r.abort();return
  n=unquote(urlparse(r.request.url).path.removeprefix('/ArkZone/')).lstrip('/') or 'index.html';b=files.get(n);req.append(n);r.fulfill(status=200 if b is not None else 404,body=b or b'',content_type='text/javascript' if n.endswith('.js') else mimetypes.guess_type(n)[0] or 'application/octet-stream')
 pg.route('**/*',route)
 try:
  # Old accelerated phase override intentionally left in query: must no longer animate city.
  pg.goto(URL+'?scenePhase=0&sceneCycle=1&qiRenderer=canvas2d');pg.wait_for_function("document.querySelector('#asset-loader').hidden&&document.querySelector('#landscape').dataset.sceneAssets==='ready'",timeout=30000);pg.wait_for_timeout(250)
  s=snapshot(pg);fit=verify_layout(s,touch);shot,proof=source_check(pg,s,fit,label+'-initial');print('LAYOUT',label,json.dumps(proof),flush=True)
  cdp=ctx.new_cdp_session(pg) if touch and args.engine=='chromium' else None
  initial_hit=next(b for b in s['buttons'] if 'abode' in str(b['aria']).lower())
  hx,hy,hw,hh=s['host'];bx,by,bw,bh=initial_hit['box']
  assert bx>=hx-.75 and bx+bw<=hx+hw+.75 and by>=hy-.75 and by+bh<=hy+hh+.75,('initial target offscreen',s)
  if touch and s['scroll']['max']>1:
   a=pg.evaluate('JSON.parse(JSON.stringify(window.__qa))')
   left,lsteps=edge(pg,cdp,-1);lf=verify_layout(left,touch);assert abs(lf[0]-left['host'][0])<1.5;_,lp=source_check(pg,left,lf,label+'-left');left_held=[swipe(pg,cdp,snapshot(pg),-1,held_label=label+'-left-held-'+str(i)) for i in range(2)]
   right,rsteps=edge(pg,cdp,1);rf=verify_layout(right,touch);assert abs((rf[0]+rf[2])-(right['host'][0]+right['host'][2]))<1.5;_,rp=source_check(pg,right,rf,label+'-right');right_held=[swipe(pg,cdp,snapshot(pg),1,held_label=label+'-right-held-'+str(i)) for i in range(2)]
   work=pg.evaluate('JSON.parse(JSON.stringify(window.__qa))');work={k:work[k]-a[k] for k in a if k!='long'}
   assert all(v==0 for k,v in work.items() if k!='cityMut') and work['cityMut']<=12*(len(lsteps)+len(rsteps)),('unexpected custom render work during bounded swipes',work)
   proof['left']=lp;proof['right']=rp;proof['swipes']={'left':lsteps,'right':rsteps,'leftHeld':left_held,'rightHeld':right_held,'work':work};s=right;fit=rf
  else:
   if touch:proof['nativeNoOverflowSwipe']=swipe(pg,cdp,s,1)
   else:
    pg.mouse.move(hx+hw*.2,hy+hh*.7);pg.mouse.down();pg.mouse.move(hx+hw*.8,hy+hh*.7,steps=9);pg.mouse.up();pg.mouse.wheel(delta_x=900,delta_y=0);time.sleep(.22)
   ret=snapshot(pg);assert ret['scroll']['x']==0 and ret['scroll']['max']<=1 and all(abs(a-b)<.6 for a,b in zip(contain_box(ret['img']),fit)),('desktop/fitting landscape unexpectedly scrolls',ret)
   s=ret;fit=verify_layout(s,touch)
  shot,_=source_check(pg,s,fit,label+'-settled')
  idle=measure(pg,label);after=snapshot(pg);shot2=Image.open(io.BytesIO(pg.screenshot(scale='css'))).convert('RGB');x,y,ww,hh=fit;hx,hy,hw,hh=s['host'];region=(math.ceil(max(x,hx)),math.ceil(max(y,hy)),math.floor(min(x+ww,hx+hw)),math.floor(min(y+hh,hy+hh)));changed=ImageChops.difference(shot.crop(region),shot2.crop(region)).getbbox();assert changed is None,('old phase overrides still change city pixels',label,changed)
  s,hit=bring_abode(pg,cdp,touch);bw,bh=hit['box'][2:];assert min(bw,bh)>=43
  if touch and s['scroll']['max']>100:
   p=pg.locator('.abode-plaque').bounding_box();xx,yy,ww,hh=p['x'],p['y'],p['width'],p['height'];direction=1 if s['scroll']['x']<s['scroll']['max']-80 else -1
   g=swipe(pg,cdp,s,direction,distance=90,anchor=(xx+ww/2,yy+hh/2));assert snapshot(pg)['view']=='city' and abs(g['delta'])>5,('plaque hijacks swipe',g)
   proof['plaqueSwipe']=g;s,hit=bring_abode(pg,cdp,touch)
  proof['transparentHits']=exact_hit_regression(pg,touch,positive=label in ('desktop','phone','small','short-pc'))
  s=snapshot(pg);navStart=s['scroll']['x'];selector='#'+hit['id'] if hit['id'] else '.abode-entrance'
  def hidden_rotation():
   pg.set_viewport_size({'width':844,'height':390});pg.evaluate("()=>{for(const[k,v]of Object.entries({t:0,r:44,b:21,l:44}))document.documentElement.style.setProperty('--safe-'+k,v+'px')}")
   pg.wait_for_timeout(220);assert snapshot(pg)['scroll']['max']<=1
   pg.set_viewport_size({'width':w,'height':h});pg.evaluate("safe=>{for(const[k,v]of Object.entries(safe))document.documentElement.style.setProperty('--safe-'+k,v+'px')}",safe)
   pg.wait_for_timeout(220);assert abs(snapshot(pg)['scroll']['x']-navStart)<.75
  if label=='desktop':pg.locator(selector).focus();pg.keyboard.press('Enter')
  else:inside_button(pg,selector,touch)
  pg.wait_for_function("document.querySelector('#ark-app').dataset.view==='abode'&&document.querySelector('#interior-landscape').dataset.sceneAssets==='ready'",timeout=30000)
  assert pg.get_by_role('button',name='Cultivate',exact=True).is_visible()
  if label=='phone':hidden_rotation()
  inside_button(pg,'#back-to-city',touch);pg.wait_for_function("document.querySelector('#ark-app').dataset.view==='city'",timeout=10000);ret=snapshot(pg)
  assert abs(ret['scroll']['x']-navStart)<.75,('Abode reset scroll',label,navStart,ret);proof['abodeScroll']=[navStart,ret['scroll']['x']]
  inside_button(pg,'#open-character',touch);pg.wait_for_function("document.querySelector('#ark-app').dataset.view==='character'",timeout=15000);pg.wait_for_function("document.querySelector('#character-portrait-slot').dataset.artState==='ready'",timeout=15000)
  if label=='phone':hidden_rotation()
  inside_button(pg,'#back-from-character',touch);pg.wait_for_function("document.querySelector('#ark-app').dataset.view==='city'",timeout=10000);returned=snapshot(pg)
  assert abs(returned['scroll']['x']-navStart)<.75,('character reset scroll',label,navStart,returned);proof['characterScroll']=[navStart,returned['scroll']['x']]
  if label=='phone':proof['transparentAfterHiddenRotation']=exact_hit_regression(pg,touch)
  if label=='phone':
   pg.set_viewport_size({'width':844,'height':390});pg.evaluate("()=>{for(const[k,v]of Object.entries({t:0,r:44,b:21,l:44}))document.documentElement.style.setProperty('--safe-'+k,v+'px')}")
   pg.wait_for_timeout(200);rot=snapshot(pg);rf=verify_layout(rot,True,prior=True);_,rotProof=source_check(pg,rot,rf,'phone-rotate');proof['rotation']=rotProof
  assert not errors,errors
  if label=='desktop':proof['nativeRAFMedianMs']=round(pg.evaluate('window.__nativeCadence()'),2)
  print('PASS',label,'img',proof['fit'],'idle',idle,'hit',hit['box'],flush=True);return {**proof,'hit':hit,'idle':idle,'staticPixels':True,'simulatedRAFHz':simulate,'actualScreen':[w,h,dpr],'requests':len(req),'errors':errors}
 finally:ctx.close()
zero={'t':0,'r':0,'b':0,'l':0};cases=[('wide',1920,1080,1,False,zero,0),('desktop',1280,720,1,False,zero,0),('short-pc',1920,970,1,False,zero,0),('ultrawide',2560,1080,1,False,zero,0),('phone',390,844,3,True,{'t':47,'r':0,'b':34,'l':0},0),('small',320,568,2,True,{'t':20,'r':0,'b':20,'l':0},0),('notch',844,390,3,True,{'t':0,'r':44,'b':21,'l':44},0),('sim120',390,844,3,True,{'t':47,'r':0,'b':34,'l':0},120)]
results={}
with sync_playwright() as pw:
 b=(pw.chromium.launch(executable_path=args.browser,headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']) if args.engine=='chromium' else pw.webkit.launch(executable_path=args.browser,headless=True))
 try:
  for case in cases:
   if case[0] not in args.cases:continue
   try:results[case[0]]=run(b,*case)
   except Exception as e:print('FAIL',case[0],repr(e),flush=True);results[case[0]]={'error':repr(e)}
 finally:b.close()
(args.out/'results.json').write_text(json.dumps(results,indent=2),encoding='utf8')

if any('error' in v for v in results.values()):raise SystemExit(1)
