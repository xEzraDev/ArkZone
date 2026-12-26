import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {interiorGeometry,interiorOverlayBounds} from '../src/interior-geometry.mjs';
import {
  breakthroughDuration,breakthroughOverlayBounds,sampleBreakthrough,createBreakthroughVFX
} from '../src/breakthrough-vfx.mjs';

const active=(kind,t,tier='balanced',reduced=false)=>sampleBreakthrough(kind,t,{tier,reduced});
const all=f=>[...f.rear,...f.front];
test('major and minor breakthrough art has deliberate differentiated finite timing and deterministic samples',()=>{
  assert.equal(breakthroughDuration('minor'),940);
  assert.equal(breakthroughDuration('major'),1860);
  assert.equal(breakthroughDuration('fake'),0);
  const minor=active('minor',370),major=active('major',610);
  assert.deepEqual(major,active('major',610));
  assert.notDeepEqual(major,active('major',710));
  assert.ok(minor.active&&major.active&&minor.rear.length&&minor.front.length&&major.rear.length&&major.front.length);
  assert.ok(all(major).length>all(minor).length*1.5);
  assert.ok(all(minor).some(p=>p.color==='#286359')&&all(major).some(p=>p.color==='#93602d'));
  assert.ok(all(major).some(p=>p.shape==='diamond')&&all(minor).some(p=>p.shape==='glow'));
  for(const kind of ['minor','major']){
    for(const t of [-1,breakthroughDuration(kind),5000,NaN,Infinity]){
      const f=active(kind,t);assert.equal(f.active,false);assert.equal(all(f).length,0);
    }
  }
});
test('reduced motion is a single short restrained frame, without traveling wisps, animated sparks or persistent state',()=>{
  for(const kind of ['minor','major']){
    const end=breakthroughDuration(kind,true),first=active(kind,0,'low',true);
    assert.ok(first.active&&all(first).length>0);
    assert.deepEqual(first,active(kind,end/2,'low',true));assert.deepEqual(first,active(kind,end-1,'low',true));
    assert.ok(all(first).length<all(active(kind,kind==='major'?610:370,'low')).length);
    assert.equal(active(kind,end,'low',true).active,false);
  }
});
function extent(p){
  if(p.shape==='stroke'){
    const x=p.points.map(q=>q[0]),y=p.points.map(q=>q[1]);
    return [Math.min(...x)-p.width,Math.min(...y)-p.width,Math.max(...x)+p.width,Math.max(...y)+p.width];
  }
  const rx=p.rx??p.r*Math.max(1,p.aspect),ry=p.ry??p.r*Math.max(1,p.aspect);
  return [p.x-rx,p.y-ry,p.x+rx,p.y+ry];
}
test('whole effect stays inside the bounded active crop on desktop, ultrawide and mobile geometry; no foreground over face',()=>{
  const sizes=[[320,500,154],[390,735,177],[430,820,188],[568,320,151],[844,335,170],[1366,686,205],[1920,980,220],[2000,470,180]];
  for(const kind of ['minor','major']){
    for(const tier of ['low','balanced']){
      const samples=[];
      for(let t=0;t<breakthroughDuration(kind);t+=17)samples.push(active(kind,t,tier));
      samples.push(active(kind,0,tier,true));
      for(const [w,h,hud] of sizes){
        const g=interiorGeometry(w,h,hud),b=breakthroughOverlayBounds(g,w,h),base=interiorOverlayBounds(g,w,h),H=g.figure.h;
        assert.ok(b.x<=base.x&&b.y<=base.y&&b.x+b.w>=base.x+base.w&&b.y+b.h>=base.y+base.h);
        assert.ok(b.x>=0&&b.y>=0&&b.x+b.w<=w&&b.y+b.h<=h);
        for(const f of samples){
          for(const p of all(f)){
            const e=extent(p),x0=Math.max(0,g.seat.x+e[0]*H),y0=Math.max(0,g.seat.y+e[1]*H),x1=Math.min(w,g.seat.x+e[2]*H),y1=Math.min(h,g.seat.y+e[3]*H);
            // Stroke bounds are intentionally conservative full width even
            // at tapered tip; host-clipped artwork must not clip earlier.
            assert.ok(x0>=b.x-1&&y0>=b.y-1&&x1<=b.x+b.w+1&&y1<=b.y+b.h+1,JSON.stringify({w,h,kind,tier,b,e,x0,y0,x1,y1}));
            assert.ok(p.alpha>0&&p.alpha<=1&&e.every(Number.isFinite));
          }
          for(const p of f.front)if(p.shape==='stroke')for(const q of p.points)
            assert.ok(q[1]>-.73||Math.abs(q[0])>.23,'passing front wisp must not obscure the eyes/face');
        }
      }
    }
  }
});
test('original effect uses two reusable bounded meshes on existing scene, not a renderer or context; hides after duration',()=>{
  const scene=new T.Scene(),effect=createBreakthroughVFX(T,scene);
  const g=interiorGeometry(390,735,177),overlay=breakthroughOverlayBounds(g,390,735);
  assert.equal(scene.children.length,0,'one-shot buffers allocate only on an actual render');
  const draw=(kind,elapsed,tier)=>effect.render({kind,elapsed,tier,g,overlay});
  draw('major',610,'balanced');
  assert.equal(scene.children.length,2);assert.deepEqual(scene.children.map(m=>m.renderOrder),[.5,2]);
  const meshes=[...scene.children],geometry=meshes.map(m=>m.geometry);
  assert.ok(meshes.every(m=>m.visible&&m.material.transparent&&!m.material.depthWrite&&!m.material.depthTest));
  const high=effect.stats();
  draw('major',610,'low');const low=effect.stats();
  assert.ok(low.rear.vertices+low.front.vertices<high.rear.vertices+high.front.vertices);
  for(const tier of ['balanced','low'])for(let t=0;t<1860;t+=13){
    draw('major',t,tier);
    const v=effect.stats();
    for(const p of [v.rear,v.front]){
      assert.ok(p.vertices<9500&&p.indices<42000);
      assert.ok(p.indices%3===0);
    }
    assert.deepEqual([...scene.children],meshes);assert.deepEqual(meshes.map(m=>m.geometry),geometry);
  }
  // Real callers can replace a paid major with a paid minor immediately
  // without another group/geometry, or stop for hidden/leave/context detach.
  draw('minor',370,'low');assert.equal(scene.children.length,2);
  assert.equal(draw('minor',940,'low'),false);assert.ok(meshes.every(m=>!m.visible&&m.geometry.drawRange.count===0));
  effect.hide();effect.dispose();assert.equal(scene.children.length,0);
});
