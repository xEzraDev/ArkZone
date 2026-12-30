import test from 'node:test';
import assert from 'node:assert/strict';
import {createPaperTierCache,createPaperEncodedBaseCache,paperBodyVariant,PAPER_BODY_CAP_BYTES,PAPER_BASE_TARGET_BYTES,PAPER_HIGH_TARGET_BYTES} from '../src/explore/paper-tier-cache.mjs';
const turn=()=>new Promise(r=>setImmediate(r));
const page={w:10,h:10},meta={a:page,b:page,c:page,d:page},im=()=>({width:10,height:10,closed:0,close(){this.closed++;}});
test('the exact compressed-compatible high pool cannot exceed the original decoded body cap',()=>{
  assert.equal(PAPER_BASE_TARGET_BYTES+PAPER_HIGH_TARGET_BYTES,PAPER_BODY_CAP_BYTES);
});
test('complete clip gates high-detail without inconsistent frame-to-frame resolution or blank fallback',async()=>{
  const pending=new Map(),cache=createPaperTierCache(meta,k=>new Promise(resolve=>pending.set(k,resolve)),{budget:800});
  const base={image:'base',retina:{image:'a',scale:1/2.6,pivotX:30,pivotY:60}},clip={retinaPages:['a','b']},bi=im();
  cache.request(['a','b'],['c']);await turn();
  assert.equal(cache.stats().reservedBytes,800);
  const a=im();pending.get('a')(a);await turn();
  assert.equal(paperBodyVariant(base,clip,bi,.8,cache).tier,'base');
  assert.equal(cache.stats().decodedBytes+cache.stats().reservedBytes,800);
  pending.get('b')(im());await turn();
  assert.equal(cache.complete(['a','b']),true);
  const choice=paperBodyVariant(base,clip,bi,.8,cache);assert.equal(choice.tier,'retina');assert.equal(choice.image,a);assert.equal(choice.scale,1/2.6);
  assert.equal(cache.stats().activeRequests,0);
  assert.deepEqual(cache.stats().readyPages.sort(),['a','b']);
  cache.dispose();assert.equal(a.closed,1);
});
test('current and last presented clip are protected until draw completes, then cold pages are evicted once',async()=>{
  const loaded=[],evicted=[],cache=createPaperTierCache(meta,async k=>{const image=im();loaded.push([k,image]);return image;},{budget:800,evict:(image,k)=>evicted.push(k)});
  cache.request(['a','b']);await turn();assert.equal(cache.complete(['a','b']),true);
  cache.request(['c','d']);await turn();assert.equal(cache.complete(['a','b']),true);assert.equal(evicted.length,0);
  cache.completePresentation();await turn();
  assert.equal(cache.complete(['c','d']),true);assert.deepEqual(evicted.sort(),['a','b']);
  assert.ok(loaded.filter(([k])=>['a','b'].includes(k)).every(([,image])=>image.closed===1));
  cache.dispose();
});
test('prefetch does not churn higher-priority pages or violate capacity when many clips are sought',async()=>{
  const loaded=[],cache=createPaperTierCache(meta,async k=>{loaded.push(k);return im();},{budget:800});
  cache.request(['a'],['b','c','d']);await turn();
  for(let i=0;i<6;i++){cache.request(['a'],['b','c','d']);cache.completePresentation();await turn();}
  assert.deepEqual(loaded,['a','b']);assert.equal(cache.stats().decodedBytes,800);assert.equal(cache.stats().reservedBytes,0);cache.dispose();
});
test('invalid dimensions or fetch failures leave complete base art, retry only after cooldown and release reservations',async()=>{
  let t=0,attempts=0;const bad={width:9,height:10,closed:0,close(){this.closed++;}};
  const cache=createPaperTierCache(meta,async()=>{attempts++;return attempts===1?bad:im();},{budget:400,now:()=>t,retryMs:1000});
  cache.request(['a']);await turn();assert.equal(bad.closed,1);assert.equal(cache.stats().decodedBytes,0);assert.equal(cache.stats().reservedBytes,0);
  cache.request(['a']);await turn();assert.equal(attempts,1);
  t=1200;cache.request(['a']);await turn();assert.equal(cache.complete(['a']),true);assert.equal(attempts,2);
  cache.dispose();
});
test('an in-flight page completion after dispose releases its image and never attaches to retired cache',async()=>{
  let finish;const bitmap=im(),cache=createPaperTierCache(meta,()=>new Promise(r=>{finish=r;}),{budget:400});
  cache.request(['a']);await turn();cache.dispose();finish(bitmap);await turn();
  assert.equal(bitmap.closed,1);assert.equal(cache.stats().decodedBytes,0);assert.equal(cache.stats().reservedBytes,0);
});

test('slow optional sharp clip cannot occupy both lanes and delay newly visible retained base art',async()=>{
  const pending=new Map(),cache=createPaperTierCache(meta,k=>new Promise(res=>pending.set(k,res)),{budget:1600,critical:k=>k==='d'});
  cache.request([],['a','b','c']);await turn();
  assert.deepEqual([...pending.keys()],['a']);assert.equal(cache.stats().activeRequests,1);
  cache.request(['d'],['a','b','c']);await turn();
  assert.ok(pending.has('d'));assert.equal(cache.stats().activeRequests,2);
  pending.get('d')(im());await turn();assert.ok(cache.get('d'));assert.equal(cache.stats().activeRequests,1);
  pending.get('a')(im());await turn();assert.ok(cache.get('a'));assert.ok(pending.has('b'));
  cache.dispose();
});


test('encoded base lazy cache does not fetch unseen species; active leases and requests cannot exceed the real cap',async()=>{
 const pages={p:{encoded:500},b:{encoded:400},w:{encoded:400},t:{encoded:600}},calls=[],pending=new Map();
 const c=createPaperEncodedBaseCache(pages,(k,m)=>{calls.push(k);return new Promise(res=>pending.set(k,res));},{budget:1000});
 c.prefer(['p','b']);const one=c.prefetch('p'),two=c.prefetch('b');await turn();
 assert.deepEqual(calls,['p','b']);assert.equal(c.stats().reservedEncodedBytes,900);
 pending.get('p')({size:500});pending.get('b')({size:400});await Promise.all([one,two]);
 let release;const held=c.use('p',()=>new Promise(r=>release=r));await turn();
 c.prefer(['p','w']);const wolf=c.prefetch('w');await turn();assert.deepEqual(calls,['p','b','w']);assert.equal(c.stats().retainedEncodedBytes,500);assert.equal(c.stats().reservedEncodedBytes,400);
 await assert.rejects(()=>c.prefetch('t'),/bounded source cache/);
 pending.get('w')({size:400});await wolf;release();await held;
 c.prefer(['t']);const tiger=c.prefetch('t');await turn();assert.ok(c.stats().retainedEncodedBytes+c.stats().reservedEncodedBytes<=1000);
 pending.get('t')({size:600});await tiger;assert.ok(c.stats().peakEncodedBytes<=1000);assert.equal(c.stats().totalFetchedEncodedBytes,1900);
});

test('same encoded page fetch is coalesced; rejection releases reservation and permits exact retry',async()=>{
 let finish,reject,count=0;const c=createPaperEncodedBaseCache({p:{encoded:50}},()=>{count++;return new Promise((r,j)=>{finish=r;reject=j;});},{budget:50});
 const first=c.prefetch('p'),second=c.prefetch('p');await turn();assert.equal(count,1);assert.equal(c.stats().reservedEncodedBytes,50);
 reject(Error('network'));await Promise.all([assert.rejects(first),assert.rejects(second)]);assert.equal(c.stats().reservedEncodedBytes,0);
 const third=c.prefetch('p');await turn();finish({size:50});await third;assert.equal(c.stats().totalFetchedEncodedBytes,50);
});


test('a completed cold turn is reused within the cap rather than discarded and fetched again',async()=>{
 const pending=new Map(),calls=[],pool=createPaperTierCache(meta,k=>{calls.push(k);return new Promise(r=>pending.set(k,r));},{budget:1200,maxConcurrent:1});
 pool.request(['a']);await turn();pool.request(['b']);pool.completePresentation();const first=im();pending.get('a')(first);await turn();assert.equal(first.closed,0);
 pending.get('b')(im());await turn();assert.ok(pool.get('a'));pool.request(['a']);pool.completePresentation();await turn();assert.deepEqual(calls,['a','b']);assert.ok(pool.stats().decodedBytes+pool.stats().reservedBytes<=1200);pool.dispose();
});
