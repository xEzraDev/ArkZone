import test from 'node:test';
import assert from 'node:assert/strict';
import {advanceEffectDeadline} from '../src/interior-scene.mjs';

test('active effect deadlines follow native 60/90/120/144/165/240 Hz without over-pacing or half-rate aliasing',()=>{
  for(const display of [60,90,120,144,165,240])for(const target of [60,120]){
    let due=0,draws=0;
    for(let i=0;i<display*3;i++){
      const t=i*1000/display,next=advanceEffectDeadline(due,t,1000/target);
      if(next!==due){due=next;draws++}
    }
    assert.ok(Math.abs(draws/3-Math.min(display,target))<=1,
      JSON.stringify({display,target,draws,hz:draws/3}));
  }
});
test('delayed active effect drops missed presentation samples and reset uses the current tier period',()=>{
  const period=1000/120,first=advanceEffectDeadline(0,100,period);
  assert.equal(advanceEffectDeadline(first,104,period),first);
  const resumed=advanceEffectDeadline(first,920,period);
  assert.ok(resumed>920&&resumed<=920+period+.8);
  assert.equal(advanceEffectDeadline(resumed,923,period),resumed);
  assert.equal(advanceEffectDeadline(resumed,923,1000/60,true),923+1000/60);
});
