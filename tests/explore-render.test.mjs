import test from 'node:test';
import assert from 'node:assert/strict';
import {cameraFor,cameraZoomBounds,PLAYER_VIEW_ENVELOPE,directionFor,phaseAfterTravel,sampleGaitPose} from '../src/explore/render.mjs';
const map={width:3072,height:2048};
test('camera follows a player without exposing beyond original art at either edge',()=>{
  for(const [width,height] of [[1280,720],[1920,1080],[390,744],[844,390],[375,580],[3440,1440]])for(const zoom of [.3,.52,.98,1.7])for(const player of [{x:0,y:0},{x:1536,y:1024},{x:3072,y:2048}]){
    const c=cameraFor({map,width,height,zoom,player});
    assert.ok(c.x>=0&&c.y>=0&&c.x+c.visibleW<=map.width+.00001&&c.y+c.visibleH<=map.height+.00001);
    assert.ok(c.scale>=zoom&&c.width===width&&c.height===height);
  }
});
test('all eight screen-world directions follow up-down y and left-right x',()=>{
  const vectors=[[1,0,'E'],[1,1,'SE'],[0,1,'S'],[-1,1,'SW'],[-1,0,'W'],[-1,-1,'NW'],[0,-1,'N'],[1,-1,'NE']];
  for(const [x,y,d] of vectors)assert.equal(directionFor(x,y),d);
});

test('gait phase advances only on resolved visual distance, wraps once and freezes at a block',()=>{
  const stride=129.3;let phase=0;
  for(let n=0;n<130;n++)phase=phaseAfterTravel(phase,stride/100,stride);
  assert.ok(Math.abs(phase-.3)<1e-9);
  for(let n=0;n<200;n++)phase=phaseAfterTravel(phase,0,stride);
  assert.ok(Math.abs(phase-.3)<1e-9);assert.equal(phaseAfterTravel(phase,-10,stride),phase);
  const cardinal=phaseAfterTravel(0,11,stride),diagonal=phaseAfterTravel(0,Math.hypot(11/Math.SQRT2,11/Math.SQRT2),stride);
  assert.ok(Math.abs(cardinal-diagonal)<1e-12);
});

test('nearest raster pose contact correction remains within half a frame stride and wraps continuously',()=>{
  const n=20,cycle=129.3;
  for(let i=0;i<10001;i++){
    const phase=i/10000,s=sampleGaitPose(phase,n,cycle);
    assert.ok(Number.isInteger(s.index)&&s.index>=0&&s.index<n);
    assert.ok(Math.abs(s.offset)<=cycle/n/2+1e-12);
    assert.ok(Math.abs((phase*cycle-s.offset)/(cycle/n)-Math.round(phase*n))<1e-9);
  }
  assert.equal(sampleGaitPose(.999,n,cycle).index,0);
  assert.equal(sampleGaitPose(0,n,cycle).index,0);
});

test('compact safe-inset zoom fits the complete avatar alpha envelope and fixed overhead label',()=>{
  const width=568,height=272,insets={top:62,bottom:27},bounds=cameraZoomBounds({map,width,height,insets});
  assert.ok(bounds.max>1.2&&bounds.max<1.4);
  for(const player of [{x:286,y:1936},{x:1536,y:1024},{x:2400,y:440}]){
    const c=cameraFor({map,width,height,zoom:bounds.max,player,insets});
    const foot=(player.y-c.y)*c.scale,e=PLAYER_VIEW_ENVELOPE;
    assert.ok(foot-Math.max(e.above*c.scale,e.labelHeight*c.scale+e.labelPad)>=insets.top-.001);
    assert.ok(foot+e.below*c.scale<=height-insets.bottom+.001);
  }
  assert.equal(cameraZoomBounds({map,width:844,height:342,insets:{top:62,bottom:27}}).max,1.7);
});
