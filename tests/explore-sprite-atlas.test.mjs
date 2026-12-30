import test from 'node:test';
import assert from 'node:assert/strict';
import {EXPLORE_SPRITES} from '../src/explore/sprites.mjs';
import {EXPLORE_ART} from '../src/explore/art.mjs';
import {REQUIRED_ART} from '../src/asset-loading.mjs';
import {playerViewEnvelope,PLAYER_VIEW_ENVELOPE,validateSpriteAssets,validatePaperRetina} from '../src/explore/render.mjs';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const root=new URL('../public/',import.meta.url);
// Read exact native dimensions from the actual WebP RIFF headers, not a
// pretend image size. VP8X is used by alpha atlases; VP8L also has size bits.
function webpSize(path){
  const b=readFileSync(fileURLToPath(new URL(path,root)));
  assert.equal(b.toString('ascii',0,4),'RIFF');
  assert.equal(b.toString('ascii',8,12),'WEBP');
  for(let i=12;i+8<=b.length;){
    const kind=b.toString('ascii',i,i+4),size=b.readUInt32LE(i+4),o=i+8;
    assert.ok(o+size<=b.length);
    if(kind==='VP8X'){assert.ok(size>=10&&Boolean(b[o]&16),'alpha bit');return {width:1+b.readUIntLE(o+4,3),height:1+b.readUIntLE(o+7,3),bytes:b.length};}
    if(kind==='VP8L'){
      assert.equal(b[o],0x2f);const bits=b.readUInt32LE(o+1);
      assert.ok(Boolean(bits&0x10000000),'alpha bit');
      return {width:(bits&0x3fff)+1,height:((bits>>>14)&0x3fff)+1,bytes:b.length};
    }
    i=o+size+(size&1);
  }
  assert.fail('RGBA atlas lacks valid WebP dimensions '+path);
}
function atlasImages(actors=EXPLORE_SPRITES.actors){
  const images=new Map();
  for(const a of Object.values(actors))for(const animation of Object.values(a.animations))for(const clip of Object.values(animation.directions))
    for(const frame of clip.frames){
      const path=frame.image??clip.image;if(!images.has(path))images.set(path,webpSize(path));
      if(frame.shadow?.image&&!images.has(frame.shadow.image))images.set(frame.shadow.image,webpSize(frame.shadow.image));
    }
  return images;
}
// Alpha does not imply lossless color: VP8X + ALPH + VP8 was the original boar regression.
test('every shipped actor and pose shadow uses genuine lossless RGBA payloads',()=>{
  const basePaths=[...atlasImages().keys()];
  const paper=EXPLORE_SPRITES.retina,paths=paper?[...basePaths,...Object.keys(paper.pages),...Object.keys(paper.fallbackPages)]:basePaths;
  if(EXPLORE_SPRITES.provenance?.paintedVersion===4){
    const r=JSON.parse(readFileSync(new URL('../documentation/explore-painted-source-receipts.json',import.meta.url)));
    assert.deepEqual(basePaths.slice().sort(),[...r.bodyPages,...r.shadowPages].map(p=>p.path).sort());
    if(paper)assert.deepEqual(paths.slice().sort(),[...r.bodyPages,...r.shadowPages,...r.paperRetinaPages,...r.paperFallbackPages].map(p=>p.path).sort());
  }else assert.equal(paths.length,14);
  for(const path of paths){
    const b=readFileSync(fileURLToPath(new URL(path,root)));
    const tags=[];let i=12;assert.equal(b.readUInt32LE(4)+8,b.length);
    while(i<b.length){
      assert.ok(i+8<=b.length,path);
      tags.push(b.toString('ascii',i,i+4));const n=b.readUInt32LE(i+4);
      i+=8+n+(n%2);assert.ok(i<=b.length,path);
    }
    assert.equal(tags.filter(tag=>tag==='VP8L').length,1,path);
    assert.ok(!tags.some(tag=>['VP8 ','ANIM','ANMF'].includes(tag)),path);
  }
});
test('entry gate validates every real directional RGBA sprite and atlas rectangle',()=>{
  const images=atlasImages(),actors=EXPLORE_SPRITES.actors;
  assert.doesNotThrow(()=>validateSpriteAssets(actors,images));
  let decoded=0,encoded=0,shadowDecoded=0,shadowEncoded=0;
  for(const [path,im] of images){
    assert.ok(im.width<=2048&&im.height<=2048);
    if(path.includes('explore-shadow-')){
      assert.ok(im.width<=1024&&im.height<=1024);
      shadowDecoded+=4*im.width*im.height;shadowEncoded+=im.bytes;
    }else{decoded+=4*im.width*im.height;encoded+=im.bytes;}
  }
  // Reserve room for browser/GL surfaces and forest textures on a 496 MiB
  // low-end GPU. Check combined memory, including each mirror alias once.
  assert.ok(decoded<=80*1024*1024,'sprite decoded memory budget '+decoded);
  const paper=EXPLORE_SPRITES.retina;
  if(paper?.baseEncodedResidentCapBytes!=null){
    const actual=Object.fromEntries(Object.entries(paper.basePagesByActor).map(([n,paths])=>[n,paths.reduce((s,k)=>s+webpSize(k).bytes,0)]));
    const high=Math.max(...Object.keys(paper.pages).map(k=>webpSize(k).bytes));
    assert.equal(actual.cultivator+actual.boar,paper.baseStartupEncodedBytes);
    assert.equal(actual.cultivator+Math.max(actual.boar,actual.wolf,actual.tiger),paper.maxSingleArenaBaseEncodedBytes);
    assert.equal(high,paper.maxOptionalPageEncodedBytes);assert.equal(paper.baseEncodedResidentCapBytes+high,20*1024**2);
    assert.ok(paper.maxSingleArenaBaseEncodedBytes<=paper.baseEncodedResidentCapBytes);
    assert.equal(encoded,Object.values(actual).reduce((a,b)=>a+b,0));
  }else assert.ok(encoded<=20*1024*1024,'sprite transfer budget '+encoded);
  assert.ok(shadowDecoded<=20*1024*1024,'pose shadow decoded budget '+shadowDecoded);
  assert.ok(shadowEncoded<=3*1024*1024,'pose shadow transfer budget '+shadowEncoded);
});
test('missing or mismatched atlases cannot enter active gameplay',()=>{
  const images=atlasImages(),actors=EXPLORE_SPRITES.actors;
  const clip=actors.cultivator.animations.attack.directions.N;
  const path=clip.frames[0].image??clip.image;
  const missing=new Map(images);missing.delete(path);
  assert.throws(()=>validateSpriteAssets(actors,missing),/Missing decoded exploration atlas/);
  const stale=new Map(images);stale.set(path,{width:1,height:1});
  assert.throws(()=>validateSpriteAssets(actors,stale),/Invalid exploration sprite crop/);
  const malformed=structuredClone(actors);malformed.wolf.animations.walk.directions.W.cycleGroundPixels=0;
  assert.throws(()=>validateSpriteAssets(malformed,images),/Invalid exploration stride/);
});
test('camera safety envelope covers every player crop including all sword strike positions',()=>{
  const a=EXPLORE_SPRITES.actors.cultivator;
  assert.deepEqual(playerViewEnvelope(a),PLAYER_VIEW_ENVELOPE);
  for(const animation of Object.values(a.animations))for(const clip of Object.values(animation.directions))
    for(const f of clip.frames){
      assert.ok(f.pivotY*a.scale+3<=PLAYER_VIEW_ENVELOPE.above+1e-9);
      assert.ok((f.h-f.pivotY)*a.scale+3<=PLAYER_VIEW_ENVELOPE.below+1e-9);
    }
});

test('v3 illustrated sprites use genuine five-facing animation assets and exactly mirrored opposite headings',()=>{
  assert.equal(EXPLORE_SPRITES.version,3);
  const views={N:'north',NE:'back',E:'east',SE:'front',S:'south',SW:'front',W:'east',NW:'back'};
  const mirrors={SW:'SE',W:'E',NW:'NE'};
  for(const [name,actor] of Object.entries(EXPLORE_SPRITES.actors))for(const [motion,animation] of Object.entries(actor.animations)){
    const clips=animation.directions,receipt=clip=>JSON.stringify(clip.frames.map(f=>[f.image??clip.image,f.x,f.y,f.w,f.h,f.pivotX,f.pivotY]));
    const distinct=new Set();
    if(actor.paintedVersion===4){
      const required=motion==='idle'?6:motion==='attack'?10:8;
      assert.deepEqual(Object.keys(clips).sort(),Object.keys(views).sort());
      for(const [d,c] of Object.entries(clips)){
        assert.ok(c.frames.length>=required);assert.equal(c.projectionView,c.mirrorOf??d);assert.equal(c.flipX,Boolean(c.mirrorOf));
        assert.equal(c.frames[0].phase,0);assert.ok(c.frames.slice(1).every((f,i)=>f.phase>c.frames[i].phase));
        if(c.loop)assert.ok(c.frames.at(-1).phase<1);else assert.equal(c.frames.at(-1).phase,1);
        for(const f of c.frames){
          assert.ok((f.image??c.image).startsWith('art/explore/explore-'+name+(actor.paperRigVersion?'-v5paper-':'-v4paint-')));
          assert.ok(f.shadow.image.startsWith(actor.paperRigVersion?'art/explore/explore-shadow-v5-paper-':'art/explore/explore-shadow-v3-painted-'));
        }
        if(c.mirrorOf){assert.equal(c.mirrorOf,mirrors[d]);assert.equal(receipt(c),receipt(clips[c.mirrorOf]));}
        else distinct.add(receipt(c));
      }
      assert.ok(['direct-illustration','articulated-painted-2d','mixed-painted-2d'].includes(actor.sourceMethod));assert.ok(distinct.size>=5,name+' '+motion+' genuine painted views');
      continue;
    }
    for(const [direction,clip] of Object.entries(clips)){
      assert.equal(actor.sourceMethod,'direct-illustration');
      assert.ok(clip.frames.length>=(motion==='idle'?6:8));
      assert.equal(clip.frames[0].phase,0);
      assert.ok(clip.frames.slice(1).every((f,i)=>f.phase>clip.frames[i].phase));
      if(clip.loop)assert.ok(clip.frames.at(-1).phase<1);
      else assert.equal(clip.frames.at(-1).phase,1);
      assert.equal(clip.projectionView,views[direction],name+' '+motion+' '+direction);
      assert.equal(clip.flipX,Object.hasOwn(mirrors,direction));
      for(const f of clip.frames)assert.ok((f.image??clip.image).startsWith('art/explore/explore-'+name+'-v3-'));
      if(Object.hasOwn(mirrors,direction)){
        const original=clips[mirrors[direction]];
        assert.equal(receipt(clip),receipt(original));
        assert.deepEqual(clip.frames.map(f=>f.phase),original.frames.map(f=>f.phase));
        assert.equal(clip.fps,original.fps);assert.equal(clip.cycleGroundPixels,original.cycleGroundPixels);
      }else distinct.add(receipt(clip));
    }
    assert.equal(distinct.size,5,name+' '+motion+' must have five different source view sequences');
  }
});

test('individually illustrated timing selects real nearest annotated poses, wraps and never blends',async()=>{
  const {sampleIllustratedPose}=await import('../src/explore/render.mjs');
  const clip={loop:true,frames:[0,.07,.24,.43,.57,.71,.84,.95].map(phase=>({phase}))};
  assert.equal(sampleIllustratedPose(.04,clip,100).index,1);
  assert.equal(sampleIllustratedPose(.985,clip,100).index,0);
  assert.ok(Math.abs(sampleIllustratedPose(.985,clip,100).offset+1.5)<1e-10);
  assert.equal(sampleIllustratedPose(.96,clip,100).index,7);
  assert.ok(Math.abs(sampleIllustratedPose(.96,clip,100).offset-1)<1e-10);
  const strike={loop:false,frames:[0,.12,.3,.43,.5,.67,.84,1].map(phase=>({phase}))};
  assert.equal(sampleIllustratedPose(.49,strike).index,4);
  assert.equal(sampleIllustratedPose(1,strike).index,7);
  const legacy={loop:true,frames:Array.from({length:8},()=>({}))};
  const old=sampleIllustratedPose(.99,legacy,100);assert.equal(old.index,0);assert.ok(Math.abs(old.offset+1)<1e-10);
});

test('paper-native base and optional Retina catalog reference exact corresponding poses without all-page GPU residency',()=>{
  const r=EXPLORE_SPRITES.retina;if(!r)return;
  const a=EXPLORE_SPRITES.actors;assert.doesNotThrow(()=>validatePaperRetina(a,r));
  assert.equal(r.poolDecodedBytes+r.fallbackDecodedBytes,80*1024**2);
  const metadata={...r.basePages,...r.pages,...r.fallbackPages};
  for(const [path,m] of Object.entries(metadata)){
    const d=webpSize(path);assert.equal(d.width,m.w);assert.equal(d.height,m.h);assert.equal(d.bytes,m.encoded);
  }
  const staticImages=atlasImages();
  for(const p of Object.keys(r.basePages))staticImages.delete(p);
  assert.doesNotThrow(()=>validateSpriteAssets(a,staticImages,r.basePages));
  const bad=structuredClone(r);bad.poolDecodedBytes++;
  assert.throws(()=>validatePaperRetina(a,bad),/Invalid paper Retina tier memory/);
});

test('all exact optional Retina pages are packaged but never part of city startup',()=>{
 const paper=EXPLORE_SPRITES.retina;if(!paper)return;
 const names=[...Object.keys(paper.pages),...Object.keys(paper.fallbackPages)];
 assert.ok(names.length>0);
 for(const name of names){assert.ok(EXPLORE_ART.includes(name),name);assert.ok(!REQUIRED_ART.includes(name),name);}
});

test('paper manifest admission independently rejects missing clip/pose/page proof before any decode',()=>{
  const suffix='a'.repeat(12),hash='a'.repeat(64);
  const base='art/explore/explore-test-v5paper-0-'+suffix+'.webp',hi='art/explore/explore-test-paper-retina-idle-S-0-'+suffix+'.webp',fallback='art/explore/explore-paper-fallback-0-'+suffix+'.webp';
  const page={w:100,h:100,encoded:512,sha256:hash};
  const posed={x:2,y:2,w:15,h:20,pivotX:7,pivotY:18};
  const high={...posed,image:hi,scale:1/2.6},foot={...posed,image:fallback,scale:1,shadow:{image:'shadow'}};
  const dirs=['S','SE','E','NE','N','NW','W','SW'];
  const actor={scale:1,paperRigVersion:1,paperFallback:Object.fromEntries(dirs.map(d=>[d,foot])),
      animations:{idle:{directions:Object.fromEntries(dirs.map(d=>[d,{retinaPages:[hi],frames:[{...posed,image:base,retina:high}]}]))}}};
  const a={test:actor},q={density:2.6,basePages:{[base]:page},basePagesByActor:{test:[base]},pages:{[hi]:page},fallbackPages:{[fallback]:page},
      baseDecodedBytes:40000,fallbackDecodedBytes:40000,poolDecodedBytes:80*1024**2-40000};
  assert.equal(validatePaperRetina(a,q),q);
  const bad=structuredClone(a);bad.test.animations.idle.directions.S.retinaPages=[];
  assert.throws(()=>validatePaperRetina(bad,q),/Incomplete paper Retina clip/);
  const warped=structuredClone(a);warped.test.animations.idle.directions.N.frames[0].retina.pivotY=21;
  assert.throws(()=>validatePaperRetina(warped,q),/Invalid corresponding/);
  const orphan=structuredClone(q);orphan.pages['art/explore/explore-test-paper-retina-idle-E-1-'+suffix+'.webp']=page;
  assert.throws(()=>validatePaperRetina(a,orphan),/Unexpected orphaned/);
});
