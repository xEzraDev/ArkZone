import test from 'node:test';
import assert from 'node:assert/strict';
import {advancePresentationClock,sampleVisualEntity,stableDirectionFor,smoothPoseOffset,resolveSpriteFrame,cameraFor,paintedPlayerGaitSpeed,discardMotionHistoryOnClockReset} from '../src/explore/render.mjs';
import {EXPLORE_SPRITES} from '../src/explore/sprites.mjs';

const atlasImages=new Map();
for(const actor of Object.values(EXPLORE_SPRITES.actors))
  for(const anim of Object.values(actor.animations))
    for(const clip of Object.values(anim.directions)){
      atlasImages.set(clip.image,{name:clip.image});
      for(const frame of clip.frames)if(frame.image)atlasImages.set(frame.image,{name:frame.image});
    }
const assets={actors:EXPLORE_SPRITES.actors,images:atlasImages};
const entity=(over={})=>({generation:1,dead:false,moving:true,x:100,y:100,visualDistance:0,visualSpeed:220,
  facingX:1,facingY:0,moveX:1,moveY:0,lastAttackAtMs:null,attackUntilMs:0,...over});
const simState=t=>({elapsedMs:Math.floor(t/50)*50});

test('50ms model snapshots become a continuous collision-resolved world and distance track',()=>{
  let c=null,v=null,last=null;
  for(let i=0;i<=160;i++){
    const now=i*1000/60,elapsed=Math.floor((now+1e-7)/50)*50;
    c=advancePresentationClock(c,now,elapsed);
    const raw=elapsed*0.22;
    v=sampleVisualEntity(v,{...entity(),x:raw,y:0,distanceTravelled:raw},elapsed,c);
    assert.ok(v.x<=raw+1e-8&&v.x>=Math.max(0,raw-11)-1e-8);
    assert.ok(Math.abs(v.distance-v.x)<1e-8,'distance and x use same sample');
    if(last&&i>4)assert.ok(Math.abs(v.x-last.x-220/60)<1e-6,'steady 20Hz model movement must not pulse at 60Hz');
    last=v;
  }
  const frozenElapsed=Math.floor(160*1000/60/50)*50,raw=frozenElapsed*.22;
  for(let j=1;j<=6;j++){
    const now=(160+j)*1000/60;
    c=advancePresentationClock(c,now,frozenElapsed+j*50);
    v=sampleVisualEntity(v,{...entity({moving:false}),x:raw,y:0,distanceTravelled:raw},frozenElapsed+j*50,c);
    assert.ok(v.distance<=raw+1e-8);
  }
  // Hidden tab gap resets visual state, rather than extrapolating or playing
  // an invisible movement backlog.
  c=advancePresentationClock(c,c.now+3000,frozenElapsed+300);
  assert.equal(c.reset,true);
  v=sampleVisualEntity(v,{...entity({moving:false}),x:raw,y:0,distanceTravelled:raw},frozenElapsed+300,c);
  assert.equal(v.x,raw);assert.equal(v.distance,raw);
});
test('sticky eight-way direction does not flicker when joystick straddles a bin boundary',()=>{
  let dir='E';
  for(const degree of [18,21,24,21,24,19,25,20,24,20,25,22]){
    const angle=degree*Math.PI/180;
    dir=stableDirectionFor(Math.cos(angle),Math.sin(angle),dir);
    assert.equal(dir,'E');
  }
  const radians=35*Math.PI/180;dir=stableDirectionFor(Math.cos(radians),Math.sin(radians),dir);assert.equal(dir,'SE');
  const reverse=20*Math.PI/180;assert.equal(stableDirectionFor(Math.cos(reverse),Math.sin(reverse),dir),'SE');
  assert.equal(stableDirectionFor(1,0,dir),'E');
  assert.equal(stableDirectionFor(0,0,'NW'),'NW');
});
test('visual pose correction cannot jump by a full stride sample, even on wrap or turn',()=>{
  let previous={x:0,y:0};
  for(let i=0;i<90;i++){
    const target=i%2?{x:5,y:0}:{x:-5,y:3};
    const next=smoothPoseOffset(previous,target,1/60);
    assert.ok(Math.hypot(next.x-previous.x,next.y-previous.y)<=.65+1e-9);
    previous=next;
  }
  for(let i=0;i<60;i++)previous=smoothPoseOffset(previous,{x:0,y:0},1/60);
  assert.ok(Math.hypot(previous.x,previous.y)<.01);
});
test('sprite frames retain stable labels, monotonic attack poses, and an attack heading lock',()=>{
  let previous=null,visibleAttack=[];
  for(let i=0;i<60;i++){
    const t=i*1000/60;
    const isAttack=t>=200&&t<450;
    const grounded=Boolean(EXPLORE_SPRITES.actors.cultivator.paintedMotionVersion);
    const e=entity({x:grounded?100:100+t*.22,y:100,visualDistance:grounded?0:t*.22,
      ...(grounded?{moving:false,visualSpeed:0,moveX:0,moveY:0}:{}),
      facingX:isAttack&&i%2===0?-1:1,
      facingY:isAttack&&i%2===0?0:1,
      lastAttackAtMs:isAttack?200:null,attackUntilMs:isAttack?450:0});
    const sprite=resolveSpriteFrame(assets,e,true,simState(t),previous,t,t);
    assert.ok(sprite.frame&&sprite.image);
    assert.equal(sprite.labelHeight,EXPLORE_SPRITES.actors.cultivator.displayHeight);
    if(previous)assert.ok(Math.hypot(sprite.displayOffset.x-previous.displayOffset.x,sprite.displayOffset.y-previous.displayOffset.y)<=.65+1e-9);
    if(isAttack)visibleAttack.push({dir:sprite.dir,index:sprite.frameIndex});
    previous=sprite;
  }
  const attackFrameCount=EXPLORE_SPRITES.actors.cultivator.animations.attack.directions[visibleAttack[0].dir].frames.length;
  assert.ok(attackFrameCount>=8);
  assert.ok(new Set(visibleAttack.map(f=>f.index)).size>=Math.min(10,attackFrameCount),'fractional presentation clock should expose the genuinely illustrated attack poses, not only 20Hz model ticks');
  if(EXPLORE_SPRITES.actors.cultivator.animations.attack.directions[visibleAttack[0].dir].frames[0].phase!==undefined)
    assert.equal(visibleAttack.at(-1).index,attackFrameCount-1,'painted recovery pose must be visible before the attack window closes');
  assert.equal(new Set(visibleAttack.map(f=>f.dir)).size,1);
  for(let i=1;i<visibleAttack.length;i++)assert.ok(visibleAttack[i].index>=visibleAttack[i-1].index);
});
test('full native terminal recovery is presented even at 30Hz, without extending the paid attack window',()=>{
  if(!EXPLORE_SPRITES.actors.cultivator.paperRigVersion)return;
  for(const hz of [30,60,120]){
    let prev=null,poses=[];const attackAt=100,attackUntil=350;
    for(let i=0;i<Math.ceil(.5*hz);i++){
      const t=i*1000/hz,active=t>=attackAt&&t<attackUntil;
      const e=entity({x:100,y:100,visualDistance:0,moving:false,visualSpeed:0,moveX:0,moveY:0,facingX:0,facingY:1,lastAttackAtMs:active?attackAt:null,attackUntilMs:active?attackUntil:0});
      const s=resolveSpriteFrame(assets,e,true,simState(t),prev,t,t);prev=s;
      if(active)poses.push(s.frameIndex);else if(t>=attackUntil)assert.notEqual(s.action,'attack');
    }
    assert.equal(poses.at(-1),EXPLORE_SPRITES.actors.cultivator.animations.attack.directions.S.frames.length-1,hz+' Hz');
  }
});
test('brief collision/input gaps cannot flash idle; a sustained stop freezes gait and settles once',()=>{
  let previous=null;
  for(let i=0;i<25;i++){
    const t=i*16;
    previous=resolveSpriteFrame(assets,entity({visualDistance:t*.22,x:100+t*.22}),true,simState(t),previous,t,t);
  }
  const phase=previous.gaitPhase,dist=previous.visualDistance,action=previous.action;
  for(let i=1;i<=4;i++){
    const t=384+i*16;
    previous=resolveSpriteFrame(assets,entity({moving:false,visualSpeed:0,visualDistance:dist,x:100+dist}),true,simState(t),previous,t,t);
    assert.equal(previous.action,action);assert.ok(Math.abs(previous.gaitPhase-phase)<1e-12);
  }
  const t=480;
  previous=resolveSpriteFrame(assets,entity({moving:false,visualSpeed:0,visualDistance:dist,x:100+dist}),true,simState(t),previous,t,t);
  assert.equal(previous.action,'idle');assert.ok(Math.abs(previous.gaitPhase-phase)<1e-12);
  const revived=resolveSpriteFrame(assets,entity({generation:2,moving:false,visualDistance:0}),true,simState(t+16),previous,t+16,t+16);
  assert.equal(revived.gaitPhase,0);assert.deepEqual(revived.displayOffset,{x:0,y:0});
});
test('micro-variation near a projected gait speed boundary does not switch clips repeatedly',()=>{
  let previous=null,dist=0,gaits=[];
  for(let i=0;i<90;i++){
    const t=i*16,speed=i<6?180:i%2?189:207;
    dist+=speed*.016;
    previous=resolveSpriteFrame(assets,entity({visualSpeed:speed,visualDistance:dist}),true,simState(t),previous,t,t);
    gaits.push(previous.gait);
  }
  if(!EXPLORE_SPRITES.actors.cultivator.paintedVersion)assert.equal(gaits[0],'jog');
  else{
    const scored=['walk','jog','run','sprint'].map(g=>[g,Math.abs(Math.log(180/paintedPlayerGaitSpeed(g)))]);
    scored.sort((a,b)=>a[1]-b[1]);assert.equal(gaits[0],scored[0][0]);
  }
  assert.ok(new Set(gaits).size<=2);
  assert.ok(gaits.slice(8).every(name=>name===gaits[8]),'threshold wiggle must not thrash jog/run');
});
test('fixed short landscape framing deliberately leaves room for the player head and HUD',()=>{
  const map={width:3072,height:2048},width=568,height=320,insets={top:65,bottom:20};
  const camera=cameraFor({map,width,height,touch:true,insets,player:{x:1536,y:1024}});
  const foot=(1024-camera.y)*camera.scale;
  assert.equal(camera.scale,.82);
  assert.ok(foot-96*camera.scale-26>=65-1e-6&&foot+28*camera.scale<=height-insets.bottom+1e-6);
  const normal=cameraFor({map,width:1280,height:720,player:{x:1536,y:1024}});
  assert.equal(normal.scale,.98);
  assert.ok(Math.abs((1024-normal.y)*normal.scale-720*.52)<1e-6);
});

test('skipped model ticks never visually interpolate a shortcut through a blocked corner',()=>{
  const first=sampleVisualEntity(null,entity({x:0,y:0,distanceTravelled:0}),0,{reset:false,sampleMs:0});
  const step={x:10,y:0,distance:10,ms:50,generation:1,dead:false};
  const final=entity({x:10,y:10,distanceTravelled:20,previousStep:step});
  const legal=(a,b)=>a.x===b.x||a.y===b.y;
  const measured=sampleVisualEntity(first,final,100,{reset:false,sampleMs:75},legal);
  assert.equal(measured.x,10);assert.equal(measured.y,5);assert.equal(measured.distance,15);
  const withoutStep=sampleVisualEntity(first,{...final,previousStep:null},100,{reset:false,sampleMs:75},legal);
  assert.equal(withoutStep.x,10);assert.equal(withoutStep.y,10);assert.equal(withoutStep.distance,20);
  const allClear=sampleVisualEntity(first,final,100,{reset:false,sampleMs:75},()=>true);
  assert.equal(allClear.x,7.5);assert.equal(allClear.y,7.5);assert.equal(allClear.distance,15);
});

test('long render stall snaps actual position but preserves same actor distance phase, heading and latest real movement speed',()=>{
  const actor=EXPLORE_SPRITES.actors.cultivator;
  const speed=actor.paintedVersion===4?paintedPlayerGaitSpeed('walk'):80;
  let c=advancePresentationClock(null,100,100),v=sampleVisualEntity(null,entity({x:100,y:100,distanceTravelled:0}),100,c);
  c=advancePresentationClock(c,150,150);
  const e1=entity({x:100,y:100+speed*.05,distanceTravelled:speed*.05,facingX:0,facingY:1});
  v=sampleVisualEntity(v,e1,150,c);
  const make=(e,x)=>({...e,x:x.x,y:x.y,moving:x.moving,visualSpeed:x.visualSpeed,visualDistance:x.distance,moveX:x.moveX,moveY:x.moveY});
  let pose=resolveSpriteFrame(assets,make(e1,v),true,{elapsedMs:150},null,150,150);
  const prior=pose,priorClock=c;
  // An actual active movement goes on during a compositor/readback stall;
  // its final model tick is already collision-resolved and authoritative.
  const e2=entity({x:100,y:100+speed*.20,distanceTravelled:speed*.20,facingX:1,facingY:0,
    previousStep:{x:100,y:100+speed*.15,distance:speed*.15,ms:250,generation:1,dead:false}});
  c=advancePresentationClock(c,550,300);
  assert.ok(c.reset);assert.equal(discardMotionHistoryOnClockReset(priorClock,c),false);
  v=sampleVisualEntity(v,e2,300,c);
  assert.equal(v.x,e2.x);assert.equal(v.y,e2.y);assert.ok(Math.abs(v.visualSpeed-speed)<1e-8);
  assert.equal(v.moveX,0);assert.ok(Math.abs(v.moveY-1)<1e-8);
  pose=resolveSpriteFrame(assets,make(e2,v),true,{elapsedMs:300},prior,300,550);
  assert.equal(pose.dir,'S');assert.equal(pose.gait,prior.gait);
  const expected=(prior.gaitPhase+(v.distance-prior.visualDistance)/pose.cycleDistance)%1;
  assert.ok(Math.abs(pose.gaitPhase-expected)<1e-8,'same actor phase must continue by exact actual distance across presentation-only stall');
  const rewind=advancePresentationClock(c,560,0);assert.equal(discardMotionHistoryOnClockReset(c,rewind),true);
});
