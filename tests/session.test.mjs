import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createEngine,createSessionEngine} from '../src/engine.mjs';

test('new page is idle and has no Qi, even if a previous document lived for hours',()=>{
  let t=100.5;
  const previous=createSessionEngine({now:()=>t});
  previous.action('cultivate'); t+=86_400_000; previous.tick();
  assert.equal(previous.getView().qi,86400);
  const fresh=createSessionEngine({now:()=>t});
  t+=12_345.75; fresh.tick();
  assert.equal(fresh.getView().qi,0);
  assert.equal(fresh.getView().hasCultivated,false);
  assert.equal(fresh.getView().canBreakthrough,false);
  assert.equal(fresh.getView().activity,'lobby');
  assert.equal(fresh.getView().offlineSeconds,0);
});

test('cultivation activates once, honors the activation boundary and keeps running when UI unmounts',()=>{
  let t=20;
  const a=createEngine({sessionOnly:true,now:()=>t});
  t+=5_247; // no tick while idle
  assert.equal(a.action('cultivate'),true);
  assert.equal(a.getView().hasCultivated,true);
  assert.equal(a.getView().activity,'cultivate');
  assert.equal(a.getView().qi,0);
  t+=249; a.tick(); assert.equal(a.getView().qi,0);
  assert.equal(a.action('cultivate'),false); // double tap must not reset time
  t+=1; a.tick(); assert.equal(a.getView().qi,0);
  let renders=0;
  const unsubscribe=a.subscribe(()=>renders++); unsubscribe();
  t+=10_000; a.tick(); assert.equal(renders,1);
  let reopened; a.subscribe(v=>{reopened=v;})();
  assert.equal(reopened.qi,10); assert.equal(reopened.hasCultivated,true);
  t+=750; a.tick(); assert.equal(a.getView().qi,11); // retain the unfinished second
  assert.equal(a.action('cultivate'),false);
});

test('session never opens storage or attempts save on ticks, actions, page disposal or reload',()=>{
  let t=250, accesses=0;
  const options={sessionOnly:true,now:()=>t,get storage(){accesses++;throw Error('storage is unavailable');}};
  const a=createEngine(options);
  const clear=a.subscribe(()=>{});
  assert.ok(a.action('cultivate'));
  t+=25_000; a.tick(); assert.equal(a.getView().qi,25);
  t+=35_000; assert.ok(a.action('breakthrough')); // spending never invokes storage either
  assert.equal(a.persist(),false);
  clear(); a.dispose(); assert.equal(a.action('cultivate'),false);
  const b=createEngine(options);
  assert.equal(b.getView().qi,0); assert.equal(b.getView().realm.name,'Mortal');
  assert.equal(b.getView().hasCultivated,false); assert.equal(b.getView().canBreakthrough,false);
  assert.equal(accesses,0);
});

test('unavailable gameplay actions cannot change, pause or restart the city experience',()=>{
  let t=5;
  const a=createSessionEngine({now:()=>t});
  const ignored=['fight','gather','craft','consume','lobby','leave','retreat','hunt'];
  for(const cmd of ignored)assert.equal(a.action(cmd,'mist-hare'),false);
  assert.equal(a.getView().activity,'lobby'); assert.ok(a.action('cultivate'));
  for(const cmd of ignored)assert.equal(a.action(cmd),false);
  t+=1565; a.tick();assert.equal(a.getView().qi,1);assert.equal(a.getView().activity,'cultivate');
});


test('Spirit Stones stay separate and unearned through cultivation, breakthroughs and a fresh session',()=>{
  let t=0;const a=createSessionEngine({now:()=>t});
  const observed=[];a.subscribe(v=>observed.push(v.spiritStones));
  assert.equal(a.getView().spiritStones,0);
  assert.ok(a.action('cultivate'));
  t=999_000;a.tick();assert.equal(a.getView().qi,999);
  t=1_000_000;a.tick();assert.equal(a.getView().qi,1000);
  t=1_500_000;a.tick();assert.equal(a.getView().qi,1500);
  assert.ok(a.action('breakthrough'));assert.equal(a.getView().qi,1440);
  assert.equal(a.getView().spiritStones,0);
  assert.ok(a.action('breakthrough'));assert.equal(a.getView().qi,1140);
  t+=1000;a.tick();assert.equal(a.getView().qi,1144);
  assert.ok(observed.length>=7&&observed.every(n=>n===0));
  assert.equal(a.getView().spiritStones,0);
  assert.equal(a.persist(),false);
  const fresh=createSessionEngine({now:()=>t}).getView();
  assert.equal(fresh.qi,0);assert.equal(fresh.spiritStones,0);
});

test('manual breakthrough appears at 60 Qi, never early, and consumes exactly one threshold',()=>{
  let t=0;
  const a=createSessionEngine({now:()=>t});
  assert.equal(a.action('breakthrough'),false);
  assert.ok(a.action('cultivate'));
  t=59_000; a.tick();
  assert.equal(a.getView().qi,59);assert.equal(a.getView().canBreakthrough,false);
  t=59_999; assert.equal(a.action('breakthrough'),false);
  assert.equal(a.getView().realm.name,'Mortal');
  t=60_000; a.tick();
  assert.equal(a.getView().qi,60);assert.equal(a.getView().canBreakthrough,true);
  const notifications=[];const stop=a.subscribe(v=>notifications.push(v));
  assert.ok(a.action('breakthrough'));
  const promoted=a.getView();
  assert.equal(promoted.realm.name,'Breath Gathering');assert.equal(promoted.realm.qiPerSecond,2);
  assert.equal(promoted.realm.requiredQi,300);assert.equal(promoted.qi,0);
  assert.equal(promoted.hasCultivated,true);assert.equal(promoted.canBreakthrough,false);
  assert.equal(promoted.activity,'cultivate');assert.deepEqual(notifications.at(-1),promoted);
  assert.equal(a.action('breakthrough'),false);assert.equal(a.action('cultivate'),false);
  stop();
  t+=149_750; a.tick();assert.equal(a.getView().qi,298);assert.equal(a.getView().canBreakthrough,false);
  t+=250; assert.ok(a.action('breakthrough')); // caller does not need to force an interval tick first
  assert.equal(a.getView().realm.name,'Jade Foundation');assert.equal(a.getView().realm.qiPerSecond,4);
  assert.equal(a.getView().qi,0);assert.equal(a.getView().canBreakthrough,false);
});

test('surplus and the final partial frame belong to the old realm; promotion never auto-chains',()=>{
  let t=0;
  const a=createSessionEngine({now:()=>t});
  assert.ok(a.action('cultivate'));
  t=123_125;a.tick();
  assert.ok(a.action('breakthrough'));
  assert.equal(a.getView().qi,63.125);assert.equal(a.getView().canBreakthrough,false);
  t+=250;a.tick();assert.equal(a.getView().qi,63.125);
  t+=750;a.tick();assert.equal(a.getView().qi,65.125);
  t+=299_250;a.tick(); // 250ms at the old rate remains uncredited until the action
  assert.equal(a.getView().realm.name,'Breath Gathering');
  assert.ok(a.action('breakthrough'));assert.equal(a.getView().realm.name,'Jade Foundation');
  assert.equal(a.getView().qi,363.625);
});

test('live session emits only whole-second realm payouts regardless of poll frequency',()=>{
  let t=0;
  const a=createSessionEngine({now:()=>t});
  a.action('cultivate');
  for(const rate of [1,2,4,8,16,32,64]){
    const start=t, observed=[];
    assert.equal(a.getView().realm.qiPerSecond,rate);
    const stop=a.subscribe(v=>observed.push(v.qi));
    for(const dt of [249,500,999,1000,1000,1001,1499,1999,2000,2250,4750,4999,5000]){
      t=start+dt; a.tick();
      assert.equal(a.getView().qi,Math.floor(dt/1000)*rate);
    }
    stop();
    assert.deepEqual(observed,[0,rate,2*rate,4*rate,5*rate]);
    const {realm}=a.getView();
    if(!realm.isFinal){
      t=start+realm.requiredQi/rate*1000;
      assert.ok(a.action('breakthrough'));
      assert.equal(a.getView().qi,0);
    }
  }
});

test('final realm has no zero-cost breakthrough and cannot be promoted or restarted',()=>{
  let t=0;
  const a=createSessionEngine({now:()=>t});
  assert.ok(a.action('cultivate'));
  for(let i=0;i<6;i++){
    const {realm,qi}=a.getView(); assert.equal(qi,0);
    t+=realm.requiredQi/realm.qiPerSecond*1000;
    a.tick();assert.equal(a.getView().canBreakthrough,true);
    assert.ok(a.action('breakthrough'));
  }
  assert.equal(a.getView().realm.name,'Heaven Ascendant');assert.equal(a.getView().realm.isFinal,true);
  assert.equal(a.getView().canBreakthrough,false);assert.equal(a.getView().qi,0);
  assert.equal(a.action('breakthrough'),false);assert.equal(a.action('cultivate'),false);
  t+=1000;a.tick();assert.equal(a.getView().qi,64);
  assert.equal(a.getView().canBreakthrough,false);assert.equal(a.getView().hasCultivated,true);
});
