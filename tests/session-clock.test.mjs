import test from 'node:test';
import assert from 'node:assert/strict';
import {createSessionEngine} from '../src/engine.mjs';
import {mountSessionClock} from '../src/session-clock.mjs';
import {SESSION_QI_CAP} from '../src/session-progression.mjs';
function fixture(){
 let t=0,next=0;const timers=new Map(),doc=new EventTarget(),win=new EventTarget();doc.hidden=false;
 const engine=createSessionEngine({now:()=>t});
 const stop=mountSessionClock(engine,{document:doc,window:win,setTimer:(f,ms)=>{const id=++next;timers.set(id,{f,due:t+ms});return id},clearTimer:id=>timers.delete(id)});
 const time=ms=>{t=ms};
 const wake=()=>{const due=[...timers.values()].filter(x=>x.due<=t);assert.ok(due.length<=1);due.forEach(x=>x.f());return due.length};
 const due=()=>{assert.ok(timers.size<=1);return [...timers.values()][0]?.due??null};
 const visibility=hidden=>{doc.hidden=hidden;doc.dispatchEvent(new Event('visibilitychange'))};
 return {engine,stop,time,wake,due,visibility,win,timers};
}
test('live clock schedules only exact whole-second receipts and preserves old-rate partial work',()=>{
 const f=fixture(),e=f.engine;
 assert.equal(f.due(),null);f.time(275);assert.equal(e.getView().qi,0);
 assert.ok(e.action('cultivate'));assert.equal(f.due(),1275);
 f.time(1274);assert.equal(f.wake(),0);assert.equal(e.getView().qi,0);
 f.time(1275);assert.equal(f.wake(),1);assert.equal(e.getView().qi,10000);assert.equal(f.due(),2275);
 f.time(1525);assert.ok(e.action('breakthrough'));assert.equal(e.getView().qi,9940);assert.equal(f.due(),2525);
 f.time(2524);assert.equal(f.wake(),0);assert.equal(e.getView().qi,9940);
 f.time(2525);assert.equal(f.wake(),1);assert.equal(e.getView().qi,62440);assert.equal(f.due(),3525);
 f.stop();assert.equal(f.due(),null);
});
test('hidden session has zero timer and pays exact elapsed time on return without replay',()=>{
 const f=fixture(),e=f.engine;assert.ok(e.action('cultivate'));assert.equal(f.due(),1000);
 f.time(500);f.visibility(true);assert.equal(f.due(),null);f.time(3250);assert.equal(f.wake(),0);assert.equal(e.getView().qi,0);
 f.visibility(false);assert.equal(e.getView().qi,30000);assert.equal(f.due(),4000);
 f.win.dispatchEvent(new Event('pageshow'));assert.equal(e.getView().qi,30000);assert.equal(f.due(),4000);
 f.time(4000);assert.equal(f.wake(),1);assert.equal(e.getView().qi,40000);
 f.time(5e16);f.visibility(true);f.visibility(false);assert.equal(e.getView().qi,SESSION_QI_CAP);assert.equal(f.due(),null);
 assert.ok(e.action('breakthrough'));assert.equal(e.getView().qi,SESSION_QI_CAP-60);assert.notEqual(f.due(),null);f.stop();
});
