import test from 'node:test';
import assert from 'node:assert/strict';
import {Buffer} from 'node:buffer';
import {decodeCollisionMask,maskContainsPoint,maskContainsSegment,validateCollisionRegistration} from '../src/explore/pixel-collision.mjs';
import {canOccupyExplorePoint,canTraverseExploreSegment,createExploreModel,EXPLORE_RULES} from '../src/explore/model.mjs';

function makeMask(width,height,scale,predicate){
  const words=[];
  for(let y=0;y<height;y++){
    const pairs=[];
    for(let x=0;x<width;){
      if(!predicate(x,y)){x++;continue;}
      const start=x;while(x<width&&predicate(x,y))x++;
      pairs.push(start,x);
    }
    words.push(pairs.length/2,...pairs);
  }
  const bytes=Buffer.alloc(words.length*2);
  words.forEach((w,i)=>bytes.writeUInt16LE(w,2*i));
  return Object.freeze({width,height,scale,rows:bytes.toString('base64')});
}
const point=(x,y)=>({x,y});
test('source-grid row registration; mask overrides previous generous polygon and uses exact half-open texels',()=>{
  const mask=makeMask(8,6,2,(x,y)=>x!==3||y!==2);
  const map={width:16,height:12,collisionMask:mask,walkable:[{x:0,y:0,width:16,height:12}],obstacles:[]};
  validateCollisionRegistration(map);
  assert.equal(decodeCollisionMask(mask),decodeCollisionMask(mask),'one immutable decode per asset');
  assert.ok(!maskContainsPoint(mask,6.1,4.1));assert.ok(!maskContainsPoint(mask,6,4));
  assert.ok(maskContainsPoint(mask,8,4));assert.ok(maskContainsPoint(mask,6,6));
  assert.ok(!maskContainsPoint(mask,16,6));assert.ok(!maskContainsPoint(mask,4,12));
  assert.ok(!canOccupyExplorePoint(map,7,5,0),'pixel hole must override permissive old polygon');
  assert.ok(canOccupyExplorePoint(map,10,8,1));
  assert.throws(()=>validateCollisionRegistration({...map,width:17}),/align/);
  assert.throws(()=>decodeCollisionMask({...mask,rows:mask.rows.slice(0,8)}),/Missing|Truncated/);
  assert.throws(()=>decodeCollisionMask({...mask,rows:Buffer.from([1,0,5,0,4,0]).toString('base64')}),/Invalid/);
});
test('circle cannot swallow a one-pixel hole, cross blocked diagonal corners or skip a thin wall between endpoints',()=>{
  const hole=makeMask(40,30,2,(x,y)=>!(x===20&&y===15));
  assert.ok(!maskContainsPoint(hole,40,30,6));
  assert.ok(!maskContainsPoint(hole,47,31,6)); // radius overlaps obstacle interior by 1px
  assert.ok(maskContainsPoint(hole,48,31,6)); // exact tangent
  const wall=makeMask(40,30,2,x=>x!==20);
  assert.ok(maskContainsPoint(wall,30,30,8));assert.ok(maskContainsPoint(wall,51,30,8));
  assert.ok(!maskContainsSegment(wall,30,30,51,30,8));
  assert.ok(!maskContainsSegment(wall,30,30,51,30,0));
  assert.ok(!maskContainsSegment(hole,31,22,50,40,3)); // diagonal through one texel
  assert.ok(maskContainsSegment(hole,15,12,27,23,3));
});
test('narrow corridor accepts only fitting radius, exact tangent movement, and detects one partially blocked corner',()=>{
  const path=makeMask(50,30,2,(x,y)=>y>=7&&y<21);
  assert.ok(maskContainsPoint(path,40,28,14));assert.ok(!maskContainsPoint(path,40,28,14.01));
  assert.ok(maskContainsSegment(path,16,28,84,28,14));
  assert.ok(!maskContainsSegment(path,16,28,84,28.1,14));
  const corner=makeMask(50,30,2,(x,y)=>y>=7&&y<21&&!(x===22&&y===7));
  assert.ok(!maskContainsSegment(corner,16,28,84,28,14));
});
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function ptSegSq(p,a,b){
  const dx=b.x-a.x,dy=b.y-a.y,t=clamp(((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1),0,1);
  return (p.x-a.x-t*dx)**2+(p.y-a.y-t*dy)**2;
}
function cross(a,b,c){return (b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);}
function crosses(a,b,c,d){
  if(Math.max(Math.min(a.x,b.x),Math.min(c.x,d.x))>Math.min(Math.max(a.x,b.x),Math.max(c.x,d.x))||
     Math.max(Math.min(a.y,b.y),Math.min(c.y,d.y))>Math.min(Math.max(a.y,b.y),Math.max(c.y,d.y)))return false;
  return cross(a,b,c)*cross(a,b,d)<=0&&cross(c,d,a)*cross(c,d,b)<=0;
}
function minSegmentToRectSq(a,b,l,t,r,z){
  const inside=p=>p.x>=l&&p.x<=r&&p.y>=t&&p.y<=z;
  if(inside(a)||inside(b))return 0;
  const corners=[point(l,t),point(r,t),point(r,z),point(l,z)];
  let min=Infinity;
  for(let i=0;i<4;i++){
    const c=corners[i],d=corners[(i+1)%4];
    if(crosses(a,b,c,d))return 0;
    min=Math.min(min,ptSegSq(c,a,b),ptSegSq(d,a,b),ptSegSq(a,c,d),ptSegSq(b,c,d));
  }
  return min;
}
function oracle(width,height,cells,a,b,r){
  if(Math.min(a.x,b.x)-r<0||Math.max(a.x,b.x)+r>width||Math.min(a.y,b.y)-r<0||Math.max(a.y,b.y)+r>height)return false;
  for(let y=0;y<height;y++)for(let x=0;x<width;x++)if(!cells[y*width+x]&&minSegmentToRectSq(a,b,x,y,x+1,y+1)<r*r-1e-10)return false;
  return true;
}
test('analytical row-capsule sweeps agree with independent brute blocked-cell rectangle geometry on 7000 seeded trajectories',()=>{
  let s=0x8badf00d;const rnd=()=>{s^=s<<13;s^=s>>>17;s^=s<<5;return (s>>>0)/4294967296;};
  let accepted=0,rejected=0;
  for(let k=0;k<7;k++){
    const w=26,h=20,cells=Array.from({length:w*h},()=>rnd()>(k+1)*.019);
    const mask=makeMask(w,h,1,(x,y)=>cells[y*w+x]);
    for(let n=0;n<1000;n++){
      const a=point(rnd()*w,rnd()*h),b=point(a.x+(rnd()-.5)*10,a.y+(rnd()-.5)*10),r=.025+rnd()*2;
      const expected=oracle(w,h,cells,a,b,r),result=maskContainsSegment(mask,a.x,a.y,b.x,b.y,r);
      assert.equal(result,expected,JSON.stringify({a,b,r,k,n}));
      assert.equal(maskContainsSegment(mask,b.x,b.y,a.x,a.y,r),result,'reverse sweep symmetry');
      assert.equal(maskContainsPoint(mask,a.x,a.y,r),oracle(w,h,cells,a,a,r),'stationary disk');
      if(result)accepted++;else rejected++;
    }
  }
  assert.ok(accepted>300&&rejected>300);
});
test('mask sweep respects a concave arena leash even if every art pixel is walkable',()=>{
  const mask=makeMask(100,100,2,()=>true),map={width:200,height:200,collisionMask:mask,obstacles:[]};
  const zone={points:[point(20,20),point(180,20),point(180,180),point(110,180),point(110,80),point(90,80),point(90,180),point(20,180)]};
  assert.ok(canOccupyExplorePoint(map,60,130,14,zone));assert.ok(canOccupyExplorePoint(map,140,130,14,zone));
  assert.ok(!canTraverseExploreSegment(map,60,130,140,130,14,zone));
  assert.ok(canTraverseExploreSegment(map,60,130,60,50,14,zone));
  assert.ok(canTraverseExploreSegment(map,60,50,140,50,14,zone));
});
function obstacleMap(){
  const zone=(id,species,x)=>({id,species,x:x,y:60,width:220,height:170,spawns:[point(x+35,120),point(x+80,87),point(x+174,87),point(x+80,188),point(x+174,188)]});
  const zones=[zone('boar','boar',300),zone('wolf','wolf',570),zone('tiger','tiger',840)];
  // Make a wide, straight player corridor with a single source-pixel tall
  // wall. The prior polygon would have admitted every point.
  const mask=makeMask(550,150,2,(x,y)=> !(x===65&&y<70));
  return {id:'pixel-fixture',width:1100,height:300,collisionMask:mask,entrance:point(45,110),zones,
    walkable:[{x:0,y:0,width:1100,height:300}],obstacles:[]};
}
test('actual model stops at mask wall under held WASD/huge-frame attempts; gait distance tracks resolved travel and stays still when blocked',()=>{
  const m=createExploreModel({map:obstacleMap(),stats:{hp:100,maxHp:100,attack:10,defense:5}});
  const p=m.state.player;
  m.setMove(1,0);m.stepTicks(100);
  assert.ok(p.x<116.01&&p.x>114.5,'body must stop at obstacle wall');
  assert.equal(p.y,110);
  const d=p.distanceTravelled;assert.ok(Math.abs(d-(p.x-45))<1e-7);
  m.stepTicks(30);assert.equal(p.distanceTravelled,d);
  assert.equal(m.advance(20),0);assert.equal(p.distanceTravelled,d);
  m.setMove(1,1);const x=p.x,y=p.y;m.stepTicks(25);
  assert.ok(p.y>y+45,'slide down the irregular wall and around its end');
  assert.ok(p.x>=x);assert.ok(canOccupyExplorePoint(obstacleMap(),p.x,p.y));
});

test('aggressive beast follows its exact mask route around a wall and reverses a validated path home after player leaves',()=>{
  const map=obstacleMap();
  map.entrance=point(30,120);
  map.collisionMask=makeMask(550,150,2,(x,y)=>!(x===205&&y>=30&&y<80));
  const m=createExploreModel({map,stats:{hp:10000,maxHp:10000,attack:1,defense:100}}),p=m.state.player;
  const enemy=m.state.enemies[0],zone=map.zones[0];
  const step=()=>{
    const bodies=[p,...m.state.enemies].map(e=>({e,x:e.x,y:e.y,d:e.distanceTravelled}));
    m.stepTicks(1);
    for(const {e,x,y,d} of bodies)if(e.alive!==false&&!e.dead){
      const leash=e===p?null:map.zones.find(z=>z.id===e.zoneId);
      assert.ok(canOccupyExplorePoint(map,e.x,e.y,e.radius,leash));
      assert.ok(canTraverseExploreSegment(map,x,y,e.x,e.y,e.radius,leash),'interpolation chord crossed blocked source pixel');
      const delta=Math.hypot(e.x-x,e.y-y);
      assert.ok(Math.abs((e.distanceTravelled-d)-delta)<.51,'gait must reflect actual collision-resolved chord, except safe subpixel home snap');
    }
  };
  for(const [x,y] of [[310,120],[315,190],[342,200],[462,199],[479,140],[492,238],[490,260]]){
    let reached=false;
    for(let i=0;i<200;i++){
      const dx=x-p.x,dy=y-p.y,d=Math.hypot(dx,dy);
      if(d<1){reached=true;break;}
      m.setMove(dx/Math.max(11,d),dy/Math.max(11,d));step();
    }
    m.clearInput();assert.ok(reached,'manual route blocked at '+x+','+y);
    if(x>=460&&y<200)for(let i=0;i<45;i++)step();
  }
  assert.equal(enemy.mode,'returning');
  assert.ok(!canTraverseExploreSegment(map,enemy.x,enemy.y,enemy.spawnX,enemy.spawnY,enemy.radius,zone),'direct return path is genuinely blocked');
  assert.ok(enemy.returnPath?.length>1,'beast should hold a validated return path around wall');
  for(let i=0;i<160;i++)step();
  assert.equal(enemy.mode,'idle');assert.equal(enemy.x,enemy.spawnX);assert.equal(enemy.y,enemy.spawnY);
  assert.equal(enemy.hp,enemy.maxHp);assert.ok(m.canLeave());
});
