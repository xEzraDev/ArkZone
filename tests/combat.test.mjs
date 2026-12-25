import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCombat, startCombat, advanceCombat, leaveCombat, ENEMIES, LOOT_POLICY } from '../src/combat.mjs';

const solo = { maxHp: 100, attack: 20, defense: 4, attackInterval: 1 };
function hunt(hp = 100, id = 'mist-hare') { const c = createCombat(); assert.equal(startCombat(c, id, hp), true); return c; }

test('independent attack clocks; faster foe can strike before the player', () => {
  const c = hunt();
  const s = { ...solo, attack: 8, attackInterval: 2.3, defense: 0 };
  advanceCombat(c, 1.699, s);
  assert.equal(c.playerHP, 100); assert.equal(c.enemyHP, 19);
  advanceCombat(c, .001, s);
  assert.equal(c.playerHP, 96); assert.equal(c.enemyHP, 19);
  advanceCombat(c, .6, s);
  assert.equal(c.playerHP, 96); assert.equal(c.enemyHP, 11);
});

test('same enemy acquired exactly after search; loot held until retreat', () => {
  const c = hunt();
  assert.deepEqual(advanceCombat(c, 1, solo), { hp:100,kills:1,xp:8,dead:false });
  assert.equal(c.phase, 'searching'); assert.equal(c.enemyHP, 0); assert.equal(c.enemyId,'mist-hare');
  advanceCombat(c, 1.199, solo);
  assert.equal(c.phase, 'searching');
  advanceCombat(c, .001, solo);
  assert.equal(c.phase, 'fighting'); assert.equal(c.enemyHP, 19);
  advanceCombat(c, 1.1, solo);
  assert.equal(c.kills, 2);
  assert.deepEqual(leaveCombat(c), { herb:LOOT_POLICY.replaceOnKill ? 1 : 2, ore:LOOT_POLICY.replaceOnKill ? 1 : 2 });
  assert.deepEqual(c.pendingLoot, {}); assert.equal(c.active,false);
  assert.deepEqual(leaveCombat(c), {});
});

test('midfight retreat banks escrow, does not grant loot for unfinished kill', () => {
  const c = hunt();
  advanceCombat(c, 2.2 + .5, solo);
  assert.equal(c.phase,'fighting');
  assert.deepEqual(leaveCombat(c), ENEMIES['mist-hare'].loot);
  assert.equal(c.playerHP,100);
  assert.equal(startCombat(c,'stone-wolf',c.playerHP), true); assert.equal(c.kills,0);
  assert.deepEqual(c.pendingLoot,{});
});

test('player death returns inactive with zero HP; old kills do not bank drops', () => {
  const c = hunt(5); const s = { ...solo, attack:10, defense:0 };
  // First kill at 2 sec costs 4 HP; then the next target defeats the player.
  const r = advanceCombat(c, 100, s);
  assert.deepEqual(r,{hp:0,kills:1,xp:8,dead:true});
  assert.equal(c.active,false); assert.equal(c.enemyId,null); assert.equal(c.kills,1);
  assert.deepEqual(c.pendingLoot, {}); assert.deepEqual(leaveCombat(c), {});
  assert.equal(startCombat(c,'mist-hare',0),false);
  assert.deepEqual(advanceCombat(c, 5, s), {hp:0,kills:0,xp:0,dead:false});
});

test('simultaneous lethal blows favor defeat (not clock order)', () => {
  const c = hunt(4);
  const r = advanceCombat(c, 1.7, { ...solo, attackInterval:1.7, defense:0 });
  assert.deepEqual(r,{hp:0,kills:0,xp:0,dead:true}); assert.deepEqual(c.pendingLoot,{});
});

test('reject invalid starts and deltas without replacing active hunt', () => {
  const c = createCombat(); const initial = structuredClone(c);
  for (const id of ['bad','__proto__','constructor']) assert.equal(startCombat(c,id,10), false);
  for (const hp of [-1,0,NaN,Infinity]) assert.equal(startCombat(c,'mist-hare',hp),false);
  assert.deepEqual(c,initial); startCombat(c,'mist-hare',10);
  const active = structuredClone(c); assert.equal(startCombat(c,'stone-wolf',10),false);
  for (const dt of [0,-1,NaN,Infinity]) advanceCombat(c,dt,solo);
  advanceCombat(c,1,{...solo,attackInterval:0});
  assert.deepEqual(c,active);
});

test('one year of harmless hunts batches correctly; damage accumulates in lethal hunts', () => {
  const elapsed = 365*86400, n = Math.floor(elapsed / 2.2), c=hunt();
  const r = advanceCombat(c, elapsed, solo);
  // Successful kills resolve at t=1, 3.2, 5.4 ... rather than at search completion.
  const count = Math.floor((elapsed * 10 - 10)/22) + 1;
  assert.ok(count >= n); assert.equal(r.kills,count); assert.equal(r.xp,count*8); assert.equal(r.hp,100);
  const lethal = hunt(101); const s = { ...solo, attack:10, defense:0 };
  const rr = advanceCombat(lethal,elapsed,s);
  assert.equal(rr.kills,25); assert.equal(rr.hp,0); assert.equal(rr.dead,true);
});

test('deltas partition identically, including serialization across search and action phases', () => {
  for (const id of Object.keys(ENEMIES)) for (const interval of [0.5,1,1.45,1.7,2.3]) {
    const s={...solo,attack:11,defense:3,attackInterval:interval};
    const full=hunt(50,id); let chunked=hunt(50,id);
    const total=advanceCombat(full,54.321,s); const sums={kills:0,xp:0,dead:false};
    let remaining=54321, seed=42;
    while(remaining>0) {
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const ms=Math.min(remaining,1+seed%1400); remaining-=ms;
      const tick=advanceCombat(chunked,ms/1000,s); sums.kills+=tick.kills; sums.xp+=tick.xp; sums.dead ||= tick.dead;
      chunked=JSON.parse(JSON.stringify(chunked));
    }
    assert.deepEqual({ hp:chunked.playerHP, ...sums }, total, id);
    const residual=chunked.fractionalUs-full.fractionalUs;
    assert.ok(Math.abs(residual) < 1e-6, 'equivalent fractional clock');
    assert.deepEqual({...chunked,fractionalUs:0},{...full,fractionalUs:0});
  }
});
