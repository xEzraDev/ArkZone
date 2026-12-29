#!/usr/bin/env python3
"""Check the exact compiled ArkZone Pages manifest against a served candidate."""
from pathlib import Path,PurePosixPath
import argparse,hashlib,json,urllib.parse,urllib.request
def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--url',required=True);p.add_argument('--docs',type=Path,default=Path(__file__).resolve().parents[2]/'docs');p.add_argument('--out',type=Path,required=True);a=p.parse_args()
    root=a.docs.resolve();base=a.url.rstrip('/')+'/';sha=lambda b:hashlib.sha256(b).hexdigest()
    original=(root/'pages-build.json').read_bytes();m=json.loads(original);checks=[]
    for name,expected in {'pages-build.json':{'bytes':len(original),'sha256':sha(original)},**m['files']}.items():
        q=PurePosixPath(name);assert not q.is_absolute() and '..' not in q.parts and '\\' not in name
        f=root.joinpath(*q.parts);f.resolve().relative_to(root)
        local=f.read_bytes();assert len(local)==expected['bytes'] and sha(local)==expected['sha256'],('Local compiled manifest mismatch',name)
        url=urllib.parse.urljoin(base,urllib.parse.quote(name,safe='/'))
        with urllib.request.urlopen(url,timeout=30) as resp:
            assert resp.status==200
            served=resp.read()
        assert len(served)==len(local) and sha(served)==sha(local),('Served compiled bytes differ',name)
        checks.append({'file':name,'bytes':len(served),'sha256':sha(served)})
    report={'status':'PASS','pagesManifestSha256':sha(original),'declaredGameAndLicenseFiles':len(m['files']),'verifiedServedFilesIncludingManifest':len(checks),'declaredGameAndLicenseBytes':sum(v['bytes'] for v in m['files'].values()),'files':checks}
    a.out.parent.mkdir(parents=True,exist_ok=True);a.out.write_text(json.dumps(report,indent=2),encoding='utf8')
    print(json.dumps({k:v for k,v in report.items() if k!='files'},indent=2))
if __name__=='__main__':main()
