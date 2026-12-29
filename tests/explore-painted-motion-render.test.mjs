import test from 'node:test';
import assert from 'node:assert/strict';
import {EXPLORE_SPRITES} from '../src/explore/sprites.mjs';
import {resolveSpriteFrame,weaponSlashGeometry,validateSpriteAssets,sampleIllustratedPose,hiltHitGlintGeometry,paintedPlayerGaitSpeed} from '../src/explore/render.mjs';

// Temporary geometry/motion contract tests. Once actual painted sources are
// installed, use their real core clips and weapon endpoints. Optional special
// strike control-flow is also exercised with a synthetic metadata-only fixture
// if those particular full-body painted sequences are not available.
const actor=structuredClone(EXPLORE_SPRITES.actors.cultivator);
actor.paintedVersion=4;actor.paintedMotionVersion=1;actor.movingStrikeVersion=1;
{
  const actualWeapon=Boolean(actor.animations.idle.directions.S.frames[0].weapon||actor.animations.idle.directions.S.frames[0].weaponVisibility==='occluded');
  for(const g of ['run','sprint']){
    if(actor.animations[g+'strike'])continue;
    const a=structuredClone(actor.animations[g]);
    for(const c of Object.values(a.directions))c.baseGait=g;
    actor.animations[g+'strike']=a;
  }
  for(const a of Object.values(actor.animations))for(const c of Object.values(a.directions))for(const f of c.frames){
    if(!actualWeapon)f.weapon={grip:[f.w*.44-f.pivotX,f.h*.32-f.pivotY],tip:[f.w*.8-f.pivotX,f.h*.47-f.pivotY]};
  }
}
const all={...EXPLORE_SPRITES.actors,cultivator:actor},images=new Map();
for(const a of Object.values(all))for(const an of Object.values(a.animations))for(const c of Object.values(an.directions))
  for(const f of c.frames){
    images.set(f.image??c.image,{path:f.image??c.image,width:2048,height:2048});
    if(f.shadow)images.set(f.shadow.image,{path:f.shadow.image,width:1024,height:1024});
  }
const assets={actors:all,images};
const dirFor=(x,y)=>Math.atan2(y,x);
const nominal=paintedPlayerGaitSpeed;
const entity=(o={})=>({generation:1,dead:false,moving:true,x:800,y:1450,visualDistance:0,visualSpeed:nominal('run'),
  facingX:1,facingY:0,moveX:1,moveY:0,lastAttackAtMs:null,attackUntilMs:0,...o});
const render=(e,prev,t)=>resolveSpriteFrame(assets,e,true,{elapsedMs:Math.floor(t/50)*50},prev,t,t);
function close(a,b,msg=''){assert.ok(Math.abs(a-b)<1e-10,msg||[a,b]);}
function eqPhase(a,b){
  assert.equal(a.gait,b.gait);assert.equal(a.frameIndex,b.frameIndex);close(a.gaitPhase,b.gaitPhase);close(a.cycleDistance,b.cycleDistance);
}
test('moving whole-body run and sprint strikes use the exact travel phase through attack entry/recovery',()=>{
  for(const gait of ['run','sprint']){
    const speed=nominal(gait),start=120,end=start+250;
    const path=t=>entity({x:800+t/1000*speed,visualDistance:t/1000*speed,visualSpeed:speed});
    let base=null,hitting=null;
    for(let t=0;t<=490;t+=10){
      const normal=path(t),hit={...normal,lastAttackAtMs:t>=start&&t<end?start:null,attackUntilMs:t>=start&&t<end?end:0,attackAimX:1,attackAimY:0};
      base=render(normal,base,t);hitting=render(hit,hitting,t);
      eqPhase(base,hitting);
      assert.equal(hitting.dir,'E');
      if(t>=start&&t<end){
        assert.equal(hitting.action,gait+'strike');
        assert.equal(hitting.attackVisual,'travel-aligned-strike');
      }else assert.equal(hitting.action,gait);
    }
  }
});
test('old hit aim stays locked even when movement turns; retreat and cross-travel hits retain the true gait',()=>{
  const speed=nominal('run'),move=entity({visualSpeed:speed,visualDistance:16});
  let p=render(move,null,100);
  const hit={...move,visualDistance:20,lastAttackAtMs:120,attackUntilMs:370,attackAimX:1,attackAimY:0};
  p=render(hit,p,120);assert.equal(p.action,'runstrike');assert.equal(p.attackDir,'E');
  p=render({...hit,facingX:-1,facingY:0,attackAimX:-1,attackAimY:0,moveX:-1,moveY:0,visualDistance:24},p,140);
  assert.equal(p.action,'run');assert.equal(p.dir,'W');assert.equal(p.attackDir,'E');assert.equal(p.attackVisual,'travel-preserving-hit');
  p=render({...hit,moveX:0,moveY:-1,visualDistance:28},p,160);
  assert.equal(p.action,'run');assert.equal(p.dir,'N');assert.equal(p.attackDir,'E');
  const almost={...hit,moveX:Math.cos(.47),moveY:Math.sin(.47),visualDistance:20};
  const off=render(almost,null,130);assert.equal(off.action,'run','actual travel/target angle outside allowed range must not force special strike');
});
test('slow walking/jogging hit stays true to travel and does not replace feet with stationary attack',()=>{
  for(const g of ['walk','jog']){
    const p=render(entity({visualSpeed:nominal(g),lastAttackAtMs:50,attackUntilMs:300,attackAimX:1,attackAimY:0}),null,100);
    assert.equal(p.action,g);assert.equal(p.attackVisual,'travel-preserving-hit');
  }
});
test('release mid-strike freezes traveled phase, then settles to idle without injecting a planted attack mid-window',()=>{
  let p=render(entity({lastAttackAtMs:100,attackUntilMs:350,attackAimX:1,attackAimY:0,visualDistance:8}),null,130);
  assert.equal(p.action,'runstrike');
  const heldPhase=p.gaitPhase;
  p=render(entity({moving:false,visualSpeed:0,moveX:0,moveY:0,lastAttackAtMs:100,attackUntilMs:350,visualDistance:8}),p,150);
  close(p.gaitPhase,heldPhase);
  p=render(entity({moving:false,visualSpeed:0,moveX:0,moveY:0,lastAttackAtMs:100,attackUntilMs:350,visualDistance:8}),p,220);
  assert.equal(p.action,'idle');assert.equal(p.locomoting,false);close(p.gaitPhase,heldPhase);
});
test('a genuinely stationary attack retains the paid aim and its full finite recovery sequence',()=>{
  const stopped=entity({moving:false,visualSpeed:0,moveX:0,moveY:0});
  let p=render(stopped,null,0),prev=-1,max=-1,phases=0;
  for(let t=50;t<300;t+=10){
    p=render({...stopped,lastAttackAtMs:50,attackUntilMs:300,attackAimX:t===50?0:1,attackAimY:t===50?-1:0},p,t);
    assert.equal(p.action,'attack');assert.equal(p.attackDir,'N');assert.equal(p.dir,'N');
    assert.ok(p.frameIndex>=prev);if(p.frameIndex!==prev)phases++;prev=p.frameIndex;max=p.frameCount-1;
  }
  assert.equal(prev,max);assert.ok(phases>=8);
});
test('painted sword crescent leading point lies on the actual projected blade and every ribbon point stays above boots',()=>{
  for(const a of Object.values(actor.animations))for(const c of Object.values(a.directions))for(let i=0;i<c.frames.length;i++){
    const f=c.frames[i],prev=c.frames[i===0?(c.loop?c.frames.length-1:0):i-1];
    if(f.weaponVisibility==='occluded'){assert.equal(f.weapon,null);continue;}
    if(f.weaponVisibility==='sheathed')continue;
    const x=800,y=1450,s=actor.scale,toWorld=w=>w?Object.fromEntries(['grip','tip'].map(k=>[k,[x+w[k][0]*s,y+w[k][1]*s]])):null;
    const sprite={drawX:x,drawY:y,weapon:toWorld(f.weapon),previousWeapon:toWorld(prev.weapon)};
    const q=weaponSlashGeometry(sprite,.4);
    // Native mesh has a hand well above ground; the only permissible null is
    // a degenerate projected blade or a grip below the ground clamp.
    if(!q){
      assert.ok(Math.hypot(sprite.weapon.tip[0]-sprite.weapon.grip[0],sprite.weapon.tip[1]-sprite.weapon.grip[1])<1e-6||
        sprite.weapon.grip[1]>=y-9);continue;
    }
    const [gx,gy]=q.grip,[tx,ty]=q.tip,[ax,ay]=q.anchor;const dx=tx-gx,dy=ty-gy;
    const projection=((ax-gx)*dx+(ay-gy)*dy)/(dx*dx+dy*dy);
    assert.ok(projection>0&&projection<=1+1e-9);
    assert.ok(Math.abs((ax-gx)*dy-(ay-gy)*dx)<1e-7,'leading corner must touch blade segment, never a ground point');
    for(const pt of [...q.outer,...q.inner])assert.ok(pt[1]<=q.groundY+1e-8&&pt.every(Number.isFinite));
  }
  assert.equal(weaponSlashGeometry({drawY:100,weapon:null}),null);
  assert.equal(weaponSlashGeometry({drawY:100,weapon:{grip:[20,80],tip:[20,80]}}),null);
});
test('entry gate rejects a moving strike whose authored stride or phase does not match its base gait',()=>{
  const bad=structuredClone(all);bad.cultivator.animations.runstrike.directions.S.frames[2].phase+=.005;
  assert.throws(()=>validateSpriteAssets(bad,images),/Invalid phase-locked moving strike/);
});

test('ordinary six-state painted hero hit keeps its real travel gait; blade effect can remain attached',()=>{
  const ordinary=structuredClone(actor);ordinary.movingStrikeVersion=0;
  delete ordinary.animations.runstrike;delete ordinary.animations.sprintstrike;
  const local={actors:{...all,cultivator:ordinary},images};
  const t=130,e=entity({visualSpeed:nominal('run'),lastAttackAtMs:100,attackUntilMs:350,attackAimX:1,attackAimY:0});
  const sprite=resolveSpriteFrame(local,e,true,{elapsedMs:100},null,t,t);
  assert.equal(sprite.action,'run');assert.equal(sprite.attackVisual,'travel-preserving-hit');
  const q=weaponSlashGeometry(sprite,.2);
  if(['sheathed','occluded'].includes(sprite.weaponVisibility)){assert.equal(q,null);const g=hiltHitGlintGeometry(sprite);if(g)assert.ok(g.anchor[1]+g.radius<=g.groundY+1e-8);}
  else{assert.ok(q);assert.ok(Math.max(...q.outer.map(p=>p[1]))<=sprite.drawY-9+1e-8);}
});
test('painted quadruped movement never replays a planted attack while chasing across the ground',()=>{
  const b=structuredClone(all.boar);b.paintedVersion=4;
  const local={actors:{...all,boar:b},images};
  const e=entity({species:'boar',mode:'chasing',visualSpeed:108,lastAttackAtMs:100,attackUntilMs:350});
  const sprite=resolveSpriteFrame(local,e,false,{elapsedMs:100},null,140,140);
  assert.ok(['sprint','jog','walk'].includes(sprite.action));assert.equal(sprite.attackVisual,'travel-preserving-hit');
  assert.equal(sprite.dir,'E');
});

test('nonuniform true painted inbetween keeps the original distance-based cycle and wraps without duplicate endpoint',()=>{
  const clip={loop:true,frames:[0,.125,.1875,.25,.375,.5,.625,.75,.875].map(phase=>({phase})),fps:11.25};
  const cycle=80;
  // New eighth-phase inbetween is a genuine actual sample at 0.1875; not
  // evenly spaced frame indices and not a time-stretched clip.
  assert.equal(sampleIllustratedPose(.17,clip,cycle).index,2);
  assert.equal(sampleIllustratedPose(.235,clip,cycle).index,3);
  assert.equal(sampleIllustratedPose(.97,clip,cycle).index,0);
  assert.equal(sampleIllustratedPose(0,clip,cycle).index,0);
  close(clip.fps/clip.frames.length,10/8);
  close(sampleIllustratedPose(.17,clip,cycle).offset,(.17-.1875)*cycle);
  close(sampleIllustratedPose(.97,clip,cycle).offset,(.97-1)*cycle);
});

test('explicit actually occluded painted sword emits no guessed slash and undocumented omission still rejects',()=>{
  const hidden=structuredClone(all),f=hidden.cultivator.animations.idle.directions.S.frames[0];
  f.weapon=null;f.weaponVisibility='occluded';
  assert.doesNotThrow(()=>validateSpriteAssets(hidden,images));
  const r=resolveSpriteFrame({actors:hidden,images},entity({moving:false,visualSpeed:0,moveX:0,moveY:0,facingX:0,facingY:1}),true,{elapsedMs:0},null,0,0);
  assert.equal(r.weapon,null);assert.equal(weaponSlashGeometry(r,0),null);
  delete f.weaponVisibility;
  assert.throws(()=>validateSpriteAssets(hidden,images),/Invalid native weapon projection/);
  f.weaponVisibility='occluded';f.weapon={grip:[0,-30],tip:[20,-30]};
  assert.throws(()=>validateSpriteAssets(hidden,images),/Invented visible endpoints/);
});

test('sheathed sword never creates a blade arc; only actual visible hilt can glint above ground',()=>{
  const e={drawY:200,weapon:{grip:[70,150],tip:[110,185]},weaponVisibility:'sheathed',weaponGrip:[70,150]};
  assert.equal(weaponSlashGeometry(e,0),null);
  const g=hiltHitGlintGeometry(e);assert.deepEqual(g.anchor,e.weaponGrip);assert.ok(g.radius<=4.5&&g.anchor[1]+g.radius<=g.groundY);
  assert.equal(hiltHitGlintGeometry({...e,weaponVisibility:'drawn'}),null);
  assert.equal(hiltHitGlintGeometry({...e,weaponVisibility:'occluded',weapon:null,weaponGrip:null}),null);
  const hiddenTip={...e,weapon:null,weaponVisibility:'occluded',weaponGrip:[80,158]};
  assert.equal(weaponSlashGeometry(hiddenTip,0),null);assert.deepEqual(hiltHitGlintGeometry(hiddenTip).anchor,hiddenTip.weaponGrip);
  assert.equal(hiltHitGlintGeometry({...e,weaponGrip:[70,199]}),null);
});

test('every true painted gait reachable at existing movement intensity, same speed in all eight directions',()=>{
  for(const gait of ['walk','jog','run','sprint']){
    const speed=nominal(gait);assert.ok(speed>0&&speed<=220);
    let before=null,dist=0;
    for(let i=0;i<8;i++){
      const heading=i*Math.PI/4;dist+=speed*.2;
      before=render(entity({visualSpeed:speed,visualDistance:dist,moveX:Math.cos(heading),moveY:Math.sin(heading),facingX:Math.cos(heading),facingY:Math.sin(heading)}),before,i*200);
      assert.equal(before.gait,gait);
    }
  }
  assert.equal(nominal('sprint'),220);
});

test('a real beast stop-and-attack must display the planted strike after actual chase distance settles',()=>{
  const local={actors:all,images};
  for(const species of ['boar','wolf','tiger']){
    const e=entity({species,mode:'chasing',visualSpeed:108,visualDistance:10});
    let p=resolveSpriteFrame(local,e,false,{elapsedMs:100},null,100,100);
    // The presentation can still be interpolating the last actual chase
    // tick at the instant that the simulation records the paid attack.
    const hit={...e,mode:'attacking',lastAttackAtMs:120,attackUntilMs:420,
      attackAimX:0,attackAimY:1,visualDistance:14};
    p=resolveSpriteFrame(local,hit,false,{elapsedMs:120},p,120,120);
    assert.notEqual(p.action,'attack');assert.equal(p.attackVisual,'travel-preserving-hit');
    const settled={...hit,moving:false,visualSpeed:0,facingX:0,facingY:1};
    p=resolveSpriteFrame(local,settled,false,{elapsedMs:130},p,130,130);
    assert.equal(p.action,'attack');assert.equal(p.dir,'S');assert.equal(p.attackVisual,'stationary');
    const held=p.gaitPhase;
    p=resolveSpriteFrame(local,settled,false,{elapsedMs:200},p,200,200);
    assert.equal(p.action,'attack');close(p.gaitPhase,held);
    // A genuine retreating/chasing step during the paid window cannot
    // drag the stationary art along the ground.
    p=resolveSpriteFrame(local,{...hit,mode:'chasing',moveX:-1,moveY:0,visualDistance:20},false,{elapsedMs:240},p,240,240);
    assert.notEqual(p.action,'attack');assert.equal(p.dir,'W');
  }
});