// ArkZone saves are local to this browser/origin. Simulation owns the meaning of fields.
// A restore is a read, not a claim: apply elapsedSeconds, then persist the advanced state
// at the same sampled wall clock before enabling input. Save on mutations and backgrounding.
export const SAVE_VERSION = 1;
export const SAVE_KEY = 'arkzone.save.v1';
export const OFFLINE_CAP_SECONDS = 24 * 60 * 60; // Prototype balance, configurable at load.
const BAD = new Set(['__proto__', 'constructor', 'prototype']);
const LIMIT = 262144;
const validTime = n => Number.isSafeInteger(n) && n >= 0;
const safeAmount = x => typeof x === 'number' && Number.isFinite(x) && x >= 0 && x <= Number.MAX_SAFE_INTEGER;
const record = x => x !== null && typeof x === 'object' && !Array.isArray(x) &&
  (Object.getPrototypeOf(x) === Object.prototype || Object.getPrototypeOf(x) === null);
const named = k => typeof k === 'string' && /^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(k) && !BAD.has(k) && !Object.hasOwn(Object.prototype, k);
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const safeString = v => typeof v === 'string' && v.length <= 512;

// Bound traversal, reject functions, NaN, cyclic/deep graphs and unsafe object keys.
// All numeric simulation fields in v1 are nonnegative. Optional IDs may be null.
function checked(x, depth, budget) {
  if (--budget.left < 0 || depth > 20) return false;
  if (x === null || typeof x === 'boolean' || safeString(x) || safeAmount(x)) return true;
  if (Array.isArray(x)) return x.length <= 512 && x.every(v => checked(v, depth + 1, budget));
  if (!record(x)) return false;
  const keys = Object.keys(x);
  return keys.length <= 512 && keys.every(k => named(k) && checked(x[k], depth + 1, budget));
}

export function serialize(state, nowMs = Date.now()) {
  try {
    if (!validTime(nowMs) || !record(state) || !checked(state, 0, {left: 8192})) return null;
    const text = JSON.stringify({version: SAVE_VERSION, savedAtMs: nowMs, state});
    return text.length <= LIMIT ? text : null;
  } catch { return null; }
}

function safeInitial(factory) {
  try {
    const base = factory();
    if (record(base) && checked(base, 0, {left: 8192})) return JSON.parse(JSON.stringify(base));
  } catch { /* Defensive: the caller may provide a broken factory. */ }
  return null;
}

// Restore only fields in the fresh schema; count maps accept additional named items.
// Optional null leaf fields accept text/number/boolean values but never arbitrary objects.
const countMaps = new Set(['inventory', 'mastery', 'pendingLoot']);
function restore(schema, value, path, report) {
  const malformed = () => { report.fixed = true; return schema; };
  if (value === undefined) return malformed();
  if (schema === null) return value === null || safeString(value) || safeAmount(value) || typeof value === 'boolean' ? value : malformed();
  if (typeof schema === 'number') return safeAmount(value) ? value : malformed();
  if (typeof schema === 'string') return safeString(value) ? value : malformed();
  if (typeof schema === 'boolean') return typeof value === 'boolean' ? value : malformed();
  if (Array.isArray(schema)) {
    if (!Array.isArray(value) || value.length > 512) return malformed();
    if (!schema.length) return value.every(v => v === null || safeString(v) || safeAmount(v) || typeof v === 'boolean') ? value.slice() : malformed();
    return value.map(v => restore(schema[0], v, '', report));
  }
  if (!record(value) || Object.keys(value).length > 512) return malformed();
  const out = {};
  for (const k of Object.keys(schema)) if (named(k))
    out[k] = restore(schema[k], has(value,k) ? value[k] : undefined, k, report);
  if (countMaps.has(path)) {
    for (const [k,v] of Object.entries(value)) {
      if (!named(k) || has(out,k)) continue;
      if (safeAmount(v)) out[k] = v; else report.fixed = true;
    }
  }
  return out;
}

// Returns an independent state every time. Pass {offlineCapSeconds: n} to tune AFK earnings.
// Invalid and future-version saves never earn time. Clock rollback cannot give negative time.
export function deserialize(raw, nowMs = Date.now(), initialStateFactory, options = {}) {
  const fresh = safeInitial(initialStateFactory);
  const result = (state, elapsedSeconds, warning = null) => ({state, elapsedSeconds, warning});
  if (!fresh) return result({}, 0, 'Initial save schema is unavailable.');
  if (raw === null || raw === undefined) return result(fresh, 0);
  try {
    if (typeof raw !== 'string' || !raw.length || raw.length > LIMIT) throw Error();
    const data = JSON.parse(raw);
    if (!record(data)) throw Error();
    if (data.version !== SAVE_VERSION)
      return result(fresh, 0, 'Unsupported save version. Existing save has not been changed.');
    if (!validTime(data.savedAtMs) || !record(data.state)) throw Error();
    const report = {fixed:false};
    const state = restore(fresh, data.state, '', report);
    if (report.fixed) return result(state, 0, 'Invalid or missing save fields were restored to defaults.');
    if (!validTime(nowMs) || nowMs < data.savedAtMs) return result(state, 0, 'Clock moved backwards or is invalid. No away time was awarded.');
    const cap = safeAmount(options?.offlineCapSeconds) ? options.offlineCapSeconds : OFFLINE_CAP_SECONDS;
    return result(state, Math.min(cap, (nowMs - data.savedAtMs) / 1000));
  } catch {
    return result(fresh, 0, 'Unreadable save. Using a fresh state.');
  }
}

export function load(storage, nowMs = Date.now(), initialStateFactory, options = {}) {
  try {
    return deserialize(storage.getItem(SAVE_KEY), nowMs, initialStateFactory, options);
  } catch {
    return {state: safeInitial(initialStateFactory) ?? {}, elapsedSeconds: 0, warning: 'Local saves are unavailable in this browser.'};
  }
}

// Atomic single-key write. Keep a high-water clock to avoid double awarding after rollback.
// Never clobber a save with an explicitly different version (e.g. an older open tab).
export function save(storage, state, nowMs = Date.now()) {
  try {
    if (!validTime(nowMs)) return false;
    const old = storage.getItem(SAVE_KEY);
    let at = nowMs;
    if (typeof old === 'string' && old.length <= LIMIT) {
      let data;
      try { data = JSON.parse(old); } catch { /* A caller may intentionally replace bad JSON. */ }
      if (record(data) && has(data, 'version') && data.version !== SAVE_VERSION) return false;
      if (record(data) && data.version === SAVE_VERSION && validTime(data.savedAtMs) && record(data.state)) at = Math.max(at, data.savedAtMs);
    }
    const json = serialize(state, at);
    if (json === null) return false;
    storage.setItem(SAVE_KEY, json);
    return true;
  } catch { return false; }
}
