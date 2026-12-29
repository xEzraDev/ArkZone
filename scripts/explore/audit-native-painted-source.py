#!/usr/bin/env python3
"""Independent source acceptance before any game asset installation."""
import argparse,importlib.util,json,math
from pathlib import Path
import numpy as np
ROOT=Path(__file__).resolve().parents[2]
def main():
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--sources',type=Path,required=True);ap.add_argument('--actor',required=True);ap.add_argument('--out',type=Path,required=True);ap.add_argument('--density',type=float,default=1.3);args=ap.parse_args()
    spec=importlib.util.spec_from_file_location('painted_import',ROOT/'scripts/explore/import-painted-actors.py');p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)
    name=args.actor;assert name in p.ACTORS
    base=p.load_manifest(ROOT);plan,cells,configs=p.collect_sources(args.sources.resolve(),base,actor_names=(name,))
    print('Decoded native source',name,len(cells),flush=True)
    issues=[];metrics={};frames={};extrema={};density=min(args.density,min(1/v['effectiveMasterScale'] for v in cells.values()))
    for act,ds in plan[name].items():
        if act in ('idle','attack'):continue
        for d,s in ds.items():
            flip=bool(s.get('mirrorOf'));s=ds[s['mirrorOf']] if flip else s;ks=s['frames']
            old=base['actors'][name]['animations'][act.replace('strike','')]['directions'][d]['cycleGroundPixels'];cycle,method,metric=p.choose_cycle(s,ks,cells,d,s.get('clipWorldScale',cells[ks[0]]['effectiveMasterScale']),old,flip)
            metrics[act+':'+d]=metric
            if metric['activeAdjacentMarkerPairs']<2 or (metric['p95ContactResidualWorldPx'] or 0)>8 or (metric['maxContactResidualWorldPx'] or 0)>16:issues.append(['source contact',act,d,cycle,metric])
    weak=[];contact_distance=[];actual_png=[];weapon_distances=[];weapon_vis={};stationary={};root_midpoints=[]
    for k,v in cells.items():
        u=v['materialConnectivity'];review=u['materialIslandsRequiringReviewAtLeast8Px']
        if u['distantAlpha16plusPixels']>max(16,u['allMaterialSupportPixels']*.004) or any(n>=10 for n in review):issues.append([k,'detached/opaque material island or remote halo, inspect actual painted source',u])
        if u['faintAttachedContourIslandsAtLeast8Px']:weak.append([k,u['faintAttachedContourIslandsAtLeast8Px']])
        contact_distance.extend(c['nativeSupportDistanceWorldPx'] for c in v['contacts'] if c['active'])
        actual_png.append([k,v['nativePath'],v['sourceSha256'],v['sourceRgbaSha256']])
        raw,bb,blob,rawhash,_=p.raw_png(v['source']);assert p.sha(blob)==v['sourceSha256'] and rawhash==v['sourceRgbaSha256']
        if name=='cultivator':
            visibility=v['weaponVisibility'];weapon_vis[visibility]=weapon_vis.get(visibility,0)+1
            points={label:[q[i]+v['pivot'][i] for i in range(2)] for label,q in (v['weapon'] or {}).items()}
            evidence=v.get('weaponOcclusion')
            if evidence and evidence.get('visibleGrip') is not None:points['visibleGrip']=evidence['visibleGrip']
            ys0,xs0=np.where(np.asarray(raw.getchannel('A'))>=16)
            for label,(x,y) in points.items():
                assert len(xs0)>0
                nearest=float(np.sqrt(np.min((xs0+.5-x)**2+(ys0+.5-y)**2)))*v['effectiveMasterScale']
                weapon_distances.append([nearest,k,label,visibility])
                if nearest>4.0:issues.append([k,'visible sword/hilt anchor distant from actual native paint',label,visibility,nearest])
        tex,pv,_=p.read_cell(raw,bb,density*v['effectiveMasterScale'],v['pivot'])
        cell=np.asarray(tex);alpha=cell[:,:,3].astype('float64')/255;ys,xs=np.nonzero(alpha>0);weight=alpha[ys,xs];mass=weight.sum();sc=1/density
        dx=(xs+.5-pv[0])*sc;dy=(ys+.5-pv[1])*sc;rgb=(cell[ys,xs,:3]*weight[:,None]).sum(axis=0)/mass
        xx=np.rint(dx[alpha[ys,xs]>=.5]).astype('int32');yy=np.rint(dy[alpha[ys,xs]>=.5]).astype('int32')
        frames[k]={'centroid':((dx*weight).sum()/mass,(dy*weight).sum()/mass),'area':mass*sc*sc,'rgb':rgb,'core':np.unique((xx+20000)*40001+yy+20000),'signature':p.sha(cell.tobytes())}
    for act,ds in plan[name].items():
        actual_views=set()
        for d,s in ds.items():
            if s.get('mirrorOf'):continue
            ks=s['frames'];pairs=list(zip(ks,ks[1:]));sig=tuple(frames[k]['signature'] for k in ks);n=len(set(sig))
            if n<p.MINIMUM[act]:issues.append([act,d,'duplicated runtime pose',n])
            if sig in actual_views:issues.append([act,d,'duplicate supposedly native direction pose sequence'])
            actual_views.add(sig)
            if s['loop']:pairs.append((ks[-1],ks[0]))
            if name=='cultivator' and act in ('idle','attack'):
                def marked(key):
                    obj=cells[key];scale=obj['effectiveMasterScale']
                    return {(v['foot'],v['marker']):(v['x']*scale,v['y']*scale) for v in obj['contacts'] if v['active']}
                residual=[]
                for k,l in pairs:
                    a0,a1=marked(k),marked(l)
                    residual.extend(math.dist(v,a1[q]) for q,v in a0.items() if q in a1)
                ordered=sorted(residual);peak=max(ordered,default=None);p95=ordered[min(len(ordered)-1,int(.95*len(ordered)))] if ordered else None
                stationary[act+':'+d]={'observedSameMarkerPairs':len(ordered),'p95LogicalPx':p95,'maxLogicalPx':peak}
                if len(ordered)<2 or p95>8 or peak>16:issues.append([act,d,'stationary actual adjacent planted pair evidence',stationary[act+':'+d]])
                if act=='attack':
                    for i,key in enumerate(ks):
                        a0=marked(key);by=[ [v[0] for q,v in a0.items() if q[0]==foot] for foot in ('L','R')]
                        if not all(by):continue
                        x=sum(sum(q)/len(q) for q in by)/2
                        root_midpoints.append([abs(x),d,i])
                        if abs(x)>12:issues.append([act,d,i,'two-foot world ground root displaced',x])
            for k,l in pairs:
                x,y=frames[k],frames[l];inter=np.intersect1d(x['core'],y['core'],assume_unique=True).size
                tests=[('centroid',math.dist(x['centroid'],y['centroid']),14 if act=='idle' else 32),('area',abs(x['area']-y['area'])/max(x['area'],y['area']),.40 if act=='idle' else .53),('RGB',float(np.linalg.norm(x['rgb']-y['rgb'])),45 if act=='idle' else 65),('inverseIoU',1-inter/max(1,x['core'].size+y['core'].size-inter),.58 if act=='idle' else .88)]
                for label,number,cap in tests:
                    if label not in extrema or number>extrema[label][0]:extrema[label]=[number,k,l]
                    if number>=cap:issues.append([label,k,l,number,cap])
    if name=='cultivator' and len(root_midpoints)<20:issues.append(['not enough genuine two-foot attack root evidence',len(root_midpoints)])
    report={'status':'FAIL' if issues else 'PASS','source':configs[name],'cells':len(cells),'nativeTexels':sum(v['rawSize'][0]*v['rawSize'][1] for v in cells.values()),'auditedRuntimeDensity':density,'nativePngReceipts':actual_png,'visualContactEstimates':metrics,'activeContactCount':len(contact_distance),'nearestActiveSupportMaxLogicalPx':max(contact_distance,default=None),'faintPhysicallyAttachedContours':weak,'paintedWeaponVisibilityCounts':weapon_vis,'maxActualWeaponSupportDistanceLogicalPx':max(weapon_distances,default=None),'stationaryContactEstimates':stationary,'twoFootAttackRootCount':len(root_midpoints),'maxTwoFootAttackRootXLogicalPx':max(root_midpoints,default=None),'worstVisual':extrema,'issues':issues}
    args.out.parent.mkdir(parents=True,exist_ok=True);args.out.write_text(json.dumps(report,indent=2),encoding='utf8')
    print(json.dumps({k:v for k,v in report.items() if k not in ('nativePngReceipts','visualContactEstimates','faintPhysicallyAttachedContours')},indent=2))
    return 1 if issues else 0
if __name__=='__main__':raise SystemExit(main())
