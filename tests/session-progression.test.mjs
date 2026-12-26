import test from 'node:test';
import assert from 'node:assert/strict';
import {SESSION_REALMS,TEST_QI_MULTIPLIER,SESSION_QI_CAP,SESSION_SECOND_US,createSessionProgression,getSessionRealm,creditSessionQi,retainSessionPartialQi,advanceSessionRealm} from '../src/session-progression.mjs';
import {createProgression,getRealm,getStats} from '../src/progression.mjs';

const ROMAN=['I','II','III','IV','V','VI','VII','VIII','IX','X'];
// Independent approved examples; both outgoing costs are on the stated stage.
const TABLE=[
  ['Qi Gathering Realm',5,65,14,1050],
  ['Foundation Establishment Realm',70,1190,165,15675],
  ['Golden Core Realm',825,17325,1947,223905],
  ['Soul Formation Realm',9735,243375,22956,3099060],
  ['Void Amalgamation Realm',114780,3328620,270644,41949820],
  ['Body Integration Realm',1353220,44656260,3190823,558394025],
  ['Tribulation Transcendent Realm',15954115,590302255,37618970,7335699150],
  ['Mahayana Realm',188094850,7711888850,443517819,null]
];

test('all 81 live states have approved Roman labels, exact gains and increasing base-rate thresholds',()=>{
  assert.equal(SESSION_REALMS.length,81);assert.ok(Object.isFrozen(SESSION_REALMS));
  const mortal=SESSION_REALMS[0];
  assert.equal(mortal.name,'Mortal Realm');assert.equal(mortal.stageRoman,null);assert.equal(mortal.stageIndex,null);
  assert.equal(mortal.baseQiGain,1);assert.equal(mortal.requiredQi,60);assert.equal(mortal.nextBreakthroughKind,'major');
  let previous=mortal,major=0,minor=0,time=mortal.targetSeconds;
  for(let r=0;r<TABLE.length;r++){
    const [name,iRate,iCost,xRate,xCost]=TABLE[r];
    for(let s=1;s<=10;s++){
      const index=1+r*10+s-1,stage=SESSION_REALMS[index],final=index===80;
      assert.ok(Object.isFrozen(stage));assert.equal(stage.index,index);assert.equal(stage.realmIndex,index);
      assert.equal(stage.tierIndex,r+1);assert.equal(stage.realmName,name);assert.equal(stage.name,`${name} ${ROMAN[s-1]}`);
      assert.equal(stage.stageRoman,ROMAN[s-1]);assert.equal(stage.stageIndex,s);
      if(s===1){assert.equal(previous.nextBreakthroughKind,'major');assert.equal(stage.baseQiGain,previous.baseQiGain*5);major++;}
      else{assert.equal(previous.nextBreakthroughKind,'minor');assert.equal(stage.baseQiGain,previous.baseQiGain+Math.max(1,Math.round(previous.baseQiGain*.10)));minor++;}
      assert.ok(stage.baseQiGain>previous.baseQiGain&&Number.isSafeInteger(stage.baseQiGain));
      if(s===1){assert.equal(stage.baseQiGain,iRate);assert.equal(stage.requiredQi,iCost);}
      if(s===10){assert.equal(stage.baseQiGain,xRate);assert.equal(stage.requiredQi,xCost);}
      assert.equal(stage.isFinal,final);assert.equal(stage.isMaxRealm,final);
      if(final){assert.equal(stage.requiredQi,null);assert.equal(stage.targetSeconds,null);assert.equal(stage.nextBreakthroughKind,null);}
      else{
        const expected=s===10?75+20*r:13+4*r+2*(s-1);
        assert.equal(stage.targetSeconds,expected);assert.equal(stage.requiredQi,stage.baseQiGain*expected);
        assert.ok(stage.requiredQi>previous.requiredQi&&Number.isSafeInteger(stage.requiredQi),'outgoing cost must strictly increase');
        time+=expected;
      }
      previous=stage;
    }
  }
  assert.equal(major,8);assert.equal(minor,72);assert.equal(time,3525);
  assert.equal(SESSION_REALMS[79].requiredQi,22_982_286_969);assert.equal(SESSION_REALMS[80].baseQiGain,443_517_819);
});

test('one temporary multiplier changes only income, never the normal table or required costs',()=>{
  assert.equal(TEST_QI_MULTIPLIER,10_000);
  for(const expected of SESSION_REALMS){
    const p={realmIndex:expected.index,qi:0},normal=getSessionRealm(p,1),testMode=getSessionRealm(p,10_000),defaultMode=getSessionRealm(p);
    assert.equal(normal.qiPerSecond,expected.baseQiGain);assert.equal(testMode.qiPerSecond,expected.baseQiGain*10_000);
    assert.deepEqual(defaultMode,testMode);assert.equal(normal.requiredQi,testMode.requiredQi);assert.equal(normal.baseQiGain,testMode.baseQiGain);
    assert.ok(Number.isSafeInteger(testMode.qiPerSecond));
  }
  assert.equal(getSessionRealm({realmIndex:80}).qiPerSecond,4_435_178_190_000);
  // Data and bonuses in the inactive older combat/save prototype are untouched.
  const legacy=createProgression();assert.equal(getRealm(legacy).name,'Mortal');assert.equal(getStats(legacy).maxHp,100);
  legacy.realmIndex=6;assert.equal(getRealm(legacy).name,'Heaven Ascendant');assert.equal(getRealm(legacy).qiPerSecond,64);assert.equal(getStats(legacy).maxHp,700);
});

test('all 80 paid transitions are manual, atomic, carry surplus, and identify only the transition actually paid',()=>{
  const p=createSessionProgression();
  for(let i=0;i<80;i++){
    const from=SESSION_REALMS[i],to=SESSION_REALMS[i+1];assert.equal(p.realmIndex,i);
    p.qi=from.requiredQi-1;const before={...p};assert.equal(advanceSessionRealm(p),false);assert.deepEqual(p,before);
    const surplus=12345+i;p.qi=from.requiredQi+surplus;
    const paid=advanceSessionRealm(p);assert.ok(Object.isFrozen(paid));
    assert.deepEqual(paid,{kind:from.nextBreakthroughKind,from:from.name,to:to.name,cost:from.requiredQi,fromIndex:i,toIndex:i+1});
    assert.equal(p.qi,surplus);assert.equal(p.realmIndex,i+1);
  }
  assert.equal(getSessionRealm(p).isMaxRealm,true);const before={...p};assert.equal(advanceSessionRealm(p),false);assert.deepEqual(p,before);
  assert.equal(creditSessionQi(p,1,1).awarded,443_517_819);assert.equal(p.realmIndex,80);
  assert.equal(advanceSessionRealm(p),false);
});

test('whole-second model awards use actual rates, never auto-spend, and reject fractional/invalid intervals',()=>{
  for(const realm of SESSION_REALMS){
    const p={realmIndex:realm.index,qi:0};
    assert.deepEqual(creditSessionQi(p,3,1),{awarded:realm.baseQiGain*3,carryNumerator:0n});
    assert.equal(p.qi,realm.baseQiGain*3);assert.equal(p.realmIndex,realm.index);
    const pay=creditSessionQi(p,1n,10_000);assert.equal(pay.awarded,realm.baseQiGain*10_000);assert.equal(p.realmIndex,realm.index);
    const qi=p.qi;
    for(const invalid of [0,-1,-1n,.9,NaN,Infinity,undefined])assert.equal(creditSessionQi(p,invalid).awarded,0);
    assert.equal(p.qi,qi);
  }
});

test('fixed-point partial work uses the old effective rate, combines only at a whole packet, and keeps sub-Qi remainder',()=>{
  const p={realmIndex:0,qi:60};
  const first=retainSessionPartialQi(p,500_000n,0n,1);assert.equal(first,500_000n);
  assert.equal(p.qi,60);assert.ok(advanceSessionRealm(p));
  assert.deepEqual(creditSessionQi(p,0,1,first),{awarded:0,carryNumerator:first});
  const next=creditSessionQi(p,13,1,first);assert.equal(next.awarded,65);assert.equal(next.carryNumerator,500_000n);
  assert.equal(p.qi,65);const carried=retainSessionPartialQi(p,100_000n,next.carryNumerator,1);
  assert.equal(carried,SESSION_SECOND_US);assert.ok(advanceSessionRealm(p));
  assert.deepEqual(creditSessionQi(p,1,1,carried),{awarded:7,carryNumerator:0n});assert.equal(p.qi,7);
});

test('safe cap conserves exact last Qi and discards overflow before large multiplication',()=>{
  const p={realmIndex:80,qi:0},rate=getSessionRealm(p).qiPerSecond;
  p.qi=SESSION_QI_CAP-rate*2-1;
  assert.deepEqual(creditSessionQi(p,2),{awarded:rate*2,carryNumerator:0n});assert.equal(p.qi,SESSION_QI_CAP-1);
  assert.deepEqual(creditSessionQi(p,1),{awarded:1,carryNumerator:0n});assert.equal(p.qi,SESSION_QI_CAP);
  assert.deepEqual(creditSessionQi(p,100n**100n),{awarded:0,carryNumerator:0n});
  assert.equal(retainSessionPartialQi(p,999_999n,500n),0n);
  const poor={realmIndex:80,qi:123};const payment=creditSessionQi(poor,10n**400n);
  assert.equal(payment.awarded,SESSION_QI_CAP-123);assert.equal(poor.qi,SESSION_QI_CAP);assert.equal(payment.carryNumerator,0n);
  assert.ok(Number.isSafeInteger(poor.qi));
  const tight={realmIndex:1,qi:SESSION_QI_CAP-2};
  const carry=retainSessionPartialQi(tight,999_000n,0n,10_000);
  assert.equal(carry,2n*SESSION_SECOND_US,'uncredited partial work must not resurrect above the old capacity');
  assert.deepEqual(creditSessionQi(tight,1,10_000,carry),{awarded:2,carryNumerator:0n});
});
