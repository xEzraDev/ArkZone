#!/usr/bin/env python3
"""Verify Explore sprite atlas pixels, metadata and projected rig contact records.

Usage: python scripts/verify-explore-sprites.py
Requires Pillow. This checks exported atlas bounds/alpha and projected source control-point
contacts. It intentionally does not claim continuous interpolated browser raster contact
accuracy, which must also be checked by the collision-distance renderer test.
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageChops
import hashlib, json, math, sys

ROOT=Path(__file__).resolve().parents[1]
SRC=ROOT/'src/explore/sprites.mjs'
manifest=json.loads(SRC.read_text().split('Object.freeze(',1)[1].rsplit(');',1)[0])
DIRECTIONS={'N':(0,-1),'NE':(math.sqrt(.5),-math.sqrt(.5)),'E':(1,0),'SE':(math.sqrt(.5),math.sqrt(.5)),
            'S':(0,1),'SW':(-math.sqrt(.5),math.sqrt(.5)),'W':(-1,0),'NW':(-math.sqrt(.5),-math.sqrt(.5))}
PLAYER_N={'idle':10,'walk':32,'jog':22,'run':20,'sprint':14,'attack':14}
BEAST_N={'idle':8,'walk':18,'jog':16,'run':14,'sprint':12,'attack':12}
expected_views={'NE':('back',False),'SE':('front',False),'SW':('front',True),'NW':('back',True),
                'N':('north',False),'S':('south',False),'E':('east',False),'W':('east',True)}
forwards={'front':math.sqrt(2)*math.cos(math.atan(1/math.sin(math.radians(35)))),
          'back':math.sqrt(2)*math.cos(math.atan(1/math.sin(math.radians(35)))),
          'north':math.sin(math.radians(35)),'south':math.sin(math.radians(35)),'east':1.0}
assert set(manifest['actors'])=={'cultivator','boar','wolf','tiger'}
textures={}
rects={}
distinct={}
for actor_key,actor in manifest['actors'].items():
    expected=PLAYER_N if actor_key=='cultivator' else BEAST_N
    assert set(actor['animations'])==set(expected)
    for motion,animation in actor['animations'].items():
        assert set(animation['directions'])==set(DIRECTIONS)
        for direction,clip in animation['directions'].items():
            assert len(clip['frames'])==expected[motion]
            assert clip['fps']>0 and clip['loop']==(motion!='attack')
            if actor_key=='cultivator' and motion in ('walk','jog','run','sprint'):
                view,flip=expected_views[direction]
                assert clip['projectionView']==view and clip['flipX']==flip
                assert clip['nativeFrames']==expected[motion] and clip['fps']==30
                dist=clip['strideMeters']*100*actor['scale']*forwards[view]
                assert abs(clip['projectedForwardFactor']-forwards[view])<1e-8 and abs(clip['cycleGroundPixels']-dist)<1e-8
            if actor_key!='cultivator' and motion in ('walk','jog','run','sprint'):
                assert clip['cycleGroundPixels']>0
            checks=[]
            for index,frame in enumerate(clip['frames']):
                path=frame.get('image',clip['image'])
                assert path.startswith('art/explore/explore-') and path.endswith('.webp') and '..' not in path
                if path not in textures:
                    f=ROOT/'public'/path;im=Image.open(f).convert('RGBA');im.load()
                    assert im.width<=1536 and im.height<=1536
                    textures[path]=im;rects[path]={}
                im=textures[path];x,y,w,h=[frame[k] for k in ('x','y','w','h')]
                assert all(isinstance(v,int) for v in (x,y,w,h)) and x>=0 and y>=0 and w>0 and h>0
                assert x+w<=im.width and y+h<=im.height
                assert 0<=frame['pivotX']<w and 0<=frame['pivotY']<h
                key=(x,y,w,h)
                if key not in rects[path]:
                    crop=im.crop((x,y,x+w,y+h));a=crop.getchannel('A');bbox=a.getbbox()
                    assert bbox is not None and a.getextrema()[1]>=245
                    assert bbox[0]>=1 and bbox[1]>=1 and bbox[2]<=w-1 and bbox[3]<=h-1, (path,key,bbox)
                    digest=hashlib.sha256(crop.tobytes()).hexdigest()
                    rects[path][key]=digest
                checks.append(rects[path][key])
            # Actual RGBA frame content must change, not just metadata or timed stills.
            distinct[(actor_key,motion,direction)]=len(set(checks))
            assert len(set(checks))>=3,(actor_key,motion,direction,'frozen/repeated frames')

bytes_total=0;gpu_bytes=0;frame_total=0;asset_report=[]
for path,im in textures.items():
    occupied=Image.new('L',im.size);d=ImageDraw.Draw(occupied)
    for x,y,w,h in rects[path]:
        assert occupied.crop((x,y,x+w,y+h)).getbbox() is None,(path,(x,y,w,h),'frame overlap')
        d.rectangle((x,y,x+w-1,y+h-1),fill=255)
    assert ImageChops.subtract(im.getchannel('A'),occupied).getbbox() is None,(path,'non-transparent pixels outside packed frames')
    f=ROOT/'public'/path
    bytes_total+=f.stat().st_size;gpu_bytes+=im.width*im.height*4;frame_total+=len(rects[path])
    asset_report.append({'path':path,'w':im.width,'h':im.height,'bytes':f.stat().st_size,'sha256':hashlib.sha256(f.read_bytes()).hexdigest(),'frames':len(rects[path])})
assert frame_total==968 and len(textures)==11

# Independently project all actual contact control records at sample times with parent
# root distance reconstructed from direction-specific cycle lengths. Bound by the physical
# 3D source 10mm threshold projected with maximal camera axis gain (61 px/m = .61px).
contact=json.loads((ROOT/'documentation/explore-player-foot-contacts.json').read_text())
maxdrift=0.;results={}
for gait,record in contact['clips'].items():
    n=record['frameCount'];gmax=0.
    for direction,(view,flip) in expected_views.items():
        clip=manifest['actors']['cultivator']['animations'][gait]['directions'][direction]
        assert view==clip['projectionView'] and abs(record['cycleGroundPixelsByView'][view]-clip['cycleGroundPixels'])<1e-8
        frames=record['views'][view];assert len(frames)==n
        dx,dy=DIRECTIONS[direction];distance=clip['cycleGroundPixels'];scale=contact['actorScale'];maxdir=0.
        active={};runs={}
        for k in range(2*n+1):
            frame=frames[k%n]
            for side in ('L','R'):
                for marker in ('heel','toe'):
                    label=(side,marker)
                    if marker not in frame[side]['active']:
                        active[label]=False;continue
                    x,y=frame[side][marker];x=(-x if flip else x)*scale;y*=scale
                    x+=dx*distance*k/n;y+=dy*distance*k/n
                    if not active.get(label,False):runs[label]=[];active[label]=True
                    for px,py in runs[label]:
                        maxdir=max(maxdir,math.hypot(x-px,y-py))
                    runs[label].append((x,y))
        assert maxdir<=.61+1e-4,(gait,direction,maxdir)
        gmax=max(gmax,maxdir);results[f'{gait}:{direction}']=round(maxdir,8)
    maxdrift=max(maxdrift,gmax)

quad=json.loads((ROOT/'documentation/explore-quadruped-rig-qa.json').read_text())
q_length=q_contact=q_seam=0.
for rig in quad['rigs'].values():
    for motion,res in rig.items():
        q_length=max(q_length,res['maxLinkLengthErrorNativePixels'])
        q_contact=max(q_contact,res['maxStanceContactDriftNativePixels'])
        q_seam=max(q_seam,res['maxRigWrapDifferenceNativePixels'])
assert q_length<1e-4 and q_contact<1e-4 and q_seam<1e-4
report={'status':'PASS','actualPackedFrames':frame_total,'textures':len(textures),
        'encodedTextureBytes':bytes_total,'decodedRgbaBytes':gpu_bytes,'assets':sorted(asset_report,key=lambda x:x['path']),
        'minimumDistinctDecodedFramesPerClip':min(distinct.values()),
        'projectedPlayerMaxSampledStanceContactDriftLogicalPixels':maxdrift,
        'playerProjectedContactByGaitAndDirection':results,
        'quadrupedMaxLinkErrorNativePixels':q_length,'quadrupedMaxStanceContactDriftNativePixels':q_contact,
        'quadrupedMaxRigSeamNativePixels':q_seam,
        'scope':'Atlas pixel data, exact placement and projected source control geometry. Actual continuous browser renderer foot hold requires runtime QA.'}
print(json.dumps(report,indent=2))

