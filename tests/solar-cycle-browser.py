"""Actual game solar clock and rendered sky: two five-minute halves, shared renderers.

Playwright advances browser time without changing game code or scene phase.
Visibility is simulated in headless Chromium; rotation uses real viewport changes.
"""
import argparse
import base64
import io
import json
import math
import mimetypes
import os
import subprocess
from pathlib import Path
from urllib.parse import unquote,urlparse
from PIL import Image,ImageStat
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1]
URL='http://arkzone.test/ArkZone/'
p=argparse.ArgumentParser(description=__doc__)
p.add_argument('--browser',default=os.environ.get('CHROMIUM_EXECUTABLE'))
p.add_argument('--dist',type=Path,default=ROOT/'docs')
p.add_argument('--source',action='store_true',help='Build the current Vite source in memory, leaving Pages untouched')
p.add_argument('--out-dir',type=Path,required=True)
p.add_argument('--case',nargs='*',default=['desktop','phone','overrides'])
p.add_argument('--desktop-reduced',action='store_true',help='Honor reduced motion on the desktop WebGL path for low-powered QA computers')
args=p.parse_args();out=args.out_dir.resolve();out.mkdir(parents=True,exist_ok=True)
def built_files():
    js="""import {build} from 'vite';const result=await build({base:'./',logLevel:'silent',build:{write:false}});
const files={};for(const f of result.output)files[f.fileName]=Buffer.from(f.type==='chunk'?f.code:f.source).toString('base64');
console.log(JSON.stringify(files));"""
    bundle=json.loads(subprocess.check_output(['node','--input-type=module','-e',js],cwd=ROOT))
    files={k:base64.b64decode(v) for k,v in bundle.items()}
    for f in (ROOT/'public').rglob('*'):
        if f.is_file():files[f.relative_to(ROOT/'public').as_posix()]=f.read_bytes()
    return files

if args.source:files=built_files()
else:
    dist=args.dist.resolve();files={f.relative_to(dist).as_posix():f.read_bytes() for f in dist.rglob('*') if f.is_file()}
assert 'index.html' in files,'Build the game first or supply --source'


def circular(a,b):return abs((a-b+.5)%1-.5)


def state(pg):
    return pg.evaluate("""()=>{
      const g=document.querySelector('#landscape'),s=g.querySelector('.abode-sun'),m=g.querySelector('.abode-moon'),
        grade=g.querySelector('.abode-light'),q=document.querySelector('#session-qi'),sky=g.querySelector('.abode-sky');
      const host=g.getBoundingClientRect(),bounds=n=>{
        const b=n.getBoundingClientRect(); return {x:b.x-host.x+b.width/2,y:b.y-host.y+b.height/2,w:b.width,h:b.height};
      },pixels=n=>{
        if(!n||n.tagName!=='CANVAS')return null;
        const data=n.getContext('2d').getImageData(0,0,n.width,n.height).data;
        let top=0,bottom=0,alpha=0;
        for(let i=3,j=0;i<data.length;i+=4,j++){
          const a=data[i];alpha+=a;if(a>3){if(j<n.width*n.height/2)top++;else bottom++}
        }
        return {top,bottom,total:top+bottom,mean:alpha/(n.width*n.height),w:n.width,h:n.height};
      };
      return {phase:Number(g.dataset.phase),renderer:g.dataset.renderer,sun:Number(s.style.opacity),moon:Number(m.style.opacity),
        grade:grade.style.background,pan:Number(g.dataset.pan),time:performance.now(),view:document.querySelector('#ark-app').dataset.view,
        qi:Number(q.dataset.value),stones:document.querySelector('#hud-spirit-stones').textContent.trim(),
        w:g.clientWidth,h:g.clientHeight,worldRect:bounds(g.querySelector('.abode-panorama')),sunRect:bounds(s),moonRect:bounds(m),
        sunPixels:pixels(s),moonPixels:pixels(m),skyPixels:pixels(sky)};
    }""")


def expect(pg,phase,renderer,tol=.012):
    pg.wait_for_function("""([p,m,t])=>{const g=document.querySelector('#landscape'),a=Number(g.dataset.phase);
      return g.dataset.renderer===m&&Math.abs(((a-p+1.5)%1)-.5)<t;}""",arg=[phase,renderer,tol],timeout=18000)
    v=state(pg);assert circular(v['phase'],phase)<tol,(phase,v)
    assert v['qi']==0 and v['stones']=='0',('sky advanced gameplay without cultivation',v)
    return v


def expect_elapsed(pg,origin,minimum,renderer):
    # Compare the published visual phase with the *actual elapsed monotonic
    # time*. On a slow QA host, clicking/rotating/re-entering may consume real
    # seconds after the requested clock jump; the sun must advance those too.
    pg.wait_for_function("""([origin,minimum,renderer])=>{const g=document.querySelector('#landscape'),elapsed=performance.now()-origin;
      const expected=((.25+elapsed/600000)%1+1)%1,actual=Number(g.dataset.phase);
      return elapsed>=minimum-200&&g.dataset.renderer===renderer&&Math.abs(((actual-expected+1.5)%1)-.5)<.006;}""",arg=[origin,minimum,renderer],timeout=18000)
    v=state(pg);elapsed=v['time']-origin;expected=(.25+elapsed/600000)%1
    assert elapsed>=minimum-200 and elapsed<minimum+45000 and circular(v['phase'],expected)<.012,(minimum,elapsed,expected,v)
    assert v['qi']==0 and v['stones']=='0',v
    return v


def visible_arc(v,body):
    # Geometry/raster are read from the actual shared DOM layer, which is
    # hidden but still maintained as the WebGL texture source in three mode.
    phase=v['phase'];theta=2*math.pi*(phase-.25)
    oppose=1 if body=='sun' else -1
    rect=v[body+'Rect'];pixels=v[body+'Pixels']
    assert pixels is not None and v['skyPixels'] is not None,('missing shared sky texture',v)
    assert abs(rect['w']-rect['h'])<.1 and rect['w']>=30,('stretched celestial art',v)
    altitude=math.sin(theta)*oppose;horizon=v['h']*.42
    fade=max(0,min(1,(altitude+(.11 if body=='sun' else .12))/(.28 if body=='sun' else .31)))
    assert abs(v[body]-fade*fade*(3-2*fade))<.006,('body opacity inconsistent with real phase',v,body)
    if altitude<-.5:assert pixels['total']==0,('visible orb below horizon',v)
    if altitude>.8:
        assert pixels['top']>4000 and pixels['bottom']>4000,('ascended orb clipped',v)
        assert rect['w']*.17<rect['y']<horizon*.65,('transit outside upper vault',v)
    if abs(altitude)<.025:
        expected_x=.92 if math.cos(theta)*oppose>0 else .08
        world=v['worldRect'];assert abs((rect['x']-(world['x']-world['w']/2))/world['w']-expected_x)<.015,('wrong horizon endpoint',v)
        assert abs(rect['y']-horizon)<max(2,v['h']*.011),('wrong horizon height',v)
        assert pixels['top']>3500 and pixels['bottom']<pixels['top']*.35,('not clipped by horizon',v)
    assert (rect['y']<horizon+1 if altitude>0 else rect['y']>horizon-1),('incorrect celestial altitude',v)


def sky_window(pg,body):
    # Test real middle/distant/near source alpha registration around the
    # solid body, not merely the sprite texture in an unobstructed fixture.
    # The same alpha channels feed WebGL and the paint fallback.
    return pg.evaluate("""body=>{
      const g=document.querySelector('#landscape'),star=g.querySelector('.abode-'+body),s=star.getBoundingClientRect();
      const center=[s.x+s.width/2,s.y+s.height/2],r=s.width*.16;
      const c=document.createElement('canvas');c.width=c.height=1;const ctx=c.getContext('2d',{willReadFrequently:true});
      const terrain=[...['distant','panorama','cityNearWest','cityNearEast','deck','fore'].map(id=>g.querySelector('.abode-'+id))].map(n=>({n,b:n.getBoundingClientRect(),w:n.naturalWidth||n.width,h:n.naturalHeight||n.height}));
      let sum=0,n=0;
      for(let dy=-1;dy<=1;dy+=.25)for(let dx=-1;dx<=1;dx+=.25){
        if(dx*dx+dy*dy>1)continue;let transmission=1;
        const x=center[0]+dx*r,y=center[1]+dy*r;
        for(const t of terrain){
          const u=(x-t.b.x)/t.b.width*t.w,v=(y-t.b.y)/t.b.height*t.h;
          if(u<0||v<0||u>=t.w||v>=t.h)continue;
          ctx.clearRect(0,0,1,1);ctx.drawImage(t.n,Math.floor(u),Math.floor(v),1,1,0,0,1,1);
          transmission*=1-ctx.getImageData(0,0,1,1).data[3]/255*Number(t.n.style.opacity||1);
        }
        sum+=transmission;n++;
      }
      return sum/n;
    }""",body)


def boot(pg,renderer):
    pg.wait_for_function("document.querySelector('#asset-loader').hidden && document.querySelector('#landscape').dataset.sceneAssets==='ready'",timeout=30000)
    pg.wait_for_function("r=>document.querySelector('#landscape').dataset.renderer===r",arg=renderer,timeout=25000)


def recenter(pg):
    pg.locator('#landscape').focus();pg.keyboard.press('Home')
    pg.wait_for_function("Math.abs(Number(document.querySelector('#landscape').dataset.pan))<.05",timeout=8000)


def enter(pg,mobile):
    for _ in range(25):
        target=pg.locator('.abode-plaque').bounding_box();host=pg.locator('#landscape').bounding_box()
        x=target['x']+target['width']/2;y=target['y']+target['height']/2
        if host['x']+8<x<host['x']+host['width']-8 and host['y']+4<y<host['y']+host['height']-4:break
        pg.locator('#landscape').focus();pg.keyboard.press('ArrowRight' if x>host['x']+host['width']/2 else 'ArrowLeft');pg.wait_for_timeout(180)
    else:raise AssertionError('Plaque unreachable by real pan')
    assert pg.evaluate("([x,y])=>document.querySelector('#landscape').contains(document.elementFromPoint(x,y))",[x,y]),'plaque covered'
    if mobile:pg.touchscreen.tap(x,y)
    else:pg.mouse.click(x,y)
    pg.wait_for_function("document.querySelector('#ark-app').dataset.view==='abode'&&document.querySelector('#interior-landscape').dataset.sceneAssets==='ready'",timeout=30000)


def capture(pg,label):
    # Freeze the last actual frame through the normal visibility pause just
    # during capture. A software WebGL renderer needn't repaint 30 times/sec
    # while the headless browser encodes a still image. The elapsed solar
    # clock continues and the ordinary hook restores it immediately.
    pg.evaluate("""()=>{window.__qaHidden=true;document.dispatchEvent(new Event('visibilitychange'))}""")
    try:im=Image.open(io.BytesIO(pg.locator('#landscape').screenshot(timeout=90000))).convert('RGB')
    finally:pg.evaluate("""()=>{window.__qaHidden=false;document.dispatchEvent(new Event('visibilitychange'))}""")
    im.save(out/(label+'.png'))
    w,h=im.size;crop=im.crop((int(w*.10),int(h*.10),int(w*.90),int(h*.73)))
    return round(ImageStat.Stat(crop.convert('L')).mean[0],2)


def make_page(browser,w,h,renderer):
    mobile=h>w;ctx=browser.new_context(viewport={'width':w,'height':h},device_scale_factor=1,is_mobile=mobile,has_touch=mobile,reduced_motion='reduce' if renderer=='paint' or args.desktop_reduced else 'no-preference')
    pg=ctx.new_page();errors=[]
    pg.on('pageerror',lambda e:errors.append(str(e)))
    pg.on('response',lambda r:errors.append(f'{r.status} {r.url}') if r.status>=400 else None)
    # The fixture affects only the headless browser's visibility signal, not
    # the scene's own data or its time source. Its ordinary RAF/timer callbacks
    # still run under the Playwright clock, including real renderer work.
    pg.add_init_script("""window.__qaHidden=false;
      Object.defineProperty(document,'hidden',{configurable:true,get:()=>window.__qaHidden});""")
    if renderer=='paint':pg.add_init_script("""const g=HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext=function(t,...a){return String(t).includes('webgl')?null:g.call(this,t,...a)};""")
    def route(r):
        if not r.request.url.startswith(URL):errors.append('outside game '+r.request.url);r.abort();return
        name=unquote(urlparse(r.request.url).path.removeprefix('/ArkZone/')).lstrip('/') or 'index.html';data=files.get(name)
        if data is None:r.fulfill(status=404,body='')
        else:r.fulfill(content_type='text/javascript' if name.endswith('.js') else mimetypes.guess_type(name)[0] or 'application/octet-stream',body=data)
    pg.route('**/*',route)
    pg.clock.install(time=1730000000000)
    return ctx,pg,errors


def run(browser,label,w,h,renderer):
    ctx,pg,errors=make_page(browser,w,h,renderer);result={}
    try:
        pg.goto(URL+('?gpuQA=1' if renderer=='three' else '?sceneRenderer=paint'));boot(pg,renderer)
        dawn=expect(pg,.25,renderer);result['opening']=dawn
        # Compare absolute browser elapsed time, not the count of delivered
        # animation frames. The first ready-frame measurement bounds origin
        # accuracy to its real frame latency; exact ms are in Node tests.
        origin=dawn['time']-((dawn['phase']-.25)%1)*600000
        def advance_to(ms):
            delta=round(origin+ms-pg.evaluate('performance.now()'));assert delta>=0,(ms,delta)
            pg.clock.fast_forward(delta)
        recenter(pg);dawn=expect_elapsed(pg,origin,0,renderer);visible_arc(dawn,'sun');visible_arc(dawn,'moon')
        result['dawnLuma']=capture(pg,label+'-dawn')
        advance_to(75000);morning=expect_elapsed(pg,origin,75000,renderer);visible_arc(morning,'sun');visible_arc(morning,'moon');result['morning']=morning
        advance_to(150000);noon=expect_elapsed(pg,origin,150000,renderer);visible_arc(noon,'sun');visible_arc(noon,'moon')
        assert dawn['sunRect']['x']>morning['sunRect']['x']>noon['sunRect']['x'],('rise did not travel east to west',dawn,morning,noon)
        assert dawn['sunRect']['y']>morning['sunRect']['y']>noon['sunRect']['y'],('rise did not ascend',dawn,morning,noon)
        assert noon['skyPixels']['total']==0,('daytime sky/stars should be clear',noon)
        assert noon['sun']>.995 and noon['moon']<.005,noon
        result['noon']=noon;result['sunWindow']=sky_window(pg,'sun')
        if circular(noon['phase'],.5)<.002:assert result['sunWindow']>.63,('exact noon disc blocked by city matte',result['sunWindow'],noon)
        result['dayLuma']=capture(pg,label+'-noon')
        advance_to(225000);evening=expect_elapsed(pg,origin,225000,renderer);visible_arc(evening,'sun');visible_arc(evening,'moon');result['evening']=evening
        advance_to(300000);dusk=expect_elapsed(pg,origin,300000,renderer);visible_arc(dusk,'sun');visible_arc(dusk,'moon');result['dusk']=dusk
        assert noon['sunRect']['x']>evening['sunRect']['x']>dusk['sunRect']['x'] and noon['sunRect']['y']<evening['sunRect']['y']<dusk['sunRect']['y'],('sun did not set toward west',noon,evening,dusk)
        result['duskLuma']=capture(pg,label+'-dusk')
        if circular(dusk['phase'],.75)<.003:assert .01<dusk['sun']<.95 and .01<dusk['moon']<.95,('lost smooth dusk overlap',dusk)
        enter(pg,h>w);stopped=state(pg);assert stopped['view']=='abode',stopped
        advance_to(450000);pg.wait_for_timeout(250)
        suspended=state(pg);assert suspended['phase']==stopped['phase'],('city did not suspend while in Abode',stopped,suspended)
        pg.get_by_role('button',name='Back to city').click();night=expect_elapsed(pg,origin,450000,renderer);recenter(pg);night=expect_elapsed(pg,origin,450000,renderer)
        assert night['sun']<.005 and night['moon']>.995,night
        visible_arc(night,'sun');visible_arc(night,'moon')
        assert 14<night['skyPixels']['mean']<45 and '0.71' in night['grade'],('night atmospheric differential or shared indigo wash is incorrect',night)
        assert dusk['moonRect']['x']>night['moonRect']['x'] and dusk['moonRect']['y']>night['moonRect']['y'],('moon did not rise',dusk,night)
        result['midnightAfterAbode']=night;result['moonWindow']=sky_window(pg,'moon')
        # A delayed resumed frame can be seconds after actual transit, when
        # the fixed world orbit is *supposed* to be occluded by another peak.
        # The exact static transit below still has an unconditional clear-sky
        # gate; actual light blocking is tested separately, pixel for pixel.
        if circular(night['phase'],0)<.002:assert result['moonWindow']>.63,('exact midnight disc blocked by city matte',result['moonWindow'],night)
        result['nightLuma']=capture(pg,label+'-midnight')
        assert result['dayLuma']-result['nightLuma']>15,('actual terrain did not darken',result)
        # Visibility event drives the actual pause/resume hooks. Advancing by
        # another half-phase while paint is suspended must not lose that time.
        stopped=pg.evaluate("""()=>{window.__qaHidden=true;document.dispatchEvent(new Event('visibilitychange'));return Number(document.querySelector('#landscape').dataset.phase)}""")
        advance_to(600000);pg.wait_for_timeout(300);assert state(pg)['phase']==stopped,'hidden tab kept painting'
        pg.evaluate("""()=>{window.__qaHidden=false;document.dispatchEvent(new Event('visibilitychange'));window.dispatchEvent(new Event('pageshow'))}""")
        next_dawn=expect_elapsed(pg,origin,600000,renderer);visible_arc(next_dawn,'sun');visible_arc(next_dawn,'moon');result['dawnAfterHidden']=next_dawn
        assert night['moonRect']['x']>next_dawn['moonRect']['x'] and night['moonRect']['y']<next_dawn['moonRect']['y'],('moon did not set toward west',night,next_dawn)
        if circular(next_dawn['phase'],.25)<.003:assert .01<next_dawn['sun']<.95 and .01<next_dawn['moon']<.95,next_dawn
        pg.set_viewport_size({'width':h,'height':w});pg.wait_for_timeout(500)
        result['rotated']=expect_elapsed(pg,origin,600000,renderer);assert abs(result['rotated']['w']-h)<2,result['rotated']
        visible_arc(result['rotated'],'sun');visible_arc(result['rotated'],'moon')
        pg.set_viewport_size({'width':w,'height':h});pg.wait_for_timeout(500);recenter(pg)
        advance_to(750000);again=expect_elapsed(pg,origin,750000,renderer)
        assert again['sun']>.995 and again['moon']<.005,again
        visible_arc(again,'sun');visible_arc(again,'moon')
        result['nextNoon']=again;result['nextDayLuma']=capture(pg,label+'-next-noon')
        assert abs(result['nextDayLuma']-result['dayLuma'])<5,('full orbit did not restore the sunny painting',result)
        pg.reload();boot(pg,renderer);result['reloadDawn']=expect(pg,.25,renderer)
        assert not errors,errors
        print('PASS',label,'day/night/day luma',result['dayLuma'],result['nightLuma'],result['nextDayLuma'],'sun/moon open sky',round(result['sunWindow'],3),round(result['moonWindow'],3),flush=True);return result
    finally:ctx.close()


def overrides(browser):
    ctx,pg,errors=make_page(browser,390,844,'paint')
    try:
        pg.goto(URL+'?scenePhase=0.5&sceneRenderer=paint');boot(pg,'paint');first=expect(pg,.5,'paint',.00001);assert sky_window(pg,'sun')>.63,('exact noon transit blocked',first)
        pg.clock.fast_forward(600000);still=expect(pg,.5,'paint',.00001)
        assert first['sun']==still['sun']==1 and first['moon']==still['moon']==0,(first,still)
        visible_arc(still,'sun');visible_arc(still,'moon')
        assert first['sunRect']==still['sunRect'] and first['skyPixels']==still['skyPixels'],('fixed override drifted',first,still)
        pg.goto(URL+'?scenePhase=0&sceneRenderer=paint');boot(pg,'paint');exact_night=expect(pg,0,'paint',.00001);assert sky_window(pg,'moon')>.63,('exact midnight transit blocked',exact_night)
        pg.goto(URL+'?scenePhase=0.5&sceneCycle=180&sceneRenderer=paint');boot(pg,'paint');start=expect(pg,.5,'paint',.03)
        # The startup has already consumed some accelerated orbit time.
        # Advance to absolute midnight from the measured phase/time rather
        # than adding another full half to that loading delay.
        target=start['time']+(1-start['phase'])*180000
        delta=round(target-pg.evaluate('performance.now()'));assert delta>0
        pg.clock.fast_forward(delta);end=expect(pg,0,'paint',.03)
        assert end['sun']<.01 and end['moon']>.99,end
        visible_arc(end,'sun');visible_arc(end,'moon')
        assert not errors,errors
        print('PASS fixed and accelerated QA overrides',flush=True);return {'fixed':still,'accelerated':end}
    finally:ctx.close()


results={}
try:
    with sync_playwright() as pw:
        browser=pw.chromium.launch(headless=True,executable_path=args.browser,args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
        try:
            for case in [('desktop',1366,768,'three'),('phone',390,844,'paint')]:
                if case[0] in args.case:results[case[0]]=run(browser,*case)
            if 'overrides' in args.case:results['overrides']=overrides(browser)
        finally:browser.close()
finally:(out/'solar-cycle.json').write_text(json.dumps(results,indent=2)+'\n',encoding='utf8')
