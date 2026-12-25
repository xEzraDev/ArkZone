import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sceneGeometry,skyAt,solarPhase,withinAbode,RIG} from '../src/abode-rig.mjs';
const eps=(a,b,e=1e-7)=>assert.ok(Math.abs(a-b)<e,`${a} ≠ ${b}`);
const shapes={far:3,panorama:3,cave:1.4,plaque:.23,fore:2.4};
const sizes=[[320,500],[390,710],[430,820],[844,335],[1440,720],[2000,470]];
for(const [w,h] of sizes){
 test(`Abode ${w}×${h}: the same pan delta carries terrain, doorway and sign while near and far planes separate`,()=>{
  const a=sceneGeometry(w,h,0,shapes),b=sceneGeometry(w,h,a.reach,shapes),c=a.layers.cave,p=a.layers.plaque;
  assert.ok(p.x>0&&p.x+p.w<w&&p.y>0&&p.y+p.h<h,'starting plaque wholly in view');
  const palace=a.layers.panorama.x+a.layers.panorama.w*.44;assert.ok(palace>0&&palace<w,'starting central palace in view');
  assert.ok(withinAbode(p.x+p.w/2,p.y+p.h/2,a));assert.ok(withinAbode(c.x+c.w*.5,c.y+c.h*.7,a));assert.equal(withinAbode(-100,-100,a),false);
  for(const id of ['cave','plaque','panorama'])eps(b.layers[id].x-a.layers[id].x,-b.pan);
  eps(b.layers.far.x-a.layers.far.x,-b.pan*RIG.far.factor);eps(b.layers.fore.x-a.layers.fore.x,-b.pan*RIG.fore.factor);
  for(const requested of [-Infinity,-20000,0,20000,Infinity]){const v=sceneGeometry(w,h,requested,shapes);assert.ok(Math.abs(v.pan)<=v.reach);const f=v.layers.far;assert.ok(f.x<=0&&f.y<=0&&f.x+f.w>=w&&f.y+f.h>=h,'far sky fills viewport');const fg=v.layers.fore;assert.ok(fg.x<0&&fg.x+fg.w>w,'both cut edges of foreground remain offscreen');const m=v.layers.panorama;assert.ok(m.x<=0&&m.x+m.w>=w,'middle plate spans screen');if(requested===Infinity)eps(m.x+m.w,w+2);if(requested===-Infinity)eps(m.x,-2);}
 });
}
test('local solar time: midnight, dawn, noon, dusk and seamless wrap',()=>{
 eps(solarPhase(new Date(2026,11,25,12)),.5);eps(solarPhase(new Date(2026,11,25,6)),.25);
 for(const [t,s,m] of [[0,0,1],[.5,1,0]]){const a=skyAt(t);eps(a.sun.opacity,s);eps(a.moon.opacity,m);eps(a.daylight,s);assert.ok(a.sun.x>=0&&a.sun.x<=1);}
 assert.ok(skyAt(.25).twilight>.99&&skyAt(.75).twilight>.99);eps(skyAt(1.5).altitude,skyAt(.5).altitude);assert.ok(skyAt(.40).sun.x<skyAt(.60).sun.x);eps(skyAt(0).daylight,skyAt(1).daylight);
});
