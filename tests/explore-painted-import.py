"""Synthetic importer contract fixtures only, never generated game artwork."""
from pathlib import Path
import importlib.util,io,json,math,shutil,tempfile,unittest,contextlib
from unittest.mock import patch
from PIL import Image,ImageDraw
import numpy as np
ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('painted',ROOT/'scripts/explore/import-painted-actors.py');p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)
class PaintedContract(unittest.TestCase):
    def test_weak_haze_only_and_raw_master_preserved(self):
        with tempfile.TemporaryDirectory() as td:
            f=Path(td)/'native.png';a=np.zeros((50,60,4),dtype=np.uint8);a[12:42,15:45]=[21,122,199,255]
            a[11,22]=[22,100,190,2] # actual edge AA, must survive
            a[0,0]=[44,88,99,2] # isolated noise, must be removed
            Image.fromarray(a).save(f);raw=f.read_bytes();img,bb,blob,digest,cleanup=p.raw_png(f)
            out=np.asarray(img)
            self.assertEqual(out[11,22].tolist(),a[11,22].tolist())
            self.assertEqual(out[0,0].tolist(),[0,0,0,0]);self.assertEqual(cleanup,{'removedUnsupportedAlpha1to3Pixels':1,'removedAlphaMass':2})
            self.assertEqual(digest,p.sha(a.tobytes()));self.assertEqual(raw,f.read_bytes());self.assertEqual(bb,(15,11,45,42))
    def test_actual_attached_faint_contour_is_not_a_detached_material_chunk(self):
        a=np.zeros((48,64,4),dtype='uint8');a[10:32,10:30,3]=255
        a[13:26,30,3]=9 # actual retained AA bridge
        a[13:26,31,3]=25 # threshold split but within strong contour
        a[12:24,50,3]=25 # truly disconnected faint fleck
        a[10:21,8,3]=64 # substantially opaque label, review required
        r=p.component_summary(Image.fromarray(a))
        self.assertIn(13,r['faintAttachedContourIslandsAtLeast8Px'])
        self.assertIn(12,r['materialIslandsRequiringReviewAtLeast8Px'])
        self.assertIn(11,r['materialIslandsRequiringReviewAtLeast8Px'])
    def test_material_clipping_fails(self):
        with tempfile.TemporaryDirectory() as td:
            f=Path(td)/'native.png';a=np.zeros((10,20,4),dtype='uint8');a[2:8,:10]=[1,2,3,255];Image.fromarray(a).save(f)
            with self.assertRaises(AssertionError):p.raw_png(f)
    def test_actual_airborne_ground_root_below_tight_canvas_adds_only_zero_alpha(self):
        a=np.zeros((24,20,4),dtype='uint8');a[2:18,5:15]=[33,99,180,255]
        im=Image.fromarray(a);raw=im.tobytes();root=(9.5,28.25);f=.8
        cel,pv,crop=p.read_cell(im,im.getchannel('A').getbbox(),f,root)
        self.assertEqual(im.tobytes(),raw);self.assertEqual(p.ground_padding_bottom(im,root),5)
        self.assertAlmostEqual(pv[0]+crop[0],root[0]*f);self.assertAlmostEqual(pv[1]+crop[1],root[1]*f)
        self.assertFalse(np.asarray(cel)[math.ceil(pv[1]):,:,3].any())
        padded=Image.new('RGBA',(20,29));padded.paste(im,(0,0))
        other,pv2,crop2=p.read_cell(padded,im.getchannel('A').getbbox(),f,root)
        self.assertEqual(cel.tobytes(),other.tobytes());self.assertEqual(pv,pv2);self.assertEqual(crop,crop2)
    def test_area_filter_preserves_antialias_and_uniform_root(self):
        a=np.zeros((80,60,4),dtype='uint8');a[12:64,9:40]=[240,90,21,255];a[10:12,12:18]=[240,90,21,31]
        im=Image.fromarray(a);bbox=im.getchannel('A').getbbox();f=.73;pv=(26.375,62.25);cell,root,crop=p.read_cell(im,bbox,f,pv)
        self.assertAlmostEqual(root[0]+crop[0],pv[0]*f)
        self.assertAlmostEqual(root[1]+crop[1],pv[1]*f)
        arr=np.asarray(cell);self.assertTrue((arr[:,:,3]>0).any());self.assertTrue(((arr[:,:,3]>0)&(arr[:,:,3]<255)).any())
        std=p.tier(im,f);self.assertTrue(np.array_equal(np.asarray(std.crop(crop)),arr))
    def test_lossless_rgba_atlas_and_two_texel_gutter(self):
        with tempfile.TemporaryDirectory() as td:
            root=Path(td);items={}
            for k in range(17):
                a=np.zeros((17+k,14+k,4),dtype='uint8');a[1:-1,1:-1]=[k*13,88,192,131]
                f=root/f'{k}.rgba';f.write_bytes(a.tobytes());items[str(k)]={'w':a.shape[1],'h':a.shape[0],'px':4,'py':10,'digest':p.sha(a.tobytes()),'tmp':f}
            links,pages=p.encode(items,'body',root,'test');self.assertEqual(len(pages),1)
            atlas=np.asarray(Image.open(root/Path(pages[0]['path']).name).convert('RGBA'))
            for k,rect in links.items():
                x,y,w,h=[rect[q] for q in ('x','y','w','h')];self.assertEqual(p.sha(atlas[y:y+h,x:x+w].tobytes()),items[k]['digest'])
                for edge in (atlas[y-2:y,x-2:x+w+2,3],atlas[y+h:y+h+2,x-2:x+w+2,3],atlas[y:y+h,x-2:x,3],atlas[y:y+h,x+w:x+w+2,3]):self.assertFalse(edge.any())
    def test_common_runtime_grid_per_actor_across_native_clip_densities(self):
        configs={n:{'masterScale':.35} for n in p.ACTORS};cells={}
        for n in p.ACTORS:
            for i,ms in enumerate((.35,.52)):
                cells[n+str(i)]={'actor':n,'effectiveMasterScale':ms,'pivot':[100,150],'rawBounds':[12,15,188,175]}
        dens,pre=p.select_densities(cells,configs)
        for n in p.ACTORS:
            for c in cells.values():
                if c['actor']!=n:continue
                f=c['effectiveMasterScale']*dens[n];self.assertLessEqual(f,1);self.assertAlmostEqual(c['effectiveMasterScale']/f,1/dens[n])
        self.assertLess(pre[-1]['estimatedRgbaBytes'],80*1024**2)
    def test_exact_encoded_budget_retry_never_loosens_limits_or_upsamples(self):
        q=p.lower_body_quality(100,70*1024**2,24*1024**2)
        self.assertLess(q,100);self.assertLessEqual(q,91)
        q2=p.lower_body_quality(90,81*1024**2,19*1024**2)
        self.assertLess(q2,90)
        configs={n:{'masterScale':.35} for n in p.ACTORS}
        cells={n:{'actor':n,'effectiveMasterScale':.35,'pivot':[100,150],'rawBounds':[12,15,188,175]} for n in p.ACTORS}
        den,tries=p.select_densities(cells,configs,max_quality=q)
        self.assertLessEqual(tries[-1]['qualityPercent'],q)
        self.assertTrue(all(0<v*.35<=1 for v in den.values()))
    def test_hidden_grip_actual_visible_sheath_tip_remains_source_evidence_only(self):
        image=Image.new('RGBA',(40,40));ImageDraw.Draw(image).rectangle((12,15,28,35),fill=(33,77,100,255))
        f={'file':'native-north.png','weaponVisibility':'occluded','weapon':None,
           'weaponOcclusion':{'visibleGrip':None,'tip':[24,31],'reason':'actual native sheath tip remains visible'}}
        self.assertIsNone(p.count_weapon(f,(20,35),image,'cultivator'))
        f['weaponOcclusion']['tip']=[2,2]
        with self.assertRaises(AssertionError):p.count_weapon(f,(20,35),image,'cultivator')
        f['weaponOcclusion']['tip']=[24,31];f['weaponOcclusion']['reason']='guessed hidden blade'
        with self.assertRaises(AssertionError):p.count_weapon(f,(20,35),image,'cultivator')
    def test_exact_author_alias_and_mixed_provenance_do_not_relabel_source(self):
        self.assertEqual(p.canonical_frame_method('direct-painted-2d'),'direct-illustration')
        self.assertEqual(p.combined_source_method(['direct-illustration','articulated-painted-2d']),'mixed-painted-2d')
        with self.assertRaises(AssertionError):p.canonical_frame_method('3d-render')
    def test_actual_source_plate_normalization_is_grouped_not_posewise(self):
        raw={'nativeSourcePlates':{'A':{'scaleToClip':1,'basis':'Actual source grid'},'B':{'scaleToClip':.5,'basis':'Twice original drawing density measured anatomical landmarks'}}}
        fs=[{'nativeSourcePlate':'A' if i<2 else 'B'} for i in range(4)]
        self.assertEqual(p.clip_plate_scales(raw,fs),{'A':1.,'B':.5})
        with self.assertRaises(AssertionError):p.clip_plate_scales(raw,[{'nativeSourcePlate':'A'}]*3+[{'nativeSourcePlate':'B'}])
        with self.assertRaises(AssertionError):p.clip_plate_scales(raw,[{**f,'nativeToReferenceScale':.9} for f in fs])
        with self.assertRaises(AssertionError):p.clip_plate_scales({},fs)
        # Identical physical contact translation across two distinct actual
        # native raster grids. The source points are converted before fitting.
        source={str(i):{'phase':i/4,'effectiveMasterScale':.5 if i<2 else .25,
            'contacts':[{'foot':'L','marker':'toe','x':(8-i*8)/(.5 if i<2 else .25),'y':0,'active':i<3}]} for i in range(4)}
        m=p.support_metrics(list(source),source,'E',.5,32)
        self.assertEqual(m['activeAdjacentMarkerPairs'],2);self.assertAlmostEqual(m['maxContactResidualWorldPx'],0)
    def test_painted_phase_fit_from_persistent_contact_markers(self):
        s={};keys=[];d='E';ms=.5
        for i in range(4):
            k=str(i);keys.append(k);s[k]={'phase':i/4,'contacts':[{'foot':'L','marker':'toe','x':16-16*i,'y':0,'active':i<3}]}
        cycle,method,metrics=p.choose_cycle({},keys,s,d,ms,32)
        self.assertEqual(cycle,32)
        # Two planted pairs are insufficient for a fabricated robust fit;
        # explicit baseline fallback is reported, and measured residual is 0.
        self.assertIn('fallback',method);self.assertEqual(metrics['p95ContactResidualWorldPx'],0)
    def test_complete_temp_import_body_alias_cast_and_unchanged_private_input(self):
        with tempfile.TemporaryDirectory() as td:
            r=Path(td);repo=r/'fixture-repo';sources=r/'native'
            for d in ['src/explore','scripts/explore','public/art/explore','documentation','node_modules']:(repo/d).mkdir(parents=True)
            shutil.copyfile(ROOT/'src/explore/sprites.mjs',repo/'src/explore/sprites.mjs')
            shutil.copyfile(ROOT/'scripts/explore/generate-sprite-shadows.py',repo/'scripts/explore/generate-sprite-shadows.py')
            originals={}
            for name in p.ACTORS:
                ar=sources/name;ar.mkdir(parents=True);motions={}
                for action in p.MOTIONS:
                    fs=[];folder=ar/action/'SE';folder.mkdir(parents=True)
                    mixed=name=='wolf' and action=='walk'
                    n=4 if mixed else 3 if action=='attack' else 2
                    for i in range(n):
                        a=np.zeros((148,144,4),dtype='uint8')
                        a[12:132,35+i:109+i]=[50+20*i,110,170,255];a[25:36,21+i:46+i]=[110,110,150,255]
                        raster=2 if mixed and i>=2 else 1
                        if raster==2:a=np.repeat(np.repeat(a,2,axis=0),2,axis=1) # synthetic known identical physical grid
                        file=folder/f'{i:03}.png';Image.fromarray(a).save(file);originals[file]=p.sha(file.read_bytes())
                        spec={'file':file.relative_to(ar).as_posix(),'phase':i/(n-1 if action=='attack' else n),'pivot':[72*raster,121*raster],'contacts':[{'foot':'R' if name=='cultivator' else 'RF','marker':'sole','active':True,'x':(83+i)*raster,'y':130*raster}]}
                        if mixed:spec['nativeSourcePlate']='A' if raster==1 else 'B'
                        if name=='cultivator':
                            spec['weaponVisibility']='occluded' if action=='attack' and i==0 else 'visible'
                            spec['weapon']=None if spec['weaponVisibility']=='occluded' else {'grip':[55,80],'tip':[100,95]}
                        fs.append(spec)
                    clip={'fps':8,'loop':action!='attack','frames':fs}
                    if mixed:clip.update(nativeSourcePlates={'A':{'scaleToClip':1,'basis':'Original synthetic grid'},'B':{'scaleToClip':.5,'basis':'Synthetic exact double density'}},cycleGroundWorldPx=40)
                    motions[action]={'directions':{'SE':clip,'SW':{'mirrorOf':'SE','flipX':True}}}
                (ar/'manifest.json').write_text(json.dumps({'schema':'arkzone.painted-poses/1','actor':name,'referenceHeightPx':120,'motions':motions}),encoding='utf8')
            with patch.object(p,'DIRS',('SE','SW')),patch.object(p,'MINIMUM',dict.fromkeys(p.MOTIONS,2)),contextlib.redirect_stdout(io.StringIO()):
                p.build(repo,sources,density=1.0)
            receipt=p.j(repo/'documentation/explore-painted-source-receipts.json');self.assertEqual(receipt['actualBodyCells'],54);self.assertEqual(receipt['actualDirectionalShadowCells'],108)
            new=p.load_manifest(repo)
            for name,a in new['actors'].items():
                self.assertEqual(a['paintedVersion'],4)
                for motion,an in a['animations'].items():
                    r0=an['directions']['SE']['frames'][0];r1=an['directions']['SW']['frames'][0]
                    self.assertEqual({k:r0[k] for k in ('image','x','y','w','h','pivotX','pivotY')},{k:r1[k] for k in ('image','x','y','w','h','pivotX','pivotY')})
                    self.assertNotEqual(r0['shadow'],r1['shadow'])
                    self.assertTrue(an['directions']['SW']['flipX'])
            dense_a=receipt['frames']['wolf:walk:SE:0'];dense_b=receipt['frames']['wolf:walk:SE:2']
            self.assertAlmostEqual(dense_a['sourceWorldScale'],2*dense_b['sourceWorldScale'])
            self.assertAlmostEqual(dense_a['sourceToRuntimeFactor'],2*dense_b['sourceToRuntimeFactor'])
            mixed_frames=new['actors']['wolf']['animations']['walk']['directions']['SE']['frames']
            self.assertEqual([f['nativeSourcePlate'] for f in mixed_frames],['A','A','B','B'])
            self.assertAlmostEqual(mixed_frames[0]['shadow']['pivotY'],mixed_frames[2]['shadow']['pivotY'],delta=1.0)
            self.assertEqual(new['actors']['cultivator']['animations']['attack']['directions']['SE']['frames'][0]['weaponVisibility'],'occluded')
            self.assertIsNone(new['actors']['cultivator']['animations']['attack']['directions']['SE']['frames'][0]['weapon'])
            for file,expected in originals.items():self.assertEqual(p.sha(file.read_bytes()),expected)
    def test_complete_paper_native_dual_tier_and_exact_cast_dedup_checkpoint(self):
        # Explicit synthetic contract fixture, never a released illustration.
        # High-detail native source grid remains untouched and the complete
        # lossless same-root/timing tier is reproducibly cache-addressed.
        with tempfile.TemporaryDirectory() as td:
            r=Path(td);repo=r/'fixture-repo';sources=r/'native';cache=r/'exact-private-cache'
            for d in ['src/explore','scripts/explore','public/art/explore','documentation','node_modules']:(repo/d).mkdir(parents=True)
            shutil.copyfile(ROOT/'src/explore/sprites.mjs',repo/'src/explore/sprites.mjs')
            shutil.copyfile(ROOT/'scripts/explore/generate-sprite-shadows.py',repo/'scripts/explore/generate-sprite-shadows.py')
            originals={}
            for name in p.ACTORS:
                ar=sources/name;ar.mkdir(parents=True);motions={}
                (ar/'paper-rig.json').write_text(json.dumps({'schema':'synthetic-fixture-only','method':'2D contract test'}))
                for action in p.MOTIONS:
                    fs=[];folder=ar/action/'SE';folder.mkdir(parents=True);n=3 if action=='attack' else 2
                    for i in range(n):
                        a=np.zeros((400,340,4),dtype='uint8')
                        # Same true alpha/root shape for all cels, but different
                        # color; the directional shadow can be losslessly
                        # deduplicated while each native body stays separate.
                        a[28:348,88:250]=[70+20*i,125,170,255];a[100:190,60:100]=[110,110,150,255]
                        file=folder/f'{i:03}.png';Image.fromarray(a).save(file);originals[file]=p.sha(file.read_bytes())
                        fr={'file':file.relative_to(ar).as_posix(),'phase':i/(n-1 if action=='attack' else n),'pivot':[180,344],
                            'contacts':[{'foot':'R' if name=='cultivator' else 'RF','marker':'sole','active':True,'x':200,'y':342}]}
                        if name=='cultivator':
                            fr['weaponVisibility']='drawn' if action=='attack' and i==1 else 'sheathed'
                            fr['weapon']={'grip':[138,198],'tip':[229,260]}
                        fs.append(fr)
                    clip={'fps':30,'loop':action!='attack','frames':fs}
                    motions[action]={'directions':{'SE':clip,'SW':{'mirrorOf':'SE','flipX':True}}}
                (ar/'manifest.json').write_text(json.dumps({'schema':'arkzone.painted-poses/1','actor':name,'referenceHeightPx':320,
                  'sourceMethod':'articulated-painted-2d','motions':motions}),encoding='utf8')
            with patch.object(p,'DIRS',('SE','SW')),patch.object(p,'MINIMUM',dict.fromkeys(p.MOTIONS,2)),contextlib.redirect_stdout(io.StringIO()):
                p.build(repo,sources,paper=True,paper_cache=cache)
            receipt=p.j(repo/'documentation/explore-painted-source-receipts.json');new=p.load_manifest(repo)
            self.assertEqual(receipt['actualBodyCells'],52);self.assertEqual(receipt['actualDirectionalShadowCells'],104)
            self.assertEqual(sum(q['frames'] for q in receipt['paperRetinaPages']),52)
            self.assertEqual(sum(q['frames'] for q in receipt['paperFallbackPages']),4)
            self.assertLess(sum(q['frames'] for q in receipt['shadowPages']),104)
            detail=new['retina'];self.assertEqual(detail['fallbackDecodedBytes']+detail['poolDecodedBytes'],80*1024**2)
            for name,a in new['actors'].items():
                self.assertEqual(a['paperRigVersion'],1)
                for motion,an in a['animations'].items():
                    c=an['directions']['SE'];flip=an['directions']['SW']
                    self.assertEqual(c['retinaPages'],flip['retinaPages'])
                    f0,f1=c['frames'][:2]
                    self.assertEqual(f0['shadow'],f1['shadow'])
                    self.assertNotEqual(f0['retina'],f1['retina'])
                    self.assertEqual(f0['retina'],flip['frames'][0]['retina'])
            before={f.name:p.sha(f.read_bytes()) for f in (repo/'public/art/explore').glob('*.webp')}
            with patch.object(p,'DIRS',('SE','SW')),patch.object(p,'MINIMUM',dict.fromkeys(p.MOTIONS,2)),contextlib.redirect_stdout(io.StringIO()) as out:
                p.build(repo,sources,paper=True,paper_cache=cache)
            self.assertIn('Reused exact verified native paper clip',out.getvalue())
            self.assertEqual(before,{f.name:p.sha(f.read_bytes()) for f in (repo/'public/art/explore').glob('*.webp')})
            for file,expected in originals.items():self.assertEqual(p.sha(file.read_bytes()),expected)
if __name__=='__main__':unittest.main()
