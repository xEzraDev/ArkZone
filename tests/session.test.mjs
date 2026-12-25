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
  t+=1; a.tick(); assert.equal(a.getView().qi,.25);
  let renders=0;
  const unsubscribe=a.subscribe(()=>renders++); unsubscribe();
  t+=10_000; a.tick(); assert.equal(renders,1);
  let reopened; a.subscribe(v=>{reopened=v;})();
  assert.equal(reopened.qi,10.25); assert.equal(reopened.hasCultivated,true);
  assert.equal(a.action('cultivate'),false);
});

test('session never opens storage or attempts save on ticks, actions, page disposal or reload',()=>{
  let t=250, accesses=0;
  const options={sessionOnly:true,now:()=>t,get storage(){accesses++;throw Error('storage is unavailable');}};
  const a=createEngine(options);
  const clear=a.subscribe(()=>{});
  assert.ok(a.action('cultivate'));
  t+=25_000; a.tick(); assert.equal(a.getView().qi,25);
  assert.equal(a.persist(),false);
  clear(); a.dispose(); assert.equal(a.action('cultivate'),false);
  const b=createEngine(options);
  assert.equal(b.getView().qi,0); assert.equal(accesses,0);
});

test('unavailable gameplay actions cannot change, pause or restart the city experience',()=>{
  let t=5;
  const a=createSessionEngine({now:()=>t});
  const ignored=['fight','gather','craft','consume','breakthrough','lobby','leave','retreat','hunt'];
  for(const cmd of ignored)assert.equal(a.action(cmd,'mist-hare'),false);
  assert.equal(a.getView().activity,'lobby'); assert.ok(a.action('cultivate'));
  for(const cmd of ignored)assert.equal(a.action(cmd),false);
  t+=1565; a.tick();assert.equal(a.getView().qi,1.5);assert.equal(a.getView().activity,'cultivate');
});
