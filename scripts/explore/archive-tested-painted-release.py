#!/usr/bin/env python3
"""Archive an explicitly staged, tested painted ArkZone candidate without committing or publishing.
A scratch Git index is reconstructed using only the indicated base and verified ZIP blobs.
The output belongs outside the working tree; the user's checked-out index/HEAD are untouched.
"""
from pathlib import Path,PurePosixPath
import argparse,hashlib,json,os,subprocess,tempfile,zipfile
BASE='10bb412970a04d1ac7b5e1bb4f10be782c73ac0b'
def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('--repo',type=Path,default=Path(__file__).resolve().parents[2]);p.add_argument('--output',type=Path,required=True);p.add_argument('--evidence-dir',type=Path);args=p.parse_args()
 repo=args.repo.resolve();out=args.output.resolve();assert not out.is_relative_to(repo) and not out.exists()
 def git(cmd,inp=None,index=None):
  env=os.environ.copy()
  if index:env['GIT_INDEX_FILE']=str(index)
  return subprocess.run(['git','-C',str(repo),*cmd],input=inp,capture_output=True,env=env,check=True).stdout
 txt=lambda b:b.decode('utf8').strip()
 assert txt(git(['rev-parse','HEAD']))==BASE,'Do not archive an unverified base'
 unstaged=git(['diff','--name-only','-z'])
 assert not unstaged,'Unstaged tracked changes might differ from the tested files'
 new=txt(git(['write-tree']));assert new!=txt(git(['rev-parse',BASE+'^{tree}']))
 changed=git(['diff','--cached','--no-renames','--name-status','-z',BASE]).split(b'\0');assert changed.pop()==b'' and len(changed)%2==0
 changes=[];blobs={}
 for status,name in zip(changed[0::2],changed[1::2]):
  stat=status.decode();path=name.decode();parts=PurePosixPath(path).parts;assert not PurePosixPath(path).is_absolute() and '..' not in parts and '\\' not in path
  assert parts[0] in ('public','src','docs','tests','scripts','documentation'),('unexpected path in release',path)
  assert not any(x in ('node_modules','private','.git','.env','bakes','qa-explore-browser-output') for x in parts)
  rec={'status':stat,'path':path}
  if stat!='D':
   entry=git(['ls-files','--stage','-z','--',path]).split(b'\t')[0].split()
   assert len(entry)==3 and entry[2]==b'0'
   mode,digest=entry[0].decode(),entry[1].decode();assert mode in ('100644','100755')
   blob=git(['cat-file','blob',digest]);sha=hashlib.sha256(blob).hexdigest();blobs[sha]=blob;rec.update(mode=mode,gitBlob=digest,sha256=sha,size=len(blob))
  changes.append(rec)
 # Compare actual on-disk Pages outputs with their staged file manifest.
 pages=json.loads(git(['show',':docs/pages-build.json']))
 for path,meta in pages['files'].items():
  b=git(['show',':docs/'+path]);assert hashlib.sha256(b).hexdigest()==meta['sha256'] and len(b)==meta['bytes'],path
 manifest={'format':'arkzone.recoverable-release-delta/1','basis':BASE,'candidateTree':new,'paths':changes,'pagesManifest':pages,'instructions':'Start with a checkout of basis. Apply D as removals. Other entries are regular files with contents under blobs/<sha256>; verify byte count + SHA-256, add to Git with recorded mode. Candidate is valid only when git write-tree equals candidateTree. This archive does not publish or include the remote game or private HD painted source masters.'}
 evidence={}
 if args.evidence_dir:
  ev=args.evidence_dir.resolve()
  assert ev.is_dir() and not ev.is_relative_to(repo)
  for f in sorted(ev.rglob('*')):
   if not f.is_file():continue
   assert not f.is_symlink() and f.resolve().is_relative_to(ev)
   rel=f.relative_to(ev).as_posix();assert not PurePosixPath(rel).is_absolute() and '..' not in PurePosixPath(rel).parts
   assert not any(x in ('.git','.env','node_modules','credentials') for x in PurePosixPath(rel).parts)
   b=f.read_bytes();evidence[rel]=b
  manifest['privateEvidenceFiles']=[{'path':rel,'sha256':hashlib.sha256(b).hexdigest(),'size':len(b)} for rel,b in evidence.items()]
  manifest['privateEvidenceNote']='These actual QA receipts and captured gameplay files are retained privately; they are not part of the staged game or publish tree.'
 out.parent.mkdir(parents=True,exist_ok=True)
 with tempfile.TemporaryDirectory(dir=out.parent) as t:
  tmp=Path(t);zpath=tmp/'candidate.zip'
  with zipfile.ZipFile(zpath,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=5) as z:
   z.writestr('manifest.json',json.dumps(manifest,indent=2,ensure_ascii=False)+'\n')
   for sha,blob in blobs.items():z.writestr('blobs/'+sha,blob)
   for rel,b in evidence.items():z.writestr('private-evidence/'+rel,b)
  with zipfile.ZipFile(zpath) as z:
   assert z.testzip() is None
   r=json.loads(z.read('manifest.json'));idx=tmp/'scratch-index'
   for ev in r.get('privateEvidenceFiles',[]):
    b=z.read('private-evidence/'+ev['path']);assert len(b)==ev['size'] and hashlib.sha256(b).hexdigest()==ev['sha256']
   git(['read-tree',r['basis']],index=idx)
   for rec in r['paths']:
    path=rec['path']
    if rec['status']=='D':git(['update-index','--force-remove','--',path],index=idx)
    else:
     blob=z.read('blobs/'+rec['sha256']);assert len(blob)==rec['size'] and hashlib.sha256(blob).hexdigest()==rec['sha256']
     digest=txt(git(['hash-object','-w','--stdin'],blob));assert digest==rec['gitBlob']
     git(['update-index','--add','--cacheinfo',rec['mode'],digest,path],index=idx)
   assert txt(git(['write-tree'],index=idx))==new,'scratch recovery diverged from tested tree'
  zpath.replace(out)
 print(json.dumps({'archivePath':str(out),'bytes':out.stat().st_size,'sha256':hashlib.sha256(out.read_bytes()).hexdigest(),'base':BASE,'verifiedTree':new,'changedPaths':len(changes),'releaseFiles':len(pages['files']),'pagesBytes':sum(f['bytes'] for f in pages['files'].values()),'privateEvidenceFiles':len(evidence)},indent=2))
if __name__=='__main__':main()
