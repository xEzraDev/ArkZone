import test from 'node:test';import assert from 'node:assert/strict';
import {createEngine,createInitialState,simulate} from '../src/engine.mjs';
import {SAVE_KEY} from '../src/persistence.mjs';
const memory=()=>{let m=new Map;return{getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)}};
test('cultivate, breakthrough and offline claim once',()=>{
 let t=10000;const storage=memory();let a=createEngine({storage,now:()=>t});t+=60000;a.tick();
 assert.equal(a.getView().qi,60);assert.equal(a.action('breakthrough'),true);assert.equal(a.getView().realm.name,'Breath Gathering');a.dispose();
 t+=10000;a=createEngine({storage,now:()=>t});assert.equal(a.getView().qi,20);a.dispose();
 a=createEngine({storage,now:()=>t});assert.equal(a.getView().qi,20);
});
test('hunt repeatedly and retreat banks all loot a single time',()=>{
 let t=0;const a=createEngine({storage:memory(),now:()=>t});assert.equal(a.action('fight','mist-hare'),true);
 t=7000;a.tick();const v=a.getView();assert.ok(v.combat.kills>=1);assert.ok(v.combat.pendingLoot.ore>=1);assert.equal(v.inventory.ore,0);
 const before=v.combat.pendingLoot.ore;assert.ok(a.action('leave'));assert.equal(a.getView().inventory.ore,before);
 assert.equal(a.action('leave'),false);assert.equal(a.getView().inventory.ore,before);
});
test('player death returns lobby, forfeits pending drops, can heal from zero',()=>{
 let t=0;const a=createEngine({storage:memory(),now:()=>t});assert.ok(a.action('fight','mist-hare'));
 t=800000;a.tick();assert.equal(a.getView().activity,'lobby');assert.equal(a.getView().hp,0);assert.equal(a.getView().inventory.ore,0);
 assert.equal(a.action('fight','mist-hare'),false);assert.ok(a.action('consume','food'));assert.ok(a.getView().hp>0);
});
test('time chunking is deterministic through mastery levels',()=>{
 const a=createInitialState(),b=createInitialState();for(const s of [a,b]){s.activity='combat';Object.assign(s.combat,{active:true,enemyId:'mist-hare',enemyHP:19,playerHP:100,phase:'fighting'});}
 simulate(a,60);for(let i=0;i<240;i++)simulate(b,.25);assert.deepEqual(a,b);
});
test('corrupt active fight never grants imports or crashes',()=>{
 let t=0;const storage=memory();const a=createEngine({storage,now:()=>t});a.action('fight','mist-hare');let raw=JSON.parse(storage.getItem(SAVE_KEY));raw.state.combat.enemyId='invalid';storage.setItem(SAVE_KEY,JSON.stringify(raw));t=100000;const b=createEngine({storage,now:()=>t});assert.equal(b.getView().activity,'lobby');assert.equal(b.getView().offlineSeconds,0);
});
