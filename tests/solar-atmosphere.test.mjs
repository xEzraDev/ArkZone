import test from 'node:test';
import assert from 'node:assert/strict';
import {SOLAR_HALF_MS,SOLAR_CYCLE_MS,solarPhase,skyAt,celestialRect,celestialSize,celestialVault,terrainGrade} from '../src/solar-atmosphere.mjs';
const near=(a,b,e=1e-8)=>assert.ok(Math.abs(a-b)<e,`${a} differs from ${b}`);
const view={w:390,h:760,pan:0,reach:700};
const orbit=(elapsed)=>skyAt(solarPhase(elapsed));

test('the new atmosphere preserves the exact five-minute halves, wrap and accelerated QA clock',()=>{
 assert.equal(SOLAR_HALF_MS,300000);assert.equal(SOLAR_CYCLE_MS,600000);
 for(const [ms,phase] of [[0,.25],[75000,.375],[150000,.5],[225000,.625],[300000,.75],[375000,.875],[450000,0],[525000,.125],[600000,.25],[900000,.75],[12*600000,.25]])near(solarPhase(ms),phase);
 assert.ok(solarPhase(299999)<.75&&solarPhase(299999)>.74999);
 assert.ok(solarPhase(599999)<.25&&solarPhase(599999)>.24999);
 assert.equal(solarPhase(-1),.25);assert.equal(solarPhase(90000,180000,.5),0);
 assert.equal(solarPhase(Infinity),.25);
 assert.equal(solarPhase(300000,0),.75);
});

test('sun then full moon trace opposite continuous east-to-west visible arcs',()=>{
 const [dawn,noon,dusk,midnight]=[0,150000,300000,450000].map(orbit);
 assert.ok(dawn.sun.x>.9&&dusk.sun.x<.1);
 assert.ok(dusk.moon.x>.9&&dawn.moon.x<.1);
 near(noon.sun.altitude,1);near(midnight.moon.altitude,1);
 near(dawn.sun.altitude,0);near(dusk.sun.altitude,0);
 near(noon.sun.x,.5);near(midnight.moon.x,.5);
 let east=Infinity,moonEast=Infinity;
 for(let t=0;t<=SOLAR_HALF_MS;t+=5000){
  const p=orbit(t),q=orbit(t+SOLAR_HALF_MS);
  assert.ok(p.sun.x<=east+1e-12);assert.ok(q.moon.x<=moonEast+1e-12);
  near(p.sun.altitude,-p.moon.altitude);near(p.sun.x+p.moon.x,1);
  east=p.sun.x;moonEast=q.moon.x;
 }
 // The hidden lower halves also continue instead of jumping between edges.
 for(const t of [300000,600000,900000]){
  const a=orbit(t-1),b=orbit(t+1);
  for(const name of ['sun','moon']){
   near(a[name].x,b[name].x,.00002);near(a[name].altitude,b[name].altitude,.00003);
   near(a[name].opacity,b[name].opacity,.0002);
  }
 }
});

test('the horizon progressively clips both actual sprite rectangles, even on compact and rotated screens',()=>{
 for(const [w,h] of [[320,500],[390,760],[844,335],[1366,650],[2000,470]]){
  const v={...view,w,h},size=celestialSize(v);
  const dawn=celestialRect(v,orbit(0).sun,size),noon=celestialRect(v,orbit(150000).sun,size),
        dusk=celestialRect(v,orbit(300000).sun,size),night=celestialRect(v,orbit(450000).sun,size);
  near(dawn.centerY,dawn.horizon);near(dusk.centerY,dusk.horizon);near(dawn.clip,.5);near(dusk.clip,.5);
  assert.ok(dawn.centerX>noon.centerX&&noon.centerX>dusk.centerX);
  assert.ok(noon.centerY<noon.horizon&&noon.clip===1&&night.centerY>night.horizon&&night.clip===0);
  // The solid disk is within the unobstructed upper vault at zenith;
  // the panorama's real transparent masks may naturally occlude it.
  assert.ok(noon.centerY-size*.17>0&&noon.centerY+size*.17<h);
  assert.ok(celestialRect(v,orbit(5000).sun,size).clip>.5);
  assert.ok(celestialRect(v,orbit(305000).sun,size).clip<.5);
  const left=celestialRect({...v,pan:-v.reach},orbit(150000).sun,size);
  const right=celestialRect({...v,pan:v.reach},orbit(150000).sun,size);
  assert.ok(left.centerX>noon.centerX&&noon.centerX>right.centerX);
  near(left.centerX-noon.centerX,v.reach);near(noon.centerX-right.centerX,v.reach);
  near(left.centerY,right.centerY);
 }
});

test('twilight and sparse stars crossfade smoothly without recoloring a sunny noon',()=>{
 for(const t of [0,300000,600000])assert.ok(orbit(t).twilight>.99);
 assert.equal(orbit(150000).daylight,1);assert.equal(orbit(150000).stars,0);
 assert.equal(orbit(450000).daylight,0);assert.equal(orbit(450000).stars,1);
 assert.equal(orbit(150000).sun.opacity,1);assert.equal(orbit(150000).moon.opacity,0);
 assert.equal(orbit(450000).sun.opacity,0);assert.equal(orbit(450000).moon.opacity,1);
 for(const t of [0,300000,600000]){
  const m=orbit(t);assert.ok(m.sun.opacity>0&&m.sun.opacity<1&&m.moon.opacity>0&&m.moon.opacity<1);
 }
 for(const t of [300000,600000]){
  const a=orbit(t-1),b=orbit(t+1);
  for(const n of ['daylight','twilight','blueHour','stars'])near(a[n],b[n],.00015);
 }
 assert.ok(orbit(299999).daylight>orbit(300001).daylight);
 assert.ok(orbit(599999).daylight<orbit(600001).daylight);
 const day=terrainGrade(orbit(150000),view),night=terrainGrade(orbit(450000),view);
 assert.ok(day.includes('0.0000)')&&night.includes('0.7100)')&&night.includes('0.4500)'),'shared grade must return to clear noon and measured indigo night');
 assert.equal(terrainGrade(orbit(750000),view),day);
});



test('responsive transit uses a fixed original world corridor; input translates every orbit point with the artwork',()=>{
 for(const [w,h] of [[390,745],[1366,625],[844,305],[320,470],[2000,470],[768,1000],[1024,700]]){
  const pw=Math.max(w*1.14,h*1536/658),ph=pw*658/1536;
  const f=Math.max(0,Math.min(1,(pw/w-1.14)/(2.15-1.14))),cx=.5+(757/1536-.5)*f*f*(3-2*f);
  const origin=w/2-pw*cx,top=(h-ph)*.42;
  const registered={w,h,pan:0,reach:pw-w,layers:{panorama:{x:origin,y:top,w:pw,h:ph}}};
  const vault=celestialVault(registered),sun=celestialRect(registered,orbit(150000).sun),moon=celestialRect(registered,orbit(450000).moon);
  near(sun.centerX,vault.x);near(sun.centerY,vault.y);near(moon.centerX,vault.x);near(moon.centerY,vault.y);
  assert.ok(Math.abs(vault.x/w-.5)>.045,'transit should pass through a clear corridor, not the central cliff');
  assert.ok(vault.x>w*.18&&vault.x<w*.82&&vault.y>sun.w*.17&&vault.y<h*.244);
  const p=registered.reach*.3,moved={...registered,pan:p,layers:{panorama:{...registered.layers.panorama,x:origin-p}}};
  const movedVault=celestialVault(moved);near(vault.x-movedVault.x,p);near(vault.y,movedVault.y);
  for(let t=0;t<=SOLAR_CYCLE_MS;t+=5000)for(const id of ['sun','moon']){const a=celestialRect(registered,orbit(t)[id]),b=celestialRect(moved,orbit(t)[id]);near(a.centerX-b.centerX,p);near(a.centerY,b.centerY);near(a.w,b.w);near(a.clip,b.clip);}
  let x=Infinity;
  for(let t=0;t<=SOLAR_HALF_MS;t+=5000){const b=celestialRect(registered,orbit(t).sun);assert.ok(b.centerX<=x+1e-10);x=b.centerX}
  near((celestialRect(registered,orbit(0).sun).centerX-origin)/pw,.92);near((celestialRect(registered,orbit(300000).sun).centerX-origin)/pw,.08);
 }
});
