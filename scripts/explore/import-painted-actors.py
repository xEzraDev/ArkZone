#!/usr/bin/env python3
"""Original painted full-body actor intake. No 3D rig/render, no invented cels.
One native-scale projection grid per actor, pixel-exact lossless atlas storage.
All HD source PNGs remain in the private input folders.
"""
import argparse,hashlib,importlib.util,io,json,math,statistics,tempfile
from pathlib import Path
from PIL import Image,ImageFilter
import numpy as np
import cv2
cv2.setNumThreads(1)
ROOT=Path(__file__).resolve().parents[2]
DIRS=('S','SE','E','NE','N','NW','W','SW')
HEAD={d:(math.cos(i*math.pi/4),math.sin(i*math.pi/4)) for i,d in enumerate(('E','SE','S','SW','W','NW','N','NE'))}
MIRRORS={'SW':'SE','W':'E','NW':'NE'}
ACTORS=('cultivator','boar','wolf','tiger')
MOTIONS=('idle','walk','jog','run','sprint','attack')
OPTIONAL=('runstrike','sprintstrike')
TARGET={'cultivator':98.82,'boar':66.12,'wolf':73.08,'tiger':90.48}
LABEL={'cultivator':96,'boar':69,'wolf':82,'tiger':90}
MINIMUM={'idle':6,'walk':8,'jog':8,'run':8,'sprint':8,'attack':10,'runstrike':8,'sprintstrike':8}
GAP=2
def sha(b):return hashlib.sha256(b).hexdigest()
def j(path):return json.loads(path.read_text(encoding='utf-8-sig'))
def write_json(p,obj):p.write_text(json.dumps(obj,separators=(',',':'),ensure_ascii=False)+'\n',encoding='utf8',newline='\n')
def load_manifest(repo):return json.loads((repo/'src/explore/sprites.mjs').read_text('utf8').split('Object.freeze(',1)[1].rsplit(');',1)[0])
def safe(root,relative):
    p=(root/relative).resolve();p.relative_to(root.resolve());return p
def load_module(path,name):
    spec=importlib.util.spec_from_file_location(name,path);mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod);return mod
def lerp_area(a,f,axis,edges=None):
    """True footprint integral of piecewise-constant input samples, zero outside."""
    v=np.moveaxis(a,axis,0);n=v.shape[0];edges=np.arange(math.ceil(n*f-1e-8)+1,dtype=np.float64)/f if edges is None else edges
    pos=np.minimum(edges,n);ix=np.floor(pos).astype(np.int32)
    cs=np.concatenate((np.zeros_like(v[:1],dtype=np.float64),v.cumsum(axis=0,dtype=np.float64)),axis=0)
    frac=(pos-ix).reshape((-1,)+(1,)*(v.ndim-1));area=cs[ix]+frac*v[np.minimum(ix,n-1)]
    return np.moveaxis(np.diff(area,axis=0)*f,0,axis)
def tier(im,f,rect=None):
    if not 0<f<=1.00000001:raise ValueError(f'upscaling is not a native tier: {f}')
    if abs(f-1)<1e-8:return im.copy() if rect is None else im.crop(rect)
    edgesx=edgesy=None
    if rect:
        l,t,r,b=rect
        ix=max(0,int(math.floor(l/f)));iy=max(0,int(math.floor(t/f)))
        ex=min(im.width,int(math.ceil(r/f)));ey=min(im.height,int(math.ceil(b/f)))
        edgesx=np.arange(l,r+1,dtype=np.float64)/f-ix
        edgesy=np.arange(t,b+1,dtype=np.float64)/f-iy
        im=im.crop((ix,iy,ex,ey))
    srgb=np.asarray(im,dtype=np.float64)/255
    a=srgb[:,:,3:4];rgb=srgb[:,:,:3]
    lin=np.where(rgb<=.04045,rgb/12.92,((rgb+.055)/1.055)**2.4)
    low=lerp_area(lerp_area(np.concatenate((lin*a,a),axis=2),f,0,edgesy),f,1,edgesx)
    a=low[:,:,3:4].clip(0,1);lin=np.divide(low[:,:,:3],a,out=np.zeros_like(low[:,:,:3]),where=a>1e-9).clip(0,1)
    rgb=np.where(lin<=.0031308,lin*12.92,1.055*lin**(1/2.4)-.055)
    out=np.clip(np.rint(np.concatenate((rgb,a),axis=2)*255),0,255).astype('uint8')
    out[out[:,:,3]==0,:3]=0
    return Image.fromarray(out,'RGBA')

def assign_rects(items,limit):
    """Tight shelf pages with a transparent 2px guard around each cel."""
    pages=[];links={}
    for key,it in sorted(items.items(),key=lambda kv:(-kv[1]['h'],-kv[1]['w'],kv[0])):
        w=it['w'];h=it['h'];needed_w=w+2*GAP;needed_h=h+2*GAP
        assert needed_w<=limit and needed_h<=limit,('oversized cel',key,w,h)
        opts=[(s['h']-needed_h,limit-s['x']-needed_w,p['i'],j) for p in pages for j,s in enumerate(p['shelves']) if needed_h<=s['h'] and s['x']+needed_w<=limit]
        if opts:
            _,_,pi,si=min(opts);p=pages[pi];s=p['shelves'][si]
        else:
            free=[(limit-p['usedY']-needed_h,p['i']) for p in pages if p['usedY']+needed_h<=limit]
            if free:p=pages[min(free)[1]]
            else:
                p={'i':len(pages),'shelves':[],'usedX':0,'usedY':0,'keys':[]};pages.append(p)
            s={'x':0,'y':p['usedY'],'h':needed_h};p['shelves'].append(s);p['usedY']+=needed_h
        x,y=s['x']+GAP,s['y']+GAP;s['x']+=needed_w;p['usedX']=max(p['usedX'],s['x']);p['keys'].append(key)
        links[key]={'x':x,'y':y,'w':w,'h':h,'pivotX':it['px'],'pivotY':it['py']}
    return pages,links

def raw_png(path):
    blob=path.read_bytes()
    with Image.open(io.BytesIO(blob)) as im:
        assert im.format=='PNG' and ('A' in im.getbands() or 'transparency' in im.info),('Native transparent PNG required',str(path))
        rgba=im.convert('RGBA')
    raw_sha=sha(rgba.tobytes());a=np.asarray(rgba).copy()
    alpha=a[:,:,3]
    # Generated transparent sheets can have unsupported alpha=1–3 haze all
    # the way to their frame borders. Remove only that near-invisible residue
    # farther than three native pixels from any alpha>=4 material support.
    # Real thin contour alpha and antialiased edge coverage are preserved.
    support=cv2.dilate(np.where(alpha>=4,255,0).astype('uint8'),np.ones((7,7),dtype=np.uint8),borderType=cv2.BORDER_REPLICATE)
    weak=(alpha>0)&(alpha<4)&(np.asarray(support)==0)
    cleanup={'removedUnsupportedAlpha1to3Pixels':int(weak.sum()),'removedAlphaMass':int(alpha[weak].astype('uint64').sum())}
    a[weak]=0;rgba=Image.fromarray(a,'RGBA')
    box=rgba.getchannel('A').getbbox()
    material=Image.fromarray(np.where(a[:,:,3]>=4,255,0).astype('uint8')).getbbox()
    assert material and material[0]>=1 and material[1]>=1 and material[2]<rgba.width and material[3]<rgba.height,('Empty or materially edge-clipped native painted pose',str(path),material)
    # An attached almost-invisible contour sample may reach the final native
    # pixel even while all material support has clear padding. Preserve it
    # exactly, report it, and leave the atlas's untouched transparent gutter.
    # Never erode an actual painted boundary to create fake padding.
    alpha=a[:,:,3];border=np.zeros(alpha.shape,bool);border[0,:]=border[-1,:]=True;border[:,0]=border[:,-1]=True
    n=int(((alpha>0)&border).sum())
    assert not ((alpha>=4)&border).any()
    if n:cleanup.update(preservedWeakAttachedBorderPixels=n)
    assert rgba.getchannel('A').getextrema()[1]>=210,('Unreasonably faint body',str(path))
    return rgba,box,blob,raw_sha,cleanup
def component_summary(rgba):
    # Native material islands are reviewed, never automatically erased. Alpha
    # support is counted pixel-by-pixel at the declared visible threshold.
    import cv2
    cv2.setNumThreads(1)
    a=np.asarray(rgba.getchannel('A'));n,labels,stats,centers=cv2.connectedComponentsWithStats((a>=16).astype('uint8'),8)
    sizes=sorted((int(x) for x in stats[1:,cv2.CC_STAT_AREA]),reverse=True)
    assert sizes
    distant=cv2.dilate(np.where(a>=32,255,0).astype('uint8'),np.ones((9,9),dtype=np.uint8),borderType=cv2.BORDER_REPLICATE)==0
    # A threshold label split is not always an actual detached fragment:
    # anti-aliased contour wisps can be connected through genuine retained
    # low-alpha texels. Preserve those raw labels, and exempt only faint
    # (max <32), actually connected, locally supported wisps from the
    # detached-material failure. Opaque chunks, remote haze, or physically
    # disconnected fragments remain subject to the unchanged >=10px gate.
    attached=[];requiring_review=[];details=[]
    if any(x>=8 for x in sizes[1:]):
        main=1+int(np.argmax(stats[1:,cv2.CC_STAT_AREA]))
        _,nonzero_labels=cv2.connectedComponents((a>0).astype('uint8'),8)
        main_id=int(nonzero_labels[labels==main][0]);assert main_id>0
        for i in range(1,n):
            area=int(stats[i,cv2.CC_STAT_AREA])
            if i==main or area<8:continue
            mask=labels==i;max_alpha=int(a[mask].max())
            connected=bool(np.all(nonzero_labels[mask]==main_id));local=not bool(distant[mask].any())
            fine=connected and local and max_alpha<32
            (attached if fine else requiring_review).append(area)
            details.append({'pixels':area,'maxAlpha':max_alpha,'actuallyConnectedViaRetainedNonzeroAlpha':connected,'allWithinFourPixelsOfStrongSupport':local,'faintAttachedContour':fine,'nativeBoundsXYWH':[int(x) for x in stats[i,:4]]})
    return {'largestMaterialIslandPixels':sizes[0],'secondaryMaterialIslandsAtLeast8Px':[x for x in sizes[1:] if x>=8],
            'faintAttachedContourIslandsAtLeast8Px':sorted(attached,reverse=True),'materialIslandsRequiringReviewAtLeast8Px':sorted(requiring_review,reverse=True),'secondaryConnectivityDetails':details,
            'allSecondaryMaterialPixels':sum(sizes[1:]),'allMaterialSupportPixels':sum(sizes),
            'distantAlpha4to15Pixels':int(((a>=4)&(a<16)&distant).sum()),'distantAlpha16plusPixels':int(((a>=16)&distant).sum())}
def ground_padding_bottom(rgba,origin):
    return max(0,math.floor(origin[1])+1-rgba.height)
def read_cell(rgba,rawbb,f,origin):
    # A genuine airborne native cel may have its actual ground anchor below
    # the tight source canvas. Add only transparent source-grid rows for the
    # existing pivot, preserving every original RGBA texel and source hash.
    bottom=ground_padding_bottom(rgba,origin)
    if bottom:
        extended=Image.new('RGBA',(rgba.width,rgba.height+bottom))
        extended.paste(rgba,(0,0));assert extended.crop((0,0,rgba.width,rgba.height)).tobytes()==rgba.tobytes()
        rgba=extended
    px,py=origin[0]*f,origin[1]*f
    l=math.floor(min(rawbb[0]*f,px));t=math.floor(min(rawbb[1]*f,py));r=max(math.ceil(rawbb[2]*f),math.floor(px)+1);b=max(math.ceil(rawbb[3]*f),math.floor(py)+1)
    assert 0<=l<r<=math.ceil(rgba.width*f) and 0<=t<b<=math.ceil(rgba.height*f)
    small=tier(rgba,f,(l,t,r,b))
    a=np.asarray(small).copy();a[a[:,:,3]==0,:3]=0
    small=Image.fromarray(a,'RGBA');bb=small.getchannel('A').getbbox();assert bb
    px-=l;py-=t
    bx=min(bb[0],math.floor(px));by=min(bb[1],math.floor(py));ex=max(bb[2],math.floor(px)+1);ey=max(bb[3],math.floor(py)+1)
    cell=small.crop((bx,by,ex,ey))
    return cell,(px-bx,py-by),(l+bx,t+by,l+ex,t+ey)
def paths_in(manifest):
    s=set()
    for a in manifest['actors'].values():
        for an in a['animations'].values():
            for c in an['directions'].values():
                for f in c['frames']:
                    s.add(f.get('image',c.get('image')))
                    if f.get('shadow'):s.add(f['shadow']['image'])
    assert None not in s
    return s
def fps_for(actor,action,clip,n):
    fps=float(clip['fps'])
    assert math.isfinite(fps) and fps>0
    return fps
def normalize_contacts(fr,pivot,master_scale,rgba,name):
    contacts=[];aa=np.asarray(rgba.getchannel('A'));ys,xs=np.nonzero(aa>=16);assert xs.size
    markers=set()
    allowed={'L','R'} if name=='cultivator' else {'LF','RF','LH','RH'}
    for c in fr.get('contacts',[]):
        foot=c['foot'];marker=c.get('marker','sole' if name=='cultivator' else 'paw')
        assert foot in allowed and (foot,marker) not in markers and isinstance(c['active'],bool),('Invalid anatomical marker',name,c)
        markers.add((foot,marker));x,y=float(c['x']),float(c['y'])
        assert math.isfinite(x) and math.isfinite(y) and 0<=x<=rgba.width and 0<=y<=rgba.height
        nearest=float(np.sqrt(((xs+.5-x)**2+(ys+.5-y)**2).min())*master_scale)
        if c['active']:assert nearest<=4.0,('Painted planted marker detached from native alpha',name,foot,marker,nearest)
        contacts.append({'foot':foot,'marker':marker,'active':c['active'],'x':x-pivot[0],'y':y-pivot[1],'nativeSupportDistanceWorldPx':nearest})
    assert contacts,('Native source contact annotations required',name,fr.get('file'))
    return contacts
def weapon_visibility(fr):
    # 'visible' is the legacy spelling for an exposed/drawn blade, never
    # for a sheath. Preserve the source declaration separately in receipts.
    w=fr.get('weapon')
    v=fr.get('weaponVisibility','sheathed' if isinstance(w,dict) and w.get('sheathed') is True else 'drawn')
    assert v in ('visible','drawn','sheathed','occluded'),('Unknown sword visibility',fr.get('file'),v)
    return 'drawn' if v=='visible' else v
def count_weapon(fr,pivot,rgba,name):
    if name!='cultivator':return None
    w=fr.get('weapon');visibility=weapon_visibility(fr)
    if visibility=='occluded':
        assert w is None,('Occluded blade may not carry invented visible endpoints',fr.get('file'))
        evidence=fr.get('weaponOcclusion')
        if evidence is not None:
            assert isinstance(evidence,dict) and evidence.get('tip') is None
            g=evidence.get('visibleGrip')
            if g is not None:assert len(g)==2 and all(math.isfinite(float(v)) for v in g) and 0<=g[0]<=rgba.width and 0<=g[1]<=rgba.height
        return None
    assert w and set(w)>={'grip','tip'},('No native painted sword endpoints',fr.get('file'))
    if 'sheathed' in w:assert w['sheathed']==(visibility=='sheathed'),('Painted weapon source visibility contradiction',fr.get('file'))
    for k in ('grip','tip'):
        xy=w[k];assert len(xy)==2 and all(math.isfinite(float(v)) for v in xy) and 0<=xy[0]<=rgba.width and 0<=xy[1]<=rgba.height
    return {k:[float(w[k][0])-pivot[0],float(w[k][1])-pivot[1]] for k in ('grip','tip')}
def clip_plate_scales(raw,frames):
    # Separate original raster plates may have different drawing density.
    # Normalize only documented whole-source-plate groups, never a scale
    # individually picked for a single pose. All original PNG bytes remain.
    plates=raw.get('nativeSourcePlates')
    assert all('nativeSourceDensityToClip' not in f and 'nativeToReferenceScale' not in f for f in frames),('Per-pose scale override forbidden')
    if plates is None:
        assert all(f.get('nativeSourcePlate') is None for f in frames),('Unregistered native source plate')
        return {None:1.0}
    assert isinstance(plates,dict) and len(plates)>=2,('Separate source plates need explicit actual source groups')
    scales={}
    for k,meta in plates.items():
        assert isinstance(k,str) and k and isinstance(meta,dict)
        factor=float(meta['scaleToClip'])
        assert math.isfinite(factor) and 0<factor and meta.get('basis'),('Missing anatomical plate-density basis',k)
        digest=meta.get('sourceSha256')
        if digest is not None:assert isinstance(digest,str) and len(digest)==64 and all(x in '0123456789abcdef' for x in digest.lower()),('Invalid source plate SHA',k)
        assert sum(f.get('nativeSourcePlate')==k for f in frames)>=2,('One-pose density changes are forbidden',k)
        scales[k]=factor
    assert any(math.isclose(v,1) for v in scales.values()) and all(f.get('nativeSourcePlate') in scales for f in frames)
    return scales
def canonical_frame_method(label):
    # Exact documented author synonym. Record the original label as well.
    v='direct-illustration' if label=='direct-painted-2d' else label
    assert v in ('direct-illustration','articulated-painted-2d'),('Unsupported native frame source method',label)
    return v
def combined_source_method(methods):
    methods=set(methods);assert methods and methods<={'direct-illustration','articulated-painted-2d','mixed-painted-2d'}
    return next(iter(methods)) if len(methods)==1 else 'mixed-painted-2d'
def collect_sources(sources,base,actor_names=ACTORS):
    collected={};all_cells={};configs={}
    for name in actor_names:
        ar=safe(sources,name);mp=ar/'manifest.json';m=j(mp)
        assert m['schema']=='arkzone.painted-poses/1' and m['actor']==name
        ref=float(m['referenceHeightPx']);assert math.isfinite(ref) and ref>0
        ms=TARGET[name]/ref;assert ms<=1.0,('Source must be at least native game size, never upscale',name,ref)
        actions=m.get('motions');assert isinstance(actions,dict)
        allowed=set(MOTIONS)|set(OPTIONAL if name=='cultivator' else ())
        assert set(MOTIONS)<=set(actions)<=allowed,('Missing/unexpected actions',name,list(actions))
        # A genuine 2D painted material animation need not be independently
        # redrawn for every cel. Preserve the artist's disclosed construction.
        method_declared=m.get('sourceMethod');method=canonical_frame_method(method_declared or 'direct-illustration')
        configs[name]={'sourceManifestSha256':sha(mp.read_bytes()),'masterScale':ms,'referenceHeightPx':ref,'nativeSourceRoot':name,'sourceMethod':method,'sourceMethodDeclared':method_declared,'sourceMethodNote':m.get('sourceMethodNote','')}
        clips={}
        for act,an in actions.items():
            ds=an['directions'];assert set(ds)==set(DIRS),(name,act,'missing direction')
            clips[act]={}
            for d,raw in ds.items():
                if raw.get('mirrorOf'):
                    original=raw['mirrorOf'];assert MIRRORS.get(d)==original and raw.get('flipX') is True and not ds[original].get('mirrorOf'),('Invalid declared mirror',name,act,d)
                    assert not raw.get('frames'),('Mirror must not masquerade as new art',name,act,d)
                    clips[act][d]={'mirrorOf':original,'flipX':True}
                    continue
                clip_method_declared=raw.get('sourceMethod');source_method=canonical_frame_method(clip_method_declared or method)
                clip_factor=float(raw.get('nativeToReferenceScale',1.0));clip_world_scale=ms*clip_factor
                assert math.isfinite(clip_factor) and clip_factor>0 and clip_world_scale<=1.0
                if not math.isclose(clip_factor,1):assert raw.get('nativeScaleBasis'),('Document constant whole-clip native grid alignment',name,act,d)
                fs=raw['frames'];n=len(fs);plate_scales=clip_plate_scales(raw,fs)
                assert n>=MINIMUM[act] and raw['loop']==(act!='attack'),('Wrong finite/loop motion contract or insufficient native cels',name,act,d,n)
                phases=[float(f['phase']) for f in fs];assert phases[0]==0 and all(a<b for a,b in zip(phases,phases[1:]))
                assert phases[-1]<1 if raw['loop'] else phases[-1]==1
                frame_keys=[]
                for i,fr in enumerate(fs):
                    key=f'{name}:{act}:{d}:{i}';file=safe(ar,fr['file'])
                    plate=fr.get('nativeSourcePlate');plate_factor=plate_scales[plate];effective_ms=clip_world_scale*plate_factor
                    assert 0<effective_ms<=1.0,('Per-plate calibration would upscale native art',key)
                    rgba,box,blob,original_sha,cleanup=raw_png(file)
                    pv=tuple(map(float,fr['pivot']))
                    assert len(pv)==2 and all(math.isfinite(v) for v in pv) and 0<=pv[0]<rgba.width and 0<=pv[1],('Invalid native ground root',key,pv)
                    # Positive ground-root offsets are intentional in airborne
                    # gait poses, never infer a root from lowest alpha.
                    assert max(0,pv[1]-box[3])*effective_ms<=16,('Native root excessively below complete pose',key)
                    contacts=normalize_contacts(fr,pv,effective_ms,rgba,name);weapon=count_weapon(fr,pv,rgba,name)
                    frame_method_declared=fr.get('sourceMethod');frame_method=canonical_frame_method(frame_method_declared or source_method)
                    frame_provenance=fr.get('sourceMethodNote',fr.get('provenance',''))
                    all_cells[key]={'source':file,'nativePath':str(Path(fr['file']).as_posix()),'sourceSha256':sha(blob),'sourceRgbaSha256':original_sha,'normalizedSourceRgbaSha256':sha(rgba.tobytes()),'weakAlphaCleanup':cleanup,'materialConnectivity':component_summary(rgba),
                                    'rawSize':rgba.size,'rawBounds':box,'nativeTransparentGroundPaddingBottom':ground_padding_bottom(rgba,pv),'pivot':pv,'contacts':contacts,'weapon':weapon,'weaponVisibility':weapon_visibility(fr) if name=='cultivator' else None,'sourceWeaponVisibility':fr.get('weaponVisibility') if name=='cultivator' else None,'weaponOcclusion':fr.get('weaponOcclusion') if name=='cultivator' else None,'phase':phases[i],'actor':name,'sourceMethod':source_method,'frameSourceMethod':frame_method,'frameSourceMethodDeclared':frame_method_declared,'frameProvenance':frame_provenance,'nativeToReferenceScale':clip_factor*plate_factor,'nativeClipToReferenceScale':clip_factor,'nativeSourcePlate':plate,'nativePlateScaleToClip':plate_factor,'effectiveMasterScale':effective_ms}
                    frame_keys.append(key)
                actual_methods=[all_cells[k]['frameSourceMethod'] for k in frame_keys]
                if clip_method_declared is not None:actual_methods.append(canonical_frame_method(clip_method_declared))
                source_method=combined_source_method(actual_methods)
                for k in frame_keys:all_cells[k]['sourceMethod']=source_method
                if name=='cultivator' and act=='attack':assert any(all_cells[k]['weaponVisibility']=='drawn' and all_cells[k]['weapon'] and .15<=all_cells[k]['phase']<=.85 for k in frame_keys),('No genuinely visible main sword strike',name,act,d)
                clips[act][d]={'frames':frame_keys,'fps':fps_for(name,act,raw,n),'loop':raw['loop'],'flipX':False,'cycleGroundNativePx':raw.get('cycleGroundNativePx'),'cycleGroundWorldPx':raw.get('cycleGroundWorldPx'),'baseGait':raw.get('baseGait'),'nativeToReferenceScale':clip_factor,'clipWorldScale':clip_world_scale,'nativeSourcePlates':raw.get('nativeSourcePlates'),'nativeScaleBasis':raw.get('nativeScaleBasis','Original reference grid; no change'),'sourceMethod':source_method,'sourceMethodDeclared':clip_method_declared,'sourceMethodNote':raw.get('sourceMethodNote','')}
        se=clips['idle']['SE'];assert not se.get('mirrorOf')
        first=all_cells[se['frames'][0]];height=(first['rawBounds'][3]-first['rawBounds'][1])*first['nativeToReferenceScale']
        assert abs(height/ref-1)<=.08,('Reference height must be the approved full SE idle silhouette, not source canvas',name,ref,height)
        for act,ds in clips.items():
            if act in OPTIONAL:
                for d in DIRS:
                    if ds[d].get('mirrorOf'):continue
                    b=clips[act.replace('strike','')][d]
                    assert not b.get('mirrorOf') and ds[d]['baseGait']==act.replace('strike','')
                    assert ds[d]['fps']==b['fps'] and len(ds[d]['frames'])==len(b['frames'])
                    for u,v in zip(ds[d]['frames'],b['frames']):
                        assert all_cells[u]['phase']==all_cells[v]['phase']
        from collections import Counter
        counts=Counter(c['frameSourceMethod'] for c in all_cells.values() if c['actor']==name)
        configs[name]['nativeFrameSourceMethods']=dict(counts)
        source_methods=set(counts)
        if method_declared is not None:source_methods.add(method)
        for ds in clips.values():
            for clip in ds.values():
                if not clip.get('mirrorOf'):source_methods.add(clip['sourceMethod'])
        configs[name]['sourceMethod']=combined_source_method(source_methods)
        collected[name]=clips
    return collected,all_cells,configs
def predicted_dims(c,f):
    l,t,r,b=c['rawBounds'];px,py=c['pivot']
    return max(math.ceil(r*f),math.floor(px*f)+1)-math.floor(min(l*f,px*f)),max(math.ceil(b*f),math.floor(py*f)+1)-math.floor(min(t*f,py*f))
def select_densities(cells,configs,override=None,max_quality=100):
    # Optimize from verified actual native alpha bounds. Render once per
    # actor on a common world-aligned pixel grid, never per-pose resize.
    tries=[]
    for q in range(max_quality,60,-1):
        # A common actor runtime/world scale across differently dense source
        # sheets; the least detailed source supplies a strict no-upsample cap.
        native_cap={n:min(1/c['effectiveMasterScale'] for c in cells.values() if c['actor']==n) for n in ACTORS}
        densities={n:min(native_cap[n],(1.6 if n=='cultivator' else 1.30)*q/100) for n in ACTORS}
        if override is not None:densities={n:min(native_cap[n],override) for n in ACTORS}
        usage={}
        for actor in ACTORS:
            items={}
            for k,c in cells.items():
                if c['actor']!=actor:continue
                w,h=predicted_dims(c,densities[actor]*c['effectiveMasterScale']);items[k]={'w':w,'h':h,'px':0,'py':0}
            pages,_=assign_rects(items,2048);usage[actor]=sum(p['usedX']*p['usedY']*4 for p in pages)
        tries.append({'qualityPercent':q,'estimatedRgbaBytesByActor':usage,'estimatedRgbaBytes':sum(usage.values()),'runtimeTexelsPerLogicalPixel':densities})
        if sum(usage.values())<=79.5*1024**2:
            if min(densities.values())<.98:raise ValueError('No adequate native game tier fits the 80MiB budget')
            return densities,tries
        if override is not None:break
    raise ValueError('Complete source clips exceed fixed sprite memory budget; no silent missing frames')
def lower_body_quality(q,decoded,encoded):
    # Strictly smaller common grid for a failed exact encoded-byte budget.
    ratio=min((80*1024**2)/max(1,decoded),(20*1024**2)/max(1,encoded),1)
    return min(q-1,math.floor(q*math.sqrt(ratio)*.998))
def encode(items,kind,output,prefix):
    limit=2048 if kind=='body' else 1024
    pages,links=assign_rects(items,limit);report=[]
    for p in pages:
        im=Image.new('RGBA',(p['usedX'],p['usedY']));mask=Image.new('1',im.size)
        for k in p['keys']:
            r=links[k];x,y,w,h=[r[n] for n in ('x','y','w','h')]
            assert not mask.crop((x-GAP,y-GAP,x+w+GAP,y+h+GAP)).getbbox(),('Overlapping crops',k)
            mask.paste(1,(x-GAP,y-GAP,x+w+GAP,y+h+GAP))
            cell=Image.frombytes('RGBA',(w,h),items[k]['tmp'].read_bytes())
            assert sha(cell.tobytes())==items[k]['digest'];im.paste(cell,(x,y))
        stream=io.BytesIO();im.save(stream,'WEBP',lossless=True,exact=True,method=5)
        data=stream.getvalue();assert data[12:16]==b'VP8L';decoded=Image.open(io.BytesIO(data)).convert('RGBA')
        assert decoded.tobytes()==im.tobytes()
        name=f'{prefix}-{p["i"]}-{sha(data)[:12]}.webp';url='art/explore/'+name
        (output/name).write_bytes(data)
        for key in p['keys']:links[key]['image']=url
        report.append({'path':url,'w':im.width,'h':im.height,'encoded':len(data),'sha256':sha(data),'rgbaSha256':sha(decoded.tobytes()),'frames':len(p['keys'])})
    return links,report
def support_metrics(keys,src,dir,ms,cycle,flip=False):
    hx,hy=HEAD[dir];pairs=[];fits=[];residual=[]
    def marked(k):
        scale=src[k].get('effectiveMasterScale',ms)
        return {(c['foot'],c['marker']):(((-1 if flip else 1)*c['x']*scale),c['y']*scale) for c in src[k]['contacts'] if c['active']}
    for i,k in enumerate(keys):
        l=keys[(i+1)%len(keys)];ds=(src[l]['phase']-src[k]['phase']) if i<len(keys)-1 else 1-src[k]['phase']
        for marker,a in marked(k).items():
            b=marked(l).get(marker)
            if b is None:continue
            dx,dy=b[0]-a[0],b[1]-a[1]
            fitted=-(dx*hx+dy*hy)/ds
            fits.append(fitted);pairs.append((i,(i+1)%len(keys),marker,dx,dy,ds))
            residual.append(math.hypot(dx+hx*cycle*ds,dy+hy*cycle*ds))
    ordered=sorted(residual)
    return {'activeAdjacentMarkerPairs':len(residual),'signedMeasuredCycleEstimateWorldPx':statistics.median(fits) if fits else None,
            'maxContactResidualWorldPx':max(residual,default=None),'p95ContactResidualWorldPx':ordered[min(len(ordered)-1,int(len(ordered)*.95))] if ordered else None,
            'worstMarkerPair':list(pairs[max(range(len(pairs)),key=lambda i:residual[i])][:3]) if pairs else None}
def choose_cycle(spec,keys,cells,dir,ms,old,flip=False):
    if spec.get('cycleGroundWorldPx') is not None:cycle=float(spec['cycleGroundWorldPx']);method='artist annotated world stride'
    elif spec.get('cycleGroundNativePx') is not None:cycle=float(spec['cycleGroundNativePx'])*ms;method='artist annotated native projected stride'
    else:
        measured=support_metrics(keys,cells,dir,ms,old,flip)
        fitted=measured['signedMeasuredCycleEstimateWorldPx']
        if fitted is not None and measured['activeAdjacentMarkerPairs']>=4 and old*.4<=fitted<=old*2.5:
            cycle=fitted;method='robust median of actual painted persistent planted-marker travel'
        else:cycle=old;method='explicit fallback to previous world stride; insufficient stable source support measurements'
    assert math.isfinite(cycle) and cycle>0 and old*.35<=cycle<=old*3,('Implausible painted stride',dir,cycle,old)
    return cycle,method,support_metrics(keys,cells,dir,ms,cycle,flip)
def build(repo,sources,density=None):
    base=load_manifest(repo);old_paths=paths_in(base)
    plan,cells,configs=collect_sources(sources,base);densities,preflight=select_densities(cells,configs,density)
    cast=load_module(repo/'scripts/explore/generate-sprite-shadows.py','painted_cast_projector')
    out=repo/'public/art/explore';receipt={'schema':'arkzone.painted-source-receipts/1','sourceBasis':'735df4cf998acf84fe7d906e011fc72ee0d6e57e','actors':configs,'decodedBudgetPreflight':preflight,'frames':{},'bodyPages':[],'shadowPages':[],'contactMetrics':{}}
    with tempfile.TemporaryDirectory(prefix='painted-intake-',dir=repo/'node_modules') as tmp:
        stage=Path(tmp);publish=stage/'publish';publish.mkdir();body={};shadow={};body_cells={}
        receipt['bodyDensityAttempts']=[]
        while True:
            body={};receipt['frames']={};receipt['bodyPages']=[]
            for name in ACTORS:
                den=densities[name];configs[name]['runtimeDensity']=den;configs[name]['worldScale']=1/den
                body_items={}
                for key,c in cells.items():
                    if c['actor']!=name:continue
                    f=den*c['effectiveMasterScale'];raw,bb,blob,original_sha,cleanup=raw_png(c['source']);assert sha(blob)==c['sourceSha256'] and original_sha==c['sourceRgbaSha256']
                    tex,pv,crop=read_cell(raw,bb,f,c['pivot'])
                    data=tex.tobytes();fp=stage/(key.replace(':','-')+'.rgba');fp.write_bytes(data)
                    body_items[key]={'w':tex.width,'h':tex.height,'px':pv[0],'py':pv[1],'digest':sha(data),'tmp':fp}
                    receipt['frames'][key]={'nativeFile':c['nativePath'],'sourceSha256':c['sourceSha256'],'sourceRgbaSha256':c['sourceRgbaSha256'],'normalizedSourceRgbaSha256':c['normalizedSourceRgbaSha256'],'weakAlphaCleanup':c['weakAlphaCleanup'],'materialConnectivity':c['materialConnectivity'],'rawSize':c['rawSize'],'rawBounds':c['rawBounds'],'nativeTransparentGroundPaddingBottom':c['nativeTransparentGroundPaddingBottom'],'nativeGroundRoot':c['pivot'],'sourceMethod':c['sourceMethod'],'frameSourceMethod':c['frameSourceMethod'],'frameSourceMethodDeclared':c['frameSourceMethodDeclared'],'frameProvenance':c['frameProvenance'],'nativeToReferenceScale':c['nativeToReferenceScale'],'nativeClipToReferenceScale':c['nativeClipToReferenceScale'],'nativeSourcePlate':c['nativeSourcePlate'],'nativePlateScaleToClip':c['nativePlateScaleToClip'],'sourceWorldScale':c['effectiveMasterScale'],'sourceToRuntimeFactor':f,'nativeContacts':c['contacts'],'nativeWeapon':c['weapon'],'weaponVisibility':c['weaponVisibility'],'sourceWeaponVisibility':c['sourceWeaponVisibility'],'nativeWeaponOcclusion':c['weaponOcclusion'],'runtimeCrop':crop,'bodyRgbaSha256':sha(data),'phase':c['phase'],'casts':{}}
                pos,pg=encode(body_items,'body',publish,f'explore-{name}-v4paint')
                body.update(pos);receipt['bodyPages'].extend(pg);print('Verified painted native color cells',name,len(pos),flush=True)
            rb=sum(pg['w']*pg['h']*4 for pg in receipt['bodyPages']);eb=sum(pg['encoded'] for pg in receipt['bodyPages'])
            q=preflight[-1]['qualityPercent']
            receipt['bodyDensityAttempts'].append({'qualityPercent':q,'density':dict(densities),'decodedBytes':rb,'encodedBytes':eb})
            if rb<=80*1024**2 and eb<=20*1024**2:break
            assert density is None,('Explicit native density exceeded unchanged exact body budget',rb,eb)
            nq=lower_body_quality(q,rb,eb)
            assert nq>=61,('No adequate native grid within fixed body budget',rb,eb)
            print('Exact body budget exceeded; retiering directly from original native masters',q,'->',nq,rb,eb,flush=True)
            for page in receipt['bodyPages']:
                f=safe(publish,Path(page['path']).name)
                assert f.suffix=='.webp' and sha(f.read_bytes())==page['sha256']
                f.unlink()
            densities,more=select_densities(cells,configs,density,max_quality=nq);preflight.extend(more)
        actors={};side={'schema':'arkzone.shadow-contact-inputs/1','coordinates':'native runtime source-cell offsets, unmirrored, relative to ground pivot; genuine painted contacts, not calibrated 3D joints','poses':{}}
        for name in ACTORS:
            den=densities[name];worldscale=1/den
            a={'scale':worldscale,'displayHeight':LABEL[name],'sourceMethod':configs[name]['sourceMethod'],'paintedVersion':4,'directionPolicy':'Native original painted whole-body 2D poses; direct drawing or disclosed painted articulation; explicit mirrored aliases only','shadowVersion':4,'animations':{}}
            if name=='cultivator':a['paintedMotionVersion']=1;a['movingStrikeVersion']=1 if any(x in plan[name] for x in OPTIONAL) else 0
            actors[name]=a
            for act,ds in plan[name].items():
                a['animations'][act]={'directions':{}}
                for d in DIRS:
                    spec=ds[d];canon=spec.get('mirrorOf',d);flip=bool(spec.get('mirrorOf'))
                    sourceclip=ds[canon] if flip else spec;keys=sourceclip['frames'];ms=sourceclip['clipWorldScale']
                    clip={'projectionView':canon,'flipX':flip,'nativeFrames':len(keys),'fps':sourceclip['fps'],'loop':sourceclip['loop'],'frames':[],'sourceType':sourceclip['sourceMethod'],'sourceMethodDeclared':sourceclip['sourceMethodDeclared'],'sourceMethodNote':sourceclip['sourceMethodNote'],'nativeToReferenceScale':sourceclip['nativeToReferenceScale'],'nativeScaleBasis':sourceclip['nativeScaleBasis'],'nativeSourcePlates':sourceclip['nativeSourcePlates']}
                    if flip:clip['mirrorOf']=canon
                    if act in OPTIONAL:clip['baseGait']=act.replace('strike','')
                    if act not in ('idle','attack'):
                        base_action=act.replace('strike','');old=float(base['actors'][name]['animations'][base_action]['directions'][d]['cycleGroundPixels'])
                        cycle,method,metrics=choose_cycle(sourceclip,keys,cells,d,ms,old,flip)
                        if act in OPTIONAL:
                            baseline=a['animations'][base_action]['directions'][d]
                            cycle=baseline['cycleGroundPixels'];method='phase-matched to authored base gait';metrics=support_metrics(keys,cells,d,ms,cycle,flip)
                        clip.update(cycleGroundPixels=cycle,strideSource=method)
                        receipt['contactMetrics'][f'{name}:{act}:{d}']=metrics
                    for i,k in enumerate(keys):
                        c=cells[k];sample_ms=c['effectiveMasterScale'];f=den*sample_ms;r=body[k];item={**r,'phase':c['phase']}
                        if c['nativeSourcePlate'] is not None:item['nativeSourcePlate']=c['nativeSourcePlate']
                        if name=='cultivator':
                            item['weaponVisibility']=c['weaponVisibility']
                            item['weapon']={q:[value*f for value in xy] for q,xy in c['weapon'].items()} if c['weapon'] else None
                            if c['weaponOcclusion'] and c['weaponOcclusion'].get('visibleGrip') is not None:
                                item['visibleGrip']=[(v-c['pivot'][i])*f for i,v in enumerate(c['weaponOcclusion']['visibleGrip'])]
                        # Ground contact record uses the same source-grid pivot as
                        # the body atlas. Actual cast uses the uncompressed source
                        # alpha silhouette, with the same fixed world light.
                        ck=f'{name}:{act}:{d}:{i}';raw,bb,blob,original_sha,cleanup=raw_png(c['source']);assert sha(blob)==c['sourceSha256'] and original_sha==c['sourceRgbaSha256']
                        l,t,r0,b=bb;p0,p1=c['pivot'];l=min(l,math.floor(p0));t=min(t,math.floor(p1));r0=max(r0,math.floor(p0)+1);b=max(b,math.floor(p1)+1)
                        alpha=raw.getchannel('A').crop((l,t,r0,b));px,py=p0-l,p1-t
                        planted=[((-1 if flip else 1)*p['x'],p['y']) for p in c['contacts'] if p['active']]
                        if flip:alpha=alpha.transpose(Image.Transpose.FLIP_LEFT_RIGHT);px=alpha.width-px
                        tile,metadata,metrics=cast.render_shadow(alpha,px,py,sample_ms,planted,name)
                        arr=np.asarray(tile).copy();arr[arr[:,:,3]==0,:3]=0;data=arr.tobytes()
                        fp=stage/('shadow-'+ck.replace(':','-')+'.rgba');fp.write_bytes(data)
                        shadow[ck]={'w':tile.width,'h':tile.height,'px':metadata['pivotX'],'py':metadata['pivotY'],'digest':sha(data),'tmp':fp}
                        receipt['frames'][k]['casts'][d]={'rgbaSha256':sha(data),'w':tile.width,'h':tile.height,'pivotX':metadata['pivotX'],'pivotY':metadata['pivotY'],'metrics':metrics}
                        controls=[{**p,'x':p['x']*f,'y':p['y']*f} for p in c['contacts']]
                        side['poses'][ck]={'source':[item['image'],item['x'],item['y'],item['w'],item['h'],item['pivotX'],item['pivotY'],flip,worldscale],
                                           'controls':{'contacts':controls},'caster':'actual painted source silhouette and active ground marks'}
                        item['_shadowKey']=ck;clip['frames'].append(item)
                    clip['image']=clip['frames'][0]['image'];a['animations'][act]['directions'][d]=clip
                print('Verified painted directional cast cells',name,act,flush=True)
        sl,pg=encode(shadow,'shadow',publish,'explore-shadow-v3-painted');receipt['shadowPages']=pg
        for a in actors.values():
            for an in a['animations'].values():
                for c in an['directions'].values():
                    for f in c['frames']:f['shadow']={**sl[f.pop('_shadowKey')],'scale':1/cast.DENSITY}
        memory={}
        for kind,pages in [('body',receipt['bodyPages']),('shadow',receipt['shadowPages'])]:
            rb=sum(p['w']*p['h']*4 for p in pages);eb=sum(p['encoded'] for p in pages)
            assert rb<=(80 if kind=='body' else 20)*1024**2 and eb<=(20 if kind=='body' else 3)*1024**2,(kind,'Original fixed texture budget',rb,eb)
            memory[kind]={'bytesDecoded':rb,'bytesEncoded':eb,'pages':len(pages)}
        receipt['memory']=memory;receipt['actualBodyCells']=len(body);receipt['actualDirectionalShadowCells']=len(shadow)
        manifest={**base,'actors':actors}
        manifest['provenance']={**base.get('provenance',{}),'art':'Original painted 2D complete body poses. Direct illustration and/or disclosed articulated original painted material; no 3D. Explicit mirrored variants only where declared.','actorSourceMethods':{n:configs[n]['sourceMethod'] for n in ACTORS},
                                'paintedVersion':4,'runtimeTier':'common actor world scale, uniform premultiplied linear-light footprint and exact lossless VP8L',
                                'shadows':{'version':4,'projection':'Actual native painted silhouette projected under fixed upper-left light with painted ground contacts; directional independent cast, offline', 'density':cast.DENSITY,'frames':len(shadow),'pages':len(pg)}}
        for page in receipt['bodyPages']+receipt['shadowPages']:
            f=publish/Path(page['path']).name;assert sha(f.read_bytes())==page['sha256']
        # The previous candidate remains byte-identical until every body,
        # shadow, receipt and budget has been checked. Retire only the exact
        # previous runtime references, never unrelated art or private sources.
        newpaths=paths_in(manifest)
        for pg in receipt['bodyPages']+receipt['shadowPages']:
            f=publish/Path(pg['path']).name;f.replace(out/f.name)
        write_json(repo/'documentation/explore-painted-source-receipts.json',receipt);write_json(repo/'documentation/explore-shadow-contact-inputs.json',side)
        (repo/'src/explore/sprites.mjs').write_text('// Generated original painted 2D ArkZone locomotion and ground-cast assets.\nexport const EXPLORE_SPRITES = Object.freeze('+json.dumps(manifest,separators=(',',':'),ensure_ascii=False)+');\n',encoding='utf8',newline='\n')
        for old in old_paths-newpaths:
            p=safe(repo/'public',old);assert p.suffix=='.webp' and p.parent==out.resolve()
            if p.exists():p.unlink()
        print(json.dumps({'status':'PASS','bodyCells':len(body),'directionalShadowCells':len(shadow),'actorDensity':preflight[-1]['runtimeTexelsPerLogicalPixel'],'memory':memory},indent=2))
if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--repo',type=Path,default=ROOT);ap.add_argument('--sources',type=Path,required=True);ap.add_argument('--density',type=float,help='Optional explicit common max runtime texels per logical px; never upscale native sources')
    ns=ap.parse_args();build(ns.repo.resolve(),ns.sources.resolve(),ns.density)
