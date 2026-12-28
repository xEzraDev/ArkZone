import test from 'node:test';
import assert from 'node:assert/strict';
import {createExploreModel,canOccupyExplorePoint,canTraverseExploreSegment,EXPLORE_RULES as R,EXPLORE_BEASTS as B} from '../src/explore/model.mjs';

const pt=(x,y)=>({x,y});
const zone=(id,species,x)=>({id,species,name:id,x:x+200,y:400,
  polygon:[pt(x,180),pt(x+400,180),pt(x+400,620),pt(x,620)],
  spawns:[pt(x+80,400),pt(x+180,260),pt(x+290,260),pt(x+180,540),pt(x+290,540)]});
function fixture(){
  const zones=[zone('grove','boar',340),zone('ridge','wolf',810),zone('den','tiger',1280)];
  return {id:'test-map',name:'Ancient Bamboo Forest',width:1800,height:800,entrance:pt(60,400),zones,
    walkable:[{x:30,y:345,width:1660,height:110},...zones.map(z=>({points:z.polygon}))],obstacles:[]};
}
const high={hp:1000,maxHp:1000,attack:1000,defense:100};
function model(map=fixture(),opts={}){
  let events=[],receipts=[],health=[];
  const m=createExploreModel({map,stats:high,randomSeed:1234,runId:'test-run',onEvent:e=>events.push(e),onReward:(amount,receipt)=>receipts.push({amount,receipt}),onHpChange:hp=>health.push(hp),...opts});
  return {m,events,receipts,health};
}
function walk(m,x,y,ticks){m.setMove(x,y);m.stepTicks(ticks);m.clearInput();}
const near=(a,b,e=1e-5)=>Math.abs(a-b)<=e;
function atFirst(m){walk(m,1,0,27);assert.equal(m.state.zoneId,'grove');assert.equal(m.state.player.x,357);}
function allPlaced(m,map){
  const p=m.state.player;assert.ok(canOccupyExplorePoint(map,p.x,p.y));
  const safeTick=(actor,zone)=>{
    const a=actor.previousStep;
    if(!map.collisionMask||!a||actor.generation!==a.generation||actor.dead!==a.dead||actor.alive!==a.alive)return;
    assert.ok(canTraverseExploreSegment(map,a.x,a.y,actor.x,actor.y,actor.radius,zone),'unsafe interpolation chord: '+(actor.id??'player'));
    const d=Math.hypot(actor.x-a.x,actor.y-a.y);
    assert.ok(Math.abs(actor.distanceTravelled-a.distance-d)<=.5001,'gait must track collision-resolved displacement');
  };
  safeTick(p,null);
  for(const e of m.state.enemies)if(e.alive){
    const z=map.zones.find(z=>z.id===e.zoneId);
    assert.ok(canOccupyExplorePoint(map,e.x,e.y,e.radius,z),e.id+' escaped zone');
    safeTick(e,z);
  }
}

test('three fixed progressively stronger swarms, each with unique id and five distinct home points',()=>{
  const map=fixture(),{m}=model(map);
  assert.equal(m.state.enemies.length,15);assert.equal(new Set(m.state.enemies.map(e=>e.id)).size,15);
  for(const z of map.zones){
    const enemies=m.state.enemies.filter(e=>e.zoneId===z.id);
    assert.equal(enemies.length,5);assert.ok(enemies.every(e=>e.alive&&e.hp===B[z.species].maxHp&&e.mode==='idle'));
    assert.deepEqual(enemies.map(e=>pt(e.x,e.y)),z.spawns);
  }
  assert.ok(B.boar.maxHp<B.wolf.maxHp&&B.wolf.maxHp<B.tiger.maxHp&&B.boar.attack<B.wolf.attack&&B.wolf.attack<B.tiger.attack);
  assert.equal(R.respawnMs,3000);assert.equal(m.state.zoneId,null);assert.equal(m.state.inCombat,false);assert.ok(m.canLeave());
  allPlaced(m,map);
});

test('rejects invalid spawns, overlapping spawns and unreachable/unsafe entrance',()=>{
  const a=fixture();a.zones[0].spawns[0]=pt(20,20);assert.throws(()=>model(a),/spawn footprint/);
  const b=fixture();b.zones[0].spawns[1]=b.zones[0].spawns[0];assert.throws(()=>model(b),/Overlapping/);
  const c=fixture();c.entrance=pt(1,1);assert.throws(()=>model(c),/Entrance/);
  const d=fixture();d.entrance=pt(400,400);assert.throws(()=>model(d),/too close/);
});

test('manual cardinal and diagonal inputs are normalized; clearInput never chases or drifts',()=>{
  const map=fixture();
  let {m}=model(map);walk(m,1,0,10);assert.ok(near(m.state.player.x,60+R.moveSpeed*.5));assert.ok(near(m.state.player.distanceTravelled,R.moveSpeed*.5));
  ({m}=model(map));walk(m,5,5,4);
  assert.ok(near(Math.hypot(m.state.player.x-60,m.state.player.y-400),R.moveSpeed*.2));assert.ok(near(m.state.player.distanceTravelled,R.moveSpeed*.2));
  const pos=pt(m.state.player.x,m.state.player.y);m.stepTicks(80);
  assert.deepEqual(pt(m.state.player.x,m.state.player.y),pos);assert.equal(m.state.player.moving,false);
  m.setMove(Infinity,NaN);m.stepTicks(2);assert.deepEqual(pt(m.state.player.x,m.state.player.y),pos);
});

test('walkable union across seams; obstacle footprint and boundaries prevent tunnelling',()=>{
  const map={width:300,height:200,walkable:[{x:0,y:0,width:150,height:200},{x:150,y:0,width:150,height:200}],
    obstacles:[{x:200,y:90,radius:3}]};
  assert.ok(canOccupyExplorePoint(map,150,100,14));assert.ok(!canOccupyExplorePoint(map,200,103,14));assert.ok(!canOccupyExplorePoint(map,8,100,14));
  const a=fixture();a.obstacles.push({x:130,y:400,radius:9});
  const {m}=model(a);walk(m,1,0,20);
  assert.ok(m.state.player.x<130);allPlaced(m,a);
  const travelled=m.state.player.distanceTravelled;assert.ok(near(travelled,m.state.player.x-a.entrance.x));
  walk(m,1,0,50);assert.equal(m.state.player.distanceTravelled,travelled,'held input must not move gait phase into a wall');
  walk(m,0,-1,100);allPlaced(m,a);assert.ok(m.state.player.y>=345);
});

test('close-range sword hits nearest without moving player; exact individual 3-second respawn at own spawn and new receipt ID',()=>{
  const map=fixture();const {m,events,receipts}=model(map);atFirst(m);
  assert.equal(receipts.length,1);const e=m.state.enemies.find(e=>e.id==='grove-1');
  assert.equal(e.alive,false);const first=receipts[0].receipt;
  const deadAt=e.respawnAtMs-R.respawnMs;
  assert.equal(first.atMs,deadAt);assert.equal(first.generation,0);
  assert.equal(first.enemyId,'grove-1');assert.equal(e.respawnAtMs,deadAt+3000);
  assert.ok(receipts[0].amount>=B.boar.rewardMin&&receipts[0].amount<=B.boar.rewardMax);
  assert.equal(m.state.enemies.filter(e=>e.alive).length,14);
  assert.equal(m.state.spiritStonesEarned,receipts[0].amount);
  const n=(e.respawnAtMs-m.state.elapsedMs)/R.tickMs;
  m.stepTicks(n-1);assert.equal(e.alive,false);assert.equal(receipts.length,1);assert.equal(e.generation,0);
  m.stepTicks(1);
  const spawning=events.find(v=>v.type==='enemy-respawn'&&v.enemyId===e.id);
  assert.ok(spawning);assert.equal(spawning.atMs,deadAt+3000);
  assert.deepEqual(pt(spawning.x,spawning.y),map.zones[0].spawns[0]);
  assert.equal(receipts.length,2);assert.equal(e.alive,false);assert.equal(receipts[1].receipt.generation,1);
  assert.notEqual(receipts[1].receipt.id,first.id);assert.equal(m.state.player.x,357);
});

test('repeated farm stays deterministic, reward credited once per kill, no cross-arena enemies',()=>{
  const a=model(),b=model();atFirst(a.m);atFirst(b.m);
  for(let i=0;i<8;i++){a.m.stepTicks(80);b.m.stepTicks(80);}
  assert.ok(a.m.state.kills>10);assert.equal(a.receipts.length,a.m.state.kills);
  assert.equal(new Set(a.receipts.map(x=>x.receipt.id)).size,a.receipts.length);
  assert.equal(a.m.state.spiritStonesEarned,a.receipts.reduce((s,x)=>s+x.amount,0));
  assert.deepEqual(a.receipts,b.receipts);
  assert.equal(a.events.filter(e=>e.type==='discover').length,1);
  assert.deepEqual(a.m.state.enemies.filter(e=>e.zoneId!=='grove').map(e=>[e.mode,e.generation,e.hp]),Array.from({length:10},(_,i)=>['idle',0,i<5?B.wolf.maxHp:B.tiger.maxHp]));
});

test('payout bins are different by strength: can discover and farm all three zones using manual travel',()=>{
  const map=fixture(),{m,receipts}=model(map);
  walk(m,1,0,160);allPlaced(m,map);
  // Enemy collision can stop movement briefly until sword cooldown;
  // keep holding manual input through the paths to reach the final arena.
  if(m.state.player.x<1280)walk(m,1,0,90);
  assert.equal(m.state.discoveredZoneIds.length,3);
  assert.deepEqual(m.state.discoveredZoneIds,['grove','ridge','den']);
  for(const species of Object.keys(B))assert.ok(receipts.some(x=>x.receipt.species===species),species+' was not farmed');
  for(const {receipt,amount} of receipts)assert.ok(amount>=B[receipt.species].rewardMin&&amount<=B[receipt.species].rewardMax);
});

test('aggressive enemy approaches, damages at fixed intervals and leash resets its own HP at home',()=>{
  const map=fixture(),{m,events}=model(map,{stats:{hp:100,maxHp:100,attack:1,defense:5}});
  atFirst(m);m.stepTicks(36);
  const e=m.state.enemies[0];
  assert.ok(e.x<=e.spawnX);assert.ok(e.hp<e.maxHp);assert.ok(m.state.player.hp<100);
  assert.ok(m.state.inCombat&&!m.canLeave());
  const hits=events.filter(e=>e.type==='enemy-attack'&&e.enemyId==='grove-1');
  assert.ok(hits.length>=1);for(let i=1;i<hits.length;i++)assert.ok(hits[i].atMs-hits[i-1].atMs>=B.boar.attackIntervalMs);
  walk(m,-1,0,8);assert.ok(m.state.player.x<340);
  assert.equal(m.state.inCombat,true);const until=m.state.combatUntilMs;
  m.stepTicks(Math.floor((until-m.state.elapsedMs)/50)-1);assert.ok(!m.canLeave());
  m.stepTicks(1);assert.ok(m.canLeave());
  m.stepTicks(120);assert.equal(e.mode,'idle');assert.equal(e.hp,e.maxHp);
  assert.deepEqual(pt(e.x,e.y),pt(e.spawnX,e.spawnY));allPlaced(m,map);
});

test('HP regeneration only outside combat and applies actual current health with a 5% per-second rate',()=>{
  const {m,events,health}=model(fixture(),{stats:{currentHP:35,maxHP:100,attack:1,defense:5}});
  m.stepTicks(19);assert.equal(m.state.player.hp,35);m.stepTicks(1);assert.equal(m.state.player.hp,40);assert.deepEqual(health,[40]);
  atFirst(m);const beginHeal=events.filter(e=>e.type==='heal').length;
  m.stepTicks(60);assert.ok(m.state.inCombat);assert.equal(events.filter(e=>e.type==='heal').length,beginHeal);
  walk(m,-1,0,10);m.stepTicks(100);assert.ok(events.filter(e=>e.type==='heal').length>beginHeal);
  assert.ok(m.state.player.hp<=100);
});

test('death blocks movement/leave/damage; respawn after exactly 3000ms with full HP at entrance, not with stale held movement',()=>{
  const map=fixture(),{m,events,health}=model(map,{stats:{hp:4,maxHp:100,attack:1,defense:0}});
  m.setMove(1,0);for(let i=0;i<100&&!m.state.player.dead;i++)m.stepTicks(1);
  assert.ok(m.state.player.dead);assert.equal(m.state.player.hp,0);assert.equal(health.at(-1),0);assert.ok(!m.canLeave());
  const t=m.state.elapsedMs,pos=pt(m.state.player.x,m.state.player.y),resp=m.state.player.respawnAtMs;
  assert.equal(resp,t+3000);m.setMove(1,0);m.stepTicks(59);
  assert.ok(m.state.player.dead);assert.deepEqual(pt(m.state.player.x,m.state.player.y),pos);
  assert.equal(events.filter(e=>e.type==='death').length,1);
  m.stepTicks(1);assert.equal(m.state.elapsedMs,resp);assert.equal(m.state.player.dead,false);
  assert.equal(m.state.player.hp,100);assert.equal(m.state.player.distanceTravelled,0,'revive resets travel instead of animating the teleport');assert.deepEqual(pt(m.state.player.x,m.state.player.y),map.entrance);assert.ok(m.canLeave());assert.equal(health.at(-1),100);
  m.stepTicks(12);assert.deepEqual(pt(m.state.player.x,m.state.player.y),map.entrance);
});

test('30, 60 and 120-Hz partitioning gives exactly equal fixed-tick gameplay; a suspended tab cannot catch up combat or rewards',()=>{
  const a=model(),b=model(),c=model();for(const v of [a,b,c])v.m.setMove(1,0);
  for(let i=0;i<6*30;i++)a.m.advance(1/30);
  for(let i=0;i<6*60;i++)b.m.advance(1/60);
  for(let i=0;i<6*120;i++)c.m.advance(1/120);
  assert.equal(a.m.state.tick,120);assert.deepEqual(a.m.state,b.m.state);assert.deepEqual(a.m.state,c.m.state);
  const ticks=a.m.state.tick,kills=a.m.state.kills,receipts=a.receipts.length;
  assert.equal(a.m.advance(3600),0);assert.equal(a.m.advance(NaN),0);assert.equal(a.m.advance(-1),0);
  assert.equal(a.m.state.tick,ticks);assert.equal(a.m.state.kills,kills);assert.equal(a.receipts.length,receipts);
  a.m.resetClock();a.m.advance(.049);assert.equal(a.m.state.tick,ticks);a.m.advance(.001);assert.equal(a.m.state.tick,ticks+1);
});

test('kill callback reentry and adapter error cannot duplicate the original receipt',()=>{
  let n=0,m;
  m=createExploreModel({map:fixture(),stats:high,onReward:()=>{n++;assert.equal(m.stepTicks(1),0);throw new Error('test adapter error');}});
  m.setMove(1,0);assert.throws(()=>m.stepTicks(40),/test adapter error/);
  m.clearInput();assert.equal(n,1);assert.equal(m.state.kills,1);assert.equal(m.state.enemies[0].alive,false);
  m.stepTicks(2);assert.equal(n,1);
});

test('current cultivation stats can be synchronized without feedback or overflow; disposing pauses all actors',()=>{
  const {m,health}=model(fixture());m.setStats({maxHP:410948,currentHP:410948,attack:41679,defense:22356});
  assert.deepEqual([m.state.player.hp,m.state.player.maxHp,m.state.player.attack,m.state.player.defense],[410948,410948,41679,22356]);
  assert.equal(health.length,0);
  m.setStats({hp:Infinity,attack:NaN,maxHp:-1,defense:-5});
  assert.equal(m.state.player.hp,0);assert.ok(m.state.player.dead);
  m.stepTicks(60);assert.equal(m.state.player.hp,1);
  const t=m.state.tick;m.dispose();m.setMove(1,0);m.advance(.1);assert.equal(m.stepTicks(5),0);assert.equal(m.state.tick,t);assert.equal(m.canLeave(),false);
});


test('actual live cultivation session supplies HP/Attack/Defense and receives only earned Spirit Stones and HP updates',async()=>{
  const {createSessionEngine}=await import('../src/engine.mjs');
  let now=0;
  const session=createSessionEngine({now:()=>now,qiMultiplier:10000});
  assert.ok(session.action('cultivate'));now=1000;session.tick();
  assert.ok(session.action('breakthrough'));
  const start=session.getView(),receipts=[];
  const m=createExploreModel({map:fixture(),stats:start,randomSeed:72,runId:'session-integration',
    onReward(amount,receipt){receipts.push(receipt);session.awardExploreStones(amount,receipt);},
    onHpChange(hp){session.setExploreHealth(hp);}
  });
  const unSub=session.subscribe(v=>m.setStats(v));
  assert.deepEqual([m.state.player.hp,m.state.player.maxHp,m.state.player.attack,m.state.player.defense],[start.currentHP,start.maxHP,start.attack,start.defense]);
  atFirst(m);m.stepTicks(140);
  assert.ok(receipts.length>0);
  assert.equal(session.getView().spiritStones,receipts.reduce((total,r)=>total+r.amount,0));
  assert.equal(session.getView().qi,start.qi);
  assert.equal(session.getView().currentHP,m.state.player.hp);
  assert.ok(m.state.player.hp<start.maxHP);
  walk(m,-1,0,10);m.stepTicks(220);
  assert.equal(session.getView().currentHP,start.maxHP);assert.ok(m.canLeave());
  unSub();m.dispose();session.dispose();
});

test('production painted map: manually walk every registered trail, discover all three arenas, earn each species reward and keep every body in its own geometry',async()=>{
  const {MAP_1:map}=await import('../src/explore/map.mjs');
  const {m,receipts}=model(map,{stats:{hp:100000,maxHp:100000,attack:1000,defense:100}});
  const p=m.state.player;
  for(const [name,route] of Object.entries(map.routes)){
    for(const goal of route){
      assert.ok(canOccupyExplorePoint(map,goal.x,goal.y),name+' unsafe waypoint '+JSON.stringify(goal));
      let ticks=0;
      while(Math.hypot(goal.x-p.x,goal.y-p.y)>.3&&ticks++<160){
        // Drive the real movement API with an analog vector in world-space,
        // not a teleport, scripted model movement AI or modified state.
        const dx=goal.x-p.x,dy=goal.y-p.y,scale=Math.max(R.moveSpeed*R.tickMs/1000,Math.hypot(dx,dy));
        m.setMove(dx/scale,dy/scale);m.stepTicks(1);allPlaced(m,map);
      }
      assert.ok(Math.hypot(goal.x-p.x,goal.y-p.y)<=.3,name+' blocked at '+JSON.stringify(goal));
    }
  }
  m.clearInput();assert.deepEqual(m.state.discoveredZoneIds,map.zones.map(z=>z.id));
  assert.equal(m.state.zoneId,map.zones.at(-1).id);assert.equal(m.state.enemies.length,15);
  assert.ok(m.state.kills>=3);
  for(const species of Object.keys(B))assert.ok(receipts.some(x=>x.receipt.species===species),species+' was not farmed');
  assert.equal(m.state.kills,receipts.length);
  // Continuous farming with no movement stays within map, respects fixed 3 s
  // respawn and cannot accumulate unlimited distinct mobs or duplicate loot.
  for(let t=0;t<1600;t++){
    m.stepTicks(1);
    allPlaced(m,map);
    assert.ok(p.hp>=0&&p.hp<=p.maxHp);
    assert.equal(m.state.enemies.length,15);
  }
  assert.ok(m.state.kills>10);
  assert.equal(m.state.kills,receipts.length);
  assert.equal(new Set(receipts.map(r=>r.receipt.id)).size,receipts.length);
  assert.equal(m.state.spiritStonesEarned,receipts.reduce((sum,r)=>sum+r.amount,0));
});

test('blocked diagonal resolves facing to real travel and never charges an obstructed gait direction',()=>{
  const {m}=model(fixture());walk(m,0,-1,20);const p=m.state.player;
  const before={x:p.x,y:p.y,d:p.distanceTravelled};m.setMove(1,-1);m.stepTicks(1);m.clearInput();
  const dx=p.x-before.x,dy=p.y-before.y,travel=Math.hypot(dx,dy);
  assert.ok(travel>0);assert.ok(Math.abs(dy)<1e-9,'upper trail edge should block the north component');
  assert.ok(near(p.facingX,dx/travel)&&near(p.facingY,dy/travel));
  assert.ok(near(p.distanceTravelled-before.d,travel));
});
