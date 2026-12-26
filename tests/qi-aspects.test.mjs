import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_QI_ASPECT,QI_ASPECTS,resolveQiAspect} from '../src/qi-aspects.mjs';
import {advanceQiSpring} from '../src/qi-bar-vfx.mjs';

test('reference aspects offer bounded immutable shader palettes and complete fallback colors',()=>{
  assert.equal(DEFAULT_QI_ASPECT,'jade');
  assert.deepEqual(Object.keys(QI_ASPECTS),['jade','gold','azure','crimson','void']);
  assert.deepEqual(QI_ASPECTS.jade.shader.mid,[.14,.64,.50]);
  assert.deepEqual(QI_ASPECTS.azure.shader.highlight,[.94,.99,1]);
  assert.equal(QI_ASPECTS.jade.css.dom,'linear-gradient(180deg,#b0dcc1,#74b18e 34%,#315c4c 95%)');
  const gradients=new Set();
  for(const [key,palette] of Object.entries(QI_ASPECTS)){
    assert.equal(resolveQiAspect(key),key);
    assert.ok(Object.isFrozen(palette)&&Object.isFrozen(palette.shader)&&Object.isFrozen(palette.css));
    assert.deepEqual(Object.keys(palette.shader),['deep','mid','bright','highlight','accent']);
    for(const color of Object.values(palette.shader)){
      assert.ok(Object.isFrozen(color));
      assert.equal(color.length,3);
      assert.ok(color.every(n=>Number.isFinite(n)&&n>=0&&n<=1));
    }
    for(const [kind,length] of Object.entries({fluid:5,veins:2,surge:4,smoke:2,spark:2,arc:2})){
      assert.ok(Object.isFrozen(palette.css[kind]));
      assert.equal(palette.css[kind].length,length);
    }
    gradients.add(palette.css.dom);
  }
  assert.equal(gradients.size,5);
});
test('amber alias maps to gold and unsupported aspects cannot mutate selection',()=>{
  assert.equal(resolveQiAspect('amber'),'gold');
  for(const key of ['__proto__','constructor','toString','unknown','',null,undefined,0,{}])
    assert.equal(resolveQiAspect(key),null);
});
test('spring settles below the authoritative fill and snaps at realm spending',()=>{
  let state={current:0,velocity:0};
  for(let i=0;i<180;i++){
    const before=state.current;
    state=advanceQiSpring(state.current,state.velocity,.5,1/30);
    assert.ok(state.current>=before&&state.current<=.5);
  }
  assert.equal(state.current,.5);
  assert.deepEqual(advanceQiSpring(state.current,state.velocity,.1,1/30),{current:.1,velocity:0});
});
