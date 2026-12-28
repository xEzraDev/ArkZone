import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {MAP_1} from '../src/explore/map.mjs';
import {canOccupyExplorePoint, EXPLORE_BEASTS} from '../src/explore/model.mjs';

function webpSize(buf) {
  assert.equal(buf.subarray(0,4).toString(),'RIFF');
  assert.equal(buf.subarray(8,12).toString(),'WEBP');
  for(let p=12;p+8<=buf.length;){
    const type=buf.subarray(p,p+4).toString(), size=buf.readUInt32LE(p+4), d=p+8;
    if(type==='VP8X') return [1+buf.readUIntLE(d+4,3),1+buf.readUIntLE(d+7,3)];
    if(type==='VP8 ') {
      assert.equal(buf.subarray(d+3,d+6).toString('hex'),'9d012a');
      return [buf.readUInt16LE(d+6)&0x3fff,buf.readUInt16LE(d+8)&0x3fff];
    }
    if(type==='VP8L') {
      assert.equal(buf[d],0x2f);
      const n=buf.readUInt32LE(d+1);
      return [1+(n&0x3fff),1+((n>>>14)&0x3fff)];
    }
    p=d+size+(size%2);
  }
  assert.fail('Map texture has no recognized WebP image header');
}
const cross=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
const properIntersection=(a,b,c,d)=>cross(a,b,c)*cross(a,b,d)<0&&cross(c,d,a)*cross(c,d,b)<0;
const shapeSimple=(s)=>{
  const p=s.points;
  let signedArea=0;
  for(let i=0;i<p.length;i++){
    const a=p[i],b=p[(i+1)%p.length];
    if(!Number.isFinite(a.x)||!Number.isFinite(a.y)||a.x<0||a.y<0||a.x>MAP_1.width||a.y>MAP_1.height)return false;
    if(a.x===b.x&&a.y===b.y)return false;
    signedArea+=a.x*b.y-b.x*a.y;
    for(let j=i+2;j<p.length;j++){
      if(i===0&&j===p.length-1)continue;
      if(properIntersection(a,b,p[j],p[(j+1)%p.length]))return false;
    }
  }
  return p.length>=3&&Math.abs(signedArea)>1;
};

test('production forest art exists, compact and pixel-registered to manifest',()=>{
  const buf=readFileSync(new URL('../public/'+MAP_1.art.background,import.meta.url));
  assert.deepEqual(webpSize(buf),[MAP_1.art.textureWidth,MAP_1.art.textureHeight]);
  assert.equal(MAP_1.width,MAP_1.art.textureWidth*2);
  assert.equal(MAP_1.height,MAP_1.art.textureHeight*2);
  assert.ok(buf.byteLength<1_500_000,'Keep the low-end-browser background texture compact');
});

test('registered map navigation, zones and visible foreground masks use bounded simple polygons',()=>{
  assert.ok(MAP_1.art.occluders.length>0);
  for(const s of [...MAP_1.walkable,...MAP_1.zones,...MAP_1.art.occluders]){
    assert.ok(shapeSimple(s),s.id+' must not self-cross or leave the texture bounds');
  }
  for(const s of MAP_1.art.occluders){
    assert.ok(Number.isFinite(s.depthY)&&s.depthY>=0&&s.depthY<=MAP_1.height,s.id+' invalid depth');
  }
});

test('all authored safe route segments and 15 monster footprints remain traversable',()=>{
  const m=MAP_1;
  assert.ok(canOccupyExplorePoint(m,m.entrance.x,m.entrance.y));
  assert.equal(m.zones.length,3);
  for(const z of m.zones){
    assert.equal(z.spawns.length,5);
    for(const p of z.spawns){
      assert.ok(canOccupyExplorePoint(m,p.x,p.y,EXPLORE_BEASTS[z.species].radius,z),z.id+' invalid spawn');
    }
  }
  for(const [route,path] of Object.entries(m.routes)){
    for(let i=1;i<path.length;i++){
      const a=path[i-1],b=path[i],n=Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)/2);
      for(let k=0;k<=n;k++){
        const t=k/n,x=a.x+(b.x-a.x)*t,y=a.y+(b.y-a.y)*t;
        assert.ok(canOccupyExplorePoint(m,x,y),route+' blocked at '+x+','+y);
      }
    }
  }
});
