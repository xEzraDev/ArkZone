import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {sceneGeometry,celestialRect,skyAt,solarPhase,withinAbode,RIG,CITY} from '../src/abode-rig.mjs';
const eps=(a,b,e=1e-6)=>assert.ok(Math.abs(a-b)<e,`${a} ≠ ${b}`);
const shapes={far:1923/818,panorama:1536/658,cave:618/289,plaque:400/879,fore:2172/724};
const sizes=[[320,500],[390,735],[430,820],[844,335],[1366,650],[2000,470]];
for(const [w,h] of sizes){
 test(`Abode ${w}×${h}: original scroll edges, platform registration, plaque mount and independent detailed planes`,()=>{
  const a=sceneGeometry(w,h,0,shapes),b=sceneGeometry(w,h,a.reach,shapes),c=a.layers.cave,p=a.layers.plaque;
  assert.ok(p.y>=0&&p.y+p.h<=h,'plaque vertically in view');
  const oldH=Math.max(58,Math.min(108,57*a.layers.panorama.w/CITY.w));
  assert.ok(p.h>=oldH*1.10&&p.w>=oldH*(415/1750)*1.8,'new tablet is visibly larger without distortion');
  eps(p.w/p.h,400/879);
  const tapX=p.x+p.w/2,tapY=p.y+p.h/2;
  assert.ok(withinAbode(tapX-21.9,tapY,a)&&withinAbode(tapX+21.9,tapY,a),'44px minimum plaque touch width');
  const visit=sceneGeometry(w,h,p.x+p.w/2-w/2,shapes),vpl=visit.layers.plaque,vc=visit.layers.cave;assert.ok(vpl.x>=0&&vpl.x+vpl.w<=w&&vc.x>=0&&vc.x+vc.w<=w,'shift camera to visit complete Abode');
  const csize=Math.max(56,Math.min(145,a.layers.panorama.w*88/1536));const sun=celestialRect(a.layers.panorama,skyAt(.5).sun,csize);assert.ok(sun.x+sun.w/2>=0&&sun.x+sun.w/2<=w&&sun.y+sun.h*.34>=0&&sun.y+sun.h*.66<h,'full solar disk above source and within level');
  const palace=a.layers.panorama.x+a.layers.panorama.w*CITY.gateX/CITY.w;assert.ok(Math.abs(palace-w/2)<w*.03,'arrival centers the main city gate');
  assert.ok(withinAbode(p.x+p.w/2,p.y+p.h/2,a));assert.ok(withinAbode(c.x+c.w*.5,c.y+c.h*.7,a));assert.equal(withinAbode(-100,-100,a),false);
  for(const id of ['cave','plaque','panorama'])eps(b.layers[id].x-a.layers[id].x,-b.pan);
  eps(b.layers.far.x-a.layers.far.x,-b.pan*RIG.far.factor);eps(b.layers.fore.x-a.layers.fore.x,-b.pan*RIG.fore.factor);
  for(const requested of [-Infinity,-20000,0,20000,Infinity]){
    const v=sceneGeometry(w,h,requested,shapes);assert.ok(Math.abs(v.pan)<=v.reach);const f=v.layers.far;assert.ok(f.x<=0&&f.y<=0&&f.x+f.w>=w&&f.y+f.h>=h,'backplate fills viewport');
    const fg=v.layers.fore;assert.ok(fg.x<0&&fg.x+fg.w>w,'support foreground cut edges are outside frame');eps(fg.y+fg.h,h);
    const m=v.layers.panorama;assert.ok(m.x<=.001&&m.x+m.w>=w-.001&&m.y<=.001&&m.y+m.h>=h-.001,'original unfeathered city fills the entire viewport');eps(m.w/m.h,CITY.w/CITY.h);
    if(requested===Infinity)eps(m.x+m.w,w);if(requested===-Infinity)eps(m.x,0);
    const cave=v.layers.cave,sign=v.layers.plaque;
    eps((cave.x+cave.w*.5-m.x)*CITY.w/m.w,1062);eps((cave.y+cave.h*280/289-m.y)*CITY.h/m.h,302);
    eps(cave.w*CITY.w/m.w,70);eps(cave.w/cave.h,618/289);
    assert.ok((cave.x+cave.w-m.x)*CITY.w/m.w<=1097.01,'east post and flag stay outside shelter cutout');
    eps(sign.x+sign.w/2,cave.x+cave.w*RIG.cave.mountX);eps(sign.y+sign.h,cave.y+cave.h*RIG.cave.mountY);
  }
 });
}
test('selected production art matches the reviewed source derivatives byte for byte',()=>{
 const approved=[
  ['abode/city.jpg',1158785,'96e55d008dcbdde2ffff7c60ce279caba2ba189a968e3fdf8872e8ced7ca18f6'],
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
test('local solar time: midnight, dawn, noon, dusk and seamless wrap',()=>{
 eps(solarPhase(new Date(2026,11,25,12)),.5);eps(solarPhase(new Date(2026,11,25,6)),.25);
 for(const [t,s,m] of [[0,0,1],[.5,1,0]]){const a=skyAt(t);eps(a.sun.opacity,s);eps(a.moon.opacity,m);eps(a.daylight,s);assert.ok(a.sun.x>=0&&a.sun.x<=1);}
 assert.ok(skyAt(.25).twilight>.99&&skyAt(.75).twilight>.99);eps(skyAt(1.5).altitude,skyAt(.5).altitude);assert.ok(skyAt(.40).sun.x<skyAt(.60).sun.x);eps(skyAt(0).daylight,skyAt(1).daylight);
});
