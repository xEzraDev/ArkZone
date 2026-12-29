#!/usr/bin/env python3
"""Bake diffuse, fixed-light ground-cast silhouettes from real sprite alpha.

The original atlas is the source, not a painted oval or duplicated body.
Each actual facing and pose is projected to a compact world-resolution
shadow tile. Feet/paws use the rig's active ground-contact control points;
an airborne pose gets no planted-foot ambient occlusion. All blur is
offline, and runtime clips to the exact registered ground mask.
"""
import argparse,hashlib,json,math,pathlib
from collections import defaultdict
from PIL import Image,ImageChops,ImageDraw,ImageFilter
import numpy as np
DENSITY=.55
SHEAR=.58
FLATTEN=.31
TINT=(16,27,23)
PAGE=1024
PAD=2
CAST_MARGIN=14
SUPERSAMPLE=4
SHADOW_VERSION=3
SCRIPT_ROOT=pathlib.Path(__file__).resolve().parents[2]
def sha(b):return hashlib.sha256(b).hexdigest()
def load_manifest(repo):
    file=repo/'src/explore/sprites.mjs'
    return json.loads(file.read_text().split('Object.freeze(',1)[1].rsplit(');',1)[0])
def render_shadow(source,pivotX,pivotY,scale,contacts,species):
    # Keep feet/near-ground raster depth at the origin. Above-pivot body
    # height maps toward a fixed down-right projected light ray. Source
    # horizontal silhouette and pose width are preserved.
    w,h=source.size
    min_x=min(-pivotX*scale,min([x*scale-8 for x,y in contacts],default=0))
    max_x=max((w-pivotX)*scale+pivotY*scale*SHEAR,max([x*scale+8 for x,y in contacts],default=0))
    min_y=min(0,min([y*scale-6 for x,y in contacts],default=0))
    max_y=max(pivotY*scale*FLATTEN,(h-pivotY)*scale,max([y*scale+6 for x,y in contacts],default=0))
    left=math.floor((min_x-CAST_MARGIN)*DENSITY);top=math.floor((min_y-CAST_MARGIN)*DENSITY)
    right=math.ceil((max_x+CAST_MARGIN)*DENSITY);bottom=math.ceil((max_y+CAST_MARGIN)*DENSITY)
    W,H=right-left,bottom-top;norm=DENSITY*scale*SUPERSAMPLE
    # Tight direct-illustrated airborne crops can have the real ground
    # anchor below their last alpha row. The entire cel then belongs to
    # the projected upper body; keep the actual air gap in its offset.
    up_end=min(h,max(0,int(math.ceil(pivotY))));down_start=min(h,max(0,int(math.floor(pivotY))))
    upper=Image.new('L',source.size)
    if up_end:upper.paste(source.crop((0,0,w,up_end)),(0,0))
    lower=Image.new('L',source.size)
    if down_start<h:lower.paste(source.crop((0,down_start,w,h)),(0,down_start))
    # Supersampled inverse projection followed by exact box-area reduction.
    # A thin jian blade can otherwise fall *between* raster samples when
    # flattened by .31, visibly clipping the sword tip out of its cast.
    high=(W*SUPERSAMPLE,H*SUPERSAMPLE);L=left*SUPERSAMPLE;T=top*SUPERSAMPLE
    cast_top=upper.transform(high,Image.Transform.AFFINE,
        (1/norm,-SHEAR/(norm*FLATTEN),pivotX+(L-SHEAR*T/FLATTEN)/norm,
         0,-1/(norm*FLATTEN),pivotY-T/(norm*FLATTEN)),Image.Resampling.BILINEAR,fillcolor=0)
    cast_bottom=lower.transform(high,Image.Transform.AFFINE,
        (1/norm,0,pivotX+L/norm,0,1/norm,pivotY+T/norm),Image.Resampling.BILINEAR,fillcolor=0)
    projected=ImageChops.lighter(cast_top,cast_bottom).resize((W,H),Image.Resampling.BOX)
    # Forward absolute-area coverage preserves the support of every actual
    # source texel even if a very thin diagonal edge is between the high-res
    # samples. Accumulate the transformed pixel area, not full dark copies.
    src=np.asarray(source,dtype=np.uint8);sy,sx=np.nonzero(src)
    xworld=(sx+.5-pivotX)*scale;yworld=(sy+.5-pivotY)*scale
    height=np.maximum(0,-yworld)
    gx=xworld+SHEAR*height;gy=np.where(yworld<0,FLATTEN*height,yworld)
    ix=np.floor(gx*DENSITY-left).astype(np.int32);iy=np.floor(gy*DENSITY-top).astype(np.int32)
    assert np.all((ix>=0)&(ix<W)&(iy>=0)&(iy<H)),('source projection outside reserved bounds',source.size)
    areas=(scale*DENSITY)**2*np.where(yworld<0,FLATTEN,1.)
    coverage=np.zeros((H,W),dtype=np.float32)
    np.add.at(coverage,(iy,ix),src[sy,sx]*areas)
    coverage=np.clip(coverage,0,255)
    projected=Image.fromarray(np.maximum(np.asarray(projected,dtype=np.float32),coverage).round().astype(np.uint8),'L')
    tight=np.asarray(projected.filter(ImageFilter.GaussianBlur(1.35*DENSITY)),dtype=np.float32)/255
    diffuse=np.asarray(projected.filter(ImageFilter.GaussianBlur(3.25*DENSITY)),dtype=np.float32)/255
    yy,xx=np.ogrid[:H,:W];world_x=(xx+left+.5)/DENSITY;world_y=(yy+top+.5)/DENSITY
    far=np.clip(np.maximum(world_y,0)/max(1,pivotY*scale*FLATTEN),0,1)
    alpha=np.clip(tight*(.29-.075*far)+diffuse*.105,0,1)
    # Keep a faint physically area-weighted core for fine opaque details.
    # A one-native-pixel blade remains a soft line, not a detached black copy.
    alpha=np.maximum(alpha,coverage/255*.115)
    # Strong but small contact shadow at every genuinely planted control
    # point. Use max, not repeated stacked ovals at a heel/toe pair.
    ao=np.zeros((H,W),dtype=np.float32)
    ellipse=(3.8,2.4) if species=='cultivator' else (4.1,2.75)
    for x,y in contacts:
        strength=.36*np.exp(-.5*((world_x-x*scale)/ellipse[0])**2-.5*((world_y-y*scale)/ellipse[1])**2)
        ao=np.maximum(ao,strength)
    alpha=alpha+(1-alpha)*ao
    a=Image.fromarray(np.clip(np.rint(alpha*255),0,255).astype('uint8'),'L')
    bounds=a.getbbox()
    assert bounds,'empty actual posed shadow'
    # Explicitly keep its ground pivot inside the crop. Transparent gutter
    # on every frame prevents texture filtering sampling neighbours.
    px,py=-left,-top
    opaque=src[sy,sx]>=32
    assert np.any(opaque)
    # Preserve the complete projected source extent, including fine sword
    # points even when a very faint end texel rounds down after diffusion.
    x0=max(0,min(bounds[0]-PAD,px-PAD,int(ix[opaque].min())-PAD))
    y0=max(0,min(bounds[1]-PAD,py-PAD,int(iy[opaque].min())-PAD))
    x1=min(W,max(bounds[2]+PAD,px+PAD+1,int(ix[opaque].max())+PAD+1))
    y1=min(H,max(bounds[3]+PAD,py+PAD+1,int(iy[opaque].max())+PAD+1))
    a=a.crop((x0,y0,x1,y1));px-=x0;py-=y0
    bb=a.getbbox();assert bb and bb[0]>=1 and bb[1]>=1 and bb[2]<=a.width-1 and bb[3]<=a.height-1,(a.size,bb)
    rgb=Image.new('RGBA',a.size,(*TINT,0));rgb.putalpha(a)
    arr=np.asarray(a,dtype=np.float32);mass=float(arr.sum());ys,xs=np.indices(arr.shape)
    metadata={'w':a.width,'h':a.height,'pivotX':px,'pivotY':py,'scale':1/DENSITY}
    metrics={'activeContacts':len(contacts),'maxAlpha':int(arr.max()),'alphaMass':mass,'centroidWorld':[float((xs*arr).sum()/mass-px)/DENSITY,float((ys*arr).sum()/mass-py)/DENSITY]}
    return rgb,metadata,metrics
def active_contacts(actor,clip,frame,index,action,player_doc,preview=False,source=None):
    if 'contacts' in frame:
        return [(float(c['x']),float(c['y'])) for c in frame['contacts'] if c.get('active',True)]
    if actor=='cultivator' and player_doc:
        record=player_doc.get('clips',{}).get(action,{}).get('views',{}).get(clip.get('projectionView',''))
        if record and index<len(record):
            return [tuple(record[index][side][marker]) for side in ('L','R') for marker in record[index][side]['active']]
    if preview:
        # Old v1 lacks actual contacts for several clips; this only enables
        # local engineering smoke on the previous art, never the final v2.
        a=np.asarray(source);ys,xs=np.where(a>180)
        if not len(xs):return []
        low=ys>=ys.max()-5
        return [(float(np.median(xs[low]))-frame['pivotX'],float(np.median(ys[low]))-frame['pivotY'])]
    raise AssertionError(('Missing real planted-contact data',actor,action,clip.get('projectionView'),index))
def pack(cells):
    # Deterministic height-ordered shelf packing. Physical shadow pixels are
    # much smaller than actor sprites; pages never exceed 1024².
    pages=[];placements={}
    for key,(image,meta,metrics) in sorted(cells.items(),key=lambda p:(-p[1][0].height,-p[1][0].width,p[0])):
        w,h=image.size;assert w+2*PAD<=PAGE and h+2*PAD<=PAGE
        chosen=None
        for page in pages:
            for shelf in page['shelves']:
                if h+PAD<=shelf['h'] and shelf['x']+w+PAD<=PAGE:
                    chosen=(page,shelf);break
            if chosen:break
            y=page['nextY']
            if y+h+PAD<=PAGE:
                shelf={'x':PAD,'y':y,'h':h+PAD};page['shelves'].append(shelf);page['nextY']+=h+PAD
                chosen=(page,shelf);break
        if not chosen:
            page={'index':len(pages),'shelves':[],'nextY':PAD+h+PAD,'usedX':0,'usedY':0,'image':Image.new('RGBA',(PAGE,PAGE),(0,0,0,0))}
            shelf={'x':PAD,'y':PAD,'h':h+PAD};page['shelves'].append(shelf);pages.append(page);chosen=(page,shelf)
        page,shelf=chosen;x,y=shelf['x'],shelf['y'];shelf['x']+=w+PAD
        page['image'].paste(image,(x,y));page['usedX']=max(page['usedX'],x+w+PAD);page['usedY']=max(page['usedY'],y+h+PAD)
        placements[key]={'image':f'art/explore/explore-shadow-v3-{page["index"]}.webp','x':x,'y':y,**meta}
    return pages,placements
def main():
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--repo',type=pathlib.Path,default=SCRIPT_ROOT);ap.add_argument('--player-contacts',type=pathlib.Path);ap.add_argument('--allow-baseline-preview',action='store_true');ap.add_argument('--verify',action='store_true');args=ap.parse_args()
    repo=args.repo.resolve();m=load_manifest(repo);preview=args.allow_baseline_preview
    if m.get('provenance',{}).get('paintedVersion')==4:
        # New directional casts are projected from the full painted source
        # PNGs, not the lower-density published body tier. Do not overwrite
        # those source-derived exact tiles with a legacy runtime approximation.
        if args.verify:
            import subprocess,sys
            subprocess.run([sys.executable,str(repo/'scripts/explore/verify-painted-actors.py'),'--repo',str(repo)],check=True)
            return
        raise SystemExit('Rebuild painted shadows through import-painted-actors.py with the actual private full-resolution painted sources.')
    assert m['version']>=3 or preview,'final generation requires actual directly illustrated v3 sprites'
    contact_path=args.player_contacts or repo/'documentation/explore-player-stance-contacts.json'
    player_doc=json.loads(contact_path.read_text()) if contact_path.is_file() else None
    # Rich control points are vital for auditing/rebaking but not needed in
    # the runtime JavaScript. Keep exact source-labelled records in a
    # documentation sidecar; shipped frame objects only retain packed art
    # and the precomputed shadow tile.
    contact_sidecar=repo/'documentation/explore-shadow-contact-inputs.json'
    prior=json.loads(contact_sidecar.read_text()).get('poses',{}) if contact_sidecar.is_file() else {}
    control_records={}
    cache={};cells={};links=[];actual_references=0;active_total=0
    groups=defaultdict(set)
    for name,actor in m['actors'].items():
        for action,anim in actor['animations'].items():
            for direction,clip in anim['directions'].items():
                for index,f in enumerate(clip['frames']):
                    path=(f.get('image') or clip.get('image'));x,y,w,h=[f[n] for n in ('x','y','w','h')]
                    if path not in cache:cache[path]=Image.open(repo/'public'/path).convert('RGBA').getchannel('A')
                    source=cache[path].crop((x,y,x+w,y+h));flip=f.get('flipX',clip.get('flipX',False));px=f['pivotX'];py=f['pivotY']
                    contact_key=f'{name}:{action}:{direction}:{index}'
                    source_identity=[path,x,y,w,h,px,py,flip,actor['scale']]
                    control_data={k:f[k] for k in ('contacts','groundFeet','groundPaws') if k in f}
                    if not control_data and contact_key in prior:
                        record=prior[contact_key];assert record['source']==source_identity,('stale shadow contact record',contact_key)
                        control_data=record['controls'];f.update(control_data)
                    contacts=active_contacts(name,clip,f,index,action,player_doc,preview,source)
                    if not preview:
                        assert 'contacts' in control_data,('Final sprite frame must provide explicit actual active contacts',contact_key)
                    control_records[contact_key]={'source':source_identity,'controls':control_data}
                    for k in ('contacts','groundFeet','groundPaws'):f.pop(k,None)
                    if flip:
                        source=source.transpose(Image.Transpose.FLIP_LEFT_RIGHT);px=w-px;contacts=[(-a,b) for a,b in contacts]
                    # Dot order is part of the actual source pose; all mirror
                    # headings get their own fixed-light projection.
                    key=sha(json.dumps([name,path,x,y,w,h,px,py,flip,actor['scale'],contacts],separators=(',',':')).encode())
                    if key not in cells:cells[key]=render_shadow(source,px,py,actor['scale'],contacts,name)
                    links.append((f,key));actual_references+=1;active_total+=len(contacts);groups[(name,action,direction)].add(key)
        actor['shadowVersion']=SHADOW_VERSION
    pages,placements=pack(cells)
    for f,key in links:f['shadow']=placements[key]
    atlas_report=[];import io
    expected_files=set();content_paths={}
    for page in pages:
        path=f'art/explore/explore-shadow-v3-{page["index"]}.webp';image=page['image'].crop((0,0,page['usedX'],page['usedY']))
        output=io.BytesIO();image.save(output,format='WEBP',lossless=True,method=5,exact=True);payload=output.getvalue()
        decoded=Image.open(io.BytesIO(payload)).convert('RGBA')
        assert ImageChops.difference(decoded.getchannel('A'),image.getchannel('A')).getbbox() is None,('shadow alpha lost during encoding',path)
        occupied=Image.new('L',image.size);draw=ImageDraw.Draw(occupied)
        for key,rect in placements.items():
            if rect['image']!=path:continue
            x,y,w,h=[rect[n] for n in ('x','y','w','h')]
            assert occupied.crop((x,y,x+w,y+h)).getbbox() is None,('overlapping shadow tile',path,key)
            draw.rectangle((x,y,x+w-1,y+h-1),fill=255)
            crop=decoded.crop((x,y,x+w,y+h)).getchannel('A')
            assert ImageChops.difference(crop,cells[key][0].getchannel('A')).getbbox() is None,('wrong packed shadow pose',key)
        assert ImageChops.subtract(decoded.getchannel('A'),occupied).getbbox() is None,('shadow alpha outside crops',path)
        # Content-address the finished atlas rather than a packing slot. A cached
        # previous release must never be combined with the new tile geometry.
        content_path=path[:-5]+'-'+sha(payload)[:10]+'.webp'
        content_paths[path]=content_path
        path=content_path
        assert b'VP8L' in payload[:32] and decoded.tobytes()==image.tobytes(),('RGBA loss',path)
        file=repo/'public'/path;expected_files.add(file)
        if args.verify:assert file.read_bytes()==payload,path
        else:file.write_bytes(payload)
        atlas_report.append({'path':path,'width':image.width,'height':image.height,'bytes':len(payload),'sha256':sha(payload)})
    for rect in placements.values():rect['image']=content_paths[rect['image']]
    present=set((repo/'public/art/explore').glob('explore-shadow-v3-*.webp'))
    if args.verify:assert present==expected_files
    else:
        for p in present-expected_files:p.unlink()
    rgba=sum(x['width']*x['height']*4 for x in atlas_report);encoded=sum(x['bytes'] for x in atlas_report)
    assert rgba<=20*1024**2 and encoded<=3*1024**2,(rgba,encoded,'shadow budget')
    m.setdefault('provenance',{})['shadows']={'version':SHADOW_VERSION,'projection':'fixed upper-left light to down-right flattened actual alpha silhouette; true planted foot and paw proximal ambient occlusion; exact registered ground clip in runtime','density':DENSITY,'shear':SHEAR,'flatten':FLATTEN,'supersample':SUPERSAMPLE,'areaCoverage':'supersampled inverse warp plus forward source-pixel area support','color':TINT,'frames':len(cells),'pages':len(pages)}
    source=repo/'src/explore/sprites.mjs'
    generated='// Generated original ArkZone locomotion assets and pose-matched ground shadows.\nexport const EXPLORE_SPRITES = Object.freeze('+json.dumps(m,separators=(',',':'),ensure_ascii=False)+');\n'
    # Diagnostic source-to-packed mapping hash covers all quantized tiles;
    # the standalone offline generator is reproducible from the public
    # actor rasters and source contact metadata alone.
    receipt=sha(json.dumps(sorted((k,placements[k],cells[k][2]) for k in placements),sort_keys=True,separators=(',',':')).encode())
    strong=[c[2]['maxAlpha'] for c in cells.values()]
    signatures={k:sha(c[0].getchannel('A').tobytes()+str((c[1]['w'],c[1]['h'],c[1]['pivotX'],c[1]['pivotY'])).encode()) for k,c in cells.items()}
    variation={':'.join(k):len({signatures[x] for x in keys}) for k,keys in groups.items()}
    for label,count in variation.items():
        minimum=2 if ':idle:' in label else 4
        assert count>=minimum,('frozen silhouette cast',label,count)
    report={'status':'PASS','sourcePoseReferences':actual_references,'uniqueProjectedPoseShadows':len(cells),'sourcePoseToShadowReceiptSha256':receipt,
        'pages':atlas_report,'encodedBytes':encoded,'decodedRgbaBytes':rgba,'activeGroundContactMarkers':active_total,
        'maxAlphaRange':[min(strong),max(strong)],'minDistinctActualPoseShadowsPerClip':min(variation.values()),'actualShadowVariationByClip':variation,'projection':m['provenance']['shadows'],'baselinePreviewOnly':preview}
    assert all(len(v)>=3 for v in groups.values())
    docs=repo/'documentation/explore-shadow-qa.json'
    contact_text=json.dumps({'schema':'arkzone.shadow-contact-inputs/1','coordinates':'native source raster offsets, unmirrored, relative to source frame pivot; ground controls retained exactly for verification','poses':control_records},sort_keys=True,separators=(',',':'))+'\n'
    report['contactInputsSha256']=sha(contact_text.encode())
    report_text=json.dumps(report,indent=2,sort_keys=True)+'\n'
    if args.verify:
        assert source.read_text()==generated,'non-reproducible shadow frame metadata'
        assert docs.read_text()==report_text,'shadow QA receipt mismatch'
        assert contact_sidecar.read_text()==contact_text,'shadow contact sidecar mismatch'
    else:
        source.write_text(generated);docs.write_text(report_text);contact_sidecar.write_text(contact_text)
    print(json.dumps(report,indent=2))
if __name__=='__main__':main()
