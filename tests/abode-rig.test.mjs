import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {sceneGeometry,celestialRect,celestialSize,skyAt,solarPhase,SOLAR_HALF_MS,SOLAR_CYCLE_MS,withinAbode,RIG,CITY} from '../src/abode-rig.mjs';
const eps=(a,b,e=1e-6)=>assert.ok(Math.abs(a-b)<e,`${a} ≠ ${b}`);
const shapes={far:1923/818,panorama:1536/658,cave:618/289,plaque:400/879,fore:2172/724};
const sizes=[[320,500],[390,735],[430,820],[844,335],[1366,650],[2000,470]];
for(const [w,h] of sizes){
 test(`Abode ${w}×${h}: original scroll edges, platform registration, plaque mount and one original registered backdrop`,()=>{
  const a=sceneGeometry(w,h,0,shapes),b=sceneGeometry(w,h,a.reach,shapes),c=a.layers.cave,p=a.layers.plaque;
  assert.ok(p.y>=0&&p.y+p.h<=h,'plaque vertically in view');
  const oldH=Math.max(58,Math.min(108,57*a.layers.panorama.w/CITY.w));
  assert.ok(p.h>=oldH*1.10&&p.w>=oldH*(415/1750)*1.8,'new tablet is visibly larger without distortion');
  eps(p.w/p.h,400/879);
  const tapX=p.x+p.w/2,tapY=p.y+p.h/2;
  assert.ok(withinAbode(tapX-21.9,tapY,a)&&withinAbode(tapX+21.9,tapY,a),'44px minimum plaque touch width');
  const visit=sceneGeometry(w,h,p.x+p.w/2-w/2,shapes),vpl=visit.layers.plaque,vc=visit.layers.cave;assert.ok(vpl.x>=0&&vpl.x+vpl.w<=w&&vc.x>=0&&vc.x+vc.w<=w,'shift camera to visit complete Abode');
  const sun=celestialRect(a,skyAt(.5).sun,celestialSize(a));assert.ok(sun.x+sun.w/2>=0&&sun.x+sun.w/2<=w&&sun.y+sun.h*.34>=0&&sun.y+sun.h*.66<h,'full solar disk above source and within level');
  const palace=a.layers.panorama.x+a.layers.panorama.w*CITY.gateX/CITY.w;assert.ok(Math.abs(palace-w/2)<w*.03,'arrival centers the main city gate');
  assert.ok(withinAbode(p.x+p.w/2,p.y+p.h/2,a));assert.ok(withinAbode(c.x+c.w*.5,c.y+c.h*.7,a));assert.equal(withinAbode(-100,-100,a),false);
  for(const id of Object.keys(a.layers)){
    eps(b.layers[id].x-a.layers[id].x,-b.pan);eps(b.layers[id].y,a.layers[id].y);
    eps(b.layers[id].w,a.layers[id].w);eps(b.layers[id].h,a.layers[id].h);
  }
  assert.deepEqual(sceneGeometry(w,h,0,shapes,99999),a,'time never moves painted artwork');
  for(const id of ['sun','moon']){const body=skyAt(id==='sun'?.5:0)[id],p=celestialRect(a,body),q=celestialRect(b,body);eps(q.centerX-p.centerX,-b.pan);eps(q.centerY,p.centerY);eps(q.w,p.w);}
  for(const requested of [-Infinity,-20000,0,20000,Infinity]){
    const v=sceneGeometry(w,h,requested,shapes);assert.ok(Math.abs(v.pan)<=v.reach);const f=v.layers.far;assert.ok(f.x<=0&&f.y<=0&&f.x+f.w>=w&&f.y+f.h>=h,'backplate fills viewport');
    const fg=v.layers.fore;assert.ok(fg.x<0&&fg.x+fg.w>w,'support foreground cut edges are outside frame');eps(fg.y+fg.h,v.layers.panorama.y+v.layers.panorama.h);
    const m=v.layers.panorama;assert.ok(m.x<=.001&&m.x+m.w>=w-.001&&m.y<=.001&&m.y+m.h>=h-.001,'original unfeathered city fills the entire viewport');eps(m.w/m.h,CITY.w/CITY.h);
    if(requested===Infinity)eps(m.x+m.w,w);if(requested===-Infinity)eps(m.x,0);
    const n=v.layers.cityNear,scale=m.w/CITY.w;
    assert.ok(n.x<=.001&&n.x+n.w>=w-.001,'shared source edges stay outside viewport at clamps');
    eps(n.w/n.h,CITY.w/CITY.h);
    assert.deepEqual(v.layers.far,m);assert.deepEqual(n,m);const farOrigin=m.x;
    for(const [id,box,origin] of [['distant',RIG.distant.crop,farOrigin],['cityNearWest',RIG.cityNear.west,n.x],['cityNearEast',RIG.cityNear.east,n.x]]){
      const [x0,y0,x1,y1]=box,r=v.layers[id];eps(r.x,origin+x0*scale);eps(r.y,m.y+y0*scale);eps(r.w,(x1-x0)*scale);eps(r.h,(y1-y0)*scale);
    }
    const cave=v.layers.cave,sign=v.layers.plaque;
    eps((cave.x+cave.w*.5-m.x)*CITY.w/m.w,1062);eps((cave.y+cave.h*280/289-m.y)*CITY.h/m.h,302);
    eps(cave.w*CITY.w/m.w,70);eps(cave.w/cave.h,618/289);
    const deck=v.layers.deck;eps((deck.x-m.x)*CITY.w/m.w,RIG.deck.x);eps((deck.y-m.y)*CITY.h/m.h,RIG.deck.y);eps(deck.w/deck.h,RIG.deck.w/RIG.deck.h);
    assert.ok((cave.x+cave.w-m.x)*CITY.w/m.w<=1097.01,'east post and flag stay outside shelter cutout');
    eps(sign.x+sign.w/2,cave.x+cave.w*RIG.cave.mountX);eps(sign.y+sign.h,cave.y+cave.h*RIG.cave.mountY);
  }
 });
}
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
test('session solar clock has exact five-minute day/night halves and ten-minute repeat',()=>{
 assert.equal(SOLAR_HALF_MS,300000);assert.equal(SOLAR_CYCLE_MS,600000);
 assert.equal(solarPhase(0),.25);assert.equal(solarPhase(300000),.75);assert.equal(solarPhase(600000),.25);
 assert.ok(solarPhase(299999)<.75&&solarPhase(299999)>.74999);
 assert.ok(solarPhase(599999)<.25&&solarPhase(599999)>.24999);
 assert.equal(solarPhase(150000),.5);assert.equal(solarPhase(450000),0);
 assert.equal(solarPhase(1200000+300000),.75);assert.equal(solarPhase(-1),.25);
 // Accelerated test cycles use the same clock with an optional starting phase.
 assert.equal(solarPhase(90000,180000),.75);assert.equal(solarPhase(90000,180000,.5),0);
});
test('the five-minute boundaries retain smooth dawn/dusk grades and celestial crossfades',()=>{
 const sky=ms=>skyAt(solarPhase(ms));
 for(const t of [0,300000,600000])assert.ok(sky(t).twilight>.99);
 for(const t of [300000,600000])for(const e of ['daylight','twilight'])eps(sky(t-1)[e],sky(t+1)[e],.0001);
 assert.ok(sky(299999).daylight>sky(300001).daylight,'dusk fades toward night');
 assert.ok(sky(599999).daylight<sky(600001).daylight,'dawn brightens toward day');
 const noon=sky(150000),midnight=sky(450000);
 assert.equal(noon.sun.opacity,1);assert.equal(noon.moon.opacity,0);assert.equal(noon.daylight,1);
 assert.equal(midnight.sun.opacity,0);assert.equal(midnight.moon.opacity,1);assert.equal(midnight.daylight,0);
});
test('solar rig: midnight, dawn, noon, dusk and seamless wrap',()=>{
 for(const [t,s,m] of [[0,0,1],[.5,1,0]]){const a=skyAt(t);eps(a.sun.opacity,s);eps(a.moon.opacity,m);eps(a.daylight,s);assert.ok(a.sun.x>=0&&a.sun.x<=1);}
 assert.ok(skyAt(.25).twilight>.99&&skyAt(.75).twilight>.99);eps(skyAt(1.5).altitude,skyAt(.5).altitude);assert.ok(skyAt(.40).sun.x>skyAt(.60).sun.x);eps(skyAt(0).daylight,skyAt(1).daylight);
});
