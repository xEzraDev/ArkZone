// First-playable tuning, not final balance. Resources and completed crafts are
// integers; only time-to-next-harvest is fractional. This module has no timers,
// random source, DOM, storage or renderer; the caller supplies elapsed time.
export const GATHER_PRODUCT = 'herb';
export const HARVEST_SECONDS = 12;
export const INVENTORY_CAP = 999_999_999;

const freeze = Object.freeze;
export const ITEM_NAMES = freeze({
  herb: 'Dewleaf', ore: 'Echo iron', food: 'Herbal broth',
  pill: 'Verdant recovery pill', sword: 'Echo-iron sword', spiritSword: 'Dawnvein sword'
});
export const CONSUMABLES = freeze({
  food: freeze({name: ITEM_NAMES.food, hp: 28}),
  pill: freeze({name: ITEM_NAMES.pill, hp: 64})
});
export const consumables = CONSUMABLES;

function recipe(spec) {
  return freeze({...spec, cost: freeze(spec.cost), ...(spec.output ? {output: freeze(spec.output)} : {})});
}
export const RECIPES = freeze({
  food: recipe({id:'food', name:ITEM_NAMES.food, kind:'cooking', cost:{herb:2}, output:{food:1}}),
  pill: recipe({id:'pill', name:ITEM_NAMES.pill, kind:'alchemy', cost:{herb:4}, output:{pill:1}}),
  sword: recipe({id:'sword', name:ITEM_NAMES.sword, kind:'forge', cost:{herb:2, ore:3}, gearBonus:4}),
  spiritSword: recipe({id:'spiritSword', name:ITEM_NAMES.spiritSword, kind:'forge', cost:{herb:8, ore:9}, requiresGearBonus:4, gearBonus:10})
});
const own = (o,k) => o != null && Object.prototype.hasOwnProperty.call(o,k);
const count = (n) => Number.isSafeInteger(n) && n >= 0 ? Math.min(INVENTORY_CAP,n) : 0;
const safeId = (k) => typeof k === 'string' && /^[a-z][a-zA-Z0-9_-]{0,63}$/.test(k) && !(k in Object.prototype) && k !== 'prototype';
export function createEconomy() {
  return {inventory:{herb:0, ore:0, food:2, pill:0}, gearBonus:0, gatherCarry:0};
}

// Loot is a single *transfer*, not a claimable ledger. The hunt is responsible
// for emptying its pending bag when it authorizes this transfer. Dropping a
// monster must not also call this method before the bag is withdrawn.
export function addLoot(economy, loot) {
  if (!economy?.inventory || !loot || typeof loot !== 'object' || Array.isArray(loot)) return 0;
  let gained = 0;
  for (const [id,n] of Object.entries(loot)) {
    if (!safeId(id) || !Number.isSafeInteger(n) || n <= 0) continue;
    const before = count(economy.inventory[id]);
    const delta = Math.min(INVENTORY_CAP - before, n);
    economy.inventory[id] = before + delta;
    gained = Math.min(Number.MAX_SAFE_INTEGER,gained+delta);
  }
  return gained;
}
// Remainder is persisted in seconds. Sub-nanosecond arithmetic noise is rounded
// so 120 calls with 0.1 s yield exactly the same harvest as one 12 s call.
export function gather(economy, seconds) {
  if (!economy?.inventory || !Number.isFinite(seconds) || seconds <= 0) return 0;
  const carry = Number.isFinite(economy.gatherCarry) && economy.gatherCarry >= 0 && economy.gatherCarry < HARVEST_SECONDS ? economy.gatherCarry : 0;
  const total = seconds + carry;
  let cycles = Math.floor(total / HARVEST_SECONDS);
  let rest = total % HARVEST_SECONDS;
  if (HARVEST_SECONDS - rest < 1e-10) { cycles++; rest = 0; }
  if (rest < 1e-10 && cycles > 0) rest = 0;
  economy.gatherCarry = rest;
  return addLoot(economy,{[GATHER_PRODUCT]: Math.min(INVENTORY_CAP,cycles)});
}

export function canCraft(economy, recipeId) {
  if (!economy?.inventory || !own(RECIPES,recipeId)) return false;
  const r = RECIPES[recipeId];
  const strength = count(economy.gearBonus);
  if (r.gearBonus && (strength >= r.gearBonus || strength < (r.requiresGearBonus || 0))) return false;
  for (const [k,n] of Object.entries(r.cost)) if (count(economy.inventory[k]) < n) return false;
  if (r.output) for (const [k,n] of Object.entries(r.output)) if (count(economy.inventory[k]) > INVENTORY_CAP - n) return false;
  return true;
}

export function craft(economy, recipeId) {
  if (!canCraft(economy,recipeId)) return false;
  const r = RECIPES[recipeId];
  for (const [k,n] of Object.entries(r.cost)) economy.inventory[k] = count(economy.inventory[k])-n;
  if (r.output) addLoot(economy,r.output);
  if (r.gearBonus) economy.gearBonus = r.gearBonus; // equip highest; never farm repeat bonuses
  return true;
}

// Leaves inventory unchanged at full HP, with empty stacks, or on invalid inputs.
// Revival is possible from 0 HP; this is the intended safe lobby-only recovery.
export function consume(economy, itemId, hp, maxHp) {
  if (!economy?.inventory || !own(CONSUMABLES,itemId) || !Number.isFinite(hp) ||
      !Number.isFinite(maxHp) || hp < 0 || maxHp <= 0 || hp >= maxHp) return hp;
  const stock = count(economy.inventory[itemId]);
  if (!stock) return hp;
  economy.inventory[itemId] = stock-1;
  return Math.min(maxHp,hp+CONSUMABLES[itemId].hp);
}
