#!/usr/bin/env python3
"""Audit painted actor release against every actual packed RGBA sample and receipt.
Optional --sources reproduces pixels from private original unretouched PNGs
after the same explicit minimal weak-alpha sanitation and common world grid.
"""
from pathlib import Path
import argparse,hashlib,importlib.util,io,json,math,re,statistics,tempfile,sys
from PIL import Image
import numpy as np
ROOT=Path(__file__).resolve().parents[2]
def read(path):return json.loads(path.read_text('utf-8-sig'))
def sha(b):return hashlib.sha256(b).hexdigest()
def main():
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--repo',type=Path,default=ROOT);ap.add_argument('--sources',type=Path);args=ap.parse_args()
    root=args.repo.resolve();pub=root/'public';doc=root/'documentation'
    spec=importlib.util.spec_from_file_location('painted_import',root/'scripts/explore/import-painted-actors.py');p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)
    cast=p.load_module(root/'scripts/explore/generate-sprite-shadows.py','painted_cast_verify')
    m=p.load_manifest(root);r=read(doc/'explore-painted-source-receipts.json');s=read(doc/'explore-shadow-contact-inputs.json')['poses']
    assert r['schema']=='arkzone.painted-source-receipts/1' and set(m['actors'])==set(p.ACTORS)
    assert m['provenance']['paintedVersion']==4
    grade_defs=r.get('presentationGrades',{});assert grade_defs==m['provenance'].get('presentationGrades',{})
    grade_audit=p.load_module(root/'scripts/explore/verify-paper-wolf-grade.py','independent_paper_grade') if grade_defs else None
    if m['provenance'].get('paperRigVersion'):
        cast.DENSITY=float(m['provenance']['shadows']['density'])
        assert .375<=cast.DENSITY<=.55
    body_jobs={};shadow_jobs={};canon=set();direction_refs=set();sequences={};frames={};all_body=0;all_cast=0
    raw_cache={};motion_report={};contacts_report={}
    source_alpha_cache=tempfile.TemporaryDirectory(prefix='independent-native-casts-',dir=root/'node_modules') if args.sources else None
    for name,a in m['actors'].items():
        assert a['paintedVersion']==4 and a['sourceMethod'] in ('direct-illustration','articulated-painted-2d','mixed-painted-2d') and a['sourceMethod']==r['actors'][name]['sourceMethod'] and a['displayHeight']==p.LABEL[name]
        cfg=r['actors'][name];sc=a['scale'];assert sc==cfg['worldScale']
        assert math.isclose(sc*cfg['runtimeDensity'],1)
        if args.sources:
            source=args.sources.resolve()/name
            assert sha((source/'manifest.json').read_bytes())==cfg['sourceManifestSha256']
        for act,an in a['animations'].items():
            ds=an['directions'];assert set(ds)==set(p.DIRS);assert act in p.MOTIONS or (name=='cultivator' and act in p.OPTIONAL)
            for d,c in ds.items():
                base=c.get('mirrorOf',d);alias=base!=d;assert c['flipX']==alias and c['projectionView']==base
                if alias:assert p.MIRRORS[d]==base and not ds[base].get('mirrorOf')
                phases=[f['phase'] for f in c['frames']]
                assert len(phases)>=p.MINIMUM[act] and phases[0]==0 and all(x<y for x,y in zip(phases,phases[1:]))
                assert (phases[-1]<1 if c['loop'] else phases[-1]==1) and c['loop']==(act!='attack')
                if act not in ('idle','attack'):assert c['cycleGroundPixels']>0
                if act in p.OPTIONAL:
                    normal=a['animations'][act.replace('strike','')]['directions'][d]
                    assert c['baseGait']==act.replace('strike','') and c['cycleGroundPixels']==normal['cycleGroundPixels'] and phases==[f['phase'] for f in normal['frames']]
                seq=[]
                for i,f in enumerate(c['frames']):
                    k=f'{name}:{act}:{base}:{i}';canonical=d==base;fr=r['frames'][k]
                    direction=f'{name}:{act}:{d}:{i}';direction_refs.add(direction)
                    assert f['phase']==fr['phase'] and c['sourceType']==fr['sourceMethod'];assert fr['frameSourceMethod'] in ('direct-illustration','articulated-painted-2d')
                    if fr['frameSourceMethodDeclared'] is not None:assert p.canonical_frame_method(fr['frameSourceMethodDeclared'])==fr['frameSourceMethod']
                    assert math.isclose(fr['sourceWorldScale']/fr['sourceToRuntimeFactor'],sc,rel_tol=1e-10)
                    crop=fr['runtimeCrop'];factor=fr['sourceToRuntimeFactor'];px,py=fr['nativeGroundRoot']
                    assert fr['nativeTransparentGroundPaddingBottom']==max(0,math.floor(py)+1-fr['rawSize'][1])
                    assert max(0,py-fr['rawBounds'][3])*fr['sourceWorldScale']<=16
                    plate=fr.get('nativeSourcePlate');plates=c.get('nativeSourcePlates')
                    assert f.get('nativeSourcePlate')==plate
                    plate_scale=float(plates[plate]['scaleToClip']) if plate is not None else 1.0
                    assert math.isclose(plate_scale,fr['nativePlateScaleToClip']) and math.isclose(fr['nativeToReferenceScale'],fr['nativeClipToReferenceScale']*plate_scale)
                    assert math.isclose(fr['sourceWorldScale'],r['actors'][name]['masterScale']*fr['nativeToReferenceScale'])
                    assert factor<=1 and 0<=f['pivotX']<f['w'] and 0<=f['pivotY']<f['h']
                    assert [f['w'],f['h']]==[crop[2]-crop[0],crop[3]-crop[1]]
                    assert math.isclose(f['pivotX']+crop[0],px*factor,abs_tol=1e-7) and math.isclose(f['pivotY']+crop[1],py*factor,abs_tol=1e-7),(k,'ground root changed')
                    if canonical:
                        canon.add(k);body_jobs.setdefault(f['image'],[]).append((k,f,fr))
                    else:
                        other=ds[base]['frames'][i]
                        assert [f[x] for x in ('image','x','y','w','h','pivotX','pivotY','phase')]==[other[x] for x in ('image','x','y','w','h','pivotX','pivotY','phase')]
                    if name=='cultivator':
                        assert f['weaponVisibility']==fr['weaponVisibility'] in ('drawn','sheathed','occluded')
                        evidence=fr.get('nativeWeaponOcclusion')
                        if evidence and evidence.get('visibleGrip') is not None:
                            assert f.get('visibleGrip')==[(v-pv)*factor for v,pv in zip(evidence['visibleGrip'],fr['nativeGroundRoot'])]
                        else:assert f.get('visibleGrip') is None
                        if fr['weaponVisibility']=='occluded':assert f['weapon'] is None and fr['nativeWeapon'] is None,(k,'invented visible occluded blade')
                        else:assert f['weapon']=={q:[v*factor for v in xy] for q,xy in fr['nativeWeapon'].items()},(k,'sword endpoints detached from original pivot')
                    sh=f['shadow'];sr=fr['casts'][d]
                    assert sh['w']==sr['w'] and sh['h']==sr['h'] and sh['pivotX']==sr['pivotX'] and sh['pivotY']==sr['pivotY'] and sh['scale']==1/cast.DENSITY
                    shadow_jobs.setdefault(sh['image'],[]).append((direction,sh,fr,d,alias))
                    n=s[direction]
                    assert n['source']==[f['image'],f['x'],f['y'],f['w'],f['h'],f['pivotX'],f['pivotY'],alias,sc]
                    assert n['controls']['contacts']==[{**v,'x':v['x']*factor,'y':v['y']*factor} for v in fr['nativeContacts']]
                    if act in p.OPTIONAL:
                        based=f'{name}:{act.replace("strike","")}:{d}:{i}'
                        # True moving-hit pairing must preserve authored lower
                        # contacts (small paint uncertainty, not millimetres).
                        left={(v['foot'],v['marker']):v for v in s[based]['controls']['contacts']}
                        right={(v['foot'],v['marker']):v for v in n['controls']['contacts']}
                        assert left.keys()==right.keys() and all(left[q]['active']==right[q]['active'] for q in left)
                        for q in left:assert math.hypot(left[q]['x']-right[q]['x'],left[q]['y']-right[q]['y'])*sc<=2.5,('Moving illustrated strike lower markers not phase-aligned',direction,q)
                    seq.append(k)
                sequences[name,act,d]=seq
    from collections import Counter
    for n,a in m['actors'].items():
        counts=Counter(r['frames'][k]['frameSourceMethod'] for k in canon if k.split(':')[0]==n)
        assert dict(counts)==r['actors'][n]['nativeFrameSourceMethods']
    assert canon==set(r['frames']) and direction_refs==set(s)
    assert len(canon)==r['actualBodyCells'] and len(direction_refs)==r['actualDirectionalShadowCells']
    # Verify complete source atlas pages, including all unused texels and both
    # two-pixel gutters around every packed cel. No reciprocal body alias is
    # counted as an independent native cel.
    page_reports={}
    for kind,jobs,receipts in [('body',body_jobs,r['bodyPages']),('shadow',shadow_jobs,r['shadowPages'])]:
        assert set(jobs)=={q['path'] for q in receipts}
        total=0;bytes_encoded=0;decoded=0
        for page in receipts:
            file=pub/page['path'];atlas_blob=file.read_bytes();assert atlas_blob[8:16]==b'WEBPVP8L' and sha(atlas_blob)==page['sha256'] and page['sha256'][:12] in file.stem
            im=np.asarray(Image.open(io.BytesIO(atlas_blob)).convert('RGBA'))
            assert im.shape==(page['h'],page['w'],4) and sha(im.tobytes())==page['rgbaSha256']
            own=np.zeros(im.shape[:2],bool);items=jobs[page['path']];seen_rects={}
            exact_duplicates_allowed=kind=='shadow' and bool(m['provenance'].get('paperRigVersion'))
            if not exact_duplicates_allowed:assert len(items)==page['frames']
            for item in items:
                k,f,fr=item[:3];x,y,w,h=[f[q] for q in ('x','y','w','h')]
                assert x>=2 and y>=2 and x+w+2<=im.shape[1] and y+h+2<=im.shape[0]
                cell=im[y:y+h,x:x+w]
                expected=fr['bodyRgbaSha256'] if kind=='body' else fr['casts'][item[3]]['rgbaSha256']
                rr=(x,y,w,h);signature=(expected,f['pivotX'],f['pivotY'])
                if rr in seen_rects:
                    assert exact_duplicates_allowed and signature==seen_rects[rr],('Nonidentical overlapping role pose',k)
                else:
                    assert not own[y-2:y+h+2,x-2:x+w+2].any(),('overlap',k)
                    own[y:y+h,x:x+w]=True;seen_rects[rr]=signature
                # Every directional source is still regenerated independently
                # below even if two exact quantized RGBA/root casts share storage.
                assert sha(cell.tobytes())==expected,('packed RGBA changed',k)
                for e in (im[y-2:y,x-2:x+w+2,3],im[y+h:y+h+2,x-2:x+w+2,3],im[y:y+h,x-2:x,3],im[y:y+h,x+w:x+w+2,3]):assert not e.any()
                assert cell[:,:,3].max()>=(210 if kind=='body' else 8)
                total+=w*h
                if kind=='body':
                    alpha=cell[:,:,3].astype('float64')/255;ys,xs=np.nonzero(alpha>0);v=alpha[ys,xs];mass=v.sum()
                    name,_,_,_=k.split(':');scale=m['actors'][name]['scale']
                    dx=(xs+.5-f['pivotX'])*scale;dy=(ys+.5-f['pivotY'])*scale
                    rgb=(cell[ys,xs,:3]*v[:,None]).sum(axis=0)/mass;xx=np.rint(dx[alpha[ys,xs]>=.5]).astype('int32');yy=np.rint(dy[alpha[ys,xs]>=.5]).astype('int32')
                    core=np.unique((xx+20000)*40001+yy+20000)
                    frames[k]={'centroid':((dx*v).sum()/mass,(dy*v).sum()/mass),'area':mass*scale*scale,'rgb':rgb,'core':core,'alphaEdges':int(((alpha>0)&(alpha<1)).sum()),'signature':expected}
                    if args.sources:
                        path=p.safe(args.sources.resolve()/name,fr['nativeFile']);native,bb,raw,digest,cleanup=p.raw_png(path)
                        assert sha(raw)==fr['sourceSha256'] and digest==fr['sourceRgbaSha256'] and sha(native.tobytes())==fr['normalizedSourceRgbaSha256'] and cleanup==fr['weakAlphaCleanup'] and p.component_summary(native)==fr['materialConnectivity']
                        recreated,pv,crop=p.read_cell(native,bb,fr['sourceToRuntimeFactor'],fr['nativeGroundRoot'])
                        if name in grade_defs:
                            assert sha(recreated.tobytes())==fr['originalUngradedRgbaSha256']['body']
                            recreated=grade_audit.graded_independently(recreated,grade_defs[name])
                        assert np.array_equal(np.asarray(recreated),cell) and list(crop)==fr['runtimeCrop'] and np.allclose(pv,[f['pivotX'],f['pivotY']])
                        # Reuse only independently decoded, verified original
                        # source alpha -- never the importer's rendered cast.
                        # Spill the exact crop into bounded temporary storage
                        # so repeated mirrored checks do not hold HD masters
                        # in RAM or repeatedly decode the same source PNG.
                        l,t,r0,b=bb;x0,y0=fr['nativeGroundRoot'];l=min(l,math.floor(x0));t=min(t,math.floor(y0));r0=max(r0,math.floor(x0)+1);b=max(b,math.floor(y0)+1)
                        alpha=native.getchannel('A').crop((l,t,r0,b));px,py=x0-l,y0-t
                        native_alpha_bytes=alpha.tobytes();cache_file=Path(source_alpha_cache.name)/(k.replace(':','-')+'.alpha')
                        cache_file.write_bytes(native_alpha_bytes);raw_cache[k]=(cache_file,alpha.size,px,py,sha(native_alpha_bytes))
                else:
                    if args.sources:
                        name,act,d,index=k.split(':');assert d==item[3];flip=item[4]
                        base=m['actors'][name]['animations'][act]['directions'][d].get('mirrorOf',d)
                        source_key=f'{name}:{act}:{base}:{index}'
                        cache_file,alpha_size,px,py,expected_alpha=raw_cache[source_key]
                        native_alpha_bytes=cache_file.read_bytes();assert sha(native_alpha_bytes)==expected_alpha
                        alpha=Image.frombytes('L',alpha_size,native_alpha_bytes)
                        if flip:alpha=alpha.transpose(Image.Transpose.FLIP_LEFT_RIGHT);px=alpha.width-px
                        planted=[((-1 if flip else 1)*q['x'],q['y']) for q in fr['nativeContacts'] if q['active']]
                        original,meta,metrics=cast.render_shadow(alpha,px,py,fr['sourceWorldScale'],planted,name)
                        arr=np.asarray(original).copy();arr[arr[:,:,3]==0,:3]=0
                        assert np.array_equal(arr,cell) and meta['pivotX']==f['pivotX'] and meta['pivotY']==f['pivotY']
            assert len(seen_rects)==page['frames']
            assert not im[~own,3].any(),('unowned alpha in atlas',page['path'])
            decoded+=im.shape[0]*im.shape[1]*4;bytes_encoded+=len(atlas_blob)
            print('Independent exact atlas page checked',kind,page['path'],len(items),'cells',len(atlas_blob),'encoded bytes',file=sys.stderr,flush=True)
        assert decoded<= (80 if kind=='body' else 20)*1024**2
        if kind=='body' and m.get('retina',{}).get('baseEncodedResidentCapBytes') is not None:
            t=m['retina'];actor_encoded={n:sum((pub/path).stat().st_size for path in paths) for n,paths in t['basePagesByActor'].items()}
            optional=max((pub/path).stat().st_size for path in t['pages']);startup=actor_encoded['cultivator']+actor_encoded['boar'];active=actor_encoded['cultivator']+max(actor_encoded[n] for n in ('boar','wolf','tiger'))
            assert t['baseEncodedResidentCapBytes']+optional==20*1024**2 and active<=t['baseEncodedResidentCapBytes']
            assert startup==t['baseStartupEncodedBytes'] and active==t['maxSingleArenaBaseEncodedBytes'] and optional==t['maxOptionalPageEncodedBytes'] and sum(actor_encoded.values())==bytes_encoded
        else:assert bytes_encoded<=(20 if kind=='body' else 3)*1024**2
        assert r['memory'][kind]=={'bytesDecoded':decoded,'bytesEncoded':bytes_encoded,'pages':len(receipts)},(kind,r['memory'][kind],decoded,bytes_encoded,len(receipts))
        page_reports[kind]={'allPackedTexels':decoded//4,'roleFrameTexels':total,'pages':len(receipts),'transferBytes':bytes_encoded}
    if source_alpha_cache:source_alpha_cache.cleanup()
    # Native adjacent-cel and wrap continuity. These are the predecessor's
    # visual guardrails, not laboratory 3D foot-lock claims.
    extrema={};issues=[]
    for (name,act,d),keys in sequences.items():
        c=m['actors'][name]['animations'][act]['directions'][d]
        if c['flipX']:continue
        unique={frames[k]['signature'] for k in keys}
        assert len(unique)>=p.MINIMUM[act],('duplicated/frozen native painted sequence',name,act,d,len(unique))
        pairs=list(zip(keys,keys[1:]))
        if c['loop']:pairs.append((keys[-1],keys[0]))
        for ka,kb in pairs:
            a,b=frames[ka],frames[kb];inter=np.intersect1d(a['core'],b['core'],assume_unique=True).size
            metrics=[('centroidStepWorldPx',math.dist(a['centroid'],b['centroid']),14 if act=='idle' else 32),
                     ('relativeCoverageStep',abs(a['area']-b['area'])/max(a['area'],b['area']),.40 if act=='idle' else .53),
                     ('weightedRgbStep',float(np.linalg.norm(a['rgb']-b['rgb'])),45 if act=='idle' else 65),
                     ('inverseCoreIoU',1-inter/max(1,a['core'].size+b['core'].size-inter),.58 if act=='idle' else .88)]
            for label,value,cap in metrics:
                if label not in extrema or value>extrema[label][0]:extrema[label]=[value,ka,kb]
                if value>=cap:issues.append([label,ka,kb,value,cap])
    for group,metrics in r['contactMetrics'].items():
        name,act,d=group.split(':');seq=sequences[(name,act,d)];a=m['actors'][name];clip=a['animations'][act]['directions'][d]
        data={k:{'phase':r['frames'][k]['phase'],'contacts':r['frames'][k]['nativeContacts'],'effectiveMasterScale':r['frames'][k]['sourceWorldScale']} for k in seq}
        predicted=p.support_metrics(seq,data,d,r['frames'][seq[0]]['sourceWorldScale'],clip['cycleGroundPixels'],clip['flipX'])
        expected={**predicted}
        if predicted.get('worstMarkerPair') is not None:expected['worstMarkerPair']=json.loads(json.dumps(predicted['worstMarkerPair']))
        assert expected==metrics,('contact metric changed',group)
        contacts_report[group]=predicted
        if predicted['activeAdjacentMarkerPairs']<2:
            issues.append(['insufficient observed same-marker consecutive planted evidence',group,predicted['activeAdjacentMarkerPairs'],2])
        if predicted['p95ContactResidualWorldPx'] is not None and predicted['p95ContactResidualWorldPx']>8:
            issues.append(['estimated painted-contact visual slip p95',group,predicted['p95ContactResidualWorldPx'],8])
        if predicted['maxContactResidualWorldPx'] is not None and predicted['maxContactResidualWorldPx']>16:
            issues.append(['estimated painted-contact max slip',group,predicted['maxContactResidualWorldPx'],16])
    # Each declared direct heading has its own actual native sequence; no
    # aliases are permitted between the five/eight genuine source directions.
    for name,a in m['actors'].items():
        for act,an in a['animations'].items():
            native=[(d,tuple(frames[k]['signature'] for k in sequences[name,act,d])) for d,c in an['directions'].items() if not c['flipX']]
            assert len(native)>=5 and len({s for _,s in native})==len(native),(name,act,'aliased native heading')
    component_report={name:{'framesWithSecondaryMaterialIsland':0,'maxSecondaryIslandPixels':0,'maxDistantAlpha16plusPixels':0,'maxDistantAlpha4to15Pixels':0,'framesWithAttachedFaintContours':0,'maxAttachedFaintContourPixels':0,'framesWithConnectivityReview':0} for name in p.ACTORS}
    for k,fr in r['frames'].items():
        name=k.split(':')[0];u=fr['materialConnectivity'];islands=u['secondaryMaterialIslandsAtLeast8Px']
        component_report[name]['maxDistantAlpha16plusPixels']=max(component_report[name]['maxDistantAlpha16plusPixels'],u['distantAlpha16plusPixels'])
        component_report[name]['maxDistantAlpha4to15Pixels']=max(component_report[name]['maxDistantAlpha4to15Pixels'],u['distantAlpha4to15Pixels'])
        if u['distantAlpha16plusPixels']>max(16,u['allMaterialSupportPixels']*.004):
            issues.append(['substantial remote material-alpha halo; review source cutout',k,u['distantAlpha16plusPixels']])
        attached=u['faintAttachedContourIslandsAtLeast8Px'];review=u['materialIslandsRequiringReviewAtLeast8Px']
        if attached:
            component_report[name]['framesWithAttachedFaintContours']+=1
            component_report[name]['maxAttachedFaintContourPixels']=max(component_report[name]['maxAttachedFaintContourPixels'],max(attached))
        if review:component_report[name]['framesWithConnectivityReview']+=1
        if islands:
            component_report[name]['framesWithSecondaryMaterialIsland']+=1
            component_report[name]['maxSecondaryIslandPixels']=max(component_report[name]['maxSecondaryIslandPixels'],max(islands))
            # For a beast, a large detached opaque-looking paw/fur chunk is
            # not a legitimate motion feature. Player hair/sword contours may
            # need visual review but are not silently erased from originals.
            if name!='cultivator' and any(n>=10 for n in review):issues.append(['detached or opaque painted beast material island',k,review])
    report={'status':'FAIL' if issues else 'PASS','nativeComponentReview':component_report,'nativeSourceVerification':bool(args.sources),'bodyCells':len(canon),'actualDirectionalCastCells':len(direction_refs),'atlas':page_reports,'weightedAlphaEdgePixels':sum(f['alphaEdges'] for f in frames.values()),
            'worstVisualDiscontinuities':extrema,'contactVisualEstimates':contacts_report,'issues':issues,'actorSourceMethods':{n:a['sourceMethod'] for n,a in m['actors'].items()},'scope':'Original painted 2D whole-body frames; direct drawing or disclosed articulated painted material. Authored projected visual ground contacts, no physical millimeter/joint or 3D rig certification.'}
    print(json.dumps(report,indent=2));return 1 if issues else 0
if __name__=='__main__':raise SystemExit(main())
