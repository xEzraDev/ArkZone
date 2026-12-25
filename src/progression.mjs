// Engine tuning for the first playable build; costs, names and rates are data, not save fields.
// A save records realmIndex, unspent qi, and cumulative earned XP by mastery style.
// Save migrations must preserve these meanings if the curves change.
const REALMS = [
  // name, next breakthrough cost, additive combat bonus, passive qi/second
  ['Mortal',             60, 0,    1],
  ['Breath Gathering',  300, 0.30, 2],
  ['Jade Foundation',  1200, 0.75, 4],
  ['Core Forging',     4800, 1.50, 8],
  ['Spirit Awakening',19200, 2.60,16],
  ['Veil Crossing',   76800, 4.10,32],
  ['Heaven Ascendant',    0, 6.00,64],
];

const STYLES = new Map([
  ['sword', {
    tiers: [
      'Third Rate Swordsman', 'Second Rate Swordsman', 'First Rate Swordsman',
      'Sword Adept', 'Sword Expert', 'Sword Master', 'Sword Grandmaster',
      'Sword Sovereign', 'Sword Paragon', 'Saint Aspirant',
    ],
    capTitle: 'Sword Saint',
  }],
]);
const ROMAN = ['I','II','III','IV','V','VI','VII','VIII','IX','X'];
const MAX_LEVEL = 100;
const SAFE_CAP = Number.MAX_SAFE_INTEGER;
const isPositiveNumber = n => Number.isFinite(n) && n > 0;
const safeBalance = n => Number.isFinite(n) ? Math.max(0, Math.min(SAFE_CAP, n)) : 0;
const round2 = n => Math.round(n * 100) / 100;

// Starting level is 1; advancing level L -> L+1 costs 8+2*(L-1) XP.
// threshold[L] is total earned XP needed to hold level L, not progress in this level.
const threshold = [0, 0];
for (let l = 1; l < MAX_LEVEL; l++) threshold.push(threshold[l] + 8 + 2 * (l - 1));
const MAX_XP = threshold[MAX_LEVEL];

export function createProgression() {
  return { realmIndex: 0, qi: 0, mastery: { sword: 0 } };
}

function realmIndex(p) {
  return Number.isInteger(p?.realmIndex) ? Math.max(0, Math.min(REALMS.length - 1, p.realmIndex)) : 0;
}

export function getRealm(p) {
  const i = realmIndex(p);
  const [name, requiredQi, bonus, qiPerSecond] = REALMS[i];
  return { name, requiredQi, bonus, qiPerSecond, isFinal: i === REALMS.length - 1 };
}

// Includes fractional seconds. Elapsed time / offline-cap policy belongs to the host clock.
// This function never auto-spends Qi or promotes a realm.
export function tickCultivation(p, seconds) {
  if (!isPositiveNumber(seconds)) return 0;
  const balance = safeBalance(p.qi);
  p.qi = Math.min(SAFE_CAP, balance + seconds * getRealm(p).qiPerSecond);
  return p.qi - balance;
}

// Exactly one paid advance per user action. Overflow Qi carries forward.
export function breakthrough(p) {
  const realm = getRealm(p);
  const balance = safeBalance(p.qi);
  if (realm.isFinal || balance < realm.requiredQi) return false;
  p.qi = balance - realm.requiredQi;
  p.realmIndex = realmIndex(p) + 1;
  return true;
}

export function getMastery(p, style = 'sword') {
  const spec = STYLES.get(style);
  if (!spec) return null;
  const xp = Math.min(MAX_XP, safeBalance(p?.mastery?.[style]));
  // Binary search: constant-time bounds, even after years of away time.
  let low = 1, high = MAX_LEVEL;
  while (low < high) {
    const mid = (low + high + 1) >> 1;
    if (threshold[mid] <= xp) low = mid;
    else high = mid - 1;
  }
  const level = low;
  const tier = Math.floor((level - 1) / 10);
  const title = level === MAX_LEVEL ? spec.capTitle : spec.tiers[tier] + ' ' + ROMAN[(level - 1) % 10];
  // Every level +1.5%; entering a tier grants a further +18%; the final title +25%.
  const bonus = ((level - 1) * 15 + tier * 180 + (level === MAX_LEVEL ? 250 : 0)) / 1000;
  return { level, title, bonus, xp, levelStartXp: threshold[level], nextXp: threshold[Math.min(level + 1, MAX_LEVEL)] };
}

// Returns awarded XP; unsupported styles and nonpositive/nonfinite awards do not change saves.
export function gainMastery(p, style, xp) {
  if (!STYLES.has(style) || !isPositiveNumber(xp)) return 0;
  const before = Math.min(MAX_XP, safeBalance(p.mastery?.[style]));
  p.mastery ??= {};
  p.mastery[style] = Math.min(MAX_XP, before + xp);
  return p.mastery[style] - before;
}

// bonus values are additive fractions (0.30 = +30%). Gear bonus is flat sword attack.
// The returned attackInterval is seconds; display rounds separately from simulation.
export function getStats(p, gearBonus = 0) {
  const r = getRealm(p).bonus, m = getMastery(p, 'sword').bonus;
  return {
    maxHp: Math.round(100 * (1 + r)),
    attack: round2((10 * (1 + r) + safeBalance(gearBonus)) * (1 + m)),
    defense: round2(2 * (1 + r)),
    attackInterval: 1.2,
  };
}
