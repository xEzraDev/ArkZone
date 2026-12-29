#!/usr/bin/env python3
"""Exact deterministic single native source repair repack, then full independent verify.
Unaffected cells are copied from verified lossless atlas crops without filtering.
Only the approved changed native source cel and its real directional cast(s)
are regenerated; deterministic packing produces the same page layout as full
import from these dimensions. Original private source manifests cannot change.
"""
import argparse,hashlib,importlib.util,json,math,tempfile,io
from pathlib import Path
from PIL import Image
import numpy as np
ROOT=Path(__file__).resolve().parents[2]
def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--sources',type=Path,required=True);ap.add_argument('--actor',required=True);ap.add_argument('--motion',required=True);ap.add_argument('--direction',required=True);ap.add_argument('--index',type=int,required=True);ap.add_argument('--old-sha',required=True);ap.add_argument('--new-sha',required=True)
    a=ap.parse_args();root=ROOT;pub=root/'public';out=pub/'art/explore';doc=root/'documentation'
    sp=importlib.util.spec_from_file_location('p',root/'scripts/explore/import-painted-actors.py');p=importlib.util.module_from_spec(sp);sp.loader.exec_module(p)
    cast=p.load_module(root/'scripts/explore/generate-sprite-shadows.py','repair_cast_projector')
    assert a.actor in p.ACTORS and a.motion in p.MOTIONS and a.direction in p.DIRS and a.old_sha!=a.new_sha
    m=p.load_manifest(root);r=p.j(doc/'explore-painted-source-receipts.json');side=p.j(doc/'explore-shadow-contact-inputs.json')
    assert m['provenance']['paintedVersion']==4
    oldpaths=p.paths_in(m);actor=m['actors'][a.actor];den=r['actors'][a.actor]['runtimeDensity'];world=actor['scale'];assert math.isclose(world*den,1)
    original_manifest=(a.sources/a.actor/'manifest.json').read_bytes();assert p.sha(original_manifest)==r['actors'][a.actor]['sourceManifestSha256'],('Native source manifest changed; requires full clean import')
    native_m=json.loads(original_manifest);native_fr=native_m['motions'][a.motion]['directions'][a.direction]['frames'][a.index]
    canonical_clip=actor['animations'][a.motion]['directions'][a.direction];assert not canonical_clip.get('mirrorOf')
    key=f'{a.actor}:{a.motion}:{a.direction}:{a.index}';fr=r['frames'][key];assert fr['sourceSha256']==a.old_sha and fr['nativeFile']==native_fr['file']
    raw,bb,blob,original_rgba_sha,cleanup=p.raw_png(p.safe(a.sources/a.actor,fr['nativeFile']));assert p.sha(blob)==a.new_sha
    native_root=tuple(native_fr['pivot']);assert list(native_root)==fr['nativeGroundRoot'] and native_fr['phase']==fr['phase']
    ms=fr['sourceWorldScale'];factor=fr['sourceToRuntimeFactor'];assert math.isclose(factor,den*ms) and max(0,native_root[1]-bb[3])*ms<=16
    contacts=p.normalize_contacts(native_fr,native_root,ms,raw,a.actor)
    old_contacts=fr['nativeContacts']
    assert [{k:v for k,v in c.items() if k!='nativeSupportDistanceWorldPx'} for c in contacts]==[{k:v for k,v in c.items() if k!='nativeSupportDistanceWorldPx'} for c in old_contacts],('Actual native contact positions changed; full QA required')
    assert fr['nativeWeapon']==p.count_weapon(native_fr,native_root,raw,a.actor)
    conn=p.component_summary(raw)
    assert not any(n>=10 for n in conn['materialIslandsRequiringReviewAtLeast8Px']) and conn['distantAlpha16plusPixels']<=max(16,conn['allMaterialSupportPixels']*.004),('Source repair did not clear strict contour gate',conn)
    tex,pv,crop=p.read_cell(raw,bb,factor,native_root);new_body=tex.tobytes();old_body_sha=fr['bodyRgbaSha256'];old_memory=json.loads(json.dumps(r['memory']))
    before={k:fr[k] for k in ('sourceSha256','sourceRgbaSha256','normalizedSourceRgbaSha256','weakAlphaCleanup','materialConnectivity','rawSize','rawBounds','runtimeCrop','bodyRgbaSha256','casts')}
    before=json.loads(json.dumps(before))
    fr.update(sourceSha256=a.new_sha,sourceRgbaSha256=original_rgba_sha,normalizedSourceRgbaSha256=p.sha(raw.tobytes()),weakAlphaCleanup=cleanup,materialConnectivity=conn,rawSize=raw.size,rawBounds=bb,nativeTransparentGroundPaddingBottom=p.ground_padding_bottom(raw,native_root),nativeContacts=contacts,runtimeCrop=crop,bodyRgbaSha256=p.sha(new_body))
    cache={}
    def packed_cell(rect,expected):
        path=rect['image']
        if path not in cache:cache[path]=Image.open(p.safe(pub,path)).convert('RGBA')
        x,y,w,h=[rect[k] for k in ('x','y','w','h')]
        data=cache[path].crop((x,y,x+w,y+h)).tobytes()
        assert p.sha(data)==expected,('Unchanged packed source cell bytes diverged',path)
        return data
    def mkitem(stage,k,rect,data):
        fn=stage/(k.replace(':','-')+'.rgba');fn.write_bytes(data)
        return {'w':rect['w'],'h':rect['h'],'px':rect['pivotX'],'py':rect['pivotY'],'digest':p.sha(data),'tmp':fn}
    with tempfile.TemporaryDirectory(prefix='exact-native-source-repair-',dir=root/'node_modules') as td:
        stage=Path(td);publish=stage/'publish';publish.mkdir()
        bodies={};old_body_page_paths=set()
        for act,an in actor['animations'].items():
            for d,c in an['directions'].items():
                if c.get('mirrorOf'):continue
                for i,f in enumerate(c['frames']):
                    k=f'{a.actor}:{act}:{d}:{i}';old_body_page_paths.add(f['image'])
                    if k==key:
                        # Verify the previous body bytes before accepting the
                        # replacement; never derive the repair from the atlas.
                        packed_cell(f,old_body_sha)
                        rect={'w':tex.width,'h':tex.height,'pivotX':pv[0],'pivotY':pv[1]};data=new_body
                    else:rect=f;data=packed_cell(f,r['frames'][k]['bodyRgbaSha256'])
                    bodies[k]=mkitem(stage,k,rect,data)
        bodylinks,newbodypages=p.encode(bodies,'body',publish,f'explore-{a.actor}-v4paint')
        cache.clear()
        shadowitems={};changed_shadows=[]
        for n,actr in m['actors'].items():
            for act,an in actr['animations'].items():
                for d,c in an['directions'].items():
                    base=c.get('mirrorOf',d);flip=bool(c.get('mirrorOf'))
                    for i,f in enumerate(c['frames']):
                        k=f'{n}:{act}:{base}:{i}';ck=f'{n}:{act}:{d}:{i}';nf=r['frames'][k];rect=f['shadow']
                        if k==key:
                            packed_cell(rect,before['casts'][d]['rgbaSha256'])
                            l,t,r0,b=bb;x0,y0=native_root;l=min(l,math.floor(x0));t=min(t,math.floor(y0));r0=max(r0,math.floor(x0)+1);b=max(b,math.floor(y0)+1)
                            alpha=raw.getchannel('A').crop((l,t,r0,b));px,py=x0-l,y0-t
                            if flip:alpha=alpha.transpose(Image.Transpose.FLIP_LEFT_RIGHT);px=alpha.width-px
                            planted=[((-1 if flip else 1)*q['x'],q['y']) for q in contacts if q['active']]
                            tile,meta,metrics=cast.render_shadow(alpha,px,py,ms,planted,n);arr=np.asarray(tile).copy();arr[arr[:,:,3]==0,:3]=0;data=arr.tobytes()
                            rect={'w':tile.width,'h':tile.height,'pivotX':meta['pivotX'],'pivotY':meta['pivotY']}
                            fr['casts'][d]={'rgbaSha256':p.sha(data),'w':tile.width,'h':tile.height,'pivotX':meta['pivotX'],'pivotY':meta['pivotY'],'metrics':metrics}
                            changed_shadows.append(ck)
                        else:data=packed_cell(rect,nf['casts'][d]['rgbaSha256'])
                        shadowitems[ck]=mkitem(stage,'shadow-'+ck,rect,data)
        shadowlinks,newshadowpages=p.encode(shadowitems,'shadow',publish,'explore-shadow-v3-painted')
        for n,actr in m['actors'].items():
            for act,an in actr['animations'].items():
                for d,c in an['directions'].items():
                    base=c.get('mirrorOf',d);flip=bool(c.get('mirrorOf'))
                    for i,f in enumerate(c['frames']):
                        k=f'{n}:{act}:{base}:{i}';ck=f'{n}:{act}:{d}:{i}'
                        if n==a.actor:
                            f.update(bodylinks[k])
                            side['poses'][ck]['source']=[f[k0] for k0 in ('image','x','y','w','h','pivotX','pivotY')]+[flip,world]
                            if k==key:side['poses'][ck]['controls']['contacts']=[{**z,'x':z['x']*factor,'y':z['y']*factor} for z in contacts]
                        f['shadow']={**shadowlinks[ck],'scale':1/cast.DENSITY}
                    if n==a.actor:c['image']=c['frames'][0]['image']
        bodypages=[];inserted=False
        for page in r['bodyPages']:
            if page['path'] in old_body_page_paths:
                if not inserted:bodypages.extend(newbodypages);inserted=True
            else:bodypages.append(page)
        assert inserted
        r['bodyPages']=bodypages;r['shadowPages']=newshadowpages;m['provenance']['shadows']['pages']=len(newshadowpages)
        memory={}
        for kind,pages in [('body',bodypages),('shadow',newshadowpages)]:
            rb=sum(q['w']*q['h']*4 for q in pages);eb=sum(q['encoded'] for q in pages)
            assert rb<=(80 if kind=='body' else 20)*1024**2 and eb<=(20 if kind=='body' else 3)*1024**2,(kind,'Actual fixed memory/transfer caps',rb,eb)
            memory[kind]={'bytesDecoded':rb,'bytesEncoded':eb,'pages':len(pages)}
        r['memory']=memory;r.setdefault('exactNativeSourceRepairRepacks',[]).append({'nativeKey':key,'oldNativeSHA256':a.old_sha,'newNativeSHA256':a.new_sha,'oldBodyRGBA':old_body_sha,'newBodyRGBA':p.sha(new_body),'actualCastsRegenerated':changed_shadows,'oldMemory':old_memory,'newMemory':memory,'untouchedNativeBodiesCopiedByVerifiedRGBAHash':len(bodies)-1,'untouchedDirectionalCastsCopiedByVerifiedRGBAHash':len(shadowitems)-len(changed_shadows)})
        newpaths=p.paths_in(m)
        for page in newbodypages+newshadowpages:
            f=publish/Path(page['path']).name;assert p.sha(f.read_bytes())==page['sha256'];f.replace(out/f.name)
        p.write_json(doc/'explore-painted-source-receipts.json',r);p.write_json(doc/'explore-shadow-contact-inputs.json',side)
        (root/'src/explore/sprites.mjs').write_text('// Generated original painted 2D ArkZone locomotion and ground-cast assets.\nexport const EXPLORE_SPRITES = Object.freeze('+json.dumps(m,separators=(',',':'),ensure_ascii=False)+');\n',encoding='utf8',newline='\n')
        for path in oldpaths-newpaths:
            q=p.safe(pub,path);assert q.parent==out.resolve() and q.suffix=='.webp'
            if q.exists():q.unlink()
        print(json.dumps({'status':'PASS exact source repair repack; independent full native verification required','repair':r['exactNativeSourceRepairRepacks'][-1],'bodyCells':r['actualBodyCells'],'directionalShadowCells':r['actualDirectionalShadowCells'],'memory':memory},indent=2))
if __name__=='__main__':main()
