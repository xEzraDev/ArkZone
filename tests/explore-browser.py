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
      return {dataset:{...k},hud:Object.fromEntries(['explore-hp-text','explore-kills','explore-stones','explore-location','explore-status','explore-discovery','explore-zoom-level'].map(id=>[id,document.getElementById(id)?.textContent]))};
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
      return {view:[innerWidth,innerHeight],doc:[document.documentElement.scrollWidth,document.documentElement.scrollHeight],dpr:devicePixelRatio,app:box(app),scene:box(s),canvas:box(c),dock:box(dock),dockDisplay:getComputedStyle(dock).display,gridRows:getComputedStyle(app).gridTemplateRows,visualHeight:visualViewport?.height??innerHeight,touchViewportHeight:app.style.getPropertyValue('--explore-viewport-height'),native:[c.width,c.height],overlayNative:[o.width,o.height],minimap:box(e('explore-map')),status:box(e('explore-status')),focus:document.activeElement?.id,rects:Object.fromEntries(['explore-back','explore-joystick','explore-zoom-in','explore-zoom-out','explore-entry','explore-hp','explore-discovery'].map(id=>[id,box(e(id))]))};}""")
def assert_active_layout(pg,g=None):
    g=g or visible_geometry(pg)
    assert g['dockDisplay']=='none' and g['dock']['h']==0,('active dock still reserves or paints space',g)
    assert len(g['gridRows'].split())==2,('implicit extra dock row',g)
    assert abs(g['scene']['y']+g['scene']['h']-(g['app']['y']+g['app']['h']))<.8,g
    assert abs(g['canvas']['y']+g['canvas']['h']-(g['app']['y']+g['app']['h']))<.8,g
    assert g['doc']==g['view'],('document overflow',g)
    if g['touchViewportHeight']:
        assert abs(g['app']['h']-g['visualHeight'])<=1.1,('stale mobile viewport',g)
    names=['#explore-back','.explore-location','.explore-minimap','.explore-combat-hud','.explore-zoom']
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
    before=snapshot(pg);p0=pos(before)
    hold(pg,'d',300,det);p1=pos(snapshot(pg));hold(pg,'a',300,det);p2=pos(snapshot(pg))
    hold(pg,'w',300,det);p3=pos(snapshot(pg));hold(pg,'s',300,det);p4=pos(snapshot(pg))
    wait_time(pg,300,det);p5=pos(snapshot(pg))
    # The entrance is a slanted narrow path; collision can legitimately clip
    # individual steps. Check direction, not perfect reciprocal distance.
    assert p1[0]>p0[0]+1 and p2[0]<p1[0]-1, ('A/D movement direction failed',p0,p1,p2)
    assert p3[1]<p2[1]-1 and p4[1]>p3[1]+1,('W/S movement direction failed',p2,p3,p4)
    assert dist(p4,p5)<1.5,('stuck key after release',p4,p5)
    xd=((p1[0]-p0[0])/.3,(p1[1]-p0[1])/.3);yw=((p3[0]-p2[0])/.3,(p3[1]-p2[1])/.3)
    return {'positions':[p0,p1,p2,p3,p4,p5],'d_vector':xd,'w_vector':yw}
def wheel_check(pg):
    c=box(pg,'#explore-canvas');x=c['x']+c['width']*.5;y=c['y']+c['height']*.5
    def zoom():return pg.locator('#explore-zoom-level').inner_text()
    z0=zoom();pg.mouse.move(x,y);pg.mouse.wheel(0,-240);pg.wait_for_timeout(200);z1=zoom()
    pg.mouse.wheel(0,240);pg.wait_for_timeout(200);z2=zoom()
    assert z0!=z1 and z1!=z2,('mouse wheel not zooming',z0,z1,z2)
    return [z0,z1,z2]
def resize_check(pg,sizes,folder):
    old=pg.viewport_size
    result=[]
    for w,h in sizes:
        pg.set_viewport_size({'width':w,'height':h});pg.wait_for_timeout(180)
        g=assert_active_layout(pg)
        assert g['doc']==g['view'],('document overflow',g)
        for id in ['explore-back','explore-zoom-in','explore-zoom-out']:
            b=g['rects'][id];assert b['w']>=44 and b['h']>=44,(id,'minimum interactive size',g)
            assert b['x']>=-.5 and b['y']>=-.5 and b['x']+b['w']<=w+.5 and b['y']+b['h']<=h+.5,(id,'clipped control',g)
        result.append({'geometry':g,'screenshot':screenshot(pg,folder,f'resize-{w}x{h}')})
    pg.set_viewport_size(old);pg.wait_for_timeout(180)
    return result
def runtime_frames(pg,ms=2200):
    return pg.evaluate("""async ms=>{
      const f=[];let t0=performance.now();let prev=t0, long=0;let ob;
      try{ob=new PerformanceObserver(es=>{long+=es.getEntries().length});ob.observe({type:'longtask',buffered:false})}catch{}
      await new Promise(resolve=>{function frame(now){f.push(now-prev);prev=now;if(now-t0>=ms){resolve();}else requestAnimationFrame(frame)}requestAnimationFrame(frame)});
      ob?.disconnect();const sorted=f.slice(1).sort((a,b)=>a-b),q=p=>sorted[Math.min(sorted.length-1,Math.floor(sorted.length*p))];return {samples:sorted.length,medianMs:q(.5),p95Ms:q(.95),maxMs:sorted.at(-1),fps:1000*sorted.length/sorted.reduce((a,b)=>a+b,0),longTasks:long};}""",ms)
def touch_event(cdp,type,points):
    cdp.send('Input.dispatchTouchEvent',{'type':type,'touchPoints':[{'id':i+1,'x':p[0],'y':p[1]} for i,p in enumerate(points)]})
def trusted_touch_joystick(pg,ctx):
    cdp=ctx.new_cdp_session(pg);b=box(pg,'#explore-joystick');x=b['x']+b['width']/2;y=b['y']+b['height']/2
    p0=pos(snapshot(pg));touch_event(cdp,'touchStart',[(x,y)]);touch_event(cdp,'touchMove',[(x+b['width']*.35,y)])
    pg.wait_for_timeout(400);p1=pos(snapshot(pg));touch_event(cdp,'touchEnd',[]);pg.wait_for_timeout(400);p2=pos(snapshot(pg))
    assert dist(p0,p1)>2 and dist(p1,p2)<1.5,('trusted touch movement or release failure',p0,p1,p2)
    # A CANCEL must clear active pointer too.
    touch_event(cdp,'touchStart',[(x,y)]);touch_event(cdp,'touchMove',[(x-b['width']*.35,y)]);pg.wait_for_timeout(250);touch_event(cdp,'touchCancel',[])
    q=pos(snapshot(pg));pg.wait_for_timeout(350);r=pos(snapshot(pg));assert dist(q,r)<1.5,('touch cancellation stuck movement',q,r)
    return {'positions':[p0,p1,p2,q,r],'trusted':True}
def trusted_pinch(pg,ctx):
    cdp=ctx.new_cdp_session(pg);c=box(pg,'#explore-canvas');x=c['x']+c['width']*.5;y=c['y']+c['height']*.28
    pg.evaluate("""()=>{window.__touchEvents=[];for(const type of ['pointerdown','pointermove','pointerup','pointercancel','lostpointercapture'])document.getElementById('explore-scene').addEventListener(type,e=>window.__touchEvents.push({type,id:e.pointerId,target:e.target.id,x:e.clientX,y:e.clientY,trusted:e.isTrusted}),{passive:true,capture:true})}""")
    def send(typ,pts):
        cdp.send('Input.dispatchTouchEvent',{'type':typ,'touchPoints':[{'id':i,'x':a,'y':b} for i,a,b in pts]})
    def zoom():return pg.locator('#explore-zoom-level').inner_text()
    starts=[(1,x-35,y),(2,x+35,y)]
    # Confirm actual pointer hit targets are the world, not overlay HUD.
    targets=pg.evaluate("(p)=>p.map(x=>document.elementFromPoint(x[1],x[2])?.id)",starts)
    assert all(t in ('explore-canvas','explore-scene') for t in targets),('pinch points not on world',targets,starts)
    results=[]
    for order in (1,2):
        if float(zoom().strip('%'))>95:
            pg.locator('#explore-zoom-out').click();pg.wait_for_timeout(80)
        before=zoom();send('touchStart',starts)
        for d in (40,50,60,70):
            send('touchMove',[(1,x-d,y),(2,x+d,y)]);pg.wait_for_timeout(24)
        after=zoom()
        assert before!=after,('pinch did not zoom',before,after,pg.evaluate('window.__touchEvents.slice(-20)'))
        remaining=2 if order==1 else 1
        # CDP partial touchEnd lists the pointer being released, not the one retained.
        part=[(order,x+(70 if order==2 else -70),y)]
        partial=False;partial_error=None
        try:
            send('touchEnd',part);partial=True
        except Exception as e:
            partial_error=repr(e)
        if partial:
            z=zoom();lastDown=pg.evaluate("window.__touchEvents.filter(e=>e.type==='pointerdown').length");send('touchMove',[(remaining,x+(60 if remaining==2 else -60),y+20)]);pg.wait_for_timeout(80);assert zoom()==z,('pinch stayed active after one finger release',order,z,zoom())
            assert pg.evaluate("window.__touchEvents.filter(e=>e.type==='pointerdown').length")==lastDown,('test accidentally reintroduced lifted pointer',order)
        send('touchEnd',[]);pg.wait_for_timeout(100)
        results.append({'firstLift':order,'before':before,'after':after,'partialLiftSupported':partial,'partialLiftError':partial_error})
    return {'orders':results,'events':pg.evaluate('window.__touchEvents')}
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
        pg.wait_for_timeout(1000);result['start_snapshot']=snapshot(pg);mask=result['start_snapshot']['map']['collisionMask'];assert mask and mask['width']==1536 and mask['height']==1024 and mask['scale']==2,('missing precise map collision authority',mask);result['game_start']=screenshot(pg,folder,'game-start');result['geometry']=assert_active_layout(pg)
        if kind=='desktop':result['keyboard']=keyboard_check(pg);result['wheel']=wheel_check(pg)
        elif engine=='chromium':result['touch']=trusted_touch_joystick(pg,c);result['pinch']=trusted_pinch(pg,c)
        else:
            # Playwright WebKit implements native tap, not drag/pinch multi-touch.
            pg.locator('#explore-zoom-in').tap();pg.wait_for_timeout(200);result['native_webkit_tap_zoom']=pg.locator('#explore-zoom-level').inner_text()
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

