#!/usr/bin/env python3
"""Verify final direct-illustrated Explore art, actual decoded alpha, timing, and visual contact estimates.

No rig-deformation or exact 3D contact claim is made. Raw original illustrated
sheets remain private; their source/crop provenance receipts are recorded.
Requires Pillow and NumPy. Browser QA separately observes actual game rendering.
"""
from pathlib import Path
from PIL import Image,ImageDraw,ImageChops
import hashlib,json,math,itertools,statistics
import numpy as np
ROOT=Path(__file__).resolve().parents[1]
manifest=json.loads((ROOT/'src/explore/sprites.mjs').read_text().split('Object.freeze(',1)[1].rsplit(');',1)[0])
if manifest.get('provenance',{}).get('paintedVersion')==4:
    import subprocess,sys
    raise SystemExit(subprocess.call([sys.executable,str(ROOT/'scripts/explore/verify-painted-actors.py'),'--repo',str(ROOT)]))
assert manifest['version']==3,'Expected directly illustrated v3 assets'
DIRECTIONS={'N':(0,-1),'NE':(math.sqrt(.5),-math.sqrt(.5)),'E':(1,0),'SE':(math.sqrt(.5),math.sqrt(.5)),
            'S':(0,1),'SW':(-math.sqrt(.5),math.sqrt(.5)),'W':(-1,0),'NW':(-math.sqrt(.5),-math.sqrt(.5))}
VIEWS={'N':('north',False),'NE':('back',False),'E':('east',False),'SE':('front',False),'S':('south',False),
       'SW':('front',True),'W':('east',True),'NW':('back',True)}
CANONICAL=('N','NE','E','SE','S')
MIRRORS={'W':'E','NW':'NE','SW':'SE'}
MOTIONS=('idle','walk','jog','run','sprint','attack')
minimum={'idle':6,**{x:8 for x in MOTIONS if x!='idle'}}
actors=manifest['actors'];assert set(actors)=={'cultivator','boar','wolf','tiger'}
sidecar=json.loads((ROOT/'documentation/explore-shadow-contact-inputs.json').read_text())['poses']
receipts=json.loads((ROOT/'documentation/explore-illustrated-source-receipts.json').read_text())
assert set(receipts['actors'])==set(actors)
assert receipts['method']=='direct individually illustrated complete body poses; crop, alpha isolation, translation and consistent uniform raster scaling only; no final pose deformation'
textures={};rects={};alpha_metrics={};signatures={};clip_metrics={};clip_pose_data={};contacts_support=[];contact_residual=[];actor_residual={name:[] for name in actors};player_labeled_residual=[];player_gait_labeled_residual=[];allcontacts=0;site_refs=0;tight_source_frames=0
for name,actor in actors.items():
    assert actor['sourceMethod']=='direct-illustration'
    assert actor['scale']>0 and actor['displayHeight']>0
    assert set(actor['animations'])==set(MOTIONS)
    for motion,animation in actor['animations'].items():
        clips=animation['directions'];assert set(clips)==set(DIRECTIONS)
        for direction,clip in clips.items():
            expected_view,expected_flip=VIEWS[direction]
            assert clip['projectionView']==expected_view and clip['flipX']==expected_flip,(name,motion,direction)
            assert clip['fps']>0 and clip['loop']==(motion!='attack')
            n=len(clip['frames']);assert n>=minimum[motion],(name,motion,direction,n)
            phases=[f['phase'] for f in clip['frames']]
            assert phases[0]==0 and all(a<b for a,b in zip(phases,phases[1:]))
            assert phases[-1]<1 if clip['loop'] else phases[-1]==1
            if motion not in ('idle','attack'):assert clip['cycleGroundPixels']>0
            frame_signatures=[];poses=[];stance=[];labeled_stance=[]
            for i,f in enumerate(clip['frames']):
                site_refs+=1
                path=f.get('image') or clip.get('image')
                assert path.startswith('art/explore/explore-'+name+'-v3-') and path.endswith('.webp') and '..' not in path
                if path not in textures:
                    img=Image.open(ROOT/'public'/path).convert('RGBA');img.load()
                    assert img.width<=2048 and img.height<=2048
                    textures[path]=img;rects[path]={}
                im=textures[path];x,y,w,h=[f[k] for k in ('x','y','w','h')]
                assert all(isinstance(v,int) for v in (x,y,w,h)) and x>=0 and y>=0 and w>0 and h>0 and x+w<=im.width and y+h<=im.height
                assert 0<=f['pivotX']<w and f['pivotY']>=0 and max(0,f['pivotY']-h)*actor['scale']<=16,(name,motion,direction,i,'invalid ground pivot or excessive illustrated air gap')
                key=(x,y,w,h);metrics_key=(path,key,float(f['pivotX']),float(f['pivotY']))
                if metrics_key not in alpha_metrics:
                    rgba=im.crop((x,y,x+w,y+h));a=rgba.getchannel('A');bbox=a.getbbox()
                    assert bbox is not None and a.getextrema()[1]>=245
                    # Direct source cels deliberately retain tight alpha
                    # bounds; their actual atlas gutter is external, with
                    # transparent neighbouring texels to protect filtering.
                    # Independently verify that real pack gutter instead of
                    # requiring arbitrary unused padding inside each crop.
                    assert x>=1 and y>=1 and x+w<im.width and y+h<im.height,(path,key,'missing real gutter')
                    alpha=im.getchannel('A')
                    for ring in [(x-1,y-1,x+w+1,y),(x-1,y+h,x+w+1,y+h+1),(x-1,y,x,y+h),(x+w,y,x+w+1,y+h)]:
                        assert alpha.crop(ring).getbbox() is None,(path,key,ring,'nontransparent atlas gutter')
                    if bbox[0]==0 or bbox[1]==0 or bbox[2]==w or bbox[3]==h:tight_source_frames+=1
                    digest=hashlib.sha256(rgba.tobytes()).hexdigest()
                    if key in rects[path]:assert rects[path][key]==digest
                    else:rects[path][key]=digest
                    mat=np.asarray(a,dtype=np.float64);mass=mat.sum()
                    yy,xx=np.indices(mat.shape)
                    cx=float(((xx+.5)*mat).sum()/mass-f['pivotX']);cy=float(((yy+.5)*mat).sum()/mass-f['pivotY'])
                    ys,xs=np.nonzero(mat>=32)
                    pixels=np.asarray(rgba,dtype=np.float64)
                    mean_rgb=tuple(float((pixels[:,:,k]*mat).sum()/mass) for k in range(3))
                    # A pivot-aligned native alpha core checks adjacent same-
                    # facing shape continuity without any deforming reproject.
                    cy0,cx0=np.nonzero(mat>=128)
                    ax=np.floor(cx0-f['pivotX']+.5).astype(np.int32);ay=np.floor(cy0-f['pivotY']+.5).astype(np.int32)
                    assert np.all((ax>=-2048)&(ax<2048)&(ay>=-2048)&(ay<2048))
                    # Compact pivot-root sorted native coordinates avoid
                    # millions of Python tuples during the actual pixel audit.
                    core=np.unique((ay+2048)*4096+(ax+2048))
                    alpha_metrics[metrics_key]=(digest,cx,cy,mass/255,xs+.5,ys+.5,mean_rgb,core)
                digest,cx,cy,area,xs,ys,mean_rgb,core=alpha_metrics[metrics_key]
                flip=clip['flipX'];scale=actor['scale']
                frame_signatures.append(digest);poses.append(((-cx if flip else cx)*scale,cy*scale,area*scale**2,mean_rgb,core))
                k=f'{name}:{motion}:{direction}:{i}';record=sidecar[k]
                assert record['source']==[path,x,y,w,h,f['pivotX'],f['pivotY'],flip,scale],('stale painted pose contact record',k)
                points=record['controls']['contacts'];active=[];labeled={}
                for j,c in enumerate(points):
                    if c.get('active',True) is False:continue
                    mx,my=float(c['x'])+f['pivotX'],float(c['y'])+f['pivotY']
                    nearest=float(np.sqrt(((xs-mx)**2+(ys-my)**2).min()))
                    contacts_support.append(nearest);allcontacts+=1
                    # Native AA margin and hand-annotated boundary uncertainty
                    # are tolerated, but detached contact markers are not.
                    assert nearest<=5.0,(k,c,'painted contact detached by native pixels',nearest)
                    point=((-float(c['x']) if flip else float(c['x']))*scale,float(c['y'])*scale)
                    active.append(point)
                    if name=='cultivator' and 'foot' in c and 'marker' in c:
                        labeled[(c['foot'],c['marker'])]=point
                stance.append(active);labeled_stance.append(labeled)
            signatures[(name,motion,direction)]=tuple(frame_signatures)
            distinct=len(set(frame_signatures));assert distinct>=minimum[motion],(name,motion,direction,'not enough genuinely different illustrated frames',distinct)
            pairs=list(zip(poses,poses[1:]));indices=list(zip(range(n-1),range(1,n)))
            if clip['loop']:pairs.append((poses[-1],poses[0]));indices.append((n-1,0))
            centroid=[math.hypot(a[0]-b[0],a[1]-b[1]) for a,b in pairs]
            area_step=[abs(a[2]-b[2])/max(a[2],b[2]) for a,b in pairs]
            rgb_step=[math.sqrt(sum((x-y)**2 for x,y in zip(a[3],b[3]))) for a,b in pairs]
            core_iou=[]
            for a,b in pairs:
                inter=np.intersect1d(a[4],b[4],assume_unique=True).size
                core_iou.append(inter/max(1,a[4].size+b[4].size-inter))
            measured=[]
            for i,j in indices:
                delta=phases[j]-phases[i] if j else 1-phases[i]
                world_dist=clip.get('cycleGroundPixels',0) if motion not in ('idle','attack') else 0
                dx,dy=DIRECTIONS[direction]
                prior=stance[i];current=[(p[0]+world_dist*delta*dx,p[1]+world_dist*delta*dy) for p in stance[j]]
                # Paw/hoof labels in painted source art can be frame-local
                # visible order, not persistent anatomical identities. Match
                # the nearest observable active markers one-to-one, reporting
                # an estimated registration residual only.
                if prior and current:
                    small,large=(prior,current) if len(prior)<=len(current) else (current,prior)
                    best=min(([math.hypot(a[0]-b[0],a[1]-b[1]) for a,b in zip(small,perm)]
                        for perm in itertools.permutations(large,len(small))),key=lambda v:sum(x*x for x in v))
                    measured.extend(best);contact_residual.extend(best);actor_residual[name].extend(best)
                if name=='cultivator':
                    for marker in labeled_stance[i].keys()&labeled_stance[j].keys():
                        a,b=labeled_stance[i][marker],labeled_stance[j][marker]
                        r=math.hypot(b[0]-a[0]+world_dist*delta*dx,b[1]-a[1]+world_dist*delta*dy)
                        player_labeled_residual.append(r)
                        if motion not in ('idle','attack'):player_gait_labeled_residual.append(r)
            clip_pose_data[(name,motion,direction)]=poses
            clip_metrics[f'{name}:{motion}:{direction}']={'paintedFrameCount':n,'distinctDecodedFrames':distinct,'fps':clip['fps'],
                'maxRootRelativeAlphaCentroidStepLogicalPx':max(centroid),'maxRelativeAlphaAreaStep':max(area_step),
                'maxAdjacentAlphaWeightedRgbDelta':max(rgb_step),'minimumAdjacentPivotAlignedCoreIoU':min(core_iou),'nearestObservableAdjacentSupportPairs':len(measured),
                'maxNearestObservable2DContactResidualLogicalPx':max(measured,default=None)}
            # Large image-to-image scale flares or exceptional root-relative
            # pose jumps are visible defects, not legitimate fine motion.
            # These are guardrails, not claims of physical foot locking.
            assert max(area_step)<(.40 if motion=='idle' else .53),(name,motion,direction,'large alpha area discontinuity',max(area_step))
            assert max(centroid)<(14 if motion=='idle' else 32),(name,motion,direction,'large body pose discontinuity',max(centroid))
            assert max(rgb_step)<(45 if motion=='idle' else 65),(name,motion,direction,'unexpected palette jump/flicker',max(rgb_step))
            assert min(core_iou)>(.42 if motion=='idle' else .12),(name,motion,direction,'large same-view silhouette identity discontinuity',min(core_iou))
        canonical=[signatures[(name,motion,d)] for d in CANONICAL]
        assert len(set(canonical))==5,(name,motion,'aliased direct source directions')
        for d,other in MIRRORS.items():
            assert signatures[(name,motion,d)]==signatures[(name,motion,other)],(name,motion,d,'incorrect source mirror')
            assert [f['phase'] for f in clips[d]['frames']]==[f['phase'] for f in clips[other]['frames']]
            assert clips[d]['fps']==clips[other]['fps'] and clips[d].get('cycleGroundPixels')==clips[other].get('cycleGroundPixels')
cross_action={}
for name in actors:
    for direction in CANONICAL:
        idle=clip_pose_data[(name,'idle',direction)]
        ic=np.median(np.array([[p[0],p[1]] for p in idle]),axis=0);ia=statistics.mean(p[2] for p in idle)
        rgb0=np.mean(np.array([p[3] for p in idle]),axis=0)
        attack=clip_pose_data[(name,'attack',direction)]
        ready=max(float(np.linalg.norm(np.array([p[0],p[1]])-ic)) for p in (attack[0],attack[-1]))
        ratios={};color={}
        for act in MOTIONS:
            seq=clip_pose_data[(name,act,direction)]
            ratios[act]=statistics.mean(p[2] for p in seq)/ia
            color[act]=float(np.linalg.norm(np.mean(np.array([p[3] for p in seq]),axis=0)-rgb0))
        cross_action[f'{name}:{direction}']={'idleAttackReadyCentroidResidualLogicalPx':ready,'meanAlphaAreaRatioToIdleByAction':ratios,'meanRgbDeltaToIdleByAction':color}
        assert ready<24,(name,direction,'attack readied pose root shift',ready)
        assert min(ratios.values())>.52 and max(ratios.values())<1.75,(name,direction,'large cross-action size/coverage difference',ratios)
        assert max(color.values())<55,(name,direction,'inconsistent material across action sheets',color)
asset_report=[];encoded=decoded=frames=0
for path,im in textures.items():
    occ=Image.new('L',im.size);draw=ImageDraw.Draw(occ)
    for x,y,w,h in rects[path]:
        assert occ.crop((x,y,x+w,y+h)).getbbox() is None,(path,(x,y,w,h),'overlap')
        draw.rectangle((x,y,x+w-1,y+h-1),fill=255)
    assert ImageChops.subtract(im.getchannel('A'),occ).getbbox() is None,(path,'opaque garbage outside packed frames')
    file=ROOT/'public'/path;payload=file.read_bytes();n=len(rects[path]);frames+=n;encoded+=len(payload);decoded+=im.width*im.height*4
    asset_report.append({'path':path,'w':im.width,'h':im.height,'bytes':len(payload),'sha256':hashlib.sha256(payload).hexdigest(),'frames':n})
assert set(textures)=={'art/explore/'+f.name for f in (ROOT/'public/art/explore').glob('explore-*.webp') if not f.name.startswith('explore-shadow-')}
assert encoded<=20*1024**2 and decoded<=80*1024**2,(encoded,decoded)
assert site_refs==len(sidecar)
def p95(v):return sorted(v)[min(len(v)-1,int(len(v)*.95))] if v else None
report={'status':'PASS','method':'direct individually illustrated 2D frames, not rig generated','actualPackedFrames':frames,'directionalFrameReferences':site_refs,
 'textures':len(textures),'tightDirectSourceCropCount':tight_source_frames,'encodedTextureBytes':encoded,'decodedRgbaBytes':decoded,'assets':sorted(asset_report,key=lambda a:a['path']),
 'estimatedActiveContactMarkers':allcontacts,'maxNativeAlphaSupportDistancePx':max(contacts_support,default=None),'p95NativeAlphaSupportDistancePx':p95(contacts_support),
 'nearestObservableAdjacentSupportPairs':len(contact_residual),'maxNearestObservable2DContactResidualLogicalPx':max(contact_residual,default=None),'p95NearestObservable2DContactResidualLogicalPx':p95(contact_residual),
 'nearestObservableResidualByActor':{k:{'samples':len(v),'p95':p95(v),'max':max(v,default=None)} for k,v in actor_residual.items()},
 'playerGaitSameVisibleMarkerResidual':{'samples':len(player_gait_labeled_residual),'p95':p95(player_gait_labeled_residual),'max':max(player_gait_labeled_residual,default=None)},
 'playerSameVisibleMarkerResidual':{'samples':len(player_labeled_residual),'p95':p95(player_labeled_residual),'max':max(player_labeled_residual,default=None),'note':'Approximate visually labelled sole/heel/toe continuity only, not validated anatomical identity or rigid physical lock'},

 'maxRootRelativeAlphaCentroidStepLogicalPx':max(x['maxRootRelativeAlphaCentroidStepLogicalPx'] for x in clip_metrics.values()),
 'maxRelativeAlphaAreaStep':max(x['maxRelativeAlphaAreaStep'] for x in clip_metrics.values()),
 'maxAdjacentAlphaWeightedRgbDelta':max(x['maxAdjacentAlphaWeightedRgbDelta'] for x in clip_metrics.values()),
 'minimumAdjacentPivotAlignedCoreIoU':min(x['minimumAdjacentPivotAlignedCoreIoU'] for x in clip_metrics.values()),'crossActionConsistency':cross_action,'clipMetrics':clip_metrics,
 'scope':'Exact decoded raster bounds/alpha, unique painted views and pose timing, source-labelled 2D contacts and visual discontinuity guardrails. Contact markers may be frame-local visible order; nearest-observable matching is a 2D registration metric, not identifiable anatomical stride or validated 3D rig locking. Actual visual smoothness and collision behavior checked in browser.'}
print(json.dumps(report,indent=2))
