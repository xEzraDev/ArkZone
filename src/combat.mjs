// All encounter clocks use integer microseconds. No wall clock, renderer or
// random source is involved, so a saved hunt can resume on any device.
const US = 1_000_000;
const SEARCH_US = 1_200_000;
const foe = (id, name, maxHp, attack, defense, attackInterval, xp, loot) =>
  Object.freeze({ id, name, maxHp, attack, defense, attackInterval, xp, loot: Object.freeze(loot) });
export const ENEMIES = Object.freeze({
  'mist-hare': foe('mist-hare', 'Mist Hare', 19, 4, 0, 1.7, 8, { herb: 1, ore: 1 }),
  'stone-wolf': foe('stone-wolf', 'Stoneback Wolf', 54, 11, 2, 1.45, 20, { ore: 3, herb: 1 }),
  'jade-warden': foe('jade-warden', 'Jade Root Warden', 145, 23, 6, 2.3, 48, { ore: 7, herb: 3 })
});

// Expedition loot is distinct from the safe inventory. One policy switch is
// responsible for settlement; do not grant inventory on each kill.
// 'replaceOnKill': your next kill replaces the previous unsecured drop.
// 'bankOnKill' is intentionally NOT supported: only a voluntary exit banks loot.
export const LOOT_POLICY = Object.freeze({ replaceOnKill: false });

export function createCombat() {
  return { active: false, phase: 'idle', enemyId: null, playerHP: 0, enemyHP: 0,
    kills: 0, pendingLoot: {}, playerToHitUs: null, enemyToHitUs: null,
    searchUs: 0, fractionalUs: 0 };
}

export function startCombat(c, enemyId, playerHP) {
  if (c.active || !Object.hasOwn(ENEMIES, enemyId) ||
      !Number.isFinite(playerHP) || playerHP < 1) return false;
  Object.assign(c, createCombat(), { active: true, phase: 'fighting', enemyId,
    playerHP: Math.floor(playerHP), enemyHP: ENEMIES[enemyId].maxHp });
  return true;
}

function exitHunt(c, death) {
  const loot = death ? {} : { ...c.pendingLoot };
  Object.assign(c, { active: false, phase: 'idle', enemyId: null, enemyHP: 0,
    pendingLoot: {}, playerToHitUs: null, enemyToHitUs: null, searchUs: 0,
    fractionalUs: 0 });
  return loot;
}

export function leaveCombat(c) {
  return c.active ? exitHunt(c, false) : {};
}

function creditKills(c, e, n) {
  c.kills += n;
  if (LOOT_POLICY.replaceOnKill) c.pendingLoot = {};
  const copies = LOOT_POLICY.replaceOnKill ? 1 : n;
  for (const [id, quantity] of Object.entries(e.loot)) {
    c.pendingLoot[id] = (c.pendingLoot[id] || 0) + quantity * copies;
  }
}

const hitsBefore = (t, first, interval) => t < first ? 0 : 1 + Math.floor((t - first) / interval);
const damage = (attack, defense) => Math.max(1, Math.floor(attack - defense));
const intervalUs = s => Math.max(1, Math.round(s * US));

/** Advance independent attack clocks. Delta kills/xp apply to this call only.
 * Equal-time hits resolve together, with player defeat taking priority.
 * During search there is no living target; changing the selected enemy
 * requires an explicit exit first. No per-attack events or log are retained.
 */
export function advanceCombat(c, seconds, stats) {
  const out = { hp: c.playerHP, kills: 0, xp: 0, dead: false };
  if (!c.active || !Number.isFinite(seconds) || seconds <= 0) return out;
  if (!stats || ![stats.attack, stats.defense, stats.attackInterval].every(Number.isFinite) ||
      stats.attack < 0 || stats.defense < 0 || stats.attackInterval <= 0) return out;

  const e = ENEMIES[c.enemyId];
  const pInterval = intervalUs(stats.attackInterval), eInterval = intervalUs(e.attackInterval);
  const pDamage = damage(stats.attack, e.defense), eDamage = damage(e.attack, stats.defense);
  // Bound untrusted wall-clock jumps well below the integer precision limit.
  // Caller is responsible for choosing any game-design offline reward cap.
  const exactUs = Math.min(seconds, 100 * 366 * 86400) * US + c.fractionalUs;
  let left = Math.floor(exactUs + 1e-8);
  c.fractionalUs = Math.max(0, exactUs - left);
  while (left > 0 && c.active) {
    if (c.phase === 'searching') {
      const elapsed = Math.min(left, c.searchUs);
      c.searchUs -= elapsed; left -= elapsed;
      if (c.searchUs > 0) break;
      c.phase = 'fighting'; c.enemyHP = e.maxHp;
      c.playerToHitUs = pInterval; c.enemyToHitUs = eInterval;
      if (left === 0) break;
    }
    c.playerToHitUs ??= pInterval;
    c.enemyToHitUs ??= eInterval;
    const killAt = c.playerToHitUs + (Math.ceil(c.enemyHP / pDamage) - 1) * pInterval;
    const defeatAt = c.enemyToHitUs + (Math.ceil(c.playerHP / eDamage) - 1) * eInterval;
    // Fast-forward identical complete fights and searches. The last fight
    // (if lethal) is always resolved explicitly; no ticks or offline loops.
    if (c.enemyHP === e.maxHp && c.playerToHitUs === pInterval && c.enemyToHitUs === eInterval) {
      const cycle = killAt + SEARCH_US;
      const damagePerWin = hitsBefore(killAt, eInterval, eInterval) * eDamage;
      const safeWins = damagePerWin === 0 ? Infinity : Math.floor((c.playerHP - 1) / damagePerWin);
      const n = Math.min(Math.floor(left / cycle), safeWins);
      if (n > 0) {
        creditKills(c, e, n); out.kills += n;
        c.playerHP -= n * damagePerWin; left -= n * cycle;
        continue;
      }
    }
    const elapsed = Math.min(left, killAt, defeatAt);
    const pHits = hitsBefore(elapsed, c.playerToHitUs, pInterval);
    const eHits = hitsBefore(elapsed, c.enemyToHitUs, eInterval);
    c.enemyHP = Math.max(0, c.enemyHP - pHits * pDamage);
    c.playerHP = Math.max(0, c.playerHP - eHits * eDamage);
    c.playerToHitUs += pHits * pInterval - elapsed;
    c.enemyToHitUs += eHits * eInterval - elapsed;
    left -= elapsed;
    if (c.playerHP === 0) {
      exitHunt(c, true); out.dead = true; break;
    }
    if (c.enemyHP === 0) {
      creditKills(c, e, 1); out.kills++;
      c.phase = 'searching'; c.searchUs = SEARCH_US;
      c.playerToHitUs = null; c.enemyToHitUs = null;
    }
  }
  out.hp = c.playerHP;
  out.xp = out.kills * e.xp;
  return out;
}
