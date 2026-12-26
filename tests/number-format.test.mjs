import test from 'node:test';
import assert from 'node:assert/strict';
import {formatQi,fullQi,formatAmount,fullAmount} from '../src/number-format.mjs';

test('Qi compacts only after real thresholds and never rounds to an unearned unit',()=>{
  const cases=[[0,'0'],[999.99,'999'],[1000,'1K'],[1001,'1K'],[1099,'1K'],[1100,'1.1K'],
    [1200,'1.2K'],[999999,'999.9K'],[1e6,'1M'],[999999999,'999.9M'],[1e9,'1B'],
    [1.25e9,'1.2B'],[1e12,'1T'],[1e15,'1Qa'],[Number.MAX_SAFE_INTEGER,'9Qa']];
  for(const [value,expected] of cases)assert.equal(formatQi(value),expected,String(value));
});
test('future Spirit Stones amounts use the same compact format without mutating currency',()=>{
  assert.equal(formatAmount,formatQi);assert.equal(fullAmount,fullQi);
  const fixture={spiritStones:1_234_567};
  assert.equal(formatAmount(fixture.spiritStones),'1.2M');
  assert.equal(fullAmount(fixture.spiritStones),'1,234,567');
  assert.deepEqual(fixture,{spiritStones:1_234_567});
});
test('Full Qi text stays unabbreviated and internal state is not modified',()=>{
  const state={qi:1234567.75};
  assert.equal(fullQi(state.qi),'1,234,567');
  assert.equal(formatQi(state.qi),'1.2M');
  assert.equal(state.qi,1234567.75);
  for(const v of [NaN,Infinity,-100,undefined,null]){
    assert.equal(formatQi(v),'0');assert.equal(fullQi(v),'0');
  }
});

test('approved late-stage costs, accelerated per-second income and capped balance retain exact accessible amounts',()=>{
  const cases=[
    [22_982_286_969,'22.9B','22,982,286,969'],
    [443_517_819,'443.5M','443,517,819'],
    [4_435_178_190_000,'4.4T','4,435,178,190,000'],
    [999_999_999_999,'999.9B','999,999,999,999'],
    [999_999_999_999_999,'999.9T','999,999,999,999,999'],
    [1_000_000_000_000_000,'1Qa','1,000,000,000,000,000'],
    [Number.MAX_SAFE_INTEGER,'9Qa','9,007,199,254,740,991']
  ];
  for(const [value,compact,full] of cases){assert.equal(formatQi(value),compact);assert.equal(fullQi(value),full);}
});
