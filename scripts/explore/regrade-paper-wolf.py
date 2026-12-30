#!/usr/bin/env python3
"""Lossless source-derived A1 Silver Wash on wolf's existing exact paper tiers.

Original native art, pose roots, crop/alpha/shadows and all other actors stay
byte-identical. This is an explicit post-area-filter RGB-only presentation
variant, not native repaint, new resolution or runtime shader/filter.
"""
from pathlib import Path
import argparse,copy,hashlib,io,json,tempfile
from PIL import Image
import numpy as np
ROOT=Path(__file__).resolve().parents[2]
GRADE={'schema':'arkzone.paper-grade/1','id':'A1-Silver-Wash','actor':'wolf','operation':'unpremultiplied sRGB RGB-only after exact area-filtered native sampling','luma':[.2126,.7152,.0722],'inputKnots':[0,.16,.30,.45,.60,.75,.85,.93,1],'outputKnots':[0,.158,.285,.415,.545,.685,.805,.921,1],'coolTint':[-.014,.001,.015],'saturationSmoothstep':[.12,.40],'lowLumaSmoothstep':[.20,.45],'highLumaSmoothstep':[.78,.95],'rounding':'clip then round-half-up to uint8','alphaUnchanged':True,'nativeMastersUnchanged':True,'shadowUnchanged':True,'sourceMethod':'Original approved A paper native texture, same exact pose and size; targeted wolf-only tonal contrast against the actual pale stone arena.'}
def sha(b):return hashlib.sha256(b).hexdigest()
def smooth(a,b,x):
 t=np.clip((x-a)/(b-a),0,1);return t*t*(3-2*t)
def apply_grade(rgba,grade=GRADE):
 assert grade==GRADE
 a=np.asarray(rgba,dtype=np.uint8).copy();mask=a[:,:,3]>0;rgb=a[mask,:3].astype(np.float64)/255.;y=rgb@np.asarray(grade['luma']);mapped=np.interp(y,grade['inputKnots'],grade['outputKnots']);sat=np.max(rgb,axis=1)-np.min(rgb,axis=1)
 cool=(1-smooth(.12,.40,sat))*smooth(.20,.45,y)*(1-smooth(.78,.95,y));out=rgb+(mapped-y)[:,None]+cool[:,None]*np.asarray(grade['coolTint']);a[mask,:3]=np.floor(np.clip(out,0,1)*255+.5).astype(np.uint8)
 return Image.fromarray(a,'RGBA')
def manifest(r):return json.loads((r/'src/explore/sprites.mjs').read_text('utf8').split('Object.freeze(',1)[1].rsplit(');',1)[0])
def write_json(p,o):p.write_text(json.dumps(o,separators=(',',':'),ensure_ascii=False)+'\n',encoding='utf8',newline='\n')
def safe(root,name):
 p=(root/name).resolve();p.relative_to(root.resolve());return p
def main():
 ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--repo',type=Path,default=ROOT);ns=ap.parse_args();r=ns.repo.resolve();pub=r/'public';m=manifest(r);rec=json.loads((r/'documentation/explore-painted-source-receipts.json').read_text('utf8'));side=json.loads((r/'documentation/explore-shadow-contact-inputs.json').read_text('utf8'))
 assert m['provenance']['paperRigVersion']==1 and not m['provenance'].get('presentationGrades');assert rec['actualBodyCells']==2940 and rec['actualDirectionalShadowCells']==3936
 a=m['actors']['wolf'];jobs={};unique=set()
 for act,an in a['animations'].items():
  for d,clip in an['directions'].items():
   if clip.get('mirrorOf'):continue
   for i,f in enumerate(clip['frames']):
    key=f'wolf:{act}:{d}:{i}';assert key in rec['frames'];unique.add(key)
    jobs.setdefault(f['image'],[]).append((key,'body',f));jobs.setdefault(f['retina']['image'],[]).append((key,'retina',f['retina']))
 # The small mixed-actor genuine idle fail-safe changes wolf regions ONLY.
 for d,f in a['paperFallback'].items():
  clip=a['animations']['idle']['directions'][d]
  if clip.get('mirrorOf'):continue
  jobs.setdefault(f['image'],[]).append((f'wolf:idle:{d}:0','fallback',f))
 assert len(unique)==480
 page_lists=[rec['bodyPages'],rec['paperRetinaPages'],rec['paperFallbackPages']];page_by_path={e['path']:e for ls in page_lists for e in ls};remap={};proof=[]
 with tempfile.TemporaryDirectory(prefix='exact-wolf-grade-',dir=r/'node_modules') as t:
  tmp=Path(t)
  # Compute all exact candidate pages before replacing anything.
  for old,items in jobs.items():
   meta=page_by_path[old];src=safe(pub,old);data=src.read_bytes();assert sha(data)==meta['sha256'] and data[12:16]==b'VP8L'
   im=Image.open(io.BytesIO(data)).convert('RGBA');assert im.size==(meta['w'],meta['h']) and sha(im.tobytes())==meta['rgbaSha256'];before=np.asarray(im);out=im.copy();cover=np.zeros((im.height,im.width),bool)
   for key,kind,f in items:
    x,y,w,h=[f[k] for k in ('x','y','w','h')];assert not cover[y:y+h,x:x+w].any();cover[y:y+h,x:x+w]=True
    oldcell=im.crop((x,y,x+w,y+h));hashkey='retinaRgbaSha256' if kind=='retina' else 'bodyRgbaSha256';expected=rec['frames'][key].get('originalUngradedRgbaSha256',{}).get('body') if kind=='fallback' else rec['frames'][key][hashkey];assert sha(oldcell.tobytes())==expected,key
    graded=apply_grade(oldcell);assert np.array_equal(np.asarray(oldcell)[:,:,3],np.asarray(graded)[:,:,3]);out.paste(graded,(x,y))
    if kind!='fallback':rec['frames'][key].setdefault('originalUngradedRgbaSha256',{})[kind]=sha(oldcell.tobytes());rec['frames'][key][hashkey]=sha(graded.tobytes())
   after=np.asarray(out);assert np.array_equal(before[:,:,3],after[:,:,3]) and np.array_equal(before[~cover],after[~cover]) and not after[after[:,:,3]==0,:3].any()
   stream=io.BytesIO();out.save(stream,'WEBP',lossless=True,exact=True,method=5);blob=stream.getvalue();assert blob[12:16]==b'VP8L' and Image.open(io.BytesIO(blob)).convert('RGBA').tobytes()==out.tobytes()
   digest=sha(blob);name=Path(old).stem.rsplit('-',1)[0]+'-'+digest[:12]+'.webp';new='art/explore/'+name;assert new!=old and new not in page_by_path
   (tmp/name).write_bytes(blob);remap[old]=new
   proof.append({'sourcePage':old,'sourceEncodedSha256':meta['sha256'],'sourceRgbaSha256':meta['rgbaSha256'],'gradedPage':new,'gradedEncodedSha256':digest,'gradedRgbaSha256':sha(out.tobytes()),'dimensions':[im.width,im.height],'changedRgbTexels':int(np.count_nonzero(np.any(before[:,:,:3]!=after[:,:,:3],axis=2))),'wolfRects':len(items),'definedPixels':int(cover.sum()),'alphaExact':True,'otherTexelsExact':True})
   meta.update(path=new,sha256=digest,rgbaSha256=sha(out.tobytes()),encoded=len(blob));print('Exact source-consistent grade',name,len(items),flush=True)
  # Every reference, including explicit aliases and shared fail-safe, uses
  # cache-safe exact new page identity. Original geometry is untouched.
  def replace_refs(v):
   if isinstance(v,str):return remap.get(v,v)
   if isinstance(v,list):return [replace_refs(x) for x in v]
   if isinstance(v,dict):return {remap.get(k,k):replace_refs(x) for k,x in v.items()}
   return v
  m=replace_refs(m);side=replace_refs(side)
  # Original A catalog sizes are retained explicitly as provenance. New
  # decoded dimensions unchanged; exact encoded limits independently set.
  rec['presentationGrades']={'wolf':GRADE};rec['presentationGradePages']=proof;m['provenance']['presentationGrades']={'wolf':GRADE}
  retina=m['retina'];catalog=lambda ps:{e['path']:{k:e[k] for k in ('w','h','encoded','sha256')} for e in ps}
  retina['basePages']=catalog(rec['bodyPages']);retina['pages']=catalog(rec['paperRetinaPages']);retina['fallbackPages']=catalog(rec['paperFallbackPages'])
  actor_encoded={n:sum(retina['basePages'][p]['encoded'] for p in paths) for n,paths in retina['basePagesByActor'].items()};startup=actor_encoded['cultivator']+actor_encoded['boar'];active=actor_encoded['cultivator']+max(actor_encoded[n] for n in ('boar','wolf','tiger'));maxhi=max(e['encoded'] for e in rec['paperRetinaPages']);cap=20*1024**2-maxhi
  assert active<=cap and startup<=cap
  retina.update(baseEncodedResidentCapBytes=cap,baseStartupEncodedBytes=startup,maxSingleArenaBaseEncodedBytes=active,maxOptionalPageEncodedBytes=maxhi)
  old_memory=copy.deepcopy(rec['paperRetinaMemory']);total=sum(actor_encoded.values());rec['prePresentationGradeMemory']=old_memory
  rec['memory']['body']['bytesEncoded']=total;rec['paperRetinaMemory'].update(baseCatalogEncodedBytes=total,baseStartupEncodedBytes=startup,maxSingleArenaBaseEncodedBytes=active,baseEncodedResidentCapBytes=cap,maxOptionalPageEncodedBytes=maxhi,retinaCatalogEncodedBytes=sum(e['encoded'] for e in rec['paperRetinaPages']))
  rec['prePresentationGradeBodyDensityAttempts']=copy.deepcopy(rec['bodyDensityAttempts']);rec['bodyDensityAttempts'][-1].update(encodedBytes=total,encodedBytesByActor=actor_encoded,mandatoryStartupEncodedBytes=startup,maxSingleArenaEncodedBytes=active)
  assert rec['memory']['body']['bytesDecoded']==79213944 and rec['memory']['shadow']['bytesDecoded']==19251200
  # Fail closed: all source/publish bytes and replacement identities checked.
  for q in proof:assert sha((tmp/Path(q['gradedPage']).name).read_bytes())==q['gradedEncodedSha256']
  for q in proof:
   old=safe(pub,q['sourcePage']);assert sha(old.read_bytes())==q['sourceEncodedSha256'];out=safe(pub,q['gradedPage']);assert not out.exists();(tmp/out.name).replace(out);old.unlink()
  write_json(r/'documentation/explore-painted-source-receipts.json',rec);write_json(r/'documentation/explore-shadow-contact-inputs.json',side)
  (r/'src/explore/sprites.mjs').write_text('// Generated original painted 2D ArkZone locomotion and ground-cast assets.\nexport const EXPLORE_SPRITES = Object.freeze('+json.dumps(m,separators=(',',':'),ensure_ascii=False)+');\n',encoding='utf8',newline='\n')
  print(json.dumps({'status':'PASS','nativeWolfCells':len(unique),'gradedPages':len(proof),'entireAlphaUnchanged':True,'activeBaseEncodedCap':cap,'maxSingleArenaBaseEncoded':active,'mandatoryStartupEncoded':startup,'changedRgbTexels':sum(q['changedRgbTexels'] for q in proof)},indent=2))
if __name__=='__main__':main()
