import test from 'node:test';
import assert from 'node:assert/strict';
import {createEconomy,gather,craft,canCraft,consume,addLoot,RECIPES,CONSUMABLES,GATHER_PRODUCT,HARVEST_SECONDS,INVENTORY_CAP} from '../src/economy.mjs';

test('new characters have independent inventories and a usable recovery ration',()=>{
  const a=createEconomy(), b=createEconomy();
  assert.ok(a.inventory.food>0);
  const revived=consume(a,'food',0,100);
  assert.equal(revived,CONSUMABLES.food.hp);
  assert.equal(a.inventory.food,b.inventory.food-1);
});

test('idle herb farm is deterministic across active ticks, offline elapsed time and save reload',()=>{
  const coarse=createEconomy(), fine=createEconomy();
  assert.equal(gather(coarse,24.75),2);
  for(let i=0;i<247;i++)gather(fine,0.1);
  gather(fine,0.05);
  assert.equal(fine.inventory.herb,coarse.inventory.herb);
  assert.ok(Math.abs(fine.gatherCarry-coarse.gatherCarry)<1e-9);
  const reloaded=JSON.parse(JSON.stringify(coarse));
  assert.equal(gather(reloaded,11.25),1);
  assert.equal(reloaded.gatherCarry,0);
  const long=createEconomy(); assert.equal(gather(long,3600*24),86400/HARVEST_SECONDS);
});

test('idle invalid deltas cannot remove or award resources; overflow saturates',()=>{
  const e=createEconomy();
  for(const dt of [0,-1,NaN,Infinity,'120']) assert.equal(gather(e,dt),0);
  assert.equal(e.inventory[GATHER_PRODUCT],0);
  gather(e,Number.MAX_VALUE);
  assert.equal(e.inventory.herb,INVENTORY_CAP);
  assert.ok(Number.isFinite(e.gatherCarry));
});

test('recipe costs are atomic, result durable, and invalid requests are ignored',()=>{
  const e=createEconomy();
  const before=structuredClone(e);
  for(const id of ['unknown','__proto__','constructor', 'sword']) assert.equal(craft(e,id),false);
  assert.deepEqual(e,before);
  gather(e,4*HARVEST_SECONDS);
  assert.equal(craft(e,'pill'),true); assert.equal(e.inventory.pill,1); assert.equal(e.inventory.herb,0);
  assert.equal(craft(e,'pill'),false);
  addLoot(e,{herb:2});
  assert.equal(craft(e,'food'),true); assert.equal(e.inventory.food,3);
  assert.equal(e.inventory.herb,0);
  e.inventory.food=INVENTORY_CAP; e.inventory.herb=2;
  assert.equal(craft(e,'food'),false); assert.equal(e.inventory.herb,2);
});

test('forge progression requires prior equipment; repeated clicks cannot stack gear',()=>{
  const e=createEconomy(); addLoot(e,{herb:100,ore:100});
  assert.equal(canCraft(e,'spiritSword'),false); assert.equal(craft(e,'spiritSword'),false);
  assert.equal(craft(e,'sword'),true); assert.equal(e.gearBonus,RECIPES.sword.gearBonus);
  const equipped=structuredClone(e);
  assert.equal(craft(e,'sword'),false); assert.deepEqual(e,equipped);
  assert.equal(craft(e,'spiritSword'),true); assert.equal(e.gearBonus,RECIPES.spiritSword.gearBonus);
  assert.ok(!canCraft(e,'sword')); assert.ok(!canCraft(e,'spiritSword'));
});

test('consumables respect max hp, invalid types and stock even on repeated input',()=>{
  const e=createEconomy(); e.inventory.food=1;
  assert.equal(consume(e,'food',100,100),100);
  assert.equal(consume(e,'ore',40,100),40);
  assert.equal(consume(e,'pill',40,100),40);
  assert.equal(consume(e,'food',40,Infinity),40);
  assert.equal(e.inventory.food,1);
  assert.equal(consume(e,'food',94,100),100);
  assert.equal(consume(e,'food',50,100),50); assert.equal(e.inventory.food,0);
});

test('loot rejects unsafe counts and unsafe keys; cap cannot overflow',()=>{
  const e=createEconomy(); const loot=JSON.parse('{"ore":3,"herb":-2,"pill":0.5,"pelt":4,"__proto__":12,"constructor":7,"toString":1,"prototype":1}');
  assert.equal(addLoot(e,loot),7);
  assert.deepEqual(e.inventory,{herb:0,ore:3,pill:0,food:2,pelt:4});
  e.inventory.ore=INVENTORY_CAP-1;
  assert.equal(addLoot(e,{ore:Number.MAX_SAFE_INTEGER}),1); assert.equal(e.inventory.ore,INVENTORY_CAP);
  assert.equal(addLoot(e,{ore:Infinity,food:NaN,herb:1e19}),0);
  assert.equal(addLoot(e,[]),0);
});
