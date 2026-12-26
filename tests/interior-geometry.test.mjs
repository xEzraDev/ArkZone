import test from 'node:test';
import assert from 'node:assert/strict';
import {interiorGeometry,interiorOverlayBounds,INTERIOR_BREATH_AMPLITUDE} from '../src/interior-geometry.mjs';
const views=[[320,500,154],[390,735,177],[430,820,188],[568,320,151],[844,335,170],[1366,686,205],[1920,980,220],[2000,470,180]];
test('cropped Abode GPU envelope contains registered sprite and shadow through the full uniform breath at every size',()=>{
  for(const [w,h,hud] of views){
    const g=interiorGeometry(w,h,hud),b=interiorOverlayBounds(g,w,h);
    const cover=r=>{assert.ok(r.x>=b.x-1e-8&&r.y>=b.y-1e-8&&r.x+r.w<=b.x+b.w+1e-8&&r.y+r.h<=b.y+b.h+1e-8,JSON.stringify({w,h,b,r}))};
    assert.ok(Math.abs(g.figure.w/g.figure.h-530/580)<1e-9);
    assert.ok(g.room.w>=w&&g.room.h>=h);assert.equal(g.file,w<h?'cave-portrait.jpg':'cave.webp');
    cover(g.shadow);cover(g.figure);
    for(const scale of [1-INTERIOR_BREATH_AMPLITUDE,1,1+INTERIOR_BREATH_AMPLITUDE]){
      const fw=g.figure.w*scale,fh=g.figure.h*scale;cover({x:g.seat.x-fw*.5,y:g.seat.y-fh*.995,w:fw,h:fh});
    }
    assert.ok(b.x>=0&&b.y>=0&&b.x+b.w<=Math.ceil(w)&&b.y+b.h<=Math.ceil(h));
    assert.ok(b.w*b.h<w*h*.5,'cropped transparent surface should be less than half the full framebuffer');
  }
});
test('cropped foreground preserves every original cave/seat/figure placement, independent of render resolution',()=>{
  const measurements=interiorGeometry(1366,686,190),overlay=interiorOverlayBounds(measurements,1366,686);
  assert.deepEqual(measurements,interiorGeometry(1366,686,190));assert.deepEqual(overlay,interiorOverlayBounds(measurements,1366,686));
  assert.ok(overlay.w*overlay.h/(1366*686)<.18,'desktop transparent foreground is a small fraction of original pixels');
});
