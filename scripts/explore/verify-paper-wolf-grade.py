#!/usr/bin/env python3
"""Independent source→original filtered cell→approved Silver Wash verification."""
from pathlib import Path
import argparse,hashlib,importlib.util,io,json,math
from PIL import Image
import numpy as np
ROOT=Path(__file__).resolve().parents[2]
def sha(b):return hashlib.sha256(b).hexdigest()
def read(p):return json.loads(p.read_text('utf-8-sig'))
def load(p,name):s=importlib.util.spec_from_file_location(name,p);m=importlib.util.module_from_spec(s);s.loader.exec_module(m);return m
def graded_independently(rgba,g):
 # Independent piecewise interpolation/explicit RGB channels. No call to
 # the production grade generator, no reference to an old grade result.
 a=np.asarray(rgba).copy();ind=a[:,:,3]>0;v=a[ind,:3].astype(np.float64)/255.;R,G,B=v[:,0],v[:,1],v[:,2]
 Y=.2126*R+.7152*G+.0722*B;K=np.asarray(g['inputKnots']);V=np.asarray(g['outputKnots']);i=np.clip(np.searchsorted(K,Y,side='right')-1,0,len(K)-2);M=V[i]+(V[i+1]-V[i])*(Y-K[i])/(K[i+1]-K[i]);S=np.maximum(np.maximum(R,G),B)-np.minimum(np.minimum(R,G),B)
 def smooth(lo,hi,x):
  t=np.clip((x-lo)/(hi-lo),0,1);return 3*t*t-2*t*t*t
 cool=(1-smooth(.12,.40,S))*smooth(.20,.45,Y)*(1-smooth(.78,.95,Y));out=v+(M-Y)[:,None]+cool[:,None]*np.array([-.014,.001,.015]);a[ind,:3]=np.floor(np.clip(out,0,1)*255+.5).astype('uint8');return a
def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('--repo',type=Path,default=ROOT);p.add_argument('--original',type=Path,required=True);p.add_argument('--native-wolf',type=Path,required=True);a=p.parse_args();r=a.repo.resolve();o=a.original.resolve();n=a.native_wolf.resolve()
 imp=load(r/'scripts/explore/import-painted-actors.py','intake_grade_audit');old=imp.load_manifest(o);new=imp.load_manifest(r);before=read(o/'documentation/explore-painted-source-receipts.json');after=read(r/'documentation/explore-painted-source-receipts.json');g=after['presentationGrades']['wolf'];assert g==new['provenance']['presentationGrades']['wolf'] and g['id']=='A1-Silver-Wash'
 assert len(after['frames'])==len(before['frames'])==2940 and after['actualDirectionalShadowCells']==before['actualDirectionalShadowCells']==3936
 # This is the same body choreography and geometry. Undo only exact cache-safe
 # grade paths and assert every actor clip, frame, phase, weapon, shadow match.
 replacement={x['sourcePage']:x['gradedPage'] for x in after['presentationGradePages']};reverse={v:k for k,v in replacement.items()}
 def unmap(x):
  if isinstance(x,str):return reverse.get(x,x)
  if isinstance(x,list):return [unmap(v) for v in x]
  if isinstance(x,dict):return {reverse.get(k,k):unmap(v) for k,v in x.items()}
  return x
 assert unmap(new['actors'])==old['actors'];assert all(after['frames'][k]==before['frames'][k] for k in before['frames'] if not k.startswith('wolf:'))
 for k,v in before['frames'].items():
  if k.startswith('wolf:'):
   changed=dict(after['frames'][k]);changed['bodyRgbaSha256']=v['bodyRgbaSha256'];changed['retinaRgbaSha256']=v['retinaRgbaSha256'];assert changed.pop('originalUngradedRgbaSha256')=={'body':v['bodyRgbaSha256'],'retina':v['retinaRgbaSha256']};assert changed==v
 assert before['shadowPages']==after['shadowPages'] and before['memory']['shadow']==after['memory']['shadow']
 by_old={e['path']:e for ls in [before['bodyPages'],before['paperRetinaPages'],before['paperFallbackPages'],before['shadowPages']] for e in ls};by_new={e['path']:e for ls in [after['bodyPages'],after['paperRetinaPages'],after['paperFallbackPages'],after['shadowPages']] for e in ls}
 for oldpath,meta in by_old.items():
  if oldpath in replacement:continue
  byte=(o/'public'/oldpath).read_bytes();assert sha(byte)==meta['sha256'] and (r/'public'/oldpath).read_bytes()==byte and by_new[oldpath]==meta
 arrays={};jobs={};wolf_frames=[]
 oa,na=old['actors']['wolf'],new['actors']['wolf']
 for act,an in oa['animations'].items():
  for d,c in an['directions'].items():
   if c.get('mirrorOf'):continue
   nc=na['animations'][act]['directions'][d]
   for i,f in enumerate(c['frames']):
    key=f'wolf:{act}:{d}:{i}';wolf_frames.append((key,f,nc['frames'][i]));jobs.setdefault(f['image'],[]).append(f);jobs.setdefault(f['retina']['image'],[]).append(f['retina'])
 for d,f in oa['paperFallback'].items():
  c=oa['animations']['idle']['directions'][d]
  if not c.get('mirrorOf'):jobs.setdefault(f['image'],[]).append(f)
 assert len(wolf_frames)==480 and set(jobs)==set(replacement)
 changed_rgb=0;alpha_pixels=0;unaltered_other=0
 for prior,now in replacement.items():
  b1=(o/'public'/prior).read_bytes();b2=(r/'public'/now).read_bytes();assert sha(b1)==by_old[prior]['sha256'] and sha(b2)==by_new[now]['sha256'] and b1[12:16]==b2[12:16]==b'VP8L'
  A=np.asarray(Image.open(io.BytesIO(b1)).convert('RGBA'));B=np.asarray(Image.open(io.BytesIO(b2)).convert('RGBA'));assert A.shape==B.shape and np.array_equal(A[:,:,3],B[:,:,3])
  cover=np.zeros(A.shape[:2],bool)
  for f in jobs[prior]:
   x,y,w,h=[f[q] for q in ('x','y','w','h')];assert not cover[y:y+h,x:x+w].any();cover[y:y+h,x:x+w]=True
  assert np.array_equal(A[~cover],B[~cover]) and not B[B[:,:,3]==0,:3].any();assert np.array_equal(graded_independently(A,g)[cover],B[cover]),('Independent LUT mismatch',prior)
  arrays[prior]=(A,B);alpha_pixels+=A.shape[0]*A.shape[1];unaltered_other+=int((~cover).sum());changed_rgb+=int(np.count_nonzero(np.any(A[:,:,:3]!=B[:,:,:3],axis=2)))
 def tile(f,A):x,y,w,h=[f[k] for k in ('x','y','w','h')];return A[y:y+h,x:x+w]
 native_positions=0;native_cells=0;packed_cells=0
 for key,f,nf in wolf_frames:
  fr=before['frames'][key];path=imp.safe(n,fr['nativeFile']);native,bb,raw,original,cleanup=imp.raw_png(path);assert sha(raw)==fr['sourceSha256'] and original==fr['sourceRgbaSha256'] and sha(native.tobytes())==fr['normalizedSourceRgbaSha256'];native_positions+=native.width*native.height
  for kind,oldframe,newframe in [('body',f,nf),('retina',f['retina'],nf['retina'])]:
   factor=fr['sourceToRuntimeFactor' if kind=='body' else 'sourceToRetinaFactor'];cell,pivot,crop=imp.read_cell(native,bb,factor,fr['nativeGroundRoot']);A,B=arrays[oldframe['image']]
   assert np.array_equal(np.asarray(cell),tile(oldframe,A)) and np.array_equal(graded_independently(np.asarray(cell),g),tile(newframe,B)),(key,kind,'native source grade mismatch')
   assert math.isclose(pivot[0],newframe['pivotX'],abs_tol=1e-7) and math.isclose(pivot[1],newframe['pivotY'],abs_tol=1e-7);packed_cells+=1
  native_cells+=1
  if native_cells%60==0:print('Independent exact wolf native poses',native_cells,flush=True,file=__import__('sys').stderr)
 # Every shared emergency cel other than wolf remains byte-identical; wolf
 # is exactly the corresponding originally verified graded base pose.
 fallback=0
 for d,f in oa['paperFallback'].items():
  c=oa['animations']['idle']['directions'][d]
  if c.get('mirrorOf'):continue
  A,B=arrays[f['image']];nf=na['paperFallback'][d];base=na['animations']['idle']['directions'][d]['frames'][0];ob=c['frames'][0];AA,BB=arrays[ob['image']]
  assert np.array_equal(tile(f,A),tile(ob,AA)) and np.array_equal(tile(nf,B),tile(base,BB));fallback+=1
 t=new['retina'];assert t['poolDecodedBytes']+t['fallbackDecodedBytes']==80*1024**2 and t['baseEncodedResidentCapBytes']+t['maxOptionalPageEncodedBytes']==20*1024**2 and t['maxSingleArenaBaseEncodedBytes']<=t['baseEncodedResidentCapBytes']
 print(json.dumps({'status':'PASS','grade':g,'nativeWolfCells':native_cells,'nativeSourcePositions':native_positions,'exactBaseRetinaCellsRecreated':packed_cells,'exactFallbackCells':fallback,'allAlphaPixelsUnchanged':alpha_pixels,'otherPagePixelsUnchanged':unaltered_other,'actualRgbTexelsChanged':changed_rgb,'gradedPages':len(replacement),'allOtherActorGeometryTimingsShadowsAndSourceReceiptsUnchanged':True,'allOtherPublicActorAndCastPageBytesUnchanged':True,'decodedTextureBudgetsUnchanged':True,'actualBaseEncodedResidentCap':t['baseEncodedResidentCapBytes'],'actualMaxOptionalEncodedPage':t['maxOptionalPageEncodedBytes']},indent=2))
if __name__=='__main__':main()
