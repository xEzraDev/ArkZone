import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createGainMeter} from '../src/qi-gain-vfx.mjs';
const state=(qi,rate=1,started=true)=>({qi,hasCultivated:started,realm:{name:'Realm '+rate,qiPerSecond:rate}});
test('Qi wisps only pulse for a full second of actual cultivation income',()=>{
 const m=createGainMeter(),see=(amt,rate=1,started=true)=>m.observe(state(amt,rate,started),true);
 assert.equal(see(0,1,false),false);assert.equal(see(0),false);assert.equal(see(.25),false);
 assert.equal(see(.5),false);assert.equal(see(.75),false);assert.equal(see(1),true);
 assert.equal(see(1),false);assert.equal(see(1.75),false);assert.equal(see(2),true);
 assert.equal(see(0,2),false);assert.equal(see(.5,2),false);assert.equal(see(1,2),false);
 assert.equal(see(1.5,2),false);assert.equal(see(2,2),true);
});
test('navigation, realm spending, delayed ticks and duplicates do not queue fake gains',()=>{
 const m=createGainMeter();assert.equal(m.observe(state(0),false),false);
 assert.equal(m.observe(state(6),true),false);assert.equal(m.observe(state(63),true),true);
 assert.equal(m.observe(state(3,2),true),false);assert.equal(m.observe(state(3,2),true),false);
 m.reset();assert.equal(m.observe(state(66,2),true),false);assert.equal(m.observe(state(66.5,2),true),false);
 assert.equal(m.observe(state(67,2),false),false);assert.equal(m.observe(state(99,2),true),false);
 assert.equal(m.observe(state(101,2),true),true);assert.equal(m.observe(state(101,2),true),false);
});
