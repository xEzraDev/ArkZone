import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createEngine,createSessionEngine} from '../src/engine.mjs';
import {SESSION_REALMS,SESSION_QI_CAP} from '../src/session-progression.mjs';

const normal=now=>createSessionEngine({now,qiMultiplier:1});

test('new page is idle and has no Qi, even if a previous document lived for hours',()=>{
  let t=100.5;const previous=normal(()=>t);
  previous.action('cultivate');t+=86_400_000;previous.tick();assert.equal(previous.getView().qi,86400);
  const fresh=normal(()=>t);t+=12_345.75;fresh.tick();
  assert.equal(fresh.getView().qi,0);assert.equal(fresh.getView().hasCultivated,false);
  assert.equal(fresh.getView().canBreakthrough,false);assert.equal(fresh.getView().activity,'lobby');
  assert.equal(fresh.getView().offlineSeconds,0);assert.equal(fresh.getView().lastBreakthrough,null);
});

test('cultivation activates once, honors the activation boundary and keeps running when UI unmounts',()=>{
  let t=20;const a=createEngine({sessionOnly:true,now:()=>t,qiMultiplier:1});
  t+=5_247;assert.equal(a.action('cultivate'),true);assert.equal(a.getView().hasCultivated,true);
  assert.equal(a.getView().activity,'cultivate');assert.equal(a.getView().qi,0);
  t+=249;a.tick();assert.equal(a.getView().qi,0);assert.equal(a.action('cultivate'),false);
  t+=1;a.tick();assert.equal(a.getView().qi,0);
  let renders=0;const unsubscribe=a.subscribe(()=>renders++);unsubscribe();
  t+=10_000;a.tick();assert.equal(renders,1);
  let reopened;a.subscribe(v=>{reopened=v;})();assert.equal(reopened.qi,10);assert.equal(reopened.hasCultivated,true);
  t+=750;a.tick();assert.equal(a.getView().qi,11);assert.equal(a.action('cultivate'),false);
});

test('session never opens storage or attempts save on ticks, actions, page disposal or reload',()=>{
  let t=250,accesses=0;
  const options={sessionOnly:true,now:()=>t,qiMultiplier:1,get storage(){accesses++;throw Error('storage is unavailable');}};
  const a=createEngine(options);const clear=a.subscribe(()=>{});assert.ok(a.action('cultivate'));
  t+=25_000;a.tick();assert.equal(a.getView().qi,25);t+=35_000;assert.ok(a.action('breakthrough'));
  assert.equal(a.persist(),false);clear();a.dispose();assert.equal(a.action('cultivate'),false);
  const b=createEngine(options);assert.equal(b.getView().qi,0);assert.equal(b.getView().realm.name,'Mortal Realm');
  assert.equal(b.getView().hasCultivated,false);assert.equal(b.getView().canBreakthrough,false);assert.equal(accesses,0);
});

test('unavailable gameplay actions cannot change, pause or restart the city experience',()=>{
  let t=5;const a=normal(()=>t);const ignored=['fight','gather','craft','consume','lobby','leave','retreat','hunt'];
  for(const cmd of ignored)assert.equal(a.action(cmd,'mist-hare'),false);
  assert.equal(a.getView().activity,'lobby');assert.ok(a.action('cultivate'));
  for(const cmd of ignored)assert.equal(a.action(cmd),false);
  t+=1565;a.tick();assert.equal(a.getView().qi,1);assert.equal(a.getView().activity,'cultivate');
});

test('Spirit Stones and mastery remain unchanged while paid character stats advance; reload restarts all live values',()=>{
  let t=0;const a=normal(()=>t),observed=[];a.subscribe(v=>observed.push({stones:v.spiritStones,hp:v.hp,maxHp:v.maxHp,title:v.mastery.title}));
  assert.ok(a.action('cultivate'));t=999_000;a.tick();assert.equal(a.getView().qi,999);
  t=1_000_000;a.tick();assert.equal(a.getView().qi,1000);t=1_500_000;a.tick();assert.equal(a.getView().qi,1500);
  assert.ok(a.action('breakthrough'));assert.equal(a.getView().qi,1440);assert.ok(a.action('breakthrough'));assert.equal(a.getView().qi,1375);
  t+=1000;a.tick();assert.equal(a.getView().qi,1381);assert.ok(observed.length>=7);
  for(const v of observed){assert.equal(v.stones,0);assert.equal(v.title,observed[0].title);assert.equal(v.hp,v.maxHp)}assert.equal(observed[0].hp,100);assert.equal(observed.at(-1).hp,132);assert.equal(a.getView().attack,13);assert.equal(a.getView().defense,7);
  assert.equal(a.persist(),false);const fresh=normal(()=>t).getView();assert.equal(fresh.qi,0);assert.equal(fresh.spiritStones,0);assert.equal(fresh.hp,100);assert.equal(fresh.maxHp,100);assert.equal(fresh.attack,10);assert.equal(fresh.defense,5);
});

test('normal manual breakthrough is ready at 60, never early; records only committed kind and exact new threshold',()=>{
  let t=0;const a=normal(()=>t);assert.equal(a.action('breakthrough'),false);assert.ok(a.action('cultivate'));
  t=59_000;a.tick();assert.equal(a.getView().qi,59);assert.equal(a.getView().canBreakthrough,false);
  t=59_999;assert.equal(a.action('breakthrough'),false);assert.equal(a.getView().realm.name,'Mortal Realm');
  t=60_000;a.tick();assert.equal(a.getView().qi,60);assert.equal(a.getView().canBreakthrough,true);
  const notifications=[];const stop=a.subscribe(v=>notifications.push(v));assert.ok(a.action('breakthrough'));
  const p=a.getView();assert.equal(p.realm.name,'Qi Gathering Realm I');assert.equal(p.realm.qiPerSecond,5);
  assert.equal(p.realm.requiredQi,65);assert.equal(p.qi,0);assert.equal(p.realm.stageIndex,1);assert.equal(p.realm.nextBreakthroughKind,'minor');
  assert.equal(p.hasCultivated,true);assert.equal(p.canBreakthrough,false);assert.equal(p.activity,'cultivate');
  assert.deepEqual(p.lastBreakthrough,{sequence:1,kind:'major',from:'Mortal Realm',to:'Qi Gathering Realm I',cost:60,fromIndex:0,toIndex:1});
  assert.ok(Object.isFrozen(p.lastBreakthrough));assert.deepEqual(notifications.at(-1),p);assert.equal(a.action('breakthrough'),false);
  assert.equal(a.getView().lastBreakthrough.sequence,1);assert.equal(a.action('cultivate'),false);stop();
  t+=12_750;a.tick();assert.equal(a.getView().qi,60);assert.equal(a.getView().canBreakthrough,false);
  t+=250;assert.ok(a.action('breakthrough'));assert.equal(a.getView().realm.name,'Qi Gathering Realm II');
  assert.equal(a.getView().realm.baseQiGain,6);assert.equal(a.getView().realm.requiredQi,90);assert.equal(a.getView().lastBreakthrough.kind,'minor');
  assert.equal(a.getView().lastBreakthrough.sequence,2);assert.equal(a.getView().qi,0);assert.equal(a.getView().canBreakthrough,false);
});

test('old-rate subsecond work survives promotion exactly without a visible fractional award or shifted second cadence',()=>{
  let t=0;const a=normal(()=>t);assert.ok(a.action('cultivate'));
  t=61_500;a.tick();assert.equal(a.getView().qi,61);assert.ok(a.action('breakthrough'));assert.equal(a.getView().qi,1);
  t+=12_999;a.tick();assert.equal(a.getView().qi,61);assert.equal(a.getView().canBreakthrough,false);
  t+=1;a.tick();assert.equal(a.getView().qi,66);assert.equal(a.getView().canBreakthrough,true);
  // The earlier half-Qi remainder plus .1 second at base5 equals exactly 1
  // pending Qi, held until the first complete second at the new rate6.
  t+=100;assert.ok(a.action('breakthrough'));assert.equal(a.getView().qi,1);
  t+=999;a.tick();assert.equal(a.getView().qi,1);t+=1;a.tick();assert.equal(a.getView().qi,8);
  t+=1000;a.tick();assert.equal(a.getView().qi,14);assert.ok(Number.isSafeInteger(a.getView().qi));
});

test('default TEST multiplier is visibly separate and repeated same-time paid clicks never double-award old partial work',()=>{
  let t=0;const a=createSessionEngine({now:()=>t}),v=a.getView();assert.equal(v.isTestMode,true);assert.equal(v.qiMultiplier,10_000);
  assert.equal(v.baseQiGain,1);assert.equal(v.qiPerSecond,10_000);assert.equal(v.realm.requiredQi,60);assert.ok(a.action('cultivate'));
  t=999;a.tick();assert.equal(a.getView().qi,0);t=1_250;a.tick();assert.equal(a.getView().qi,10_000);
  assert.equal(a.getView().realm.name,'Mortal Realm');assert.ok(a.action('breakthrough'));assert.equal(a.getView().qi,9940);
  assert.equal(a.getView().realm.qiPerSecond,50_000);assert.equal(a.getView().realm.requiredQi,65);
  assert.ok(a.action('breakthrough'));assert.equal(a.getView().qi,9875);assert.equal(a.getView().realm.qiPerSecond,60_000);
  assert.equal(a.getView().lastBreakthrough.sequence,2);a.tick();assert.equal(a.getView().qi,9875);
  t+=999;a.tick();assert.equal(a.getView().qi,9875);t+=1;a.tick();assert.equal(a.getView().qi,72_375);
  t+=1000;a.tick();assert.equal(a.getView().qi,132_375);assert.equal(a.getView().lastBreakthrough.sequence,2);
  assert.equal(a.getView().spiritStones,0);assert.equal(a.getView().realm.name,'Qi Gathering Realm II');
});

test('every normal stage emits only whole-second packets and every one of 80 transitions must be paid manually',()=>{
  let t=0;const a=normal(()=>t);assert.ok(a.action('cultivate'));
  for(let i=0;i<81;i++){
    const base=SESSION_REALMS[i],rate=base.baseQiGain,start=t,observed=[];const view=a.getView();
    assert.equal(view.realm.index,i);assert.equal(view.realm.qiPerSecond,rate);assert.equal(view.qi,0);
    assert.equal(view.isTestMode,false);assert.equal(view.qiMultiplier,1);
    const stop=a.subscribe(v=>observed.push(v.qi));
    for(const dt of [249,500,999,1000,1000,1001,1499,1999,2000,2250,4750,4999,5000]){
      t=start+dt;a.tick();assert.equal(a.getView().qi,Math.floor(dt/1000)*rate);assert.equal(a.getView().realm.index,i);
    }
    stop();assert.deepEqual(observed,[0,rate,2*rate,4*rate,5*rate]);
    if(!base.isFinal){
      t=start+(base.targetSeconds-1)*1000;a.tick();assert.equal(a.getView().canBreakthrough,false);
      assert.equal(a.action('breakthrough'),false);t+=1000;a.tick();assert.equal(a.getView().qi,base.requiredQi);
      assert.equal(a.getView().canBreakthrough,true);assert.equal(a.getView().realm.index,i);assert.ok(a.action('breakthrough'));
      const v=a.getView();assert.equal(v.qi,0);assert.equal(v.realm.index,i+1);assert.equal(v.lastBreakthrough.sequence,i+1);
      assert.equal(v.lastBreakthrough.kind,base.nextBreakthroughKind);assert.equal(v.lastBreakthrough.cost,base.requiredQi);
    }
  }
  const cap=a.getView();assert.equal(cap.realm.name,'Mahayana Realm X');assert.equal(cap.isMaxRealm,true);
  assert.equal(cap.realm.requiredQi,null);assert.equal(cap.nextBreakthroughKind,null);assert.equal(cap.canBreakthrough,false);
  assert.equal(a.action('breakthrough'),false);assert.equal(a.action('cultivate'),false);t+=1000;a.tick();
  assert.equal(a.getView().qi,6*443_517_819);assert.equal(a.getView().hasCultivated,true);
});

test('all 80 test-mode clicks retain whole overflow; actual debugger payouts make quick testing possible without auto-promotion',()=>{
  let t=0,ticks=0;const a=createSessionEngine({now:()=>t}),stones=[];a.subscribe(v=>stones.push(v.spiritStones));assert.ok(a.action('cultivate'));
  for(let i=0;i<80;i++){
    const from=SESSION_REALMS[i],before=a.getView();assert.equal(before.realm.index,i);assert.equal(before.realm.baseQiGain,from.baseQiGain);
    if(before.qi<from.requiredQi){const n=Math.ceil((from.requiredQi-before.qi)/before.qiPerSecond);t+=n*1000;ticks+=n;a.tick();}
    const ready=a.getView();assert.equal(ready.canBreakthrough,true);assert.equal(ready.realm.index,i);
    assert.ok(a.action('breakthrough'));const promoted=a.getView();assert.equal(promoted.realm.index,i+1);
    assert.equal(promoted.qi,ready.qi-from.requiredQi);assert.equal(promoted.lastBreakthrough.sequence,i+1);
    assert.equal(promoted.lastBreakthrough.kind,from.nextBreakthroughKind);assert.ok(Number.isSafeInteger(promoted.qi));
  }
  assert.equal(ticks,5);assert.ok(stones.every(n=>n===0));assert.equal(a.getView().realm.name,'Mahayana Realm X');
  assert.equal(a.getView().canBreakthrough,false);assert.equal(a.getView().realm.requiredQi,null);
  const qi=a.getView().qi;assert.equal(a.action('breakthrough'),false);assert.equal(a.getView().qi,qi);
  t+=1000;a.tick();assert.equal(a.getView().qi,qi+4_435_178_190_000);assert.equal(a.getView().lastBreakthrough.sequence,80);
});

test('backwards/nonfinite clocks never award; very large finite elapsed saturates exact Qi without duplicate gains or phantom stat growth',()=>{
  let t=0;const a=createSessionEngine({now:()=>t});assert.ok(a.action('cultivate'));
  t=750;a.tick();t=500;a.tick();assert.equal(a.getView().qi,0);assert.equal(a.action('breakthrough'),false);
  t=NaN;a.tick();assert.equal(a.getView().qi,0);t=Infinity;a.tick();assert.equal(a.getView().qi,0);
  t=1000;a.tick();assert.equal(a.getView().qi,10_000);
  let calls=0;const stop=a.subscribe(()=>calls++);t=1e18;a.tick();assert.equal(a.getView().qi,SESSION_QI_CAP);
  const count=calls;t+=1024;a.tick();assert.equal(a.getView().qi,SESSION_QI_CAP);assert.equal(calls,count,'capped tick emitted a phantom gain');
  for(let i=0;i<80;i++){const before=a.getView();assert.equal(before.realm.index,i);assert.ok(a.action('breakthrough'));assert.equal(a.getView().qi,before.qi-before.realm.requiredQi);}
  const max=a.getView();assert.equal(max.realm.name,'Mahayana Realm X');assert.equal(max.spiritStones,0);assert.equal(max.hp,410948);assert.equal(max.maxHp,410948);assert.equal(max.attack,41679);assert.equal(max.defense,22356);assert.equal(a.action('breakthrough'),false);
  t+=1024;a.tick();assert.equal(a.getView().qi,SESSION_QI_CAP);assert.ok(Number.isSafeInteger(a.getView().qi));stop();
});
