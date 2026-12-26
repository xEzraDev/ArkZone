import test from 'node:test';
import assert from 'node:assert/strict';
import {formatQi,fullQi} from '../src/number-format.mjs';

test('Qi compacts only after real thresholds and never rounds to an unearned unit',()=>{
  const cases=[[0,'0'],[999.99,'999'],[1000,'1K'],[1001,'1K'],[1099,'1K'],[1100,'1.1K'],
    [1200,'1.2K'],[999999,'999.9K'],[1e6,'1M'],[999999999,'999.9M'],[1e9,'1B'],
    [1.25e9,'1.2B'],[1e12,'1T'],[1e15,'1Qa'],[Number.MAX_SAFE_INTEGER,'9Qa']];
  for(const [value,expected] of cases)assert.equal(formatQi(value),expected,String(value));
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
