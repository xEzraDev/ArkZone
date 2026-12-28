import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {SESSION_REALMS,createSessionProgression,advanceSessionRealm} from '../src/session-progression.mjs';
import {interiorGeometry} from '../src/interior-geometry.mjs';
import {registerReceipt,divineDuration,CORE,effectBounds} from '../src/unity-vfx-registration.mjs';
import {sampleUnityDivineFrame} from '../src/unity-divine-choreography.mjs';
test('the two exported Unity textures have original bytes/dimensions and no baked room, UI, or figure',async()=>{
 const expected=[['divine-atlas.png','582af2bb4bf4d96a9f893bd1f034c1c9c761e6a889a6fca48666a0f925c26f25',1024,512],['meditator-guard.png','c8867d07996622f4989a945fa7ef4076f883062def92b2e90032d165c2b45611',530,580]];
 for(const [name,hash,w,h] of expected){
   const bytes=await readFile(new URL('../public/art/vfx/'+name,import.meta.url));
   assert.equal(createHash('sha256').update(bytes).digest('hex'),hash);assert.equal(bytes.readUInt32BE(16),w);assert.equal(bytes.readUInt32BE(20),h);
 }
});
test('all eighty real progression receipts produce exactly one registered event with the correct source and destination',()=>{
 const p=createSessionProgression();let minor=0,major=0;
 for(const stage of SESSION_REALMS.slice(0,-1)){
   p.qi=stage.requiredQi+19;const payment=advanceSessionRealm(p),seq=stage.index+1;
   assert.ok(payment);assert.equal(p.qi,19);
   const receipt={...payment,sequence:seq},fx=registerReceipt(receipt,seq-1);
   assert.ok(fx);assert.equal(fx.fromTier,stage.tierIndex);assert.equal(fx.toTier,SESSION_REALMS[seq].tierIndex);
   assert.equal(registerReceipt(receipt,seq),null);
   assert.equal(registerReceipt({...receipt,kind:fx.kind==='major'?'minor':'major'},seq-1),null);
   if(fx.kind==='minor')minor++;else major++;
 }
 assert.deepEqual([major,minor],[8,72]);assert.equal(advanceSessionRealm(p),false);
});
test('idle core remains strictly local in all realms; only a paid event has a rear formation',()=>{
 const colors=new Set();
 for(let realmTier=0;realmTier<=8;realmTier++){
   const f=sampleUnityDivineFrame({realmTier,idleTime:2.3});assert.deepEqual(f.rear,[]);assert.deepEqual([f.core.x,f.core.y],[CORE.x,CORE.y]);
   colors.add(f.core.color.join(','));assert.ok(f.core.r>20&&f.core.r<29.5&&f.core.alpha>0);
   if(!realmTier)assert.deepEqual(f.core.color.map(v=>Math.round(v*255)),[174,179,183]);
 }assert.equal(colors.size,9);
});
test('native major gather changes source to destination; held gate evolves and paid formation retires on time',()=>{
 for(let to=1;to<=8;to++){
   for(const kind of ['major','minor'])for(const reduced of [false,true]){
     const from=kind==='minor'?to:to-1,end=divineDuration(kind,reduced)/1000;
     const sample=elapsed=>sampleUnityDivineFrame({realmTier:to,reduced,burst:{kind,fromTier:from,toTier:to,elapsed,duration:end}});
     const a=sample(reduced?.01:kind==='major'?.55:.37),b=sample(reduced?.5:kind==='major'?2.3:1.3);
     assert.ok(a.rear.length&&b.rear.length);assert.ok(b.rear.length<=40);
     if(reduced)assert.deepEqual(a,b);else assert.notDeepEqual(a.rear,b.rear);
     if(!reduced&&kind==='major')assert.notDeepEqual(a.core.color,b.core.color);
     assert.deepEqual(sample(end).rear,[]);
   }
 }
});
test('the idle GPU surface is tiny and both crops are bounded across breakpoints',()=>{
 for(const [w,h] of [[1920,880],[844,310],[390,740],[320,450]]){
  const g=interiorGeometry(w,h,150),i=effectBounds(g.figure,w,h,false),a=effectBounds(g.figure,w,h,true);
  assert.ok(i.w*i.h<w*h*.02);assert.ok(a.x>=0&&a.y>=0&&a.x+a.w<=w&&a.y+a.h<=h);
  assert.ok(i.x>=a.x&&i.y>=a.y&&i.x+i.w<=a.x+a.w&&i.y+i.h<=a.y+a.h);
 }
});
