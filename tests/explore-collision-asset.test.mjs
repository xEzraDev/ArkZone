import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {inflateSync} from 'node:zlib';
import {MAP_1 as map} from '../src/explore/map.mjs';
import {decodeCollisionMask,maskContainsPoint,maskContainsSegment} from '../src/explore/pixel-collision.mjs';

const root=new URL('../',import.meta.url);
const sha=b=>createHash('sha256').update(b).digest('hex');
const read=name=>readFileSync(new URL(name,root));
// Decode the 8-bit grayscale audit PNG without another runtime dependency.
function grayPng(buffer){
  assert.equal(buffer.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  const idat=[];let width,height,depth,type;
  for(let p=8;p+12<=buffer.length;){
    const len=buffer.readUInt32BE(p),name=buffer.subarray(p+4,p+8).toString();
    const d=buffer.subarray(p+8,p+8+len);
    if(name==='IHDR'){width=d.readUInt32BE(0);height=d.readUInt32BE(4);depth=d[8];type=d[9];assert.equal(d[12],0)}
    if(name==='IDAT')idat.push(d);
    p+=len+12;if(name==='IEND')break;
  }
  assert.equal(depth,8);assert.equal(type,0);
  const raw=inflateSync(Buffer.concat(idat)), pixels=Buffer.alloc(width*height);
  assert.equal(raw.length,height*(width+1));
  const paeth=(a,b,c)=>{let p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);return pa<=pb&&pa<=pc?a:pb<=pc?b:c};
  for(let y=0;y<height;y++){
    const p=y*(width+1),f=raw[p];assert.ok(f<=4);
    for(let x=0;x<width;x++){
      const i=y*width+x,v=raw[p+1+x],a=x?pixels[i-1]:0,b=y?pixels[i-width]:0,c=x&&y?pixels[i-width-1]:0;
      pixels[i]=(v+(f===0?0:f===1?a:f===2?b:f===3?Math.floor((a+b)/2):paeth(a,b,c)))&255;
    }
  }
  return {width,height,pixels};
}
test('runtime RLE and native grayscale collision PNG match at every source pixel',()=>{
  const specification=map.collisionMask,grid=decodeCollisionMask(specification);
  assert.equal(specification.encoding,'row-rle-u16le');
  assert.equal(sha(read('public/'+map.art.background)),specification.sourceSha256);
  const {width,height,pixels}=grayPng(read('public/'+map.art.collisionMaskImage));
  assert.deepEqual([width,height,grid.scale],[1536,1024,2]);
  assert.deepEqual([grid.width,grid.height],[width,height]);
  const runtime=Buffer.alloc(width*height);
  let count=0;
  for(let y=0;y<height;y++){
    const a=grid.offsets[y],end=grid.offsets[y+1]-1;
    for(let i=a;i<end;i+=2){
      const l=grid.data[i],r=grid.data[i+1];assert.ok(l<r&&r<=width);
      runtime.fill(255,y*width+l,y*width+r);count+=r-l;
    }
  }
  assert.deepEqual(runtime,pixels);
  assert.equal(sha(runtime),specification.sha256);
  assert.equal(count,specification.walkablePixels);
  assert.equal(runtime.length,1572864);
  assert.ok(runtime.includes(0)&&runtime.includes(255));
});
test('native pixel trace restores clear floor and blocks real solids/water without treating raised rails as rock',()=>{
 const m=map.collisionMask;
 const at=(x,y,r=0)=>maskContainsPoint(m,x*2,y*2,r);
 for(const [x,y] of [[143,993],[1140,280],[1454,217],[780,644],[782,648]]) assert.ok(at(x,y,14),`clear floor: ${x},${y}`);
 for(const [x,y] of [[780,632],[812,624]])assert.ok(at(x,y),`far deck visible board: ${x},${y}`);
 for(const [x,y] of [[783,672],[820,651],[980,670],[1350,130],[1221,307],[130,900],[320,610]])assert.equal(at(x,y),false,`solid: ${x},${y}`);
 for(const [x,y] of [[780,632],[812,624],[782,667]])assert.equal(at(x,y,14),false,`A center near the board edge cannot let its footprint overlap the newly registered rail: ${x},${y}`);
 for(const path of Object.values(map.routes))for(let i=1;i<path.length;i++)
  assert.ok(maskContainsSegment(m,path[i-1].x,path[i-1].y,path[i].x,path[i].y,14.25));
});
