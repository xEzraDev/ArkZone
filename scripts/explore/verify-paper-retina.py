#!/usr/bin/env python3
"""Independently verify every packed Retina and emergency paper texel.

Recreate native-base sampling directly from exact original private PNG sources;
check page receipt bytes, every transparent gutter and unowned pixel, real
world roots, same phase coverage and no fresh source scale or frame omission.
"""
import argparse, hashlib, importlib.util, io, json, math
from pathlib import Path
from PIL import Image
import numpy as np

ROOT=Path(__file__).resolve().parents[2]
def sha(b):return hashlib.sha256(b).hexdigest()
def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--repo',type=Path,default=ROOT)
    ap.add_argument('--sources',type=Path,required=True)
    ns=ap.parse_args();r=ns.repo.resolve();src=ns.sources.resolve()
    spec=importlib.util.spec_from_file_location('paper_intake',r/'scripts/explore/import-painted-actors.py')
    imp=importlib.util.module_from_spec(spec);spec.loader.exec_module(imp)
    m=imp.load_manifest(r);q=m['retina']
    rec=json.loads((r/'documentation/explore-painted-source-receipts.json').read_text('utf-8-sig'))
    assert m['provenance']['paperRigVersion']==1
    grade_defs=rec.get('presentationGrades',{});assert grade_defs==m['provenance'].get('presentationGrades',{})
    grade_audit=imp.load_module(r/'scripts/explore/verify-paper-wolf-grade.py','independent_paper_grade_retina') if grade_defs else None
    actual={};failover={};refs=0;native_texels=0;clip_costs={}
    names=('image','x','y','w','h','pivotX','pivotY','scale')
    for name,a in m['actors'].items():
        for action,entry in a['animations'].items():
            ds=entry['directions'];assert set(ds)==set(imp.DIRS)
            for d,c in ds.items():
                canon=c.get('mirrorOf',d);is_native=canon==d
                assert set(c['retinaPages'])=={f['retina']['image'] for f in c['frames']}
                clip_costs[name+':'+action+':'+d]=sum(q['pages'][u]['w']*q['pages'][u]['h']*4 for u in c['retinaPages'])
                assert clip_costs[name+':'+action+':'+d]<=q['poolDecodedBytes']
                for i,f in enumerate(c['frames']):
                    k=f'{name}:{action}:{canon}:{i}';fr=rec['frames'][k];hr=f['retina'];refs+=1
                    if is_native:
                        actual.setdefault(hr['image'],[]).append((k,hr,fr))
                        native_texels+=hr['w']*hr['h']
                    else:
                        o=ds[canon]['frames'][i]['retina'];assert all(hr[x]==o[x] for x in names)
                    assert f['phase']==fr['phase']
                    factor=fr['sourceToRetinaFactor'];den=fr['retinaDensity'];old=fr['sourceToRuntimeFactor']
                    crop=fr['runtimeRetinaCrop'];px,py=fr['nativeGroundRoot']
                    assert 0<factor<=1 and 2.4<=den<=2.6 and hr['scale']==1/den
                    assert math.isclose(factor,den*fr['sourceWorldScale'])
                    assert math.isclose(old,fr['sourceWorldScale']/a['scale'])
                    assert crop[2]-crop[0]==hr['w'] and crop[3]-crop[1]==hr['h']
                    assert math.isclose(hr['pivotX']+crop[0],px*factor,abs_tol=1e-7) and math.isclose(hr['pivotY']+crop[1],py*factor,abs_tol=1e-7)
                    assert 0<=hr['pivotX']<hr['w'] and 0<=hr['pivotY']<hr['h']
        ds=a['animations']['idle']['directions']
        for d,e in a['paperFallback'].items():
            c=ds[d];base=ds[c.get('mirrorOf',d)]['frames'][0];f=c['frames'][0]
            k=f"{name}:idle:{c.get('mirrorOf',d)}:0"
            assert e['sourceKey']==k and e['flipX']==bool(c.get('mirrorOf'))
            assert e['shadow']==f['shadow'] and e['scale']==a['scale']
            assert [e[x] for x in names[3:7]]==[base[x] for x in names[3:7]]
            if d==c.get('mirrorOf',d):failover.setdefault(e['image'],[]).append((k,e,rec['frames'][k]))
            else:
                other=a['paperFallback'][c.get('mirrorOf',d)]
                assert all(e[x]==other[x] for x in names)
    pub=r/'public'
    def audit_pages(jobs,catalog,receipts,high):
        assert set(jobs)==set(catalog)=={p['path'] for p in receipts}
        total=0;byte_count=0;sample_count=0
        for page in receipts:
            path=page['path'];data=(pub/path).read_bytes();meta=catalog[path]
            assert data[8:16]==b'WEBPVP8L' and sha(data)==meta['sha256']==page['sha256']
            assert len(data)==meta['encoded']==page['encoded']
            a=np.asarray(Image.open(io.BytesIO(data)).convert('RGBA'))
            assert a.shape==(meta['h'],meta['w'],4) and sha(a.tobytes())==page['rgbaSha256']
            covered=np.zeros(a.shape[:2],dtype=bool);guard=np.zeros_like(covered)
            for k,f,receipt in jobs[path]:
                x,y,w,h=[f[n] for n in ('x','y','w','h')]
                assert x>=imp.GAP and y>=imp.GAP and x+w+imp.GAP<=a.shape[1] and y+h+imp.GAP<=a.shape[0]
                assert not guard[y-imp.GAP:y+h+imp.GAP,x-imp.GAP:x+w+imp.GAP].any(),k
                guard[y-imp.GAP:y+h+imp.GAP,x-imp.GAP:x+w+imp.GAP]=True
                covered[y:y+h,x:x+w]=True
                rgba=a[y:y+h,x:x+w];digest='retinaRgbaSha256' if high else 'bodyRgbaSha256'
                assert sha(rgba.tobytes())==receipt[digest]
                p=imp.safe(src/k.split(':')[0],receipt['nativeFile'])
                im,bb,raw,original,cleanup=imp.raw_png(p)
                assert sha(raw)==receipt['sourceSha256'] and original==receipt['sourceRgbaSha256']
                native_factor=receipt['sourceToRetinaFactor' if high else 'sourceToRuntimeFactor']
                rebuilt,pivot,crop=imp.read_cell(im,bb,native_factor,receipt['nativeGroundRoot'])
                assert list(crop)==receipt['runtimeRetinaCrop' if high else 'runtimeCrop']
                actor_name=k.split(':')[0]
                if actor_name in grade_defs:
                    assert sha(rebuilt.tobytes())==receipt['originalUngradedRgbaSha256']['retina' if high else 'body']
                    rebuilt=grade_audit.graded_independently(rebuilt,grade_defs[actor_name])
                assert np.array_equal(np.asarray(rebuilt),rgba),(k,'art differs')
                assert math.isclose(pivot[0],f['pivotX'],abs_tol=1e-7) and math.isclose(pivot[1],f['pivotY'],abs_tol=1e-7)
                sample_count+=1
            assert not a[~covered].any(),(path,'nonzero gutter or unowned texel')
            assert not a[a[:,:,3]==0,:3].any()
            total+=a.nbytes;byte_count+=len(data)
        return {'pages':len(receipts),'cells':sample_count,'encodedBytes':byte_count,'decodedBytes':total}
    high=audit_pages(actual,q['pages'],rec['paperRetinaPages'],True)
    fallback=audit_pages(failover,q['fallbackPages'],rec['paperFallbackPages'],False)
    assert high['cells']==len(rec['frames']) and fallback['cells']==sum(not c.get('mirrorOf') for a in m['actors'].values() for c in a['animations']['idle']['directions'].values())
    assert fallback['decodedBytes']==q['fallbackDecodedBytes'];assert q['fallbackDecodedBytes']+q['poolDecodedBytes']==80*1024**2
    if q.get('baseEncodedResidentCapBytes') is not None:
        assert q['baseEncodedResidentCapBytes']+max(p['encoded'] for p in q['pages'].values())==20*1024**2
        assert q['maxSingleArenaBaseEncodedBytes']<=q['baseEncodedResidentCapBytes']
    print(json.dumps({'status':'PASS','exactNativePackedRetinaTexels':native_texels,'directionalFrameReferences':refs,'completeRetina':high,'exactEmergency':fallback,'maxClipBytes':max(clip_costs.values()),'residentCapBytes':80*1024**2,'everyFrameRecreatedFromOriginal':True,'transparentUnusedPixelsAndGutters':True},indent=2))
if __name__=='__main__':main()
