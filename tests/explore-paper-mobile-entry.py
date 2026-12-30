#!/usr/bin/env python3
"""Real built game touch-profile Blob URL image-decoding compatibility smoke.

This is Chromium iPhone-profile emulation, deliberately disabling optional
ImageBitmap to exercise the actual browser-image fallback, not physical
Safari certification and no simulation/state injection.
"""
import argparse,importlib.util,json,math,time
from pathlib import Path
from playwright.sync_api import sync_playwright
HERE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('qa',HERE/'explore-browser.py')
qa=importlib.util.module_from_spec(spec);spec.loader.exec_module(qa)
def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--url',required=True);ap.add_argument('--out',type=Path,required=True)
    ns=ap.parse_args();out=ns.out.resolve();out.mkdir(parents=True,exist_ok=True)
    errors=[];failed=[];observed=[]
    with sync_playwright() as p:
        b=qa.launch_default(p)
        c=b.new_context(**{**p.devices['iPhone 13'],'viewport':{'width':390,'height':664},'device_scale_factor':3})
        pg=c.new_page()
        pg.add_init_script("Object.defineProperty(globalThis,'createImageBitmap',{configurable:true,value:undefined});")
        pg.on('pageerror',lambda e:errors.append(str(e)))
        pg.on('requestfailed',lambda e:failed.append([e.url,e.failure]))
        qa.boot(pg,ns.url);qa.start(pg)
        qa.wait(pg,"()=>document.querySelector('#explore-scene')?.exploreSnapshot?.gait?.action==='idle'",60000)
        qa.wait(pg,"()=>document.querySelector('#explore-scene')?.exploreSnapshot?.gait?.presentedTier==='retina'",25000)
        def read():
            s=qa.snapshot(pg);g=s['gait'];q=s['paperTier']
            r={'at':s['state']['elapsedMs'],'x':s['state']['player']['x'],'y':s['state']['player']['y'],'action':g['action'],'dir':g['direction'],'tier':g['presentedTier'],'density':g['presentedTexelsPerWorld'],
               'pool':q['decodedBytes']+q['reservedBytes']+q['staticFallbackDecodedBytes'],'emergency':q['emergencyDraws'],'renderer':s['renderer'],'quality':s['quality']}
            observed.append(r);return r
        entry=read();assert entry['renderer']=='canvas2d' and entry['density']>=2.4
        assert pg.evaluate('typeof createImageBitmap')=='undefined' and pg.evaluate('devicePixelRatio')==3
        pg.screenshot(path=str(out/'native-dpr3-objectURL-sharp-entry.png'))
        cdp=c.new_cdp_session(pg);joy=qa.box(pg,'#explore-joystick')
        cx=joy['x']+joy['width']/2;cy=joy['y']+joy['height']/2;r=joy['width']*.25
        # Actual trusted mobile joystick along the entrance path. Aim only
        # through the existing map route and rely on normal wall collision.
        route=qa.snapshot(pg)['map']['routes']['entranceToMeadow']
        aim=route[1];dx=aim['x']-entry['x'];dy=aim['y']-entry['y'];mag=max(.001,math.hypot(dx,dy))
        qa.touch_event(cdp,'touchStart',[(cx,cy)]);qa.touch_event(cdp,'touchMove',[(cx+r*dx/mag,cy+r*dy/mag)])
        deadline=time.monotonic()+.8
        while time.monotonic()<deadline:
            read();pg.wait_for_timeout(45)
        qa.touch_event(cdp,'touchEnd',[])
        pg.wait_for_timeout(240);end=read()
        assert math.hypot(end['x']-entry['x'],end['y']-entry['y'])>12
        assert any(v['action'] not in ('idle','attack') for v in observed)
        pg.wait_for_timeout(300);last=read()
        assert math.hypot(last['x']-end['x'],last['y']-end['y'])<1.5
        assert all(v['pool']<=80*1024**2 and not v['emergency'] for v in observed)
        pg.screenshot(path=str(out/'native-dpr3-objectURL-after-real-touch.png'))
        assert not errors and not failed
        c.close();b.close()
    (out/'object-url-decode-actual-touch-report.json').write_text(json.dumps({'status':'PASS','scope':__doc__,'movementLogicalPx':math.hypot(end['x']-entry['x'],end['y']-entry['y']),'actualSamples':observed,'errors':errors,'failedRequests':failed},indent=2))
    print('PASS real native DPR3 actual objectURL image fallback and trusted mobile movement')
if __name__=='__main__':main()
