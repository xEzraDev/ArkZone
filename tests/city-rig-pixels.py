"""Independent decoded-asset QA for the ArkZone city rig.

Run: python tests/city-rig-pixels.py [--out-dir TEMP/ArkZonePixelQA]
Dependencies: existing Python QA's Pillow, NumPy, OpenCV and project Node.

This does not import/run the image generator, consume its ownership masks,
trust a generator preview, launch WebGL or rebuild Pages. It reads the actual
runtime layer order and paths, samples the real sceneGeometry, and places
actual decoded image pixels back onto the native 3072x1316 source grid. A copy
of the original source is never substituted for missing or damaged pixels.

Native RGB comparisons are with the decoded owner-approved city.jpg, not a
scaled reference. With a single-owner native lossless matte, alpha blending
rounds at most a few integer levels; resampling/lossy encodes are deliberately
rejected. The only permitted non-rounding differences are tightly bounded
original exterior paper-rim cleanup near a real matte contour, preserving
owned paint/highlights; metrics always disclose those changed pixels. Camera pan must translate each original native source coordinate together.
The duplication checks track the same source pixel through separately moving
planes, not every pair of overlapping screen pixels. All original crops and the backing must now share exactly one transform.
Synthetic dark sky checks matte fringes, not the game's lighting shader.
"""
from __future__ import annotations

import argparse
import ast
import json
import itertools
import hashlib
import re
import subprocess
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageFilter

ROOT=Path(__file__).resolve().parents[1]
SIZES=((320,500),(390,735),(430,820),(844,335),(1366,650),(1920,800),(2000,470))
# Owner-approved repair targets. A core radius of 4 logical source pixels
# (18x18 native) avoids legitimately adjacent distinct objects. The larger
# 8-logical-pixel neighborhood is still reported for visual contour review.
PROBES={
    'city rock/branch':(1147,443,'panorama'),
    'west pine branch':(385,298,'cityNearWest'),
    'east upper ridge':(1166,130,'cityNearEast'),
    'interactive deck rim':(1038,353,'deck'),
}
MIN_STRONG_CONTRAST=35
MIN_RAW_ALPHA=26  # 10% in the 8-bit decoded matte, not inferred ownership.
MAX_MAE=1.0
MAX_CHANNEL_ERROR=3
MIN_SSIM=.999
MAX_FRINGE_CLEANUP_FRACTION=.005  # at most half a percent of the native source grid
APPROVED_SOURCE_SHA256='96e55d008dcbdde2ffff7c60ce279caba2ba189a968e3fdf8872e8ced7ca18f6'


def runtime_contract(root):
    """Read the source declarations the runtime actually uses, not generator data."""
    source=(root/'src/scene.mjs').read_text(encoding='utf8')
    slot_match=re.search(r'\bconst\s+slots\s*=\s*(\[[^\]]+\])',source)
    art_match=re.search(r'\bconst\s+artFiles\s*=\s*\{([^}]+)\}',source)
    if not slot_match or not art_match:
        raise AssertionError('Runtime layer contract changed; update this independent reader')
    slots=ast.literal_eval(slot_match.group(1))
    assets=dict(re.findall(r"([\w$]+)\s*:\s*['\"]([^'\"]+)['\"]",art_match.group(1)))
    # Original panorama derivatives only: no unrelated cave, plaque, sun or
    # manually added foreground art can hide an underlying panorama defect.
    art={n:assets[n] for n in slots if n in assets and assets[n].startswith('city-')}
    if len(art)<4 or 'far' not in art or 'panorama' not in art:
        raise AssertionError(f'Incomplete actual city-rig contract: {art}')
    if len(set(art.values()))!=len(art):
        raise AssertionError('The same city texture is loaded into multiple depth slots')
    if set(art)!=set(n for n,p in assets.items() if p.startswith('city-')):
        raise AssertionError('Source-derived city asset declared but not in renderer layer order')
    return art


def runtime_geometry(root,aspects):
    js="""import {CITY,sceneGeometry,boundaries} from './src/abode-rig.mjs';
const sizes=JSON.parse(process.argv[1]),aspects=JSON.parse(process.argv[2]),frames={};
for(const [w,h] of sizes){const b=boundaries(w,h);frames[w+'x'+h]=Array.from({length:41},(_,i)=>{
const fraction=(i-20)/20,pan=fraction<0?fraction*(-b.min):fraction*b.max;
return {fraction,...sceneGeometry(w,h,pan,aspects)};});} console.log(JSON.stringify({CITY,frames}));"""
    data=json.loads(subprocess.check_output(['node','--input-type=module','-e',js,json.dumps(SIZES),json.dumps(aspects)],cwd=root))
    assert len(data['frames'])==len(SIZES)
    return data['CITY'],data['frames']


def neutral_box(frame,layer,source_size):
    p=frame['layers']['panorama'];q=frame['layers'][layer]
    sx=source_size[0]/p['w'];sy=source_size[1]/p['h']
    v=((q['x']-p['x'])*sx,(q['y']-p['y'])*sy,q['w']*sx,q['h']*sy)
    b=tuple(round(x) for x in v)
    if max(abs(x-y) for x,y in zip(v,b))>.011:
        raise AssertionError(f'{layer} neutral rect does not register to source texels: {v}')
    return b


def equal_motion_groups(frames,layer_ids):
    # Do not infer motion from layer names. For each viewport compare actual
    # displacements relative to its own neutral frame throughout the scroll.
    signatures={}
    for n in layer_ids:
        d=[]
        for view in frames.values():
            start=view[20]['layers'][n]
            for frame in view:
                r=frame['layers'][n];d.extend(round(r[k]-start[k],5) for k in ('x','y','w','h'))
        signatures[n]=tuple(d)
    groups=[]
    for n in layer_ids:
        group=next((g for g in groups if signatures[g[0]]==signatures[n]),None)
        if group is None:groups.append([n])
        else:group.append(n)
    return groups


def pixel_metrics(source,composite):
    """Histogram across every native channel; block SSIM on native luma."""
    a=np.asarray(source,dtype=np.uint8);b=np.asarray(composite.convert('RGB'),dtype=np.uint8)
    errmax=np.zeros(a.shape[:2],np.uint8);sum_abs=0;sum_sq=0
    for k in range(3):
        delta=np.abs(a[:,:,k].astype(np.int16)-b[:,:,k].astype(np.int16))
        np.maximum(errmax,delta,out=errmax,casting='unsafe')
        sum_abs+=int(delta.sum(dtype=np.int64));sum_sq+=int((delta.astype(np.int32)**2).sum(dtype=np.int64))
    mse=sum_sq/a.size
    # Standard local form of SSIM using non-overlapping 8x8 grayscale windows
    # (no external metric package, native grid with all complete blocks).
    gray_a=np.asarray(source.convert('L'),np.float32);gray_b=np.asarray(composite.convert('L'),np.float32)
    h,w=gray_a.shape;hh=h//8*8;ww=w//8*8
    x=gray_a[:hh,:ww].reshape(hh//8,8,ww//8,8);y=gray_b[:hh,:ww].reshape(hh//8,8,ww//8,8)
    ux=x.mean(axis=(1,3));uy=y.mean(axis=(1,3));vx=(x*x).mean(axis=(1,3))-ux**2;vy=(y*y).mean(axis=(1,3))-uy**2;cov=(x*y).mean(axis=(1,3))-ux*uy
    c1=(.01*255)**2;c2=(.03*255)**2
    ssim=float(np.mean((2*ux*uy+c1)*(2*cov+c2)/((ux**2+uy**2+c1)*(vx+vy+c2))))
    report={'source_pixels':int(h*w),'mae_rgb':round(sum_abs/a.size,6),'max_rgb':int(errmax.max()),'rmse_rgb':round(float(np.sqrt(mse)),6),'psnr_db':round(float(20*np.log10(255/np.sqrt(mse))),6) if mse else 'infinite','ssim_local8':round(ssim,6), 'pixels_exact':int((errmax==0).sum()),'pixels_gt3':int((errmax>3).sum()),'pixels_gt10':int((errmax>10).sum()),'pixels_gt20':int((errmax>20).sum())}
    return report,errmax


def source_contrast(source,base):
    src=np.asarray(source,dtype=np.uint8);bg=np.asarray(base.convert('RGB'),dtype=np.uint8)
    contrast=np.zeros(src.shape[:2],np.uint8)
    for c in range(3):np.maximum(contrast,np.abs(src[:,:,c].astype(np.int16)-bg[:,:,c].astype(np.int16)),out=contrast,casting='unsafe')
    return contrast


def project_pan_duplicate_pairs(frames,boxes,alphas,order,pairs):
    """Track actual shared source pigment, independently of static reassembly.

    For each suspect source pixel, project it through both runtime layer
    transforms; attenuate by the decoded alpha at *that moved screen point*
    of every nearer overlapping plane. Track it only if both copies remain
    visible and displaced by >=3 CSS px. Logical screen coverage alone cannot
    reveal this split. Work only on suspect samples to keep the test small.
    """
    metrics={};src_h,src_w=next(iter(alphas.values())).shape
    def transform(frame,n):
        x,y,w,h=boxes[n];r=frame['layers'][n]
        tx=r['w']/w;ty=r['h']/h
        return r['x']-x*tx,r['y']-y*ty,tx,ty
    def alpha_at(frame,n,x,y):
        ox,oy,sx,sy=transform(frame,n);u=(x-ox)/sx;v=(y-oy)/sy
        good=(u>=0)&(u<src_w)&(v>=0)&(v<src_h);result=np.zeros(x.shape,np.float32)
        result[good]=alphas[n][np.clip(np.floor(v[good]).astype(int),0,src_h-1),np.clip(np.floor(u[good]).astype(int),0,src_w-1)]/255
        return result
    def projected(frame,n,x,y):
        ox,oy,tx,ty=transform(frame,n);px=ox+(x+.5)*tx;py=oy+(y+.5)*ty
        strength=alphas[n][y,x].astype(np.float32)/255
        for front in order[order.index(n)+1:]:strength*=1-alpha_at(frame,front,px,py)
        return px,py,(px>=0)&(px<frame['w'])&(py>=0)&(py<frame['h'])&(strength>=.08)
    for n,m,mask in pairs:
        y,x=np.nonzero(mask)
        worst={'source_shared_native':len(x),'max_duplicate_visible_native':0,'max_shift_css_px':0,'viewport':None,'pan_fraction':None}
        if len(x):
            # Full strong overlap is already a hard failure, so avoid an
            # enormous 287-frame computation on maliciously duplicated art.
            # Inspect all when reasonably sized; if much larger, sample it
            # deterministically and say so, rather than claiming exhaustive.
            if len(x)>100_000:
                step=int(np.ceil(len(x)/100_000));x=x[::step];y=y[::step];worst['projection_sampled_native']=len(x)
            for label,view in frames.items():
                for frame in view:
                    ax,ay,seen_a=projected(frame,n,x,y);bx,by,seen_b=projected(frame,m,x,y)
                    displacement=np.hypot(ax-bx,ay-by);both=seen_a&seen_b&(displacement>=3);count=int(both.sum())
                    if count>worst['max_duplicate_visible_native']:
                        worst.update(max_duplicate_visible_native=count,max_shift_css_px=round(float(displacement[both].max()),3),viewport=label,pan_fraction=frame['fraction'])
        metrics[f'{n}+{m}']=worst
    return metrics


def check(root,out=None):
    failures=[]
    def require(condition,message):
        if not condition:failures.append(message)
    base_dir=root/'public/art/abode';source_path=base_dir/'city.jpg';source=Image.open(source_path).convert('RGB');sw,sh=source.size
    source_sha=hashlib.sha256(source_path.read_bytes()).hexdigest()
    require(source_sha==APPROVED_SOURCE_SHA256,'Original approved city.jpg was altered; do not replace the source of truth')
    art=runtime_contract(root);images={n:Image.open(base_dir/f).convert('RGBA') for n,f in art.items()}
    city,frames=runtime_geometry(root,{n:im.width/im.height for n,im in images.items()})
    require((sw,sh)==(2*city['w'],2*city['h']),f'Unexpected source registration {(sw,sh)} in logical city {city}')
    neutral=next(iter(frames.values()))[20]
    boxes={n:neutral_box(neutral,n,(sw,sh)) for n in art}
    for n in art:
        require(all(neutral_box(frame,n,(sw,sh))==boxes[n] for v in frames.values() for frame in v),f'{n} source registration varies with camera position or viewport')
    require(boxes['far']==(0,0,sw,sh),'Opaque sky/base must cover exactly the source panorama at neutral')
    report={'original_sha256':source_sha,'layer_assets':{},'camera_samples':sum(len(v) for v in frames.values()),'fixed_native_crop_registrations':len(art)*sum(len(v) for v in frames.values())}
    composite=Image.new('RGBA',(sw,sh),(0,0,0,0));night=Image.new('RGBA',(sw,sh),(43,56,72,255));dark_sky_luma=Image.new('RGB',(1,1),(43,56,72)).convert('L').getpixel((0,0))
    alphas={};base=None
    for n,im in images.items():
        x,y,w,h=boxes[n];size_ok=im.size==(w,h)
        report['layer_assets'][n]={'file':art[n],'source_box_native':[x,y,w,h],'decoded_size':list(im.size),'native_registration':size_ok}
        require(size_ok,f'{n} decoded size {im.size} differs from native registered crop {(w,h)} (detail resampling)')
        if not size_ok:im=im.resize((w,h),Image.Resampling.BILINEAR)  # quantify defective legacy data; this is not a passing path.
        composite.alpha_composite(im,(x,y))
        mask=Image.new('L',(sw,sh));mask.paste(im.getchannel('A'),(x,y));alphas[n]=np.asarray(mask).copy()
        if n=='far':base=composite.copy()
        else:night.alpha_composite(im,(x,y))
    require(base is not None and int(alphas['far'].min())==255,'Base must be fully opaque on every original source pixel')
    require(composite.getchannel('A').getextrema()==(255,255),'Neutral reassembly has transparent/missing source pixels')
    margin=1e8
    for v in frames.values():
        for frame in v:
            r=frame['layers']['far'];margin=min(margin,-r['x'],-r['y'],r['x']+r['w']-frame['w'],r['y']+r['h']-frame['h'])
    report['minimum_base_margin_css_px']=round(margin,6)
    require(report['camera_samples']==287,'Incomplete seven-view, 41-position pan audit')
    require(margin>=-.01,f'Base leaves an uncovered viewport edge during pan ({margin:.3f} CSS px)')
    report['neutral'],errmax=pixel_metrics(source,composite)
    m=report['neutral'];require(m['mae_rgb']<=MAX_MAE,f'Native RGB MAE {m["mae_rgb"]} exceeds {MAX_MAE}')
    require(m['ssim_local8']>=MIN_SSIM,f'Native block SSIM {m["ssim_local8"]} below {MIN_SSIM}')
    # Strong source ink is independently identified by contrast to actual
    # reconstructed paper, plus a hard dark-source cutoff (prevents masking
    # the failure by copying a dark original silhouette into the sky plane).
    contrast=source_contrast(source,base);src_luma=np.asarray(source.convert('L'))
    paper_luma=np.asarray(base.convert('L'));strong=(contrast>=MIN_STRONG_CONTRAST)|(src_luma<=145)
    report['strong_source_native']=int(strong.sum())
    dark_ghost=(src_luma<=145)&(paper_luma<=165)
    report['dark_pigment_retained_in_base_native']=int(dark_ghost.sum())
    require(not dark_ghost.any(),'Original dark silhouette pixel remains baked into unobstructed celestial backing')
    order=[n for n in art if n!='far']
    groups=equal_motion_groups(frames,order);group_of={n:i for i,g in enumerate(groups) for n in g}
    report['motion_groups']=groups
    require(len(groups)==1 and len(equal_motion_groups(frames,list(art)))==1,'Original city scenery and backing must share one registered camera motion')
    # Raw alpha is deliberately measured before frontward occlusion: otherwise
    # a second copy may be hidden at the center and reappear a few pixels later.
    group_alpha=[]
    for g in groups:
        raw=np.zeros((sh,sw),np.uint8)
        for n in g:np.maximum(raw,alphas[n],out=raw)
        group_alpha.append(raw)
    owned=np.zeros((sh,sw),np.uint8);nonzero=np.zeros((sh,sw),np.uint8)
    for raw in group_alpha:owned+=(raw>=MIN_RAW_ALPHA).astype(np.uint8);nonzero+=(raw>0).astype(np.uint8)
    report['all_nonzero_cross_motion_native']=int((nonzero>1).sum())
    # Same-motion crops still have distinct SEMANTIC owners. The raw strong
    # overlap gate must never become vacuous when the camera motions agree.
    all_owners=np.zeros((sh,sw),np.uint8);strong_owners=np.zeros((sh,sw),np.uint8)
    for n in order:
        all_owners+=(alphas[n]>0).astype(np.uint8)
        strong_owners+=(alphas[n]>=MIN_RAW_ALPHA).astype(np.uint8)
    overlap=strong&(strong_owners>1)
    report['raw_strong_duplicate_native']=int(overlap.sum())
    report['all_nonzero_multi_layer_native']=int((all_owners>1).sum())
    require(not (all_owners>1).any(),'A native pixel has nonzero pigment on multiple semantic terrain planes')
    require(not overlap.any(),'Strong original ink has two semantic raw alpha owners')
    require(not (nonzero>1).any(),'A native source pixel has duplicate nonzero alpha in different motion groups')
    # A strong pixel cannot simply disappear: composite union includes all
    # source-derived terrain, but not the reconstructed opaque paper beneath.
    trans=np.ones((sh,sw),np.float32)
    for n in order:trans*=1-alphas[n].astype(np.float32)/255
    union=1-trans
    missing=strong&(union<.05);report['strong_missing_terrain_native']=int(missing.sum())
    missing_y,missing_x=np.nonzero(missing);report['strong_missing_logical_examples']=[[float(x)/2,float(y)/2] for x,y in zip(missing_x[:80],missing_y[:80])]
    # The approved flattened source can contain a bright baked-in paper rim
    # just *outside* a painted silhouette. Exact source RGB remains the
    # default everywhere. If removal is necessary for moving night blending,
    # admit only the original paper-like bright exterior within 4 logical px
    # of both an actual solid matte contour and an original structural edge.
    # No dark/owned highlights or added paint may use this exception. The
    # source JPEG itself stays byte-for-byte untouched. Eligibility is built
    # before examining reconstruction error, not inferred from changed pixels.
    rgb=np.asarray(source);original_chroma=rgb.max(axis=2)-rgb.min(axis=2)
    source_i=src_luma.astype(np.int16);paper_i=paper_luma.astype(np.int16)
    lum_float=src_luma.astype(np.float32)
    grad=np.hypot(cv2.Sobel(lum_float,cv2.CV_32F,1,0,ksize=3),cv2.Sobel(lum_float,cv2.CV_32F,0,1,ksize=3))/8
    solid=(union>=.35);kernel_cleanup=cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(17,17))
    outside_near_matte=(cv2.dilate(solid.astype(np.uint8),kernel_cleanup)>0)&~solid
    edge=(src_luma<=170)|((contrast>=MIN_STRONG_CONTRAST)&(source_i<paper_i))|(grad>=8)
    near_structural=(cv2.dilate(edge.astype(np.uint8),kernel_cleanup)>0)
    eligible=(src_luma>=180)&(original_chroma<=56)&outside_near_matte&near_structural
    cleaned_luma=np.asarray(composite.convert('L')).astype(np.int16)
    cleaned_contrast=source_contrast(composite.convert('RGB'),base)
    restores_paper=(cleaned_luma>=165)&(cleaned_luma<=source_i+1)&(cleaned_contrast<=np.minimum(12,contrast))
    allowed=eligible&restores_paper
    exception=(errmax>MAX_CHANNEL_ERROR)&allowed
    outside=(errmax>MAX_CHANNEL_ERROR)&~allowed
    budget=int(sw*sh*MAX_FRINGE_CLEANUP_FRACTION)
    report['controlled_paper_fringe_cleanup']={'eligible_original_exterior_native':int(eligible.sum()),'changed_gt3_native':int(exception.sum()),'changed_gt3_fraction':round(float(exception.mean()),8),'max_allowed_native':budget,'max_changed_rgb':int(errmax[exception].max(initial=0)),'outside_rounding_error_native':int(outside.sum()),'outside_max_rgb':int(errmax[~allowed].max(initial=0)),'criteria':'source luma>=180, chroma<=56; within 4 logical px of exterior solid matte and source structural edge; output paper-light, not brighter, <=12 RGB from decoded backing and not further from backing; <=0.5% native grid; no owned paint/inside highlights'}
    if outside.any():
        grouped=cv2.dilate(outside.astype(np.uint8),cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(7,7)))
        _,_,stats,_=cv2.connectedComponentsWithStats(grouped,connectivity=8)
        report['controlled_paper_fringe_cleanup']['largest_outside_regions_logical']=[{'box':[round(x/2,1),round(y/2,1),round((x+w-1)/2,1),round((y+h-1)/2,1)],'grouped_native_area':int(area)} for x,y,w,h,area in sorted(stats[1:],key=lambda r:r[4],reverse=True)[:12]]
    require(not outside.any(),f'{int(outside.sum())} original pixels outside independently eligible paper fringe exceed RGB rounding tolerance {MAX_CHANNEL_ERROR}')
    require(int(exception.sum())<=budget,f'Paper-rim cleanup exceeds narrow native-pixel budget ({int(exception.sum())}>{budget})')
    # A very bright baked paper halo can itself exceed strong-contrast=35.
    # Only the already qualified, bounded exterior cleanup may exempt such
    # a pixel. Every other missing source stroke remains disallowed.
    genuine_missing=missing&~exception
    report['strong_missing_genuine_native']=int(genuine_missing.sum())
    report['strong_missing_qualified_paper_cleanup_native']=int((missing&exception).sum())
    require(not genuine_missing.any(),'Genuine strong source pixels exist only on sky / absent from terrain mattes (not approved exterior paper cleanup)')
    pairs=[]
    for n,m in itertools.combinations(order,2):
        if group_of[n]!=group_of[m]:pairs.append((n,m,strong&(alphas[n]>=MIN_RAW_ALPHA)&(alphas[m]>=MIN_RAW_ALPHA)))
    report['pan_duplicate_pairs']=project_pan_duplicate_pairs(frames,boxes,alphas,order,pairs)
    report['max_visible_duplicate_native']=max((v['max_duplicate_visible_native'] for v in report['pan_duplicate_pairs'].values()),default=0)
    require(report['max_visible_duplicate_native']==0,'Same strong source pixels appear as displaced visible copies while panning')
    # Detect categorical cut-through that raw overlap alone cannot catch.
    # Known damaged strokes have exact intended owners, independent of the
    # raster generator. Keep wider ownership context as a diagnostic.
    layer_dominant=np.argmax(np.stack([alphas[n] for n in order],axis=0),axis=0)
    dominant=layer_dominant
    report['probes']={}
    for name,(lx,ly,expected) in PROBES.items():
        def roi(radius):
            ys=slice((ly-radius)*2,(ly+radius+1)*2);xs=slice((lx-radius)*2,(lx+radius+1)*2)
            ink=strong[ys,xs]&(union[ys,xs]>=.05);dom=layer_dominant[ys,xs]
            return {n:int((ink&(dom==i)).sum()) for i,n in enumerate(order)},int(overlap[ys,xs].sum())
        core,core_overlap=roi(4);wide,wide_overlap=roi(8)
        report['probes'][name]={'logical_center':[lx,ly],'expected_owner':expected,'core_radius_logical':4,'core_strong_owned_native':core,'core_overlap_native':core_overlap,'wide_radius_logical':8,'wide_strong_owned_native':wide,'wide_overlap_native':wide_overlap}
        total=sum(core.values());incorrect=total-core.get(expected,0)
        if incorrect:
            ys=slice((ly-4)*2,(ly+5)*2);xs=slice((lx-4)*2,(lx+5)*2);ink=strong[ys,xs]&(union[ys,xs]>=.05);dom=layer_dominant[ys,xs]
            wrong=ink&(dom!=order.index(expected)) if expected in order else ink
            y,x=np.nonzero(wrong);report['probes'][name]['wrong_owner_logical_examples']=[[float(a+xs.start)/2,float(b+ys.start)/2,order[int(dom[b,a])]] for a,b in zip(x[:60],y[:60])]
        require(total>=16,f'{name} probe no longer contains its known source ink detail')
        require(incorrect==0,f'{name} strong contour not wholly {expected}: {core}')
    # Whole-source seam diagnostics independent of overlap: if adjacent dark
    # strokes are nearly the same source RGB but have different categorical
    # semantic owners, the boundary may sever a connected painted shape. This
    # is a candidate map, not a false equation of legitimate overlapping
    # silhouettes with duplicated source pigment; inspect clusters visually.
    src_rgb=np.asarray(source);seam=np.zeros((sh,sw),bool)
    confidence=strong&(union>=.25)
    for axis in [0,1]:
        first=(slice(None,-1),slice(None)) if axis==0 else (slice(None),slice(None,-1))
        second=(slice(1,None),slice(None)) if axis==0 else (slice(None),slice(1,None))
        candidate=confidence[first]&confidence[second]&(dominant[first]!=dominant[second])
        for c in range(3):candidate&=np.abs(src_rgb[first+(c,)].astype(np.int16)-src_rgb[second+(c,)].astype(np.int16))<=7
        seam[first]|=candidate;seam[second]|=candidate
    count,_,stats,_=cv2.connectedComponentsWithStats(seam.astype(np.uint8),connectivity=8)
    clusters=sorted([{'logical_box':[round(x/2,1),round(y/2,1),round((x+w-1)/2,1),round((y+h-1)/2,1)],'native_pixels':int(size)} for x,y,w,h,size in stats[1:] if size>=3],key=lambda c:c['native_pixels'],reverse=True)
    # NumPy scalar conversions above must produce JSON-compatible builtins.
    report['candidate_continuous_stroke_seams']={'native_pixels':int(seam.sum()),'cluster_count_ge3':len(clusters),'largest_clusters':clusters[:12],'note':'Review actual silhouette occlusion before classifying any candidate as a severed object.'}
    # Night fringe test isolates actual matte RGB/alpha on a synthetic dark
    # paper, outside source strong-pigment boundaries. Only exterior connected
    # open sky counts; enclosed pale roof or waterfall detail may legitimately
    # have opaque light pixels. A source-colored ghost above ~20 luma levels
    # is a measurable parchment halo, not an intended slight mist wash.
    expanded=np.asarray(Image.fromarray(strong.astype(np.uint8)*255).filter(ImageFilter.MaxFilter(9)))>0
    open_pixels=~expanded
    _,labels=cv2.connectedComponents(open_pixels.astype(np.uint8),connectivity=8)
    edges=np.unique(np.concatenate([labels[0,:],labels[-1,:],labels[:,0],labels[:,-1]]));edges=edges[edges>0]
    exterior=np.isin(labels,edges)&(contrast<=10)&(src_luma>=175)
    night_luma=np.asarray(night.convert('L')).astype(np.int16)
    excess=night_luma-dark_sky_luma;fringe=exterior&(excess>20)
    shrine=fringe[0:240,860:1120]
    report['night_fringe']={'exterior_light_halo_native':int(fringe.sum()),'upper_shrine_halo_native':int(shrine.sum()),'max_exterior_luma_excess':int(excess[exterior].max(initial=0)),'note':'synthetic dark paper (43,56,72); exterior low-contrast sky >20 luma excess'}
    require(not shrine.any(),'Upper detached shrine has exterior parchment halo on synthetic night sky')
    # A different failure is an original paper-colored outline left in the
    # backing after the owned silhouette moves away. Look for bright local
    # ridges in the decoded backing at the native terrain matte boundary,
    # where base and original source are still the same color. This is a
    # diagnostic rather than an assumption that all real clouds are wrong.
    support=(union>=.25).astype(np.uint8);kernel=cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(11,11))
    boundary=(cv2.dilate(support,kernel)>cv2.erode(support,kernel))
    paper_float=paper_luma.astype(np.float32);paper_highpass=paper_float-cv2.GaussianBlur(paper_float,(0,0),5)
    rim=boundary&(contrast<=4)&(paper_luma>=175)&(paper_highpass>=5)
    _,_,rim_stats,_=cv2.connectedComponentsWithStats(rim.astype(np.uint8),connectivity=8)
    rim_clusters=sorted([{'logical_box':[round(x/2,1),round(y/2,1),round((x+w-1)/2,1),round((y+h-1)/2,1)],'native_pixels':int(size)} for x,y,w,h,size in rim_stats[1:] if size>=3],key=lambda c:c['native_pixels'],reverse=True)
    report['backing_rim_diagnostic']={'candidate_native':int(rim.sum()),'upper_shrine_candidate_native':int(rim[0:240,860:1120].sum()),'max_local_luma_ridge':round(float(paper_highpass[rim].max(initial=0)),3),'largest_clusters':rim_clusters[:12],'note':'Bright base high-pass ridge at a terrain matte boundary; review original shade and moving screenshots.'}
    # Global halo metric reports intentional pale atmospheric pigment as well;
    # explicit shrine ROI is strict, and broader actual night views are checked
    # by scene browser acceptance. Do not silently ignore its diagnostic count.
    report['failures']=failures
    if out:
        out.mkdir(parents=True,exist_ok=True)
        heat=np.uint8(np.minimum(errmax.astype(np.uint16)*6,255));Image.fromarray(cv2.applyColorMap(heat,cv2.COLORMAP_INFERNO)[:,:,::-1]).resize((city['w'],city['h']),Image.Resampling.LANCZOS).save(out/'native-error-heat.png')
        diagnostic=np.array(source);diagnostic[overlap]=[255,40,40];Image.fromarray(diagnostic).resize((city['w'],city['h']),Image.Resampling.LANCZOS).save(out/'strong-duplicate-overlay.png')
        diagnostic[seam]=[255,120,0];Image.fromarray(diagnostic).resize((city['w'],city['h']),Image.Resampling.LANCZOS).save(out/'possible-stroke-seam-overlay.png')
        backing=np.array(base.convert('RGB'));backing[rim]=[0,130,255];Image.fromarray(backing).resize((city['w'],city['h']),Image.Resampling.LANCZOS).save(out/'possible-backing-rim-overlay.png')
        cleanup=np.array(source);cleanup[exception]=[0,185,255];cleanup[outside]=[255,0,105];Image.fromarray(cleanup).resize((city['w'],city['h']),Image.Resampling.LANCZOS).save(out/'controlled-paper-cleanup-overlay.png')
        (out/'city-rig-pixels.json').write_text(json.dumps(report,indent=2)+'\n',encoding='utf8')
    print(json.dumps(report,indent=2),flush=True)
    return not failures


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--root',type=Path,default=ROOT,help='Optional checkout to audit independently');p.add_argument('--out-dir',type=Path,help='Optional private diagnostic output directory')
    args=p.parse_args()
    raise SystemExit(0 if check(args.root.resolve(),args.out_dir) else 1)
