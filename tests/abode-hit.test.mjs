import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ABODE_MASKS,HIT_ALPHA,ABODE_HIT_PATHS,maskContains,hitSource} from '../src/abode-hit.mjs';
import {containedCityGeometry,withinAbode,boundedCityOffset} from '../src/abode-rig.mjs';

test('solid alpha masks and connected platform are exact disjoint native pixel runs',()=>{
 assert.equal(HIT_ALPHA,192);
 for(const [name,count] of Object.entries({plaque:251205,cave:416232,platform:25421})){
  const m=ABODE_MASKS[name],pixels=new Uint8Array(m.w*m.h);
  let area=0;
  assert.equal(m.rects.length%4,0);
  for(let i=0;i<m.rects.length;i+=4){
   const [l,t,r,b]=m.rects.slice(i,i+4);
   assert.ok([l,t,r,b].every(Number.isInteger)&&l>=0&&t>=0&&r>l&&b>t&&r<=m.w&&b<=m.h);
   for(let y=t;y<b;y++)for(let x=l;x<r;x++){const j=y*m.w+x;assert.equal(pixels[j],0,'runs must not overlap');pixels[j]=1;area++}
  }
  assert.equal(area,count);assert.equal(m.solid,count);
  assert.equal((ABODE_HIT_PATHS[name].match(/M/g)||[]).length,m.rects.length/4);
  assert.equal(maskContains(m,-.1,0),false);assert.equal(maskContains(m,m.w,m.h-1),false);
 }
});

test('real source alpha holes, platform flag gap and detached rocks are not clickable',()=>{
 const m=ABODE_MASKS;
 for(const p of [[200,400],[200,100],[250,850],[80,140],[320,773]])assert.ok(maskContains(m.plaque,...p),p);
 for(const p of [[0,0],[10,400],[45,20]])assert.equal(maskContains(m.plaque,...p),false,p);
 for(const p of [[618,289],[618,400],[1000,250]])assert.ok(maskContains(m.cave,...p),p);
 for(const p of [[0,0],[30,30],[100,250],[1200,30],[600,20],[10,550]])assert.equal(maskContains(m.cave,...p),false,p);
 const platform=(x,y)=>maskContains(m.platform,x-m.platform.x,y-m.platform.y);
 for(const p of [[2124,609],[2128,685],[2120,740],[2039,575],[2206,575],[2200,537]])assert.ok(platform(...p),p);
 for(const p of [[2207,550],[2150,573],[2160,730],[2248,620],[2202,775],[1998,635],[2255,590]])assert.equal(platform(...p),false,p);
});

test('desktop and mobile registered hit masks preserve source pixels, camera offset and blank-space rejection',()=>{
 for(const spec of [[1920,778,false],[390,604,true],[320,400,true],[844,265,true]]){
  const [w,h,touchScroll]=spec,v=containedCityGeometry(w,h,{touchScroll,topReserve:18});
  for(const [name,source] of [['plaque',[200,400]],['cave',[618,289]],['platform',[2128-2018,685-527]]]){
   const r=v[name],m=ABODE_MASKS[name],x=r.x+r.w*(source[0]+.5)/m.w,y=r.y+r.h*(source[1]+.5)/m.h,off=boundedCityOffset(x-w/2,v.scrollMax);
   assert.ok(hitSource(name,r,x,y));assert.ok(withinAbode(x-off,y,v,off),name);
  }
  // Inside the accessible envelope but not solid ink: the upper-left
  // corner of the envelope is blank, regardless of viewport size.
  const x=v.hit.x+.1,y=v.hit.y+.1,off=boundedCityOffset(x-w/2,v.scrollMax);
  assert.equal(withinAbode(x-off,y,v,off),false,'no rectangular hit padding');
  const detachedX=v.image.x+2248*v.image.w/3072,detachedY=v.image.y+620*v.image.h/1316,off2=boundedCityOffset(detachedX-w/2,v.scrollMax);
  assert.equal(withinAbode(detachedX-off2,detachedY,v,off2),false,'detached rock is decoration');
  const d=v.dot,dx=d.x+d.w/2,dy=d.y+d.h/2,off3=boundedCityOffset(dx-w/2,v.scrollMax);
  assert.ok(withinAbode(dx-off3,dy,v,off3,true),'visible ready dot is clickable');
 }
});
