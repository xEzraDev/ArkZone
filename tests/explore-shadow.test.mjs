import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {MAP_1} from '../src/explore/map.mjs';
import {decodeCollisionMask} from '../src/explore/pixel-collision.mjs';
import {makeGroundShadowMask,shadowWorldRect,shadowTileBounds,groundShadowClipSpans} from '../src/explore/shadow.mjs';
import {EXPLORE_SPRITES} from '../src/explore/sprites.mjs';

test('world shadow clipping alpha exactly matches every source ground texel',()=>{
  const mask=MAP_1.collisionMask,ground=makeGroundShadowMask(mask),grid=decodeCollisionMask(mask);
  assert.equal(ground.width,1536);assert.equal(ground.height,1024);assert.equal(ground.scale,2);
  assert.equal(ground.canvas,null);
  let allowed=0;
  for(let y=0;y<grid.height;y++){
    let run=grid.offsets[y],end=grid.offsets[y+1]-1;
    for(let x=0;x<grid.width;x++){
      while(run<end&&x>=grid.data[run+1])run+=2;
      const expected=run<end&&x>=grid.data[run]&&x<grid.data[run+1]?255:0;
      assert.equal(ground.alpha[y*grid.width+x],expected);
      if(expected)allowed++;
    }
  }
  assert.equal(allowed,MAP_1.collisionMask.walkablePixels);
});

test('clipped shadow scratch tiles are aligned to physical output pixel centers and world mask UV',()=>{
  const camera={x:452.5,y:616.25,scale:.82};
  for(const dpr of [1,1.25,1.75,2]){
    const t=shadowTileBounds(camera,dpr,16.35,22.7,60.3,31.4,Math.ceil(390*dpr),Math.ceil(664*dpr));
    assert.ok(Number.isInteger(t.left)&&Number.isInteger(t.top)&&Number.isInteger(t.width)&&Number.isInteger(t.height));
    assert.equal(t.left,Math.floor(16.35*dpr));
    assert.equal(t.top,Math.floor(22.7*dpr));
    assert.ok(Math.abs((t.worldX-camera.x)*camera.scale*dpr-t.left)<1e-8);
    assert.ok(Math.abs((t.worldY-camera.y)*camera.scale*dpr-t.top)<1e-8);
    const clipped=shadowTileBounds(camera,dpr,-21.3,-12.3,40,30,500,500);
    assert.equal(clipped.left,0);assert.equal(clipped.top,0);
    assert.equal(shadowTileBounds(camera,dpr,-100,-100,1,1,500,500),null);
  }
});

test('pose shadow rectangle uses the actual visible foot pivot, not an independent animation root',()=>{
  const rect=shadowWorldRect({shadow:{pivotX:20,pivotY:9,w:70,h:36,scale:1.5}},143.25,222.5);
  assert.deepEqual(rect,{x:113.25,y:209,w:105,h:54});
  assert.equal(rect.x+20*1.5,143.25);assert.equal(rect.y+9*1.5,222.5);
  assert.equal(shadowWorldRect({},0,0),null);
});

test('all final directly illustrated pose shadows are present, aligned and direction-specific',()=>{
  assert.equal(EXPLORE_SPRITES.version,3);
  for(const actor of Object.values(EXPLORE_SPRITES.actors)){
    assert.ok(actor.shadowVersion);
    for(const animation of Object.values(actor.animations)){
      for(const clip of Object.values(animation.directions))for(const f of clip.frames){
        assert.ok(f.shadow?.image?.startsWith(actor.paperRigVersion?'art/explore/explore-shadow-v5-paper-':'art/explore/explore-shadow-v3-'));
        const rect=shadowWorldRect(f,100,200);
        assert.ok(rect.w>0&&rect.h>0);
        assert.ok(Math.abs(rect.x+f.shadow.pivotX*f.shadow.scale-100)<1e-9);
        assert.ok(Math.abs(rect.y+f.shadow.pivotY*f.shadow.scale-200)<1e-9);
      }
    }
  }
});

test('planted two-foot illustrated sword poses cannot drift an erroneous root to one boot',()=>{
  const actor=EXPLORE_SPRITES.actors.cultivator;
  const controls=JSON.parse(readFileSync(new URL('../documentation/explore-shadow-contact-inputs.json',import.meta.url))).poses;
  let checked=0;
  for(const [dir,clip] of Object.entries(actor.animations.attack.directions))for(let i=0;i<clip.frames.length;i++){
    const rec=controls['cultivator:attack:'+dir+':'+i],byFoot=new Map();
    for(const c of rec.controls.contacts)if(c.foot&&c.active!==false){
      if(!byFoot.has(c.foot))byFoot.set(c.foot,[]);
      byFoot.get(c.foot).push(c.x);
    }
    if(byFoot.size<2)continue;
    const centers=[...byFoot.values()].map(v=>v.reduce((a,b)=>a+b,0)/v.length);
    const midpoint=centers.reduce((a,b)=>a+b,0)/centers.length*actor.scale;
    assert.ok(Math.abs(midpoint)<=12,dir+' attack pose '+i+' visible ground root displaced to one boot '+midpoint);
    checked++;
  }
  assert.ok(checked>=20);
});


test('deterministic output-center shadow spans cover exact native ground pixels at fractional Safari/Chromium scales',()=>{
  const ground=makeGroundShadowMask(MAP_1.collisionMask);
  let checked=0;
  for(const dpr of [1,1.25,1.75,2])for(const camera of [
    {x:132.37,y:1914.58,scale:.82},{x:-11.25,y:2014.33,scale:.98},
    {x:1422.57,y:1234.46,scale:.82},{x:1824.3,y:398.1,scale:.98}
  ]){
    const t=shadowTileBounds(camera,dpr,10.3,4.25,163.2,75.6,450,350);
    const clip=groundShadowClipSpans(ground,t),output=new Uint8Array(t.width*t.height);
    for(const r of clip.rects){
      assert.ok([r.x,r.y,r.width,r.height].every(Number.isInteger));
      for(let row=r.y;row<r.y+r.height;row++)output.fill(255,row*t.width+r.x,row*t.width+r.x+r.width);
    }
    for(let j=0;j<t.height;j++)for(let i=0;i<t.width;i++){
      const x=Math.floor((t.worldX+(i+.5)*t.worldStep)/ground.scale),y=Math.floor((t.worldY+(j+.5)*t.worldStep)/ground.scale);
      const expected=x>=0&&x<ground.width&&y>=0&&y<ground.height?ground.alpha[y*ground.width+x]:0;
      assert.equal(output[j*t.width+i],expected);
      checked++;
    }
    assert.equal(clip.full,output.every(a=>a===255));assert.equal(clip.empty,output.every(a=>a===0));
  }
  assert.ok(checked>250000);
});
