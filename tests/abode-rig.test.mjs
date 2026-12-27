import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {containedCityGeometry,withinAbode,boundedCityOffset,bottomCityMatte,CITY,CAVE,PLAQUE_ASPECT} from '../src/abode-rig.mjs';
const eps=(a,b,e=1e-6)=>assert.ok(Math.abs(a-b)<e,`${a} ≠ ${b}`);
const inside=(a,b)=>a.x>=b.x-1e-6&&a.y>=b.y-1e-6&&a.x+a.w<=b.x+b.w+1e-6&&a.y+a.h<=b.y+b.h+1e-6;
const sizes=[[320,480],[390,720],[430,820],[844,205],[568,168],[1366,550],[1920,820],[2560,650],[3440,650]];
for(const [w,h] of sizes)test(`static city ${w}×${h}: complete source and anchored entrance`,()=>{
  const v=containedCityGeometry(w,h),{image,cave,plaque,hit,dot,label}=v,host={x:0,y:0,w,h};
  assert.ok(inside(image,host));eps(image.w/image.h,CITY.nativeW/CITY.nativeH);
  eps(image.w/CITY.w,v.scale);eps(image.h/CITY.h,v.scale);
  eps(image.x,(w-image.w)/2);eps(image.y,0);
  assert.ok(Math.abs(image.w-w)<1e-6||Math.abs(image.h-h)<1e-6,'largest complete uniform fit');
  eps((cave.x+cave.w*CAVE.footX-image.x)/image.w*CITY.w,1062);
  eps((cave.y+cave.h*CAVE.footY-image.y)/image.h*CITY.h,302);
  eps(cave.w/image.w*CITY.w,70);eps(cave.w/cave.h,CAVE.aspect);
  eps(plaque.x+plaque.w*.5,cave.x+cave.w*CAVE.mountX);eps(plaque.y+plaque.h,cave.y+cave.h*CAVE.mountY);
  eps(plaque.w/plaque.h,PLAQUE_ASPECT);
  assert.ok(inside(cave,image)&&inside(plaque,image)&&inside(label,plaque)&&inside(dot,plaque));
  assert.ok(inside(hit,host)&&inside(cave,hit)&&inside(plaque,hit));
  assert.ok(hit.w>=44&&hit.h>=44);
  assert.ok(withinAbode(plaque.x+plaque.w/2,plaque.y+plaque.h/2,v));
  assert.ok(withinAbode(cave.x+cave.w/2,cave.y+cave.h/2,v));
  assert.equal(withinAbode(-1,-1,v),false);
  assert.deepEqual(containedCityGeometry(w,h),v,'no time or pan dependence');
});
test('containment is robust across 287 responsive viewport samples',()=>{
 for(let i=0;i<287;i++){
  const w=280+i*12.7,h=95+(i*43%991),v=containedCityGeometry(w,h);
  assert.ok(inside(v.image,{x:0,y:0,w,h})&&inside(v.hit,{x:0,y:0,w,h}));
  eps(v.image.w/v.image.h,CITY.w/CITY.h);
  assert.ok(inside(v.cave,v.hit)&&inside(v.plaque,v.hit));
  assert.ok(v.hit.w>=44&&v.hit.h>=44);
 }
 for(const args of [[0,0],[NaN,200],[200,Infinity],[-1,1]])assert.equal(containedCityGeometry(...args),null);
});
test('touch panorama fits the complete source height and reaches both original horizontal edges',()=>{
 for(const [w,h] of [...sizes,...Array.from({length:287},(_,i)=>[280+i*12.7,95+(i*43%991)])]){
  const v=containedCityGeometry(w,h,{touchScroll:true}),area={x:0,y:0,w:v.contentW,h};
  assert.ok(inside(v.image,area)&&inside(v.hit,area)&&inside(v.cave,v.hit)&&inside(v.plaque,v.hit));
  eps(v.image.h,h);eps(v.image.w/v.image.h,CITY.w/CITY.h);
  assert.ok(v.scrollMax>=0&&v.initialScroll>=0&&v.initialScroll<=v.scrollMax);
  eps(v.contentW-w,v.scrollMax);
  if(v.scrollMax>0){
   eps(v.image.x,0);eps(v.image.x+v.image.w-v.scrollMax,w);
   assert.ok(v.hit.x-v.initialScroll>=-1e-6&&v.hit.x+v.hit.w-v.initialScroll<=w+1e-6,'initial plaque is reachable');
  }else{eps(v.initialScroll,0);eps(v.image.x,(w-v.image.w)/2)}
  eps((v.cave.x+v.cave.w*.5-v.image.x)/v.scale,1062);
  eps((v.cave.y+v.cave.h*280/289-v.image.y)/v.scale,302);
  assert.ok(withinAbode(v.plaque.x+v.plaque.w/2-v.initialScroll,v.plaque.y+v.plaque.h/2,v,v.initialScroll));
  assert.ok(inside(v.dot,v.plaque)&&v.hit.w>=44&&v.hit.h>=44);
 }
});
test('source top aligns exactly with the HUD reserve; only the separate matte meets the bar',()=>{
 for(const touchScroll of [false,true])for(const [w,h] of sizes){
  const v=containedCityGeometry(w,h,{touchScroll,topReserve:21.5});
  eps(v.image.y,21.5);eps(v.matte.y,0);eps(v.matte.h,21.5);
  eps(v.matte.x,v.image.x);eps(v.matte.w,v.image.w);
  eps(v.image.w/v.image.h,CITY.w/CITY.h);
  assert.ok(v.image.y+v.image.h<=h+1e-6);
  if(touchScroll)eps(v.image.h,h-21.5);
  assert.ok(inside(v.cave,v.image)&&inside(v.plaque,v.image));
 }
});
test('bounded touch positions cannot reveal any elastic blank at either edge',()=>{
 for(const [w,h] of sizes){
  const v=containedCityGeometry(w,h,{touchScroll:true,topReserve:18});
  for(const value of [-1e9,-18,-.1,0,v.initialScroll,v.scrollMax,v.scrollMax+.1,v.scrollMax+1e9]){
   const offset=boundedCityOffset(value,v.scrollMax);assert.ok(offset>=0&&offset<=v.scrollMax);
   if(v.scrollMax>0){assert.ok(v.image.x-offset<=1e-6);assert.ok(v.image.x+v.image.w-offset>=w-1e-6)}
  }
  assert.equal(boundedCityOffset(NaN,v.scrollMax),0);
  assert.equal(boundedCityOffset(-100,v.scrollMax),0);
  assert.equal(boundedCityOffset(v.scrollMax+100,v.scrollMax),v.scrollMax);
 }
});
test('desktop side mattes fill only the aspect-ratio gaps at both original edges',()=>{
 for(const [w,h] of [[1919,730],[2560,900],[3440,1200],[844,265],[390,650]]){
  const v=containedCityGeometry(w,h,{topReserve:20});
  eps(v.leftMatte.x,0);eps(v.leftMatte.x+v.leftMatte.w,v.image.x);
  eps(v.rightMatte.x,v.image.x+v.image.w);eps(v.rightMatte.x+v.rightMatte.w,w);
  eps(v.leftMatte.y,v.image.y);eps(v.rightMatte.h,v.image.h);eps(v.leftCap.h,20);eps(v.rightCap.w,v.rightMatte.w);
  eps(v.leftMatte.w+v.image.w+v.rightMatte.w,w);eps(v.image.w/v.image.h,CITY.w/CITY.h);
  assert.equal(v.scrollMax,0);
 }
});
test('bottom color matte starts after the original source and covers the entire dock without concealing any art',()=>{
 for(const touchScroll of [false,true])for(const [w,h] of sizes){
  const v=containedCityGeometry(w,h,{touchScroll,topReserve:21.5}),before=structuredClone(v),dock=60;
  const m=bottomCityMatte(v,h+dock);
  eps(m.field.y,v.image.y+v.image.h);assert.ok(m.field.y<=h+1e-6);
  eps(m.field.y+m.field.h,h+dock);eps(m.field.w,v.contentW);
  eps(m.edge.x,v.image.x);eps(m.edge.w,v.image.w);eps(m.edge.y,m.field.y);
  eps(m.left.w+v.image.w+m.right.w,v.contentW);eps(m.right.x,v.image.x+v.image.w);
  for(const offset of [0,v.initialScroll,v.scrollMax]){
   assert.ok(m.field.x-offset<=1e-6&&m.field.x+m.field.w-offset>=w-1e-6);
   eps(m.edge.x-offset,v.image.x-offset);
  }
  assert.deepEqual(v,before,'decorative bottom field must never modify source geometry');
 }
});
test('selected production art matches the reviewed source derivatives byte for byte',()=>{
 const approved=[
  ['abode/city.jpg',1158785,'96e55d008dcbdde2ffff7c60ce279caba2ba189a968e3fdf8872e8ced7ca18f6'],
  ['abode/city-sky.webp',675770,'8fdbde977950d6e4d0b3c7b10348f6b1080573cf9cdd9dbea51c2a1e83fb0bf1'],
  ['abode/city-distant.webp',88202,'3137f7b8a4e70a08e6014cc161d6122c9bbcf4fb327b9d55c45a574cccdf0881'],
  ['abode/city-middle.webp',883690,'bbff98ad8075b72a7a21efbd525327d9a8a050be45f4805d07edb5c6230bab00'],
  ['abode/city-near-west.webp',876860,'750bfc9db7e49c967d524a540264b65c004693951f6f5959e443f4634a037436'],
  ['abode/city-near-east.webp',1176998,'e3a65fe8fae66062b9c03f57f75cc295036a757e2f877dec787a8ef276be9d8e'],
  ['abode/city-deck.webp',55614,'7831b635e34a14a3a048e2fd12c9c7d3f3aaf94320a5ef210c2fdd2040bca0e0'],
  ['abode/far-match.webp',97826,'3a55b9adca83a7aede90de4fd230b263aa3475babbbf48c058ccfda5aa551596'],
  ['abode/cave-match.webp',161674,'341cb2fe878b3610cd638d0175093d19faaa4a388539d8b11747009bb38d1411'],
  ['abode/plaque-jade.webp',273684,'888d708b3a898ade0d302f2a39bf522546eb61aaff9fb799662a9b257d6d2e20'],
  ['hud/bottom-rail.webp',337078,'436a44cfdf5a89dde08e6d3c0bd8e7ee1ecb936dbb5ea47e26c0c813de1e0928']
 ];
 for(const [file,length,sha] of approved){
  const bytes=readFileSync(new URL('../public/art/'+file,import.meta.url));
  assert.equal(bytes.length,length,file);assert.equal(createHash('sha256').update(bytes).digest('hex'),sha,file);
 }
});
