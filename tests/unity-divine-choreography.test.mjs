import test from 'node:test';
import assert from 'node:assert/strict';
import {sampleUnityDivineFrame as sample} from '../src/unity-divine-choreography.mjs';

const paid=(to,kind,elapsed,extra={})=>({
  realmTier:to,burst:Object.freeze({kind,fromTier:kind==='major'?to-1:to,toTier:to,elapsed}),...extra
});
test('source gather and fully open destination gate have native sprite anchors, half-extents and tints',()=>{
  const source=sample(paid(1,'major',.30)),first=source.rear[0];
  assert.equal(first.cell,3);assert.equal(first.x,265);
  assert.ok(Math.abs(first.y-(.995-.48-.03*Math.sin(.30*3.2))*580)<1e-9);
  assert.ok(Math.abs(first.rotation+.045*Math.sin(.30*2.1))<1e-12);
  assert.deepEqual(first.color.map(v=>Math.round(v*255)),[174,179,183]);
  const high=sample(paid(8,'major',2.35,{reduced:false}));
  // Main pigment is drawn after the subtle ink layer; no charge geometry
  // can accidentally flip the textured gate upside-down or halve its size.
  const gate=high.rear[1];
  assert.equal(gate.cell,0);assert.deepEqual(gate.color.map(v=>Math.round(v*255)),[255,242,193]);
  assert.ok(Math.abs(gate.y-(.995-.48)*580)<1e-9);
  assert.ok(Math.abs(gate.h-2*580*(.57+.045))<1e-7);
  const collar=high.rear.find(q=>Math.abs(q.y-(.995-.84)*580)<1e-7);
  assert.equal(collar.cell,6);assert.ok(collar.rotation>0);
});
test('low tier retains motifs, omits secondary trails, and never exceeds native quad budget',()=>{
 for(const kind of ['major','minor'])for(let to=1;to<=8;to++){
   for(const tier of ['low','high'])for(let tick=0;tick<(kind==='major'?270:144);tick+=3){
     const frame=sample(paid(to,kind,tick/60,{tier}));
     assert.ok(frame.rear.length<=(tier==='low'?25:40));
     assert.ok(frame.core.r>0&&frame.core.r<29.5);
     for(const q of frame.rear){
       assert.ok(q.cell>=0&&q.cell<8&&q.cell!==4); // Front-only original plasma cell.
       assert.ok(q.w>0&&q.h>0&&Number.isFinite(q.rotation));
       assert.ok(q.alpha>0&&q.alpha<=1&&q.color.every(c=>c>=0&&c<=1));
       if(tier==='low')assert.notEqual(q.cell,5);
     }
   }
 }
 const cells=to=>sample(paid(to,'major',.35,{reduced:true,tier:'low'})).rear.map(q=>q.cell);
 assert.deepEqual(cells(1),[0,3,6,6]);assert.deepEqual(cells(5),[0,3,6,6,7]);
 assert.deepEqual(cells(8),[0,3,6,6,7,6]);
});
test('a paid replacement can start from the last displayed core without changing the previous receipt or pose',()=>{
 const previous=sample(paid(7,'major',1.18,{idleTime:4.2})).core;
 const before=structuredClone(previous);
 const burst=Object.freeze({kind:'major',fromTier:7,toTier:8,elapsed:0,coreFrom:previous,coreClockAtPlay:previous.clock});
 const initial=sample({realmTier:8,idleTime:5,burst});
 assert.deepEqual(initial.core,previous);assert.deepEqual(initial.rear,[]);
 const mid=sample({realmTier:8,idleTime:7,burst:{...burst,elapsed:1.75}});
 assert.ok(Math.abs(mid.core.clock-previous.clock-1.75*.60)<1e-12);
 assert.deepEqual(previous,before);
 const canonical=sample({realmTier:0});
 assert.throws(()=>{canonical.core.color[0]=1;},TypeError);
});
