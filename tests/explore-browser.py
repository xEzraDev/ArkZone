#!/usr/bin/env python3
"""Independent browser acceptance for Explore against an already-served build.
Install Python playwright + Pillow, then playwright install chromium webkit.
Set CHROMIUM_EXECUTABLE / WEBKIT_EXECUTABLE only for custom installs.
Run: python tests/explore-browser.py --url http://127.0.0.1:4173/ --out-dir /tmp/arkzone-explore-qa
Chromium touch is trusted CDP; WebKit uses emulated native taps, not physical iPhone.
Read-only scene snapshot; no simulation actions or teleportation.
"""
import argparse, collections, hashlib, io, json, math, os, statistics, time
from pathlib import Path
from PIL import Image, ImageChops, ImageStat
from playwright.sync_api import sync_playwright

BASE='http://127.0.0.1:4173/'
ROOT=Path.cwd()/'qa-explore-browser-output'
CHROME=os.environ.get('CHROMIUM_EXECUTABLE')
WEBKIT=os.environ.get('WEBKIT_EXECUTABLE')
def wait(pg,expr,timeout=30000):
    pg.wait_for_function(expr,timeout=timeout)
def wait_time(pg,ms,det=False):
    if det: pg.clock.run_for(ms)
    else: pg.wait_for_timeout(ms)
def snapshot(pg):
    # Read-only diagnostic event/function exposed by the world for accessibility/testing.
    return pg.evaluate("""() => {
      const n=document.querySelector('#explore-scene');
      if(!n)return null;
      if(n.exploreSnapshot)return n.exploreSnapshot;
      let out=null;
      for (const name of ['arkzone:explore-inspect','explore:inspect','explore:inspect-state','explore:snapshot']) {
        n.dispatchEvent(new CustomEvent(name,{detail:{receive:s=>out=s,callback:s=>out=s}}));
        if(out) return out;
      }
      for(const name of ['__arkExplore','__arkzoneExplore','__arkZoneExplore','__exploreQA','__arkExploreSnapshot']){
         let obj=window[name];if(typeof obj==='function')return obj(); if(obj?.snapshot)return obj.snapshot();if(obj?.getSnapshot)return obj.getSnapshot();
      }
      const k=n.dataset;
      for(const a of ['snapshot','state','inspect'])if(k[a]){try{return JSON.parse(k[a])}catch{}}
      return {dataset:{...k},hud:Object.fromEntries(['explore-hp-text','explore-kills','explore-stones','explore-location','explore-status','explore-discovery'].map(id=>[id,document.getElementById(id)?.textContent]))};
    }""")
def pos(s):
    if s.get('state'):s=s['state']
    if s.get('player'):
        p=s['player'];return (float(p.get('x',p.get('position',{}).get('x'))),float(p.get('y',p.get('z',p.get('position',{}).get('y',p.get('position',{}).get('z'))))))
    d=s.get('dataset',{})
    return float(d.get('x',d.get('playerX'))),float(d.get('y',d.get('playerY')))
def dist(a,b):return math.hypot(a[0]-b[0],a[1]-b[1])
def box(pg,selector):
    return pg.locator(selector).bounding_box()
def rect_overlap(a,b):
    if not a or not b:return 0
    return max(0,min(a['x']+a['width'],b['x']+b['width'])-max(a['x'],b['x']))*max(0,min(a['y']+a['height'],b['y']+b['height'])-max(a['y'],b['y']))
def screenshot(pg,folder,label):
    name=folder/(label+'.png');pg.screenshot(path=str(name),timeout=90000)
    im=Image.open(name).convert('RGB');d={'path':str(name),'size':list(im.size),'sha256':hashlib.sha256(name.read_bytes()).hexdigest(),'mean':list(ImageStat.Stat(im).mean),'std':list(ImageStat.Stat(im).stddev)}
    if pg.locator('#explore-scene').is_visible():
        b=box(pg,'#explore-canvas');v=pg.viewport_size;rx,ry=im.width/v['width'],im.height/v['height']
        # Clear center strip, below title/minimap and above HP/joystick.
        crop=im.crop((int((b['x']+b['width']*.22)*rx),int((b['y']+b['height']*.29)*ry),int((b['x']+b['width']*.78)*rx),int((b['y']+b['height']*.39)*ry)))
        pix=list(crop.getdata());d['worldBlackFraction']=sum(max(x)<=4 for x in pix)/len(pix);d['worldMean']=list(ImageStat.Stat(crop).mean)
        if label!='failure':assert d['worldBlackFraction']<.2 and max(d['worldMean'])>25,('actual world pixels missing/black',label,d)
    return d
def visible_geometry(pg):
    return pg.evaluate("""()=>{const e=id=>document.getElementById(id),box=n=>{const r=n.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}};const c=e('explore-canvas'),o=e('explore-overlay'),s=e('explore-scene');
      const app=e('ark-app'),dock=app.querySelector('.bottom-rail');
      return {view:[innerWidth,innerHeight],doc:[document.documentElement.scrollWidth,document.documentElement.scrollHeight],dpr:devicePixelRatio,app:box(app),scene:box(s),canvas:box(c),dock:box(dock),dockDisplay:getComputedStyle(dock).display,gridRows:getComputedStyle(app).gridTemplateRows,visualHeight:visualViewport?.height??innerHeight,touchViewportHeight:app.style.getPropertyValue('--explore-viewport-height'),native:[c.width,c.height],overlayNative:[o.width,o.height],minimap:box(e('explore-map')),status:box(e('explore-status')),focus:document.activeElement?.id,rects:Object.fromEntries(['explore-back','explore-joystick','explore-entry','explore-hp','explore-discovery'].map(id=>[id,box(e(id))]))};}""")
def assert_active_layout(pg,g=None):
    g=g or visible_geometry(pg)
    assert g['dockDisplay']=='none' and g['dock']['h']==0,('active dock still reserves or paints space',g)
    assert pg.locator('.explore-zoom,[id^=explore-zoom]').count()==0 and 'zoom' not in pg.locator('.explore-desktop-guide').inner_text().lower() and 'zoom' not in snapshot(pg), 'obsolete player zoom controls/state still present'
    assert len(g['gridRows'].split())==2,('implicit extra dock row',g)
    assert abs(g['scene']['y']+g['scene']['h']-(g['app']['y']+g['app']['h']))<.8,g
    assert abs(g['canvas']['y']+g['canvas']['h']-(g['app']['y']+g['app']['h']))<.8,g
    assert g['doc']==g['view'],('document overflow',g)
    if g['touchViewportHeight']:
        assert abs(g['app']['h']-g['visualHeight'])<=1.1,('stale mobile viewport',g)
    names=['#explore-back','.explore-location','.explore-minimap','.explore-combat-hud']
    if pg.locator('#explore-joystick').is_visible():names.append('#explore-joystick')
    rects={s:box(pg,s) for s in names}
    for i,a in enumerate(names):
        assert rects[a],('missing control',a)
        for b in names[i+1:]:
            assert rect_overlap(rects[a],rects[b])<1,('overlapped battlefield controls',a,b,rects)
    return g
def assert_selection_layout(pg):
    g=pg.evaluate("""()=>{const root=document.querySelector('#ark-app'),panel=document.querySelector('#explore-select'),dock=root.querySelector('.bottom-rail');const rect=e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,bottom:r.bottom}};const style=getComputedStyle(panel);return {view:[innerWidth,innerHeight],doc:[document.documentElement.scrollWidth,document.documentElement.scrollHeight],app:rect(root),panel:rect(panel),dock:rect(dock),dockDisplay:getComputedStyle(dock).display,gridRows:getComputedStyle(root).gridTemplateRows,visualHeight:visualViewport?.height??innerHeight,touchViewportHeight:root.style.getPropertyValue('--explore-viewport-height'),scrollHeight:panel.scrollHeight,clientHeight:panel.clientHeight,scrollWidth:panel.scrollWidth,clientWidth:panel.clientWidth,padBottom:parseFloat(style.paddingBottom),pan:getComputedStyle(panel).touchAction};}""")
    assert g['dockDisplay']=='none' and g['dock']['h']==0,('selection dock still visible',g)
    assert len(g['gridRows'].split())==2,('selection has a phantom dock row',g)
    assert abs(g['panel']['bottom']-g['app']['bottom'])<.8 and g['doc']==g['view'],('selection does not fill its viewport',g)
    assert g['scrollWidth']<=g['clientWidth']+1,('selection horizontal overflow',g)
    if g['touchViewportHeight']:
        assert abs(g['app']['h']-g['visualHeight'])<=1.1 and 'pan-y' in g['pan'],g
    for selector in ('#explore-select-back','#explore-start'):
        control=pg.locator(selector);control.scroll_into_view_if_needed();b=control.bounding_box()
        assert b and b['width']>=44 and b['height']>=44,(selector,b,g)
        assert b['x']>=-.5 and b['y']>=g['panel']['y']-.5 and b['x']+b['width']<=g['view'][0]+.5 and b['y']+b['height']<=g['panel']['bottom']+.5,(selector,b,g)
    pg.locator('#explore-select-back').scroll_into_view_if_needed()
    return g

def selection_resize_check(pg,sizes):
    original=pg.viewport_size;result=[]
    pg.evaluate("()=>{const app=document.getElementById('ark-app');app.style.setProperty('--safe-l','20px');app.style.setProperty('--safe-r','20px');app.style.setProperty('--safe-b','21px')}")
    try:
        for w,h in sizes:
            pg.set_viewport_size({'width':w,'height':h});pg.wait_for_timeout(200);g=assert_selection_layout(pg)
            assert g['padBottom']>=29,g
            assert pg.locator('#explore-select-back').bounding_box()['x']>=20,g
            result.append(g)
    finally:
        pg.evaluate("()=>{const app=document.getElementById('ark-app');for(const v of ['--safe-l','--safe-r','--safe-b'])app.style.removeProperty(v)}")
        pg.set_viewport_size(original);pg.wait_for_timeout(150)
    return result

def boot(pg,url=BASE):
    pg.goto(url,wait_until='domcontentloaded')
    wait(pg,"()=>document.querySelector('#asset-loader')?.hidden && document.querySelector('#ark-app')?.dataset.view==='city'",40000)
def start(pg):
    pg.locator('#explore-entry').click();wait(pg,"()=>!document.getElementById('explore-select').hidden")
    pg.locator('#explore-start').click();wait(pg,"()=>!document.getElementById('explore-scene').hidden && document.querySelector('#explore-canvas').width>100",40000)
def hold(pg,keys,ms,det=False):
    if isinstance(keys,str):keys=[keys]
    for k in keys:pg.keyboard.down(k)
    try:wait_time(pg,ms,det)
    finally:
        for k in reversed(keys):pg.keyboard.up(k)
def keyboard_check(pg,det=False):
    p0=pos(snapshot(pg));points=[p0];actual=[]
    for key,axis,sign in [('d',0,1),('a',0,-1),('w',1,-1),('s',1,1)]:
        old=pos(snapshot(pg));hold(pg,key,250,det);new=pos(snapshot(pg));points.append(new);actual.append((key,(new[axis]-old[axis])*sign))
    wait_time(pg,300,det);p5=pos(snapshot(pg));points.append(p5)
    # A precisely traced entrance can have a real fence on one side. Require
    # both axes to respond somewhere, no reverse movement and no held key drift.
    assert max(v for k,v in actual if k in ('a','d'))>1 and max(v for k,v in actual if k in ('w','s'))>1,('manual movement failed on an open axis',actual)
    assert min(v for k,v in actual)>-2,('movement reversed the held direction',actual)
    assert dist(points[-2],p5)<1.5,('stuck key after release',points)
    return {'positions':points,'axisProjection':actual}
def scale_state(pg):
    state=snapshot(pg)
    return {'camera':state['camera']['scale'],'browser':pg.evaluate('()=>({scale:visualViewport?.scale??1,x:scrollX,y:scrollY,w:innerWidth,h:innerHeight})')}

def wheel_check(pg):
    c=box(pg,'#explore-canvas');x=c['x']+c['width']*.5;y=c['y']+c['height']*.5
    start=scale_state(pg);pg.mouse.move(x,y)
    for delta in (-240,240):
        pg.mouse.wheel(0,delta);pg.wait_for_timeout(120);assert scale_state(pg)==start,('wheel changed framing/page',start,scale_state(pg))
    pg.keyboard.down('Control')
    try:
        pg.mouse.wheel(0,-240);pg.mouse.wheel(0,240);pg.wait_for_timeout(150)
        assert scale_state(pg)==start,('Ctrl-wheel changed framing/page',start,scale_state(pg))
    finally:pg.keyboard.up('Control')
    return start
def resize_check(pg,sizes,folder):
    old=pg.viewport_size;result=[]
    pg.evaluate("()=>{const app=document.getElementById('ark-app');app.style.setProperty('--safe-l','20px');app.style.setProperty('--safe-r','20px');app.style.setProperty('--safe-b','21px')}")
    try:
        for w,h in sizes:
            pg.set_viewport_size({'width':w,'height':h});pg.wait_for_timeout(220)
            g=assert_active_layout(pg);assert g['doc']==g['view'],('document overflow',g)
            b=g['rects']['explore-back'];assert b['w']>=44 and b['h']>=44 and b['x']>=19.5 and b['y']>=-.5 and b['x']+b['w']<=w-19.5 and b['y']+b['h']<=h+.5,('clipped back target',g)
            if pg.locator('#explore-joystick').is_visible():
                j=g['rects']['explore-joystick'];assert j['w']>=44 and j['h']>=44 and j['x']>=19.5 and j['y']+j['h']<=h-20.5,('joystick unsafe inset',g)
            result.append({'geometry':g,'scale':scale_state(pg),'screenshot':screenshot(pg,folder,f'resize-{w}x{h}')})
    finally:
        pg.evaluate("()=>{const app=document.getElementById('ark-app');for(const v of ['--safe-l','--safe-r','--safe-b'])app.style.removeProperty(v)}")
        pg.set_viewport_size(old);pg.wait_for_timeout(220)
    return result
def runtime_frames(pg,ms=2200):
    return pg.evaluate("""async ms=>{
      const f=[];let t0=performance.now();let prev=t0, long=0;let ob;
      try{ob=new PerformanceObserver(es=>{long+=es.getEntries().length});ob.observe({type:'longtask',buffered:false})}catch{}
      await new Promise(resolve=>{function frame(now){f.push(now-prev);prev=now;if(now-t0>=ms){resolve();}else requestAnimationFrame(frame)}requestAnimationFrame(frame)});
      ob?.disconnect();const sorted=f.slice(1).sort((a,b)=>a-b),q=p=>sorted[Math.min(sorted.length-1,Math.floor(sorted.length*p))];return {samples:sorted.length,medianMs:q(.5),p95Ms:q(.95),maxMs:sorted.at(-1),fps:1000*sorted.length/sorted.reduce((a,b)=>a+b,0),longTasks:long};}""",ms)
def touch_event(cdp,type,points):
    cdp.send('Input.dispatchTouchEvent',{'type':type,'touchPoints':[{'id':i+1,'x':p[0],'y':p[1]} for i,p in enumerate(points)]})
def open_path_vector(pg):
    ss=snapshot(pg);p=pos(ss);path=next(iter(ss['map']['routes'].values()))
    target=next((q for q in path if dist(p,(q['x'],q['y']))>30),path[-1]);dx,dy=target['x']-p[0],target['y']-p[1];length=math.hypot(dx,dy)
    return (dx/length,dy/length) if length>0 else (1,0)

def trusted_touch_joystick(pg,ctx):
    cdp=ctx.new_cdp_session(pg);b=box(pg,'#explore-joystick');x=b['x']+b['width']/2;y=b['y']+b['height']/2;ux,uy=open_path_vector(pg)
    # CDP command transport can itself take several ticks on a low-end
    # machine; the query before Input.dispatchTouchEvent is not the release
    # event. Capture its exact trusted browser delivery position instead.
    # Keep the existing 11.5 pixel event-to-sample and 1.5px settled limits.
    pg.evaluate("""()=>{window.__realJoyRelease=null;
        const receive=e=>{if(!e.isTrusted||window.__realJoyRelease)return;
          const p=document.querySelector('#explore-scene')?.exploreSnapshot?.state?.player;
          if(p)window.__realJoyRelease={x:p.x,y:p.y,type:e.type};
        };
        document.addEventListener('pointerup',receive,{capture:true,passive:true,once:true});
        document.addEventListener('touchend',receive,{capture:true,passive:true,once:true});
    }""")
    p0=pos(snapshot(pg));touch_event(cdp,'touchStart',[(x,y)]);touch_event(cdp,'touchMove',[(x+ux*b['width']*.35,y+uy*b['width']*.35)])
    pg.wait_for_timeout(350);p1=pos(snapshot(pg));touch_event(cdp,'touchEnd',[])
    pg.wait_for_function('()=>Boolean(window.__realJoyRelease)',timeout=10000)
    received=pg.evaluate('window.__realJoyRelease');at_event=(received['x'],received['y'])
    released=pos(snapshot(pg));pg.wait_for_timeout(350);p2=pos(snapshot(pg))
    assert dist(p0,p1)>2 and dist(at_event,released)<=11.5 and dist(released,p2)<1.5,('trusted touch movement or release failure',p0,p1,at_event,released,p2)
    touch_event(cdp,'touchStart',[(x,y)]);touch_event(cdp,'touchMove',[(x-ux*b['width']*.35,y-uy*b['width']*.35)]);pg.wait_for_timeout(250);touch_event(cdp,'touchCancel',[])
    q=pos(snapshot(pg));pg.wait_for_timeout(350);r=pos(snapshot(pg));assert dist(q,r)<1.5,('touch cancellation stuck movement',q,r)
    return {'transportBeforeReleasePixels':dist(p1,at_event),'eventToSamplePixels':dist(at_event,released),'positions':[p0,p1,released,p2,q,r],'trusted':True}
def trusted_multitouch(pg,ctx):
    cdp=ctx.new_cdp_session(pg);c=box(pg,'#explore-canvas');x=c['x']+c['width']*.5;y=c['y']+c['height']*.35
    j=box(pg,'#explore-joystick');jx=j['x']+j['width']/2;jy=j['y']+j['height']/2;ux,uy=open_path_vector(pg);drag=(jx+ux*j['width']*.34,jy+uy*j['width']*.34)
    pg.evaluate("""()=>{window.__touchEvents=[];for(const type of ['pointerdown','pointermove','pointerup','pointercancel','lostpointercapture'])document.getElementById('explore-scene').addEventListener(type,e=>window.__touchEvents.push({type,id:e.pointerId,target:e.target.id,x:e.clientX,y:e.clientY,trusted:e.isTrusted}),{passive:true,capture:true})}""")
    def send(typ,pts):cdp.send('Input.dispatchTouchEvent',{'type':typ,'touchPoints':[{'id':i,'x':a,'y':b} for i,a,b in pts]})
    def unchanged(initial):assert scale_state(pg)==initial,('multi-touch changed framing/page',initial,scale_state(pg))
    starts=[(1,x-35,y),(2,x+35,y)];targets=pg.evaluate("(p)=>p.map(x=>document.elementFromPoint(x[1],x[2])?.id)",starts)
    assert all(t in ('explore-canvas','explore-scene') for t in targets),('two-finger points not on world',targets,starts)
    initial=scale_state(pg);results=[]
    for order in (1,2):
        p0=pos(snapshot(pg));send('touchStart',starts)
        for d in (40,50,60,70,30):
            send('touchMove',[(1,x-d,y),(2,x+d,y)]);pg.wait_for_timeout(35);unchanged(initial)
        assert dist(p0,pos(snapshot(pg)))<1.5,'two world touches moved actor'
        remaining=2 if order==1 else 1;send('touchEnd',[(order,x+(30 if order==2 else -30),y)])
        lastDown=pg.evaluate("window.__touchEvents.filter(e=>e.type==='pointerdown').length");send('touchMove',[(remaining,x+(50 if remaining==2 else -50),y+20)]);pg.wait_for_timeout(100);unchanged(initial);assert dist(p0,pos(snapshot(pg)))<1.5
        assert pg.evaluate("window.__touchEvents.filter(e=>e.type==='pointerdown').length")==lastDown,('test reintroduced lifted finger',order)
        send('touchEnd',[]);pg.wait_for_timeout(90)
        # Starting a second finger while the joystick is held must cancel the
        # first pointer immediately; the surviving finger never restarts it.
        send('touchStart',[(1,jx,jy)]);send('touchMove',[(1,*drag)]);pg.wait_for_timeout(160)
        send('touchStart',[(1,*drag),(2,x,y)]);pg.wait_for_timeout(100);frozen=pos(snapshot(pg));pg.wait_for_timeout(230);assert dist(frozen,pos(snapshot(pg)))<1.5,('second touch did not cancel joystick',order,frozen,pos(snapshot(pg)))
        send('touchMove',[(1,drag[0]+5,drag[1]+5),(2,x+35,y-20)]);pg.wait_for_timeout(100);unchanged(initial);assert dist(frozen,pos(snapshot(pg)))<1.5
        release=(1,drag[0]+5,drag[1]+5) if order==1 else (2,x+35,y-20)
        send('touchEnd',[release]);left=(2,x+45,y-10) if order==1 else (1,drag[0]-8,drag[1]+8)
        send('touchMove',[left]);pg.wait_for_timeout(160);unchanged(initial);assert dist(frozen,pos(snapshot(pg)))<1.5,('retained finger restarted joystick',order)
        send('touchEnd',[]);pg.wait_for_timeout(100);unchanged(initial)
        results.append({'firstLift':order,'fixedScale':initial,'cancelledJoystick':True})
    # A fresh single-finger touch is not permanently locked after either order.
    recover=trusted_touch_joystick(pg,ctx)
    assert all(e['trusted'] for e in pg.evaluate('window.__touchEvents'))
    return {'orders':results,'freshTouchRecovery':recover,'events':pg.evaluate('window.__touchEvents')}
def launch_default(pw):
    # Normal browser choice for real user-like gameplay. Explicit tests for
    # software GL/context loss continue using the forced software launcher.
    return pw.chromium.launch(**({'executable_path':CHROME} if CHROME else {}),headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
def launch(pw,engine):
    if engine=='chromium':return pw.chromium.launch(**({'executable_path':CHROME} if CHROME else {}),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    return pw.webkit.launch(**({'executable_path':WEBKIT} if WEBKIT else {}),headless=True)
def browser_run(pw,engine,kind,url,folder,record_video=True):
    folder.mkdir(parents=True,exist_ok=True)
    b=launch(pw,engine); opts={}
    if kind=='mobile':opts.update(pw.devices['iPhone 13']);opts['device_scale_factor']=1
    else:opts.update(viewport={'width':1366,'height':768},device_scale_factor=1)
    if engine=='chromium' and record_video:
        opts.update(record_video_dir=str(folder),record_video_size={'width':1366 if kind=='desktop' else 390,'height':768 if kind=='desktop' else 844})
    c=b.new_context(**opts);pg=c.new_page(); errors=[];console=[];requests=[];result={};failure=None
    pg.on('pageerror',lambda e:errors.append(str(e)))
    pg.on('console',lambda m:console.append({'type':m.type,'text':m.text}) if m.type in ['warning','error'] else None)
    pg.on('requestfailed',lambda r:requests.append({'url':r.url,'failure':r.failure}))
    try:
        boot(pg,url);assert pg.locator('.bottom-rail').is_visible();result['lobby']=screenshot(pg,folder,'lobby')
        pg.locator('#explore-entry').click(); wait(pg,"()=>!document.getElementById('explore-select').hidden");result['selection_layout']=assert_selection_layout(pg);result['map_selection']=screenshot(pg,folder,'map-selection');result['selection_resized']=selection_resize_check(pg,[(320,568),(375,667),(390,620),(390,740),(390,844),(430,932),(844,390),(568,320)] if kind=='mobile' else [(1280,720),(1920,1080)])
        pg.locator('#explore-start').click();wait(pg,"()=>!document.getElementById('explore-scene').hidden && document.querySelector('#explore-canvas').width>100",40000)
        pg.wait_for_timeout(1000);result['start_snapshot']=snapshot(pg);mask=result['start_snapshot']['map']['collisionMask'];assert mask and mask['width']*mask['scale']==result['start_snapshot']['map']['width'] and mask['height']*mask['scale']==result['start_snapshot']['map']['height'],('missing precise map collision authority',mask);result['game_start']=screenshot(pg,folder,'game-start');result['geometry']=assert_active_layout(pg)
        if kind=='desktop':result['keyboard']=keyboard_check(pg);result['wheel']=wheel_check(pg)
        elif engine=='chromium':result['touch']=trusted_touch_joystick(pg,c);result['multitouch']=trusted_multitouch(pg,c)
        else:
            # Native WebKit taps exercise the retained controls; real CDP
            # multifinger checks run in the Chromium mobile context.
            initial=scale_state(pg);pg.locator('#explore-canvas').tap(position={'x':box(pg,'#explore-canvas')['width']*.5,'y':box(pg,'#explore-canvas')['height']*.5});pg.wait_for_timeout(150);assert scale_state(pg)==initial;result['fixed_webkit_scale']=initial
        result['runtime_frames']=runtime_frames(pg)
        result['resized']=resize_check(pg,[(320,568),(375,667),(390,620),(390,740),(390,844),(430,932),(844,390),(568,320)] if kind=='mobile' else [(1280,720),(1920,1080)],folder)
        result['end_snapshot']=snapshot(pg);result['game_end']=screenshot(pg,folder,'game-end')
        assert not pg.locator('#explore-back').is_disabled(),'entrance control exercise should remain out of combat'
        pg.locator('#explore-back').click();assert pg.locator('#explore-select').is_visible();result['selection_after_return']=assert_selection_layout(pg);assert pg.locator('#explore-load-state').inner_text()=='' and pg.locator('#explore-start').is_enabled();result['selection_return']=screenshot(pg,folder,'selection-return')
        pg.locator('#explore-select-back').click();assert pg.locator('#explore-entry').is_visible() and pg.locator('.bottom-rail').is_visible()
        assert pg.locator('#ark-app').evaluate("e=>e.style.getPropertyValue('--explore-viewport-height')")=='' 
        # The original city viewport and cave do not inherit Explore's removed
        # dock track or visual-viewport override.
        pg.locator('.abode-entrance').focus();pg.keyboard.press('Enter')
        wait(pg,"()=>document.querySelector('#ark-app').dataset.view==='abode'")
        assert pg.locator('.bottom-rail').is_visible()
        result['dockRestored']=True;result['selectionDockHidden']=True
        assert not errors,errors
        result['status']='PASS'
    except Exception as e:
        failure=e;result['status']='FAIL';result['error']=repr(e)
        try:result['failure_snapshot']=snapshot(pg);screenshot(pg,folder,'failure')
        except:pass
    finally:
        result['errors']=errors;result['console']=console;result['failed_requests']=requests
        video=pg.video
        c.close()
        if video:
            try:video.save_as(str(folder/'playtest.webm'));result['video']=str(folder/'playtest.webm')
            except Exception as e:result['video_error']=str(e)
        b.close();(folder/'report.json').write_text(json.dumps(result,indent=2))
    print(engine,kind,result['status'],str(result.get('error','')),flush=True)
    return result
def main():
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--url',default=BASE);parser.add_argument('--out-dir','--out',dest='out',default=str(ROOT/'browser'));parser.add_argument('--case',choices=['desktop','mobile-chromium','mobile-webkit','all'],default='all');parser.add_argument('--no-video',action='store_true',help='Skip video recording for a lighter functional regression run.');args=parser.parse_args()
    target=Path(args.out)
    with sync_playwright() as pw:
        cases=[('chromium','desktop','desktop'),('chromium','mobile','mobile-chromium'),('webkit','mobile','mobile-webkit')]
        result={}
        for engine,kind,label in cases:
            if args.case in ('all',label):result[label]=browser_run(pw,engine,kind,args.url,target/label,record_video=not args.no_video)
    (target/'summary.json').write_text(json.dumps(result,indent=2))
    return all(r.get('status')=='PASS' for r in result.values())
if __name__=='__main__':raise SystemExit(0 if main() else 1)

