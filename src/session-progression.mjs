// Live, session-only cultivation ladder. The prototype combat/save progression
// in progression.mjs deliberately retains its original schema and stat bonuses.
// This single temporary playtest switch changes awards, never costs/base rates.
// Set to 1 to disable accelerated Qi without switching to another game mode.
export const TEST_QI_MULTIPLIER = 10_000;
export const SESSION_QI_CAP = Number.MAX_SAFE_INTEGER;
export const SESSION_SECOND_US = 1_000_000n;
const ROMAN = ['I','II','III','IV','V','VI','VII','VIII','IX','X'];
const REALM_NAMES = ['Qi Gathering','Foundation Establishment','Golden Core','Soul Formation',
  'Void Amalgamation','Body Integration','Tribulation Transcendent','Mahayana'];
const safeQi = n => Number.isFinite(n) ? Math.max(0, Math.min(SESSION_QI_CAP, Math.floor(n))) : 0;
export const sessionQiMultiplier = n => n === 10_000 ? 10_000 : 1;

// Outgoing thresholds use the CURRENT normal base rate. A minor breakthrough
// increases by the integer half-up 10% of the previous stage (minimum 1);
// each major breakthrough multiplies the previous base rate by five.
const realms = [Object.freeze({
  index:0, realmIndex:0, tierIndex:0, realmName:'Mortal Realm', name:'Mortal Realm',
  stageIndex:null, stageRoman:null, baseQiGain:1, requiredQi:60, targetSeconds:60,
  nextBreakthroughKind:'major', isFinal:false, isMaxRealm:false
})];
let rate=1;
for(let r=0;r<REALM_NAMES.length;r++){
  rate*=5;
  const realmName=REALM_NAMES[r]+' Realm';
  for(let s=1;s<=10;s++){
    if(s>1)rate+=Math.max(1,Math.floor((rate+5)/10));
    const index=realms.length,final=r===REALM_NAMES.length-1&&s===10;
    const targetSeconds=final?null:s===10?75+20*r:13+4*r+2*(s-1);
    realms.push(Object.freeze({index,realmIndex:index,tierIndex:r+1,realmName,
      name:realmName+' '+ROMAN[s-1],stageIndex:s,stageRoman:ROMAN[s-1],
      baseQiGain:rate,requiredQi:final?null:rate*targetSeconds,targetSeconds,
      nextBreakthroughKind:final?null:s===10?'major':'minor',isFinal:final,isMaxRealm:final}));
  }
}
export const SESSION_REALMS=Object.freeze(realms);

// Character attributes follow the actual live ladder's outgoing transition
// kind, not Qi, elapsed time, TEST gain or the older prototype's stat bonuses.
// Integer half-up growth (10% minor, 20% major), with at least +1 per stat.
// The 81 immutable baselines keep HP/Attack/Defense in exact safe integers.
const characterStats=[Object.freeze({maxHP:100,attack:10,defense:5})];
for(const from of SESSION_REALMS.slice(0,-1)){
  const previous=characterStats[from.index];
  const percent=from.nextBreakthroughKind==='major'?20:10;
  const grow=n=>n+Math.max(1,Math.floor((n*percent+50)/100));
  characterStats.push(Object.freeze({maxHP:grow(previous.maxHP),attack:grow(previous.attack),defense:grow(previous.defense)}));
}
export const SESSION_CHARACTER_STATS=Object.freeze(characterStats);

export function createSessionProgression(){return {realmIndex:0,qi:0,currentHP:SESSION_CHARACTER_STATS[0].maxHP,mastery:{sword:0}};}
function indexOf(p){return Number.isInteger(p?.realmIndex)?Math.max(0,Math.min(SESSION_REALMS.length-1,p.realmIndex)):0;}
export function getSessionCharacterStats(p){
  const base=SESSION_CHARACTER_STATS[indexOf(p)];
  // Current health is independent state for future combat; no live action
  // reduces it yet. A view never mutates the model or the immutable baseline.
  const currentHP=Number.isSafeInteger(p?.currentHP)?Math.max(0,Math.min(base.maxHP,p.currentHP)):base.maxHP;
  return {currentHP,...base};
}
export function getSessionRealm(p,multiplier=TEST_QI_MULTIPLIER){
  const base=SESSION_REALMS[indexOf(p)];
  return {...base,qiPerSecond:base.baseQiGain*sessionQiMultiplier(multiplier)};
}

const positiveWhole = n => typeof n === 'bigint' ? (n>0n?n:0n) :
  Number.isFinite(n)&&Number.isInteger(n)&&n>0?BigInt(n):0n;
const work = n => typeof n === 'bigint'&&n>0n?n:0n;

// A paid mid-second promotion must neither reprice the elapsed old-rate work
// nor discard it. Keep it privately as a fixed-point numerator until the
// next whole-second payout. Saturate any accrued work to the current balance
// cap; uncredited overflow cannot resurrect after spending at the cap.
export function retainSessionPartialQi(p,partialUs,carried=0n,multiplier=TEST_QI_MULTIPLIER){
  const partial=positiveWhole(partialUs),room=BigInt(SESSION_QI_CAP-safeQi(p.qi))*SESSION_SECOND_US;
  const existing=work(carried);
  if(partial>=SESSION_SECOND_US)throw new RangeError('Session partial elapsed time must be less than one second');
  const earned=existing+partial*BigInt(getSessionRealm(p,multiplier).qiPerSecond);
  return earned<room?earned:room;
}

// Credit only complete seconds. BigInt is used privately to compare fixed-point
// work against the exact remaining safe-integer room BEFORE multiplication;
// a long-suspended document cannot overflow or introduce fractional Qi.
// Pending old-rate work is added exactly once and sub-Qi remainder preserved.
export function creditSessionQi(p,wholeSeconds,multiplier=TEST_QI_MULTIPLIER,carried=0n){
  const seconds=positiveWhole(wholeSeconds),pending=work(carried);
  if(!seconds)return {awarded:0,carryNumerator:pending};
  const before=safeQi(p.qi),room=SESSION_QI_CAP-before;
  const capacity=BigInt(room)*SESSION_SECOND_US;
  const perSecond=BigInt(getSessionRealm(p,multiplier).qiPerSecond)*SESSION_SECOND_US;
  if(pending>=capacity||seconds>(capacity-pending)/perSecond){
    p.qi=SESSION_QI_CAP;
    return {awarded:room,carryNumerator:0n};
  }
  const total=pending+seconds*perSecond;
  const awarded=Number(total/SESSION_SECOND_US);
  p.qi=before+awarded;
  return {awarded,carryNumerator:p.qi===SESSION_QI_CAP?0n:total%SESSION_SECOND_US};
}

// One successful call spends exactly one outgoing threshold and carries every
// unspent whole Qi. The immutable receipt describes the PAID transition, not
// the subsequent stage's next opportunity. Unsuccessful actions return false.
export function advanceSessionRealm(p){
  if(!Number.isInteger(p?.realmIndex)||p.realmIndex<0||p.realmIndex>=SESSION_REALMS.length)return false;
  const current=SESSION_REALMS[p.realmIndex],balance=safeQi(p.qi);
  if(current.isFinal||current.requiredQi===null||balance<current.requiredQi)return false;
  const next=SESSION_REALMS[current.index+1];
  p.qi=balance-current.requiredQi;p.realmIndex=next.index;p.currentHP=SESSION_CHARACTER_STATS[next.index].maxHP;
  return Object.freeze({kind:current.nextBreakthroughKind,from:current.name,to:next.name,cost:current.requiredQi,
    fromIndex:current.index,toIndex:next.index});
}
