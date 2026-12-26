import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SESSION_REALMS,SESSION_CHARACTER_STATS,SESSION_QI_CAP,createSessionProgression,
  getSessionCharacterStats,creditSessionQi,advanceSessionRealm
} from '../src/session-progression.mjs';
import {createSessionEngine} from '../src/engine.mjs';

// Independently calculate the complete approved curve as integer half-up
// rational growth. The factor is selected by absolute Roman-stage position,
// not by the production table or receipt kind.
const STAT_KEYS=['maxHP','attack','defense'];
function expectedCurve(){
  let row=[100n,10n,5n];
  const rows=[row.map(Number)];
  for(let i=1;i<=80;i++){
    const pct=(i-1)%10===0?20n:10n;
    row=row.map(n=>{const increment=(n*pct+50n)/100n;return n+(increment<1n?1n:increment)});
    rows.push(row.map(Number));
  }
  return rows;
}
const EXPECTED=expectedCurve();
const triple=v=>STAT_KEYS.map(k=>v[k]);
const publicStats=v=>({currentHP:v.currentHP,maxHP:v.maxHP,attack:v.attack,defense:v.defense,hp:v.hp,maxHp:v.maxHp});
function assertView(v,index){
  const [maxHP,attack,defense]=EXPECTED[index];
  assert.deepEqual(publicStats(v),{currentHP:maxHP,maxHP,attack,defense,hp:maxHP,maxHp:maxHP});
  assert.equal(v.realm.index,index);
  assert.equal(v.spiritStones,0);
}
test('all 81 immutable live character baselines match integer half-up stat growth, independent of the Qi curve',()=>{
  assert.equal(SESSION_CHARACTER_STATS.length,81);
  assert.ok(Object.isFrozen(SESSION_CHARACTER_STATS));
  for(const [index,row] of SESSION_CHARACTER_STATS.entries()){
    assert.ok(Object.isFrozen(row));
    assert.deepEqual(triple(row),EXPECTED[index]);
    assert.ok(triple(row).every(Number.isSafeInteger));
    if(index)for(const k of STAT_KEYS)assert.ok(row[k]>SESSION_CHARACTER_STATS[index-1][k]);
  }
  const examples={0:[100,10,5],1:[120,12,6],2:[132,13,7],10:[283,28,15],11:[340,34,18],80:[410948,41679,22356]};
  for(const [i,want] of Object.entries(examples))assert.deepEqual(triple(SESSION_CHARACTER_STATS[i]),want);
});
test('paid breakthroughs restore separately stored current health; unpaid, invalid and terminal transitions cannot heal or change stats',()=>{
  const p=createSessionProgression();
  assert.deepEqual(getSessionCharacterStats(p),{currentHP:100,maxHP:100,attack:10,defense:5});
  for(let i=0;i<80;i++){
    const from=SESSION_REALMS[i],next=SESSION_REALMS[i+1];
    // Only the unit-test fixture represents future damage; the public game
    // introduces no action that can reduce HP.
    p.currentHP=i%2===0?0:Math.floor(EXPECTED[i][0]/2);
    const wound=p.currentHP;
    p.qi=from.requiredQi-1;
    const before={...p};const stats=getSessionCharacterStats(p);
    assert.equal(stats.currentHP,wound);assert.equal(stats.maxHP,EXPECTED[i][0]);
    assert.equal(advanceSessionRealm(p),false);assert.deepEqual(p,before);
    const paidBalance=from.requiredQi+3;
    p.qi=paidBalance;
    const paid=advanceSessionRealm(p);
    assert.equal(paid.kind,from.nextBreakthroughKind);
    assert.equal(p.realmIndex,next.index);assert.equal(p.qi,3);
    assert.equal(p.currentHP,EXPECTED[i+1][0]);assert.deepEqual(triple(getSessionCharacterStats(p)),EXPECTED[i+1]);
    // Same moment, insufficient surplus: no additional healing/advance.
    p.currentHP=Math.floor(p.currentHP/2);
    const duplicate={...p};
    assert.equal(advanceSessionRealm(p),false);assert.deepEqual(p,duplicate);
  }
  p.currentHP=1;p.qi=SESSION_QI_CAP;
  const terminal={...p};
  assert.equal(advanceSessionRealm(p),false);assert.deepEqual(p,terminal);
  assert.equal(creditSessionQi(p,100,10_000).awarded,0);assert.equal(p.currentHP,1);
  assert.deepEqual(getSessionCharacterStats(p),{currentHP:1,maxHP:410948,attack:41679,defense:22356});
  for(const realmIndex of [-1,81,4.1,NaN,Infinity,undefined,null]){
    const bad={...p,realmIndex};const copy={...bad};
    assert.equal(advanceSessionRealm(bad),false);assert.deepEqual(bad,copy);
  }
  assert.equal(advanceSessionRealm(null),false);
});
test('normal and TEST sessions share all 81 attribute values; clock income alone, rejected commands and balance saturation cannot alter them',()=>{
  for(const qiMultiplier of [1,10_000]){
    let t=0,notifications=0;
    const e=createSessionEngine({now:()=>t,qiMultiplier});
    const stop=e.subscribe(v=>{notifications++;assertView(v,v.realm.index)});
    assertView(e.getView(),0);assert.equal(e.action('breakthrough'),false);
    assert.equal(e.action('fight','mist-hare'),false);assert.equal(e.action('consume','food'),false);
    assert.equal(e.action('cultivate'),true);
    for(let i=0;i<80;i++){
      const before=e.getView(),from=SESSION_REALMS[i];assertView(before,i);
      if(before.qi<from.requiredQi){
        const n=Math.ceil((from.requiredQi-before.qi)/before.qiPerSecond);
        t+=n*1000;e.tick();
      }
      const funded=e.getView();
      assertView(funded,i);assert.equal(funded.canBreakthrough,true);
      assert.equal(e.action('breakthrough'),true);
      const after=e.getView();assertView(after,i+1);
      assert.equal(after.qi,funded.qi-from.requiredQi);
      assert.equal(after.lastBreakthrough.sequence,i+1);assert.equal(after.lastBreakthrough.kind,from.nextBreakthroughKind);
      if(!after.canBreakthrough){
        const count=notifications;
        assert.equal(e.action('breakthrough'),false);
        assert.deepEqual(e.getView(),after);assert.equal(notifications,count);
      }
    }
    const terminal=e.getView();assertView(terminal,80);
    assert.equal(terminal.canBreakthrough,false);assert.equal(e.action('breakthrough'),false);
    t+=1e15;e.tick();assert.equal(e.getView().qi,SESSION_QI_CAP);assertView(e.getView(),80);
    const calls=notifications;assert.equal(e.action('breakthrough'),false);assert.equal(notifications,calls);
    assert.equal(e.getView().lastBreakthrough.sequence,80);
    // Public snapshot edits cannot turn into actual damage, boosts or new realm.
    const exposed=e.getView();exposed.currentHP=0;exposed.maxHP=0;exposed.attack=0;exposed.defense=0;exposed.realm.index=0;
    assertView(e.getView(),80);
    stop();assert.equal(e.persist(),false);e.dispose();
    assertView(createSessionEngine({now:()=>t,qiMultiplier}).getView(),0);
  }
});
