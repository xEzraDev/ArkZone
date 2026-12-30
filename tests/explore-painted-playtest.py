#!/usr/bin/env python3
"""Actual game playtest of the painted 2.5D release, one isolated Chromium at a time.
Trusted WASD or CDP touch vectors; legitimate in-game cultivation before tests.
No teleportation, state writes, synthetic animation or damage mutations.
Records the production Canvas2D world layer directly at normal speed.
"""
from pathlib import Path
import argparse,base64,collections,importlib.util,json,math,re,subprocess,time
from playwright.sync_api import sync_playwright
from imageio_ffmpeg import get_ffmpeg_exe
HERE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('explore_qa',HERE/'explore-browser.py');qa=importlib.util.module_from_spec(spec);spec.loader.exec_module(qa)
def probe(pg):
    return pg.evaluate("""()=>{const s=document.querySelector('#explore-scene')?.exploreSnapshot;if(!s)return null;
      const p=s.state.player,g=s.gait||{},a=s.animationActors||{};
      const visible=e=>s.camera&&e.x>s.camera.x-55&&e.x<s.camera.x+s.camera.visibleW+55&&e.y>s.camera.y-55&&e.y<s.camera.y+s.camera.visibleH+90;
      return {x:p.x,y:p.y,at:s.state.elapsedMs,alive:!p.dead,hp:p.hp,maxHp:p.maxHp,attack:p.attack,defense:p.defense,
      zone:p.zoneId,respawnAt:p.respawnAtMs,discovered:s.state.discoveredZoneIds,paperTier:s.paperTier??null,quality:s.quality,nativeDpr:devicePixelRatio,playerRenderTier:g.presentedTier??'base',playerRenderDensity:g.presentedTexelsPerWorld??null,FPSClock:g.presentationMs,action:g.action,gait:g.gait,dir:g.direction,frame:g.frameIndex,attackVisual:g.attackVisual,
      attackId:g.attackId,moving:g.locomoting,weapon:g.weapon,weaponVisibility:g.weaponVisibility,weaponGrip:g.weaponGrip,slash:g.slash,hiltGlint:g.hiltGlint,ground:[g.visualX,g.visualY],cam:s.camera,render:s.renderer,readability:s.readability??null,
      targets:s.state.enemies.filter(e=>e.alive).map(e=>({id:e.id,x:e.x,y:e.y,species:e.species,zone:e.zoneId})),
      actors:s.state.enemies.filter(e=>e.alive&&visible(e)&&a[e.id]).map(e=>({id:e.id,species:e.species,...a[e.id]}))};}""")
def boost(pg,count):
    # Actual game controls in a fresh isolated browser session, never modify
    # the user's save or directly write player state.
    pg.locator('.abode-entrance').focus();pg.keyboard.press('Enter')
    qa.wait(pg,"()=>document.querySelector('#ark-app').dataset.view==='abode'",30000)
    cultivate=pg.locator('[data-action=cultivate]');breakthrough=pg.locator('[data-action=breakthrough]')
    successes=[]
    for i in range(count):
        if not breakthrough.is_visible() and cultivate.is_visible() and cultivate.is_enabled():
            label=cultivate.inner_text().lower()
            if 'stop' not in label:cultivate.click()
        breakthrough.wait_for(state='visible',timeout=35000)
        qa.wait(pg,"()=>!document.querySelector('[data-action=breakthrough]').disabled",35000)
        before=pg.locator('#record-hp').inner_text().strip();breakthrough.click()
        pg.wait_for_function("(previous)=>document.querySelector('#record-hp').textContent.trim()!==previous",arg=before,timeout=30000)
        successes.append(pg.locator('#record-hp').inner_text());print('Actual cultivation',i+1,successes[-1],flush=True)
    pg.locator('#back-to-city').click();qa.wait(pg,"()=>document.querySelector('#ark-app').dataset.view==='city'",30000)
    return successes
def record_start(pg):
    pg.evaluate("""()=>{const canvas=document.querySelector('#explore-overlay'),stream=canvas.captureStream(25),parts=[];
      const rec=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8',videoBitsPerSecond:canvas.width*canvas.height>650000?3000000:900000});
      rec.ondataavailable=e=>{if(e.data.size)parts.push(e.data)};const finished=new Promise(resolve=>{rec.onstop=resolve});
      // QA-only actual background-draw timestamps, one per presented
      // Canvas frame. No clock/state mutation and not inferred from video fps.
      const ctx=canvas.getContext('2d'),original=ctx.drawImage,times=[];
      ctx.drawImage=function(...args){const src=args[0]?.src??'';if(src.includes('/art/explore/bamboo-forest-smooth.webp'))times.push(performance.now());return original.apply(this,args);};
      rec.start(250);window.__paintedPrivateMovie={rec,parts,finished,stream,ctx,original,times};}""")
def record_finish(pg,dest):
    pg.evaluate("""async()=>{const m=window.__paintedPrivateMovie;m.rec.stop();await m.finished;m.ctx.drawImage=m.original;m.stream.getTracks().forEach(t=>t.stop());m.blob=new Blob(m.parts,{type:'video/webm'});}""")
    size=pg.evaluate('()=>window.__paintedPrivateMovie.blob.size')
    with dest.open('wb') as f:
        for i in range(0,size,262144):
            data=pg.evaluate("""async ({i,n})=>{const a=new Uint8Array(await window.__paintedPrivateMovie.blob.slice(i,i+n).arrayBuffer());let s='';for(let j=0;j<a.length;j+=8192)s+=String.fromCharCode(...a.subarray(j,j+8192));return btoa(s)}""",{'i':i,'n':262144})
            f.write(base64.b64decode(data))
    return size
def main():
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--url',required=True);ap.add_argument('--platform',choices=['desktop','iphone-profile'],required=True);ap.add_argument('--out',type=Path,required=True);ap.add_argument('--cultivation-advances',type=int,default=8);ap.add_argument('--native-dpr',action='store_true',help='Use real iPhone-profile physical DPR (not 1x QA override)');args=ap.parse_args()
    out=args.out.resolve();out.mkdir(exist_ok=True,parents=True);mobile=args.platform!='desktop';width,height=(390,664) if mobile else (1152,700)
    errors=[];failures=[];trajectory=[];route_report={};screens={};encounter_report={}
    with sync_playwright() as pw:
        b=qa.launch_default(pw)
        ctx=b.new_context(**{**(pw.devices['iPhone 13'] if mobile else {}),'viewport':{'width':width,'height':height},'device_scale_factor':3 if mobile and args.native_dpr else 1})
        pg=ctx.new_page();pg.on('pageerror',lambda e:errors.append(str(e)));pg.on('requestfailed',lambda r:failures.append([r.url,r.failure]))
        qa.boot(pg,args.url);cultivation=boost(pg,args.cultivation_advances) if args.cultivation_advances else []
        qa.start(pg);qa.wait(pg,"()=>document.querySelector('#explore-scene')?.exploreSnapshot?.gait?.action==='idle'",45000)
        pre=probe(pg);assert pre['render']=='canvas2d'
        variants=pg.evaluate("()=>performance.getEntriesByType('resource').map(x=>x.name).filter(x=>x.includes('-v4paint-')||x.includes('-v5paper-'))")
        mandatory=('cultivator','boar') if pre.get('paperTier') else ('cultivator','boar','wolf','tiger')
        for name in mandatory:assert any(('explore-'+name+'-v4paint-' in x or 'explore-'+name+'-v5paper-' in x) for x in variants),name
        print('Actual new full-party atlas loaded; stats',pre['maxHp'],pre['attack'],pre['defense'],flush=True)
        pg.screenshot(path=str(out/'entrance.png'));record_start(pg);start=time.monotonic()
        if mobile:
            cdp=ctx.new_cdp_session(pg);j=qa.box(pg,'#explore-joystick');jx,jy=j['x']+j['width']/2,j['y']+j['height']/2;jr=.39*j['width']
        held=set();touching=False
        def input_(dx,dy):
            nonlocal held,touching
            norm=math.hypot(dx,dy)
            if mobile:
                if not norm:
                    if touching:qa.touch_event(cdp,'touchEnd',[])
                    touching=False;return
                if not touching:qa.touch_event(cdp,'touchStart',[(jx,jy)]);touching=True
                qa.touch_event(cdp,'touchMove',[(jx+jr*dx/norm,jy+jr*dy/norm)])
            else:
                desire=set()
                if norm and abs(dx)>=.36*norm:desire.add('a' if dx<0 else 'd')
                if norm and abs(dy)>=.36*norm:desire.add('w' if dy<0 else 's')
                for k in held-desire:pg.keyboard.up(k)
                for k in desire-held:pg.keyboard.down(k)
                held=desire
        def sample():
            a=probe(pg);trajectory.append(a);return a
        def go(tx,ty,timeout=8,tolerance=30):
            end=time.monotonic()+timeout;previous=None;last_improvement=time.monotonic();closest=float('inf');turn=0
            while time.monotonic()<end:
                p=sample()
                if not p['alive']:break
                dx,dy=tx-p['x'],ty-p['y'];dist=math.hypot(dx,dy)
                if dist<tolerance:input_(0,0);return True
                if dist<closest-5:closest=dist;last_improvement=time.monotonic();turn=0
                if time.monotonic()-last_improvement>.48:
                    # A real collision may block a quantized keyboard chord.
                    # Re-aim briefly along an adjacent direction, never bypass
                    # the collision system or assign a destination/position.
                    turn+=1;offset=(1 if turn%2 else -1)*math.pi/4
                    ang=math.atan2(dy,dx)+offset;dx,dy=math.cos(ang),math.sin(ang)
                input_(dx,dy)
                pg.wait_for_timeout(65)
            input_(0,0);return False
        def observe(seconds):
            end=time.monotonic()+seconds
            while time.monotonic()<end:sample();pg.wait_for_timeout(65)
        def closest(p,species):
            alive=[e for e in p['targets'] if e['species']==species]
            return min(alive,key=lambda q:math.hypot(q['x']-p['x'],q['y']-p['y']),default=None)
        def combat_move(species,seconds,mode):
            end=time.monotonic()+seconds
            while time.monotonic()<end:
                p=sample();e=closest(p,species)
                if not p['alive'] or e is None:break
                dx,dy=e['x']-p['x'],e['y']-p['y']
                if mode=='retreat':dx,dy=-dx,-dy
                elif mode=='circle':dx,dy=-dy,dx
                if math.hypot(dx,dy)>3:input_(dx,dy)
                pg.wait_for_timeout(70)
            input_(0,0)
        routes=qa.snapshot(pg)['map']['routes'];observe(.3)
        for route,species,zone in [('entranceToMeadow','boar','boar-meadow'),('meadowToRiverbank','wolf','wolf-riverbank'),('riverbankToTerrace','tiger','tiger-terrace')]:
            successes=[]
            for i,q in enumerate(routes[route][1:]):
                reached=go(q['x'],q['y'],timeout=8,tolerance=34 if species=='boar' else 25)
                successes.append(reached);p=sample();print('Waypoints',species,i+1,reached,(round(p['x']),round(p['y'])),flush=True)
                if not reached:
                    # Retry the exact manually reachable waypoint from the
                    # actual position before proceeding farther along route.
                    reached=go(q['x'],q['y'],timeout=5,tolerance=34)
                    successes[-1]=reached
                    if not reached:break
            p=sample();route_report[species]={'waypoints':successes,'discovered':zone in p['discovered'],'at':p['zone']}
            if not p['alive'] or zone not in p['discovered']:break
            pg.screenshot(path=str(out/(species+'-arrived.png')))
            # Approach, hold for honest stationary hit, and then retreat/circle
            # to test no-slide moving blade/effects and real beast motion.
            combat_move(species,.72,'approach');input_(0,0);observe(1.55)
            combat_move(species,.38,'retreat');combat_move(species,.45,'circle');combat_move(species,.5,'approach');input_(0,0);observe(.55)
            pg.screenshot(path=str(out/(species+'-combat.png')))
            encounter_report[species]=sum(1 for t in trajectory for a in t['actors'] if a['species']==species and a['action']=='attack')
            # Return to zone center before tackling next narrow path, keeping
            # collision/terrain checks authoritative during the real travel.
            pos=routes[route][-1];go(pos['x'],pos['y'],timeout=5,tolerance=33)
        input_(0,0);observe(.35);r0=sample();respawn=None
        # At Qi Gathering VIII boars survive the first slash, giving every
        # species a real chance to demonstrate its own attack. Stronger
        # cultivation one-shots the boar before its strike can be observed.
        # A late tiger defeat is legitimate gameplay: verify actual timed
        # entrance recovery rather than requiring invulnerability or cheats.
        def observed_timed_respawn(dead):
            nonlocal respawn
            killed=dead;recovered=dead;deadline=time.monotonic()+8
            while not recovered['alive'] and time.monotonic()<deadline:
                pg.wait_for_timeout(65);recovered=sample()
            entrance=qa.snapshot(pg)['map']['entrance']
            respawn={'scheduledAt':killed['respawnAt'],'observedAt':recovered['at'],'position':[recovered['x'],recovered['y']],'hp':recovered['hp'],'maxHp':recovered['maxHp']}
            assert recovered['alive'] and recovered['hp']==recovered['maxHp'] and math.hypot(recovered['x']-entrance['x'],recovered['y']-entrance['y'])<=1.5 and recovered['at']>=killed['respawnAt'],respawn
            return recovered
        if not r0['alive']:r0=observed_timed_respawn(r0)
        observe(.55);r1=sample()
        if not r1['alive']:
            # A real defeat can occur during the final stillness window.
            # Test scheduled recovery and then a fresh stillness interval.
            r0=observed_timed_respawn(r1);observe(.55);r1=sample()
        assert r1['alive']
        drift=math.hypot(r0['x']-r1['x'],r0['y']-r1['y'])
        duration=time.monotonic()-start;pg.screenshot(path=str(out/'stopped.png'))
        raw=out/'actual-world.webm';print('Recording complete; recovering actual Canvas2D stream',flush=True)
        raw_size=record_finish(pg,raw)
        actual_paints=pg.evaluate('()=>window.__paintedPrivateMovie.times')
        assert len(actual_paints)>10
        ctx.close();b.close()
    (out/'actual-canvas-frame-times.json').write_text(json.dumps(actual_paints))
    (out/'trace.json').write_text(json.dumps(trajectory,separators=(',',':')))
    target=out/('ArkZone-painted-'+args.platform+'.mp4')
    max_rate=min(2100000,int(4_700_000*8/max(1,duration)*.8))
    # If real measured backing adapts while recording, keep the movie
    # dimensions fixed at the minimum actually presented backing (no art or
    # time manipulation). Native-DPR exact screenshot evidence is separate.
    minimum_dpr=min(t['quality']['dpr'] for t in trajectory if t.get('quality'))
    video_w=max(2,int(pre['cam']['width']*minimum_dpr)//2*2);video_h=max(2,int(pre['cam']['height']*minimum_dpr)//2*2)
    subprocess.run([get_ffmpeg_exe(),'-hide_banner','-loglevel','error','-y','-i',str(raw),'-vf',f'fps=25,scale={video_w}:{video_h}:flags=lanczos','-an','-c:v','libx264','-threads','1','-preset','veryfast','-crf','22','-maxrate',str(max_rate),'-bufsize',str(max_rate),'-pix_fmt','yuv420p','-movflags','+faststart',str(target)],check=True)
    info=subprocess.run([get_ffmpeg_exe(),'-hide_banner','-i',str(target),'-frames:v','1','-f','null','-'],capture_output=True,text=True).stderr
    dur=re.search(r'Duration:\s+(\d+):(\d+):(\d+\.\d+)',info);decoded_secs=sum(float(x)*60**(2-i) for i,x in enumerate(dur.groups())) if dur else None
    actions=collections.Counter(t['action'] for t in trajectory if t['action'])
    strike=collections.Counter(t['attackVisual'] for t in trajectory if t.get('attackVisual'))
    used=collections.defaultdict(lambda:collections.defaultdict(set));weapons=0;glints=0;max_err=0;lowest=-1e9
    for t in trajectory:
        for a in t['actors']:
            if a['image']:
                if a.get('presentedTier')=='emergency':
                    # Keep diagnostic evidence before the explicit zero-
                    # emergency acceptance gate; do not count a fail-safe
                    # idle as genuine moving/strike observation.
                    assert 'explore-paper-fallback-' in a['image'],a
                    continue
                assert any('explore-'+a['species']+kind in a['image'] for kind in ('-v4paint-','-v5paper-','-paper-retina-')),a
                used[a['species']][a['action']].add(a['frameIndex'])
        g=t.get('hiltGlint')
        if g:
            glints+=1;assert t.get('weaponGrip') and math.dist(g['anchor'],t['weaponGrip'])<=1e-7 and g['radius']<=4.5
            assert g['weaponVisibility'] in ('sheathed','occluded') and g['at']==t['attackId'] and g['dir']==t['dir'] and g['frameIndex']==t['frame']
            assert g['anchor'][1]+g['radius']<=t['ground'][1]-9+1e-7 and not t.get('slash')
        q=t.get('slash')
        if not q:continue
        assert t.get('weaponVisibility') in ('drawn','visible')
        weapons+=1
        assert q['at']==t['attackId'] and q['dir']==t['dir'] and q['frameIndex']==t['frame']
        gx,gy=q['grip'];tx,ty=q['tip'];ax,ay=q['anchor'];dx,dy=tx-gx,ty-gy
        err=abs((ax-gx)*dy-(ay-gy)*dx)/math.hypot(dx,dy);max_err=max(err,max_err)
        low=max(x[1] for x in q['outer']+q['inner'])-t['ground'][1];lowest=max(lowest,low)
        assert err<1e-7 and low<=-9+1e-7,('detached or ground-centered slash',t)
    used={k:{a:sorted(s) for a,s in v.items()} for k,v in used.items()}
    report={'platform':args.platform,'viewport':[width,height],'nativeDpr':pre.get('nativeDpr',1),'paperRetina':None,'realGameRecording':'actual default headless browser (not forced software), Canvas2D genuine sprite frames, normal-speed recorded output and visible actor labels; HUD/native screenshot separate; fixed playback size at minimum actual adaptive backing','actualRecordedDurationSeconds':decoded_secs,'realInputWallSeconds':duration,'bytes':target.stat().st_size,'rawRecordedBytes':raw_size,
            'realUiCultivationAdvances':cultivation,'playerStatsBeforeHunt':{'maxHp':pre['maxHp'],'attack':pre['attack'],'defense':pre['defense']},
            'landmarkRoutes':route_report,'nativeActorsObserved':used,'beastAttackObservations':encounter_report,'playerActions':dict(actions),'playerStrikeVisuals':dict(strike),'bladeSamples':weapons,'honestHiltGlintSamples':glints,'maxBladeAttachmentErrorLogicalPx':max_err,'lowestBladeRibbonPointRelativeToFootLogicalPx':lowest,'stopDriftLogicalPx':drift,'diagonalObservations':sum(bool(t['moving'] and t['dir'] in ('NE','NW','SE','SW')) for t in trajectory),
            'pageErrors':errors,'requestFailures':failures,'timedEntranceRespawn':respawn,'finalAlive':r1['alive']}
    gaps=[b-a for a,b in zip(actual_paints,actual_paints[1:]) if b>a]
    report['actualCanvasDrawTimingDuringRecordedTest']={'observedPresents':len(actual_paints),'sampleSpanMs':actual_paints[-1]-actual_paints[0],
      'medianGapMs':sorted(gaps)[len(gaps)//2],'p95GapMs':sorted(gaps)[min(len(gaps)-1,int(len(gaps)*.95))],'maxGapMs':max(gaps),
      'measuredMeanObservedDrawsPerSecond':1000*(len(actual_paints)-1)/(actual_paints[-1]-actual_paints[0]),
      'scope':'Actual Canvas map draw timestamps while browser recording and QA polling; host/profile and QA overhead, not hardware/FPS guarantee'}
    if any(t.get('paperTier') for t in trajectory):
        ps=[t['paperTier'] for t in trajectory if t.get('paperTier')]
        report['paperRetina']={'physicalProfileDpr':pre.get('nativeDpr'),'actualBackingDpr':pre['quality']['dpr'],'actualBackingDprObservations':dict(collections.Counter(t['quality']['dpr'] for t in trajectory if t.get('quality'))),'videoOutputPixels':[video_w,video_h],
           'maxDecodedAndReservedBodyBytes':max(t['decodedBytes']+t['reservedBytes']+t['staticFallbackDecodedBytes'] for t in ps),
           'maxEmergencyDraws':max(t['emergencyDraws'] for t in ps),
           'playerActualRenderTierObservations':dict(collections.Counter(t.get('playerRenderTier') for t in trajectory)),
           'speciesActualRenderTierObservations':{n:dict(collections.Counter(a.get('presentedTier') for t in trajectory for a in t['actors'] if a['species']==n)) for n in ('boar','wolf','tiger')}}
        same_clip_changes=[];same_clip_down=0
        for a,b in zip(trajectory,trajectory[1:]):
            if a['action']==b['action'] and a['dir']==b['dir'] and a.get('nativeDpr')==b.get('nativeDpr') and a.get('playerRenderTier')!=b.get('playerRenderTier'):
                d={'at':b['at'],'direction':b['dir'],'action':b['action'],'from':a.get('playerRenderTier'),'to':b.get('playerRenderTier')}
                same_clip_changes.append(d)
                if d['from']=='retina' and d['to']!='retina':same_clip_down+=1
        encoded=[t['encodedSource'] for t in ps if t.get('encodedSource')]
        if encoded:
            report['paperRetina']['encodedBaseWorkingSet']={'startupFetchedBytes':pre['paperTier']['baseEncodedBytes'],'retainedReservedPeakBytes':max(v['peakEncodedBytes'] for v in encoded),'baseCapBytes':encoded[0]['budget'],'totalActuallyFetchedBaseBytes':max(v['totalFetchedEncodedBytes'] for v in encoded),'optionalEncodedPageReserveBytes':20*1024**2-encoded[0]['budget']}
        report['paperRetina']['samePlayerClipTierTransitions']=same_clip_changes
        report['paperRetina']['samePlayerClipRetinaDowngrades']=same_clip_down
        beast_changes=[]
        for a,b in zip(trajectory,trajectory[1:]):
            earlier={e['id']:e for e in a['actors']}
            for x in b['actors']:
                y=earlier.get(x['id'])
                if y and x['action']==y['action'] and x['direction']==y['direction'] and x.get('presentedTier')!=y.get('presentedTier'):
                    beast_changes.append({'at':b['at'],'species':x['species'],'id':x['id'],'action':x['action'],'dir':x['direction'],'from':y.get('presentedTier'),'to':x.get('presentedTier')})
        report['paperRetina']['sameBeastClipTierChanges']=beast_changes
        report['paperRetina']['sameBeastClipRetinaDowngrades']=sum(e['from']=='retina' and e['to']!='retina' for e in beast_changes)
    marks=[t['readability'] for t in trajectory if t.get('readability')]
    if marks:
        overlap_pairs=0;hero_cover=0;tested=0
        for plan in marks:
            m=plan['marks'];assert len(m)==plan['visibleActors']==len(set(x['id'] for x in m)),plan
            assert plan['fullNames']<=2 and plan['microHealth']+plan['fullNames']==len(m)
            assert plan['scratchAllocatedPixels']<=4*220000
            for x in m:
                tested+=1;assert abs(x['health']-(max(0,min(1,x['sourceHp']/x['sourceMaxHp'])) if x['sourceMaxHp']>0 else 0))<1e-12,x
            for i,x in enumerate(m):
                a=x['rect']
                if x['kind']!='player' and plan.get('playerBody'):
                    b=plan['playerBody'];hero_cover+=int(min(a['x']+a['w'],b['x']+b['w'])>max(a['x'],b['x']) and min(a['y']+a['h'],b['y']+b['h'])>max(a['y'],b['y']))
                for y in m[i+1:]:
                    b=y['rect'];overlap_pairs+=int(min(a['x']+a['w'],b['x']+b['w'])>max(a['x'],b['x']) and min(a['y']+a['h'],b['y']+b['h'])>max(a['y'],b['y']))
        report['inkReadability']={'visualSnapshots':len(marks),'exactRenderedHpMarks':tested,'maxVisibleActors':max(p['visibleActors'] for p in marks),'maxFullNames':max(p['fullNames'] for p in marks),'maxMicroHealth':max(p['microHealth'] for p in marks),'actualLabelOverlapPairs':overlap_pairs,'nonPlayerMarkOnPlayerCropPairs':hero_cover,'sourceAlphaContourCandidateSnapshots':sum(p['contourCandidates']>0 for p in marks),'peakScratchAllocatedPixels':max(p['scratchAllocatedPixels'] for p in marks),'scope':'Actual renderer mark plans; bounding candidates do not certify material overlap (separate pixel fixture).'}
    (out/'playtest.json').write_text(json.dumps(report,indent=2));print(json.dumps(report),flush=True)
    if report['paperRetina']:
        assert report['paperRetina']['maxDecodedAndReservedBodyBytes']<=80*1024**2
        assert report['paperRetina']['maxEmergencyDraws']==0,report['paperRetina']
        if (e:=report['paperRetina'].get('encodedBaseWorkingSet')):
            assert e['startupFetchedBytes']<=e['baseCapBytes'] and e['retainedReservedPeakBytes']+e['optionalEncodedPageReserveBytes']<=20*1024**2,e
        if args.native_dpr:
            assert report['paperRetina']['playerActualRenderTierObservations'].get('retina',0)>0
            assert all(report['paperRetina']['speciesActualRenderTierObservations'][n].get('retina',0)>0 for n in ('boar','wolf','tiger')),report['paperRetina']
    assert set(route_report)=={'boar','wolf','tiger'} and all(v['discovered'] for v in route_report.values()),'All three real zones must be reached'
    assert set(used)=={'boar','wolf','tiger'} and all(any(a in ('walk','jog','run','sprint') for a in used[n]) and encounter_report.get(n,0)>0 for n in used),'Each beast must be actually observed moving and attacking'
    assert strike['stationary']>0 and sum(strike[s] for s in ('travel-preserving-hit','travel-aligned-strike'))>0 and weapons>0
    assert drift<1.5 and report['diagonalObservations']>0 and not errors and not failures and r1['alive'] and 0<target.stat().st_size<=5_000_000
if __name__=='__main__':main()
