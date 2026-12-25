import test from 'node:test';
import assert from 'node:assert/strict';
import { createProgression as fresh, tickCultivation, breakthrough, getRealm, getMastery, gainMastery, getStats } from '../src/progression.mjs';

test('fresh independent saves and baseline stats', () => {
  const a = fresh(), b = fresh(); gainMastery(a, 'sword', 18);
  assert.deepEqual(b, { realmIndex: 0, qi: 0, mastery: { sword: 0 } });
  assert.deepEqual(getStats(b), { maxHp: 100, attack: 10, defense: 2, attackInterval: 1.2 });
  assert.equal(getMastery(b).title, 'Third Rate Swordsman I');
});

test('passive time is additive and manual breakthrough conserves overflow', () => {
  const a = fresh(), b = fresh();
  tickCultivation(a, 80.25);
  for (const seconds of [1, 3, .125, 45.125, 31]) tickCultivation(b, seconds);
  assert.deepEqual(a, b);
  assert.equal(a.realmIndex, 0);
  assert.ok(breakthrough(a));
  assert.equal(a.qi, 20.25);
  assert.equal(getRealm(a).qiPerSecond, 2);
  assert.equal(tickCultivation(a, 5.5), 11);
  assert.equal(a.qi, 31.25);
  assert.equal(breakthrough(a), false);
  assert.equal(getStats(a).maxHp, 130);
});

test('invalid elapsed time/XP cannot decrease, overflow, or corrupt state', () => {
  const a = fresh();
  for (const n of [-1, 0, NaN, Infinity, '2', undefined]) {
    assert.equal(tickCultivation(a, n), 0);
    assert.equal(gainMastery(a, 'sword', n), 0);
  }
  for (const invalid of ['spear', '__proto__', 'constructor', null]) {
    assert.equal(gainMastery(a, invalid, 20), 0);
    assert.equal(getMastery(a, invalid), null);
  }
  assert.deepEqual(a, fresh());
  tickCultivation(a, Number.MAX_VALUE);
  assert.equal(a.qi, Number.MAX_SAFE_INTEGER);
  assert.equal(tickCultivation(a, 5000), 0);
});

test('realm progression terminates; last realm cannot consume extra Qi', () => {
  const p = fresh();
  for (let i = 0; i < 6; ++i) {
    const r = getRealm(p);
    p.qi = r.requiredQi - 1;
    assert.equal(breakthrough(p), false);
    p.qi += 1;
    assert.ok(breakthrough(p));
    assert.equal(p.qi, 0);
    assert.ok(getRealm(p).bonus > r.bonus);
  }
  assert.ok(getRealm(p).isFinal);
  assert.equal(getRealm(p).requiredQi, 0);
  tickCultivation(p, 1000);
  const before = structuredClone(p);
  assert.equal(breakthrough(p), false);
  assert.deepEqual(p, before);
});

test('all 99 XP boundaries, rank changes and title are monotonic and exact', () => {
  const p = fresh();
  for (let l = 1; l < 100; l++) {
    const prev = getMastery(p);
    assert.equal(prev.level, l);
    gainMastery(p, 'sword', prev.nextXp - prev.xp - .5);
    assert.equal(getMastery(p).level, l);
    gainMastery(p, 'sword', .5);
    const next = getMastery(p);
    assert.equal(next.level, l + 1);
    const step = next.bonus - prev.bonus;
    if (l % 10 === 0 || l === 99) assert.ok(step > .18);
    else assert.ok(Math.abs(step - .015) < 1e-12);
    if (next.level === 10) assert.equal(next.title, 'Third Rate Swordsman X');
    if (next.level === 11) assert.equal(next.title, 'Second Rate Swordsman I');
  }
  const end = getMastery(p);
  assert.equal(end.title, 'Sword Saint');
  assert.equal(end.nextXp, end.xp);
  assert.equal(gainMastery(p, 'sword', Number.MAX_VALUE), 0);
  assert.deepEqual(getMastery(p), end);
});

test('mastery, gear, and breakthrough affect combat through derived values only', () => {
  const p = fresh();
  assert.equal(getStats(p, 3).attack, 13);
  gainMastery(p, 'sword', 8);
  assert.ok(getStats(p).attack > 10);
  assert.equal(getStats(p).maxHp, 100);
  assert.ok(getStats(p, 3).attack > 13);
  assert.deepEqual(getStats(p, -50), getStats(p));
  assert.equal(getStats(p).defense, 2);
});
