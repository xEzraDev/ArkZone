#!/usr/bin/env python3
"""Actual iPhone-profile joystick gamut on the built game, not a pose fixture.
All 32 gait/heading combinations use trusted touch and real world distances.
No source image fabrication, teleport, combat mutation or synthetic time.
"""
import argparse,base64,collections,importlib.util,io,json,math,statistics,time,subprocess,re
from imageio_ffmpeg import get_ffmpeg_exe
from pathlib import Path
from PIL import Image,ImageDraw
from playwright.sync_api import sync_playwright
HERE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('playtest',HERE/'explore-painted-playtest.py');pt=importlib.util.module_from_spec(spec);spec.loader.exec_module(pt)
qa=pt.qa
DIRECTIONS={'N':(0,-1),'NE':(math.sqrt(.5),-math.sqrt(.5)),'E':(1,0),'SE':(math.sqrt(.5),math.sqrt(.5)),'S':(0,1),'SW':(-math.sqrt(.5),math.sqrt(.5)),'W':(-1,0),'NW':(-math.sqrt(.5),-math.sqrt(.5))}
INTENSITIES={'walk':.23,'jog':.46,'run':.73,'sprint':1.0}
def main():
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--url',required=True);ap.add_argument('--out',type=Path,required=True);ap.add_argument('--native-dpr',action='store_true');args=ap.parse_args()
    out=args.out.resolve();out.mkdir(parents=True,exist_ok=True);raw=(HERE.parent/'src/explore/sprites.mjs').read_text('utf8');m=json.loads(raw.split('Object.freeze(',1)[1].rsplit(');',1)[0]);actor=m['actors']['cultivator']
    assert actor['paintedVersion']==4
    contact_poses=json.loads((HERE.parent/'documentation/explore-shadow-contact-inputs.json').read_text('utf8'))['poses']
    def actual_support(g):
        key='cultivator:'+g['action']+':'+g['direction']+':'+str(g['frameIndex'])
        return {(c['foot'],c['marker']):(g['visualX']+c['x']*actor['scale'],g['visualY']+c['y']*actor['scale']) for c in contact_poses[key]['controls']['contacts'] if c['active']}
    errors=[];failures=[];render_tiers=collections.Counter();cache_samples=[];results={};images={};worst_phase_error=0;diag=0;demo_samples=[];demo_duration=None
    with sync_playwright() as pw:
        browser=qa.launch_default(pw);ctx=browser.new_context(**{**pw.devices['iPhone 13'],'viewport':{'width':390,'height':664},'device_scale_factor':3 if args.native_dpr else 1})
        pg=ctx.new_page();pg.on('pageerror',lambda e:errors.append(str(e)));pg.on('requestfailed',lambda e:failures.append([e.url,e.failure]))
        qa.boot(pg,args.url);advances=pt.boost(pg,15);qa.start(pg);qa.wait(pg,"()=>document.querySelector('#explore-scene')?.exploreSnapshot?.gait?.action==='idle'",45000)
        cdp=ctx.new_cdp_session(pg);b=qa.box(pg,'#explore-joystick');cx=b['x']+b['width']/2;cy=b['y']+b['height']/2;R=b['width']*.31;touching=False
        def read():
            s=qa.snapshot(pg);g=s['gait'];p=s['state']['player'];assert not p['dead'],('Player defeated during actual gait QA',p)
            q=s.get('paperTier');render_tiers[g.get('presentedTier','base')]+=1
            if q:cache_samples.append(q)
            return {'x':p['x'],'y':p['y'],'at':s['state']['elapsedMs'],'renderer':s['renderer'],'gait':g}
        def joystick(dx,dy,mag):
            nonlocal touching
            if mag<=0:
                if touching:qa.touch_event(cdp,'touchEnd',[]);touching=False
                return
            q=math.hypot(dx,dy);assert q>0
            if not touching:qa.touch_event(cdp,'touchStart',[(cx,cy)]);touching=True
            r=R*(.12+.88*min(mag,1));qa.touch_event(cdp,'touchMove',[(cx+r*dx/q,cy+r*dy/q)])
        def go(x,y,timeout=7,tol=12):
            end=time.monotonic()+timeout
            while time.monotonic()<end:
                a=read();dx,dy=x-a['x'],y-a['y'];dist=math.hypot(dx,dy)
                if dist<=tol:joystick(0,0,0);return True
                joystick(dx,dy,min(1,max(.2,dist/110)));pg.wait_for_timeout(45)
            joystick(0,0,0);return False
        route=qa.snapshot(pg)['map']['routes']['entranceToMeadow']
        for q in route[1:]:assert go(q['x'],q['y'],tol=26),q
        center=route[-1];assert go(center['x'],center['y'])
        assert read()['renderer']=='canvas2d'
        def capture(expected_gait,expected_dir):
            item=pg.evaluate("""([action,dir])=>{const s=document.querySelector('#explore-scene').exploreSnapshot,c=document.querySelector('#explore-overlay'),g=s.gait;
             if(g.action!==action||g.direction!==dir)return null;const b=c.getBoundingClientRect();return {g,cam:s.camera,png:c.toDataURL('image/png').split(',')[1],w:c.width,h:c.height,cssW:b.width,cssH:b.height}}""",[expected_gait,expected_dir])
            if item is None:return None
            g=item['g']
            im=Image.open(io.BytesIO(base64.b64decode(item['png']))).convert('RGB');cam=item['cam']
            x=(g['visualX']-cam['x'])*cam['scale']*item['w']/item['cssW'];y=(g['visualY']-cam['y'])*cam['scale']*item['h']/item['cssH']
            # Actual framebuffer crop, no image scaling. Preserve surrounding
            # world and original root-corrected actor/shadow pixels.
            density=min(item['w']/item['cssW'],item['h']/item['cssH'])
            l=round(80*density);u=round(122*density);b=round(38*density)
            box=(round(x)-l,round(y)-u,round(x)+l,round(y)+b)
            if box[0]<0 or box[1]<0 or box[2]>im.width or box[3]>im.height:return None
            return im.crop(box)
        for gait,mag in INTENSITIES.items():
            for d,(dx,dy) in DIRECTIONS.items():
                clip=actor['animations'][gait]['directions'][d];cycle=clip['cycleGroundPixels'];span=max(120 if gait=='sprint' else 35,min(150,.84*cycle));key=gait+':'+d
                success=False;seen=set();actual=None;screenshot=None;failures_here=[]
                for retry in range(3):
                    # Recover through the established actual meadow center,
                    # not a blocked chord from the previous opposite sweep.
                    # This is still ordinary trusted movement/collision.
                    if not go(center['x'],center['y'],timeout=9,tol=14):
                        failures_here.append(['center-recover',read()]);continue
                    sx=center['x']-dx*span*.46;sy=center['y']-dy*span*.46
                    if not go(sx,sy,timeout=7,tol=10):
                        failures_here.append(['opposite-start',read(),[sx,sy]]);continue
                    joystick(0,0,0);pg.wait_for_timeout(260)
                    origin=read();prev=None;seen=set();samples=[];phases=0;maxerr=0;screenshot=None;actual_support_residuals=[];last_support=None
                    # Observe every actual renderer presentation, not only
                    # Python polling. Long capture/IPC intervals can contain a
                    # genuine intermediate collision-resolved gait/heading;
                    # integrating it with the endpoint clip's stride is invalid.
                    pg.evaluate("""()=>{const q={samples:[],active:true,last:''};window.__privateGaitAudit=q;
                      const tick=()=>{if(!q.active)return;const scene=document.querySelector('#explore-scene'),g=scene?.explorePresentation??scene?.exploreSnapshot?.gait;
                        if(g){const key=[g.presentationMs,g.phase,g.distance,g.action,g.direction,g.frameIndex].join('|');
                          if(key!==q.last){q.samples.push(g);q.last=key;}}
                        requestAnimationFrame(tick);};requestAnimationFrame(tick);}""")
                    joystick(dx,dy,mag);end=time.monotonic()+max(1.4,span/(220*mag)+.8)
                    while time.monotonic()<end:
                        a=read();g=a['gait'];distance=(a['x']-origin['x'])*dx+(a['y']-origin['y'])*dy
                        if g['locomoting'] and g['action']==gait and g['direction']==d:
                            seen.add(g['frameIndex']);samples.append({'phase':g['phase'],'distance':g['distance'],'speed':g['speed'],'frameIndex':g['frameIndex'],'shownAt':g['presentationMs'],'sampleOffsetDistance':g['sampleOffsetDistance'],'contactCorrectionError':g['contactCorrectionError'],'actualRenderTier':g.get('presentedTier','base'),'actualTexelsPerWorld':g.get('presentedTexelsPerWorld')})
                            assert math.isclose(g['cycleDistance'],cycle,abs_tol=1e-6)
                            actual=clip['frames'][g['frameIndex']]['phase'];nearest=min(min(abs(g['phase']-f['phase']),1-abs(g['phase']-f['phase'])) for f in clip['frames'])
                            assert min(abs(g['phase']-actual),1-abs(g['phase']-actual))<=nearest+1e-8,('Not actual nearest authored cel',key,g)
                            # Phase continuity is checked against every actual presentation below.
                            now_support=actual_support(g)
                            if prev and last_support is not None and 0<g['presentationMs']-prev['presentationMs']<=100:
                                for tag,v in last_support.items():
                                    if tag in now_support:actual_support_residuals.append({'marker':list(tag),'distanceLogicalPx':math.dist(v,now_support[tag]),'timeDeltaMs':g['presentationMs']-prev['presentationMs'],'fromFrame':prev['frameIndex'],'toFrame':g['frameIndex']})
                            prev=g;last_support=now_support
                            if screenshot is None and (len(seen)>=3 or distance>=span*.72):screenshot=capture(gait,d)
                        else:prev=None;last_support=None
                        if distance>=span:break
                        pg.wait_for_timeout(35)
                    # Read the actual RAF trace while input is still held.
                    # No simulation/state/clock injection is performed.
                    rendered=pg.evaluate("""()=>{const q=window.__privateGaitAudit;q.active=false;return q.samples;}""")
                    joystick(0,0,0);last=read();actual=(last['x']-origin['x'])*dx+(last['y']-origin['y'])*dy
                    phases=0;maxerr=0;phase_transitions=[]
                    for before,after in zip(rendered,rendered[1:]):
                        if before['locomoting'] and after['locomoting'] and after['cycleDistance']>0:
                            # Current chosen directional cycle is the exact
                            # divisor used for this actual collision-resolved delta.
                            pred=(before['phase']+max(0,after['distance']-before['distance'])/after['cycleDistance'])%1
                            err=min(abs(after['phase']-pred),1-abs(after['phase']-pred));maxerr=max(maxerr,err);phases+=1
                            assert err<=1e-6,('Actual adjacent presentation distance phase discontinuity',key,err,after,before)
                            if before['direction']!=after['direction'] or before['gait']!=after['gait']:
                                phase_transitions.append({'from':before['direction']+':'+before['gait'],'to':after['direction']+':'+after['gait'],'distance':after['distance']-before['distance']})
                    # Actual shown-frame coverage can be observed from the
                    # lossless read-only presentation trace even if a remote
                    # poll missed the short native pose.
                    seen.update(g['frameIndex'] for g in rendered if g['locomoting'] and g['action']==gait and g['direction']==d)
                    if len(seen)>=3 and actual>=min(span*.6,18) and screenshot is not None:
                        results[key]={'gait':gait,'direction':d,'observedActualFrames':sorted(seen),'actualTravelLogicalPx':actual,'sourceNativeCells':len(clip['frames']),'actualProjectedCycleLogicalPx':cycle,'sourceNominalCelsPerSecond':clip['fps'],'actualControlIntensity':mag,'medianActualVisualSpeed':statistics.median(s['speed'] for s in samples),'verifiedPhaseComparisons':phases,'maxPhaseError':maxerr,'actualPresentationCount':len(rendered),'actualIntermediateGaitHeadingTransitions':phase_transitions,'observedSameAnnotatedSupportPairs':actual_support_residuals,'maxObservedSupportDisplacementLogicalPx':max((s['distanceLogicalPx'] for s in actual_support_residuals),default=None),'maxTemporalVisualCorrectionResidualLogicalPx':max(s['contactCorrectionError'] for s in samples),'observedDisplayedCelChangesPerSecond':sum(a['frameIndex']!=b['frameIndex'] for a,b in zip(samples,samples[1:]))/max(.001,(samples[-1]['shownAt']-samples[0]['shownAt'])/1000),'samples':samples}
                        images[key]=screenshot;worst_phase_error=max(worst_phase_error,maxerr);success=True
                        print(key,'actual cells',sorted(seen),'distance',round(actual,2),'median speed',round(results[key]['medianActualVisualSpeed'],2),flush=True);break
                assert success,('Actual control did not expose enough native frames and movement',key,sorted(seen),actual,screenshot is not None,failures_here)
        joystick(0,0,0);pg.wait_for_timeout(200);stop=read();pg.wait_for_timeout(500);last=read();drift=math.hypot(last['x']-stop['x'],last['y']-stop['y'])
        assert drift<=1.5 and not errors and not failures
        # Short actual normal-speed field demonstration, separately from
        # the 32-combination objective control sweep. Four available
        # intensities and successive full-speed directions are real inputs.
        assert go(center['x'],center['y'],tol=14)
        joystick(0,0,0);pg.wait_for_timeout(250);demo_backing_start=pg.evaluate("()=>{let c=document.querySelector('#explore-overlay');return [c.width,c.height]}");pt.record_start(pg);demo_start=time.monotonic()
        demo=[('E',.23,1.65),('W',.46,.90),('E',.73,.66),('W',1,.48)]
        demo += [(d,1,.38) for d in ('N','NE','E','SE','S','SW','W','NW')]
        for d,mag,duration in demo:
            dx,dy=DIRECTIONS[d];joystick(dx,dy,mag);deadline=time.monotonic()+duration
            while time.monotonic()<deadline:
                a=read();g=a['gait'];demo_samples.append({'direction':g['direction'],'action':g['action'],'frame':g['frameIndex'],'speed':g['speed'],'phase':g['phase']});pg.wait_for_timeout(60)
        joystick(0,0,0);pg.wait_for_timeout(500);demo_duration=time.monotonic()-demo_start
        demo_raw=out/'actual-gait-turns.webm';demo_backing_end=pg.evaluate("()=>{let c=document.querySelector('#explore-overlay');return [c.width,c.height]}");pt.record_finish(pg,demo_raw)
        assert not errors and not failures
        ctx.close();browser.close()
    demo_video=out/'ArkZone actual joystick four gaits and eight-way turns.mp4'
    movie_w=max(2,min(demo_backing_start[0],demo_backing_end[0])//2*2);movie_h=max(2,min(demo_backing_start[1],demo_backing_end[1])//2*2)
    subprocess.run([get_ffmpeg_exe(),'-hide_banner','-loglevel','error','-y','-i',str(demo_raw),'-vf',f'fps=25,scale={movie_w}:{movie_h}:flags=lanczos','-an','-c:v','libx264','-threads','1','-preset','veryfast','-crf','20','-maxrate','1800000','-bufsize','1800000','-pix_fmt','yuv420p','-movflags','+faststart',str(demo_video)],check=True)
    assert 0<demo_video.stat().st_size<=5_000_000
    tilew=max(im.width for im in images.values())+16;tileh=max(im.height for im in images.values())+36
    board=Image.new('RGB',(8*tilew,4*tileh+28),(235,231,212));draw=ImageDraw.Draw(board);draw.text((8,5),'Actual iPhone-profile joystick, all 32 gait/direction gameplay samples, exact framebuffer crops (no scaling)',fill=(22,48,35))
    for y,g in enumerate(INTENSITIES):
        for x,d in enumerate(DIRECTIONS):
            key=g+':'+d;im=images[key];px=x*tilew+8;py=y*tileh+28
            draw.text((px,py),g.upper()+' / '+d,fill=(22,48,35));board.paste(im,(px,py+16))
    board.save(out/'actual-all-32-gait-heading-controls.png')
    report={'status':'PASS','platform':'actual Chromium iPhone-profile trusted touch joystick (not physical Safari)','cultivationAdvances':advances,'all32ActualControlCombinations':results,'worstActualTravelPhaseError':worst_phase_error,'stopDriftLogicalPx':drift,'actualNormalSpeedGaitDemonstration':{'bytes':demo_video.stat().st_size,'wallSeconds':demo_duration,'actualSamples':demo_samples},'pageErrors':errors,'requestFailures':failures,'physicalProfileDpr':3 if args.native_dpr else 1,'actualRenderTierObservations':dict(render_tiers)}
    if cache_samples:
        report['maxBodyDecodedResidentAndReservedBytes']=max(q['decodedBytes']+q['reservedBytes']+q['staticFallbackDecodedBytes'] for q in cache_samples)
        report['maxEmergencyDraws']=max(q['emergencyDraws'] for q in cache_samples)
        assert report['maxBodyDecodedResidentAndReservedBytes']<=80*1024**2 and report['maxEmergencyDraws']==0,report
        if args.native_dpr:assert render_tiers['retina']>0,render_tiers
    (out/'actual-gait-control-report.json').write_text(json.dumps(report,indent=2));print('PASS 32/32 actual combinations; exact distance phase',worst_phase_error,'stop drift',drift)
if __name__=='__main__':main()
