#!/usr/bin/env python3
"""Native-pixel, lossless-container and source/renderer registration checks for the illustrated player.
Usage: python scripts/explore/verify-player-quality.py --repo .
No private raw sheets needed to rerun this regression check. The retained per-cel digests were computed from verified originals plus the documented weak-edge coverage correction.
"""
from pathlib import Path
from PIL import Image
import argparse, hashlib, json, numpy as np
p=argparse.ArgumentParser();p.add_argument('--repo',type=Path,default=Path.cwd());root=p.parse_args().repo
j=lambda p:json.loads(p.read_text());sha=lambda a:hashlib.sha256(a).hexdigest()
manifest=json.loads((root/'src/explore/sprites.mjs').read_text().split('Object.freeze(',1)[1].rsplit(');',1)[0]);actor=manifest['actors']['cultivator']
if actor.get('paintedVersion')==4:
    import subprocess,sys
    raise SystemExit(subprocess.call([sys.executable,str(root/'scripts/explore/verify-painted-actors.py'),'--repo',str(root)]))
info=j(root/'documentation/explore-illustrated-source-receipts.json')['actors']['cultivator']
records=info['sourceReceipts'];assert len(records)==240
side=j(root/'documentation/explore-shadow-contact-inputs.json')['poses'];views={'north':('N',),'back':('NE','NW'),'east':('E','W'),'front':('SE','SW'),'south':('S',)}
images={};owners={};total=0;refs=0
for r in records:
    v=r['view'];action=r['action'];i=r['index'];bands=[]
    for d in views[v]:
        clip=actor['animations'][action]['directions'][d];f=clip['frames'][i];path=f.get('image') or clip['image'];rect=[f[k] for k in ('x','y','w','h')];pv=[f['pivotX'],f['pivotY']]
        assert rect==r['packedRect'] and pv==r['pivot'] and r['phase']==f['phase'],(d,action,i,'layout/pose differs from source receipt')
        obj=side[f'cultivator:{action}:{d}:{i}'];assert obj['source']==[path,*rect,*pv,clip['flipX'],actor['scale']]
        refs+=1;bands.append(path)
    assert len(set(bands))==1;path=bands[0];x,y,w,h=rect
    if path not in images:
        payload=(root/'public'/path).read_bytes();assert payload[:4]==b'RIFF' and payload[8:16]==b'WEBPVP8L','Lossless VP8L required for these atlas pages'
        images[path]=np.asarray(Image.open(root/'public'/path).convert('RGBA'));owners[path]=np.zeros(images[path].shape[:2],bool)
    img=images[path];o=owners[path]
    assert x>0 and y>0 and x+w<img.shape[1] and y+h<img.shape[0]
    assert not o[y-1:y+h+1,x-1:x+w+1].any(),'overlap or missing one-texel gutter'
    o[y:y+h,x:x+w]=True;box=img[y:y+h,x:x+w];assert sha(box.tobytes())==r['rgbaSHA256'] and sha(box[:,:,3].tobytes())==r['alphaSHA256'],(action,v,i,'pixel drift')
    for ring in [img[y-1,x-1:x+w+1,3],img[y+h,x-1:x+w+1,3],img[y:y+h,x-1,3],img[y:y+h,x+w,3]]:assert not ring.any()
    assert (box[:,:,3]>=245).any();total+=w*h
for fn,img in images.items():assert not img[~owners[fn],3].any()
assert refs==384 and len(images)==5
print(json.dumps({'status':'PASS','losslessVP8LTextures':len(images),'canonicalCels':len(records),'mirroredAndCanonicalRefs':refs,'verifiedRGBAFramePixels':total,'verifiedAtlasTexelsIncludingGutters':sum(m.size for m in owners.values())}))
