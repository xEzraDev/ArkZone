import {test} from 'node:test';
import assert from 'node:assert/strict';
import {installInputLock} from '../src/input-lock.mjs';

// Simulate listener targets independently from browser input generation. The browser
// suite additionally drives real trusted touch gestures and samples bounded touch swipes.
function harness() {
  class Target {
    handlers=new Map();
    addEventListener(k,f){(this.handlers.get(k)||this.handlers.set(k,new Set()).get(k)).add(f)}
    removeEventListener(k,f){this.handlers.get(k)?.delete(f)}
    fire(type,fields={}){
      const e={target:this,cancelable:true,defaultPrevented:false,preventDefault(){this.defaultPrevented=true},...fields};
      for(const f of this.handlers.get(type)||[])f(e);
      return e.defaultPrevented;
    }
  }
  const root=new Target(),doc=new Target(),art={},button={closest:()=>button};
  Object.assign(doc,{body:{},documentElement:{},defaultView:{innerWidth:390}});
  Object.assign(root,{ownerDocument:doc,contains:x=>x===art||x===button});
  return {root,doc,art,button,off:installInputLock(root)};
}

test('free single taps and button edge taps; guard edge drags and multi-touch',()=>{
  const {root,art,button}=harness();
  const touch=(type,target,...xs)=>root.fire(type,{target,touches:xs.map(clientX=>({clientX}))});
  for(const x of [2,389]){assert.equal(touch('touchstart',art,x),true);assert.equal(touch('touchstart',button,x),false)}
  assert.equal(touch('touchstart',art,120),false);
  assert.equal(touch('touchmove',art,118),false);
  assert.equal(touch('touchstart',button,120,280),true);
  assert.equal(touch('touchmove',art,80,320),true);
  assert.equal(root.fire('touchend',{target:button}),false);
  assert.equal(root.fire('click',{target:button}),false);
});

test('no game zoom or text selection; browser keys, keyboard focus, right click remain available',()=>{
  const {root,doc,art}=harness();
  assert.equal(root.fire('wheel',{target:art,ctrlKey:false}),false);
  assert.equal(root.fire('wheel',{target:art,ctrlKey:true}),true);
  for(const type of ['dblclick','selectstart','dragstart'])assert.equal(root.fire(type,{target:art}),true);
  for(const type of ['gesturestart','gesturechange','gestureend']){
    assert.equal(doc.fire(type,{target:art}),true);assert.equal(doc.fire(type),true);
    assert.equal(doc.fire(type,{target:{}}),false);
  }
  assert.equal(root.fire('contextmenu',{target:art,pointerType:'touch'}),true);
  assert.equal(root.fire('contextmenu',{target:art,pointerType:'mouse',button:2}),false);
  assert.equal(root.fire('contextmenu',{target:art,pointerType:'',clientX:0,clientY:0}),false);
  for(const key of ['Tab','+','-','Backspace','ArrowLeft'])assert.equal(root.fire('keydown',{key,ctrlKey:true}),false);
});

test('cleanup removes guards, does not rely on browser history or alter noncancelable events',()=>{
  const {root,doc,off}=harness();
  assert.equal(doc.fire('gesturestart',{cancelable:false}),false);
  off();off();
  assert.equal(root.fire('wheel',{ctrlKey:true}),false);
  assert.equal(doc.fire('gesturestart'),false);
  assert.equal(root.fire('selectstart'),false);
});
