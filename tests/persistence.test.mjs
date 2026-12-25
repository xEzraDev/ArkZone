import test from 'node:test';
import assert from 'node:assert/strict';
import {SAVE_VERSION,SAVE_KEY,OFFLINE_CAP_SECONDS,serialize,deserialize,load,save} from '../src/persistence.mjs';
import {createCombat,startCombat,advanceCombat,leaveCombat} from '../src/combat.mjs';
import {createProgression,getStats} from '../src/progression.mjs';
import {createEconomy} from '../src/economy.mjs';

const fresh = () => ({activity:'cultivate',hp:100,lastOutcome:'',progression:createProgression(),economy:createEconomy(),combat:createCombat()});
const storage = () => {
  const entries = new Map();
  return {getItem:k=>entries.get(k) ?? null, setItem:(k,v)=>entries.set(k,v)};
};

test('empty slot starts a fresh independent character, no phantom offline award', () => {
  const a = load(storage(), 1000, fresh), b = deserialize(null,1000,fresh);
  assert.deepEqual(a, {state:fresh(),elapsedSeconds:0,warning:null});
  a.state.economy.inventory.herb=9;
  assert.equal(b.state.economy.inventory.herb,0);
});

test('a live hunt and its escrow round trip without banking twice', () => {
  const s=fresh();
  const e='mist-hare';
  startCombat(s.combat,e,100);
  const stats=getStats(s.progression,s.economy.gearBonus);
  advanceCombat(s.combat,2.65,stats);
  assert.equal(s.combat.kills,1);
  assert.equal(s.combat.phase,'searching');
  const resumed=deserialize(serialize(s,1000),1225,fresh);
  assert.deepEqual(resumed,{state:s,elapsedSeconds:.225,warning:null});
  assert.deepEqual(leaveCombat(resumed.state.combat),{ore:1,herb:1});
  assert.deepEqual(leaveCombat(resumed.state.combat),{});
  advanceCombat(s.combat,1.55,stats);
  assert.equal(s.combat.phase,'fighting');
  assert.ok(s.combat.playerToHitUs>0);
  assert.deepEqual(deserialize(serialize(s,1000),1000,fresh).state,s);
});

test('normal reload consume/checkpoint cycle awards each time interval once', () => {
  const st=storage(), s=fresh(), t=10_000;
  assert.ok(save(st,s,t));
  const paid=load(st,t+17_400,fresh);
  paid.state.progression.qi += paid.elapsedSeconds;
  assert.ok(save(st,paid.state,t+17_400));
  const again=load(st,t+17_400,fresh);
  assert.equal(again.elapsedSeconds,0);
  assert.equal(again.state.progression.qi,17.4);
  assert.equal(load(st,t+18_400,fresh).elapsedSeconds,1);
});

test('away clock caps, supports user-tuned and zero caps, discards excess on save', () => {
  const st=storage(), s=fresh(), then=1000, later=then+1e9;
  save(st,s,then);
  assert.equal(load(st,later,fresh).elapsedSeconds, OFFLINE_CAP_SECONDS);
  assert.equal(load(st,later,fresh,{offlineCapSeconds:3600}).elapsedSeconds,3600);
  assert.equal(load(st,later,fresh,{offlineCapSeconds:0}).elapsedSeconds,0);
  save(st,s,later);
  assert.equal(load(st,later+500,fresh).elapsedSeconds,.5);
});

test('backward or invalid clocks award no time and keep previous checkpoint watermark', () => {
  const st=storage(), s=fresh();
  save(st,s,10_000);
  for (const t of [9000,-1,NaN,Infinity]) {
    const x=load(st,t,fresh); assert.ok(x.warning); assert.equal(x.elapsedSeconds,0);
  }
  assert.ok(save(st,s,8000));
  assert.equal(load(st,11_000,fresh).elapsedSeconds,1);
});

test('type repair preserves valid fields including new loot IDs; partial invalid state gets no idle award', () => {
  const s=fresh();
  s.hp=43;
  s.economy.inventory.herb=-2;
  s.economy.inventory.jade=7;
  s.combat.kills='bogus';
  s.combat.playerToHitUs={not:'an amount'};
  s.unknownFlag={not:'in schema'};
  const r=deserialize(JSON.stringify({version:SAVE_VERSION,savedAtMs:100,state:s}),100_000,fresh);
  assert.ok(r.warning); assert.equal(r.elapsedSeconds,0);
  assert.equal(r.state.hp,43);
  assert.equal(r.state.economy.inventory.herb,0);
  assert.equal(r.state.economy.inventory.jade,7);
  assert.equal(r.state.combat.kills,0);
  assert.equal(r.state.combat.playerToHitUs,null);
  assert.equal('unknownFlag' in r.state,false);
});

test('invalid payload sizes and types, old timestamps, and unsupported versions recover safely', () => {
  const fut=JSON.stringify({version:SAVE_VERSION+1,savedAtMs:1,state:fresh()});
  for (const raw of ['{}','', 'null','[]', '{', 'x'.repeat(300000), fut, JSON.stringify({version:SAVE_VERSION,savedAtMs:-1,state:fresh()})]) {
    const r=deserialize(raw,1000,fresh); assert.ok(r.warning); assert.equal(r.elapsedSeconds,0); assert.deepEqual(r.state,fresh());
  }
  const st=storage(); st.setItem(SAVE_KEY,fut);
  assert.equal(save(st,fresh(),1000),false);
  assert.equal(st.getItem(SAVE_KEY),fut);
});

test('unavailable or quota-blocked storage does not crash or report successful persistence', () => {
  const denied={getItem(){throw Error('denied')},setItem(){throw Error('denied')}};
  const full={getItem:()=>null,setItem(){throw Error('quota')}};
  for(const st of [null,undefined,denied]) {
    const r=load(st,0,fresh); assert.ok(r.warning); assert.equal(r.elapsedSeconds,0);
    assert.equal(save(st,fresh(),0),false);
  }
  assert.equal(save(full,fresh(),0),false);
});

test('state serialization rejects cyclic/nonfinite data and protects last good save', () => {
  const st=storage(); assert.ok(save(st,fresh(),0));
  const good=st.getItem(SAVE_KEY);
  const circ={}; circ.self=circ;
  for (const s of [circ,{hp:NaN},{hp:Infinity},{hp:-1},{toJSON:()=>({})},[],null]) {
    assert.equal(serialize(s,0),null); assert.equal(save(st,s,0),false); assert.equal(st.getItem(SAVE_KEY),good);
  }
});

test('prototype-related keys are neither used nor exposed from dynamic item maps', () => {
  const s=fresh();
  s.combat.pendingLoot=JSON.parse('{"__proto__":{"polluted":true},"constructor":5,"prototype":2,"toString":4,"ore":4}');
  const r=deserialize(JSON.stringify({version:SAVE_VERSION,savedAtMs:0,state:s}),0,fresh);
  assert.deepEqual(r.state.combat.pendingLoot,{ore:4});
  assert.equal({}.polluted,undefined);
});
