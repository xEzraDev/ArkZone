import test from 'node:test';
import assert from 'node:assert/strict';
import {advancePaintDeadline,resolveSpriteFrame} from '../src/explore/render.mjs';
import {EXPLORE_SPRITES as manifest} from '../src/explore/sprites.mjs';
test('non-divisible refresh rates retain the full paint budget without overpainting',()=>{
  for(const hz of [30,60,120])for(const refresh of [24,30,45,50,60,72,75,90,100,120,144,165,240]){
    let deadline=-Infinity,paints=0,last=-Infinity;
    for(let i=0;i<refresh*5;i++){
      const t=i*1000/refresh,next=advancePaintDeadline(deadline,t,hz);
      if(next===null)continue;
      assert.ok(t>last);last=t;deadline=next;paints++;
    }
    assert.ok(Math.abs(paints-Math.min(hz,refresh)*5)<=1,`${refresh}/${hz}: ${paints}`);
  }
});
test('a duplicate clock stamp and a suspended tab do not create catch-up paints',()=>{
  let d=advancePaintDeadline(-Infinity,0,60);assert.equal(advancePaintDeadline(d,0,60),null);
  d=advancePaintDeadline(d,1250,60);assert.ok(d>1250&&d<1270);
  assert.equal(advancePaintDeadline(d,1250,60),null);
  assert.equal(advancePaintDeadline(d,1249.9,60),null);
});
test('late first paint of an in-progress sword strike matches an uninterrupted strike',()=>{
  const actor=manifest.actors.cultivator,clip=actor.animations.attack.directions.S;
  const images=new Map(clip.frames.map(f=>[f.image??clip.image,{}]));
  const entity={generation:1,x:0,y:0,moving:false,facingX:0,facingY:1,lastAttackAtMs:200,attackUntilMs:450};
  let prev=null;
  const pick=(time,p)=>resolveSpriteFrame({actors:manifest.actors,images},entity,true,{elapsedMs:time},p,time,time);
  for(let t=200;t<=400;t+=10)prev=pick(t,prev);
  const cold=pick(400,null);assert.equal(cold.start,200);assert.equal(cold.frameIndex,prev.frameIndex);
  assert.ok(cold.frameIndex>=Math.floor(clip.frames.length*.7),'late resume must not replay the first pose');
});

test('compact GPU taps stay within the transparent atlas gutter and retain original texels at native size',async()=>{
  const {minificationHalfOffset}=await import('../src/explore/render.mjs');
  for(let ratio=.05;ratio<12;ratio+=.025){
    const offset=minificationHalfOffset(ratio);
    assert.ok(offset>=0&&offset<=.5);
    if(ratio<=1.25)assert.equal(offset,0);
    if(ratio>=2)assert.equal(offset,.5);
  }
  // A 2-source-pixels-wide output footprint has an exact integral:
  // two linear sub-samples at +/-0.5 texel equal the covered box area.
  const source=[5,215,17,94,192,34,12];
  const sample=x=>{const k=Math.floor(x-.5),t=x-.5-k;return (1-t)*(source[k]??0)+t*(source[k+1]??0);};
  const offset=minificationHalfOffset(2);
  for(let c=1;c<6;c+=.017){
    let expected=0;
    for(let j=0;j<source.length;j++)expected+=source[j]*Math.max(0,Math.min(j+1,c+1)-Math.max(j,c-1))*.5;
    assert.ok(Math.abs(expected-(sample(c-offset)+sample(c+offset))*.5)<1e-10);
  }
});
