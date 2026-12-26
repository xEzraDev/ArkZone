"""Actual published-bundle solar clock: two five-minute halves, shared renderers.

Playwright advances browser time without changing game code or scene phase.
Visibility is simulated in headless Chromium; rotation uses real viewport changes.
"""
import argparse
import io
import json
import mimetypes
import os
from pathlib import Path
from urllib.parse import unquote,urlparse
from PIL import Image,ImageStat
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1]
URL='http://arkzone.test/ArkZone/'
p=argparse.ArgumentParser(description=__doc__)
p.add_argument('--browser',default=os.environ.get('CHROMIUM_EXECUTABLE'))
p.add_argument('--dist',type=Path,default=ROOT/'docs')
p.add_argument('--out-dir',type=Path,required=True)
p.add_argument('--case',nargs='*',default=['desktop','phone','overrides'])
args=p.parse_args();out=args.out_dir.resolve();out.mkdir(parents=True,exist_ok=True)
dist=args.dist.resolve();files={f.relative_to(dist).as_posix():f.read_bytes() for f in dist.rglob('*') if f.is_file()}
assert 'index.html' in files,'Build the game first'


def circular(a,b):return abs((a-b+.5)%1-.5)


def state(pg):
    return pg.evaluate("""()=>{
      const g=document.querySelector('#landscape'),s=g.querySelector('.abode-sun'),m=g.querySelector('.abode-moon'),
        grade=g.querySelector('.abode-light'),q=document.querySelector('#session-qi');
      return {phase:Number(g.dataset.phase),renderer:g.dataset.renderer,sun:Number(s.style.opacity),moon:Number(m.style.opacity),
        grade:grade.style.background,pan:Number(g.dataset.pan),time:performance.now(),view:document.querySelector('#ark-app').dataset.view,
        qi:Number(q.dataset.value),stones:document.querySelector('#hud-spirit-stones').textContent.trim(),
        w:g.clientWidth,h:g.clientHeight};
    }""")


def expect(pg,phase,renderer,tol=.012):
    pg.wait_for_function("""([p,m,t])=>{const g=document.querySelector('#landscape'),a=Number(g.dataset.phase);
      return g.dataset.renderer===m&&Math.abs(((a-p+1.5)%1)-.5)<t;}""",arg=[phase,renderer,tol],timeout=18000)
    v=state(pg);assert circular(v['phase'],phase)<tol,(phase,v)
    assert v['qi']==0 and v['stones']=='0',('sky advanced gameplay without cultivation',v)
    return v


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
    im=Image.open(io.BytesIO(pg.locator('#landscape').screenshot())).convert('RGB')
    im.save(out/(label+'.png'))
    w,h=im.size;crop=im.crop((int(w*.10),int(h*.10),int(w*.90),int(h*.73)))
    return round(ImageStat.Stat(crop.convert('L')).mean[0],2)


def make_page(browser,w,h,renderer):
    mobile=h>w;ctx=browser.new_context(viewport={'width':w,'height':h},device_scale_factor=1,is_mobile=mobile,has_touch=mobile,reduced_motion='reduce' if renderer=='paint' else 'no-preference')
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
        pg.goto(URL);boot(pg,renderer)
        dawn=expect(pg,.25,renderer);result['opening']=dawn
        # Compare absolute browser elapsed time, not the count of delivered
        # animation frames. The first ready-frame measurement bounds origin
        # accuracy to its real frame latency; exact ms are in Node tests.
        origin=dawn['time']-((dawn['phase']-.25)%1)*600000
        def advance_to(ms):
            delta=round(origin+ms-pg.evaluate('performance.now()'));assert delta>=0,(ms,delta)
            pg.clock.fast_forward(delta)
        recenter(pg);advance_to(150000);noon=expect(pg,.5,renderer)
        assert noon['sun']>.995 and noon['moon']<.005,noon
        result['noon']=noon;result['dayLuma']=capture(pg,label+'-noon')
        advance_to(300000);dusk=expect(pg,.75,renderer);result['dusk']=dusk
        assert .01<dusk['sun']<.95 and .01<dusk['moon']<.95,('lost smooth dusk overlap',dusk)
        enter(pg,h>w);stopped=state(pg);assert stopped['view']=='abode',stopped
        advance_to(450000);pg.wait_for_timeout(250)
        suspended=state(pg);assert suspended['phase']==stopped['phase'],('city did not suspend while in Abode',stopped,suspended)
        pg.get_by_role('button',name='Back to city').click();night=expect(pg,0,renderer);recenter(pg);night=expect(pg,0,renderer)
        assert night['sun']<.005 and night['moon']>.995,night
        result['midnightAfterAbode']=night;result['nightLuma']=capture(pg,label+'-midnight')
        assert result['dayLuma']-result['nightLuma']>15,('actual terrain did not darken',result)
        # Visibility event drives the actual pause/resume hooks. Advancing by
        # another half-phase while paint is suspended must not lose that time.
        stopped=pg.evaluate("""()=>{window.__qaHidden=true;document.dispatchEvent(new Event('visibilitychange'));return Number(document.querySelector('#landscape').dataset.phase)}""")
        advance_to(600000);pg.wait_for_timeout(300);assert state(pg)['phase']==stopped,'hidden tab kept painting'
        pg.evaluate("""()=>{window.__qaHidden=false;document.dispatchEvent(new Event('visibilitychange'));window.dispatchEvent(new Event('pageshow'))}""")
        next_dawn=expect(pg,.25,renderer);result['dawnAfterHidden']=next_dawn
        assert .01<next_dawn['sun']<.95 and .01<next_dawn['moon']<.95,next_dawn
        pg.set_viewport_size({'width':h,'height':w});pg.wait_for_timeout(500)
        result['rotated']=expect(pg,.25,renderer,.02);assert abs(result['rotated']['w']-h)<2,result['rotated']
        pg.set_viewport_size({'width':w,'height':h});pg.wait_for_timeout(500);recenter(pg)
        advance_to(750000);again=expect(pg,.5,renderer)
        assert again['sun']>.995 and again['moon']<.005,again
        result['nextNoon']=again;result['nextDayLuma']=capture(pg,label+'-next-noon')
        assert abs(result['nextDayLuma']-result['dayLuma'])<5,('full orbit did not restore the sunny painting',result)
        pg.reload();boot(pg,renderer);result['reloadDawn']=expect(pg,.25,renderer)
        assert not errors,errors
        print('PASS',label,'day/night/day luma',result['dayLuma'],result['nightLuma'],result['nextDayLuma'],flush=True);return result
    finally:ctx.close()


def overrides(browser):
    ctx,pg,errors=make_page(browser,390,844,'paint')
    try:
        pg.goto(URL+'?scenePhase=0.5');boot(pg,'paint');first=expect(pg,.5,'paint',.00001)
        pg.clock.fast_forward(600000);still=expect(pg,.5,'paint',.00001)
        assert first['sun']==still['sun']==1 and first['moon']==still['moon']==0,(first,still)
        pg.goto(URL+'?scenePhase=0.5&sceneCycle=180');boot(pg,'paint');start=expect(pg,.5,'paint',.03)
        pg.clock.fast_forward(90000);end=expect(pg,0,'paint',.03)
        assert end['sun']<.01 and end['moon']>.99,end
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
