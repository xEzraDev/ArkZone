import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {inflateSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {MAP_1 as map} from '../src/explore/map.mjs';
import {createExploreModel,canOccupyExplorePoint,canTraverseExploreSegment,EXPLORE_RULES as R,EXPLORE_BEASTS as B} from '../src/explore/model.mjs';

const paeth=(a,b,c)=>{const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);return pa<=pb&&pa<=pc?a:pb<=pc?b:c;};
// PNG audit intentionally does not use the runtime row decoder. Compare the
// stored highlight image and runtime bits one texel at a time.
function decodeMaskPng(bytes){
  assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  let width,height,depth,color;const idat=[];
  for(let i=8;i+12<=bytes.length;){
    const length=bytes.readUInt32BE(i),tag=bytes.toString('ascii',i+4,i+8),p=i+8;
    if(tag==='IHDR'){
      width=bytes.readUInt32BE(p);height=bytes.readUInt32BE(p+4);
      depth=bytes[p+8];color=bytes[p+9];
      assert.equal(bytes[p+12],0,'collision PNG must be noninterlaced');
    }else if(tag==='IDAT')idat.push(bytes.subarray(p,p+length));
    i=p+length+4;
  }
  assert.equal(color,0,'highlight collision PNG must be exact grayscale');
  assert.ok(depth===1||depth===8);
  const raw=inflateSync(Buffer.concat(idat)),stride=Math.ceil(width*depth/8);
  assert.equal(raw.length,(stride+1)*height);
  let prev=new Uint8Array(stride),index=0;
  const pixels=new Uint8Array(width*height);
  for(let y=0;y<height;y++){
    const mode=raw[index++];assert.ok(mode>=0&&mode<=4);
    const row=new Uint8Array(stride);
    for(let x=0;x<stride;x++){
      const a=x?row[x-1]:0,b=prev[x],c=x?prev[x-1]:0;
      const filter=[0,a,b,Math.floor((a+b)/2),paeth(a,b,c)][mode];
      row[x]=(raw[index++]+filter)&255;
    }
    for(let x=0;x<width;x++){
      const value=depth===1?255*((row[x>>3]>>(7-(x&7)))&1):row[x];
      assert.ok(value===0||value===255,'mask must be binary, not antialiased at '+x+','+y);
      pixels[y*width+x]=value/255;
    }
    prev=row;
  }
  return {width,height,pixels};
}
function decodeRle(mask){
  const b=Buffer.from(mask.rows,'base64'),pixels=new Uint8Array(mask.width*mask.height);
  let i=0,count=0;
  for(let y=0;y<mask.height;y++){
    assert.ok(i+2<=b.length);const n=b.readUInt16LE(i);i+=2;let previous=-1;
    for(let r=0;r<n;r++){
      assert.ok(i+4<=b.length);const start=b.readUInt16LE(i),end=b.readUInt16LE(i+2);i+=4;
      assert.ok(start>previous&&start<end&&end<=mask.width,'mask row run not canonical at '+y);
      previous=end;count+=end-start;
      pixels.fill(1,y*mask.width+start,y*mask.width+end);
    }
  }
  assert.equal(i,b.length);return {pixels,count};
}
const center=(col,row,w)=>({x:(col+.5)*w,y:(row+.5)*w});
const pointKey=(p)=>p.x+','+p.y;
const pDist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
function floodReachable(from,targets,radius,zone,step){
  const width=Math.floor(map.width/step),height=Math.floor(map.height/step),amount=width*height;
  const flags=new Uint8Array(amount),queue=new Int32Array(amount);
  const parents=new Int32Array(amount).fill(-1);
  const gridPoint=i=>center(i%width,Math.floor(i/width),step);
  const anchorCandidates=p=>{
    const xx=Math.floor(p.x/step), yy=Math.floor(p.y/step),a=[];
    for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){
      const x=xx+dx,y=yy+dy;if(x<0||y<0||x>=width||y>=height)continue;
      const i=y*width+x,q=gridPoint(i);
      if(canTraverseExploreSegment(map,p.x,p.y,q.x,q.y,radius,zone))a.push(i);
    }
    return a.sort((a,b)=>pDist(gridPoint(a),p)-pDist(gridPoint(b),p));
  };
  let head=0,tail=0;
  for(const i of anchorCandidates(from)){flags[i]=2;queue[tail++]=i;}
  while(head<tail){
    const i=queue[head++],x=i%width,y=Math.floor(i/width),p=gridPoint(i);
    for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]){
      const nx=x+dx,ny=y+dy;if(nx<0||ny<0||nx>=width||ny>=height)continue;
      const j=ny*width+nx;if(flags[j])continue;
      const q=gridPoint(j);
      if(!canOccupyExplorePoint(map,q.x,q.y,radius,zone)){flags[j]=1;continue;}
      if(!canTraverseExploreSegment(map,p.x,p.y,q.x,q.y,radius,zone))continue;
      flags[j]=2;parents[j]=i;queue[tail++]=j;
    }
  }
  const paths=targets.map(goal=>{
    const i=anchorCandidates(goal).find(index=>flags[index]===2);
    if(i===undefined)return null;
    const path=[];for(let t=i;t>=0;t=parents[t])path.push(gridPoint(t));
    path.reverse();path.unshift(from);path.push(goal);return path;
  });
  return {paths,vertices:tail,step};
}
function reach(from,targets,radius,zone=null){
  let result=floodReachable(from,targets,radius,zone,map.collisionMask.scale*2);
  if(result.paths.some(p=>p===null))result=floodReachable(from,targets,radius,zone,map.collisionMask.scale);
  assert.ok(result.paths.every(Boolean),'unconnected '+(zone?.id??'player')+' target(s): '+targets.filter((p,i)=>result.paths[i]===null).map(pointKey).join(' '));
  return result;
}
function shorten(path,radius,zone=null){
  const a=[path[0]];
  for(let index=0;index<path.length-1;){
    const p=path[index];let next=path.length-1;
    while(next>index+1&&!canTraverseExploreSegment(map,p.x,p.y,path[next].x,path[next].y,radius,zone))next--;
    assert.ok(canTraverseExploreSegment(map,p.x,p.y,path[next].x,path[next].y,radius,zone));
    a.push(path[next]);index=next;
  }
  return a;
}

test('full source-grid collision PNG and deployed runtime row mask agree on every texel',()=>{
  const mask=map.collisionMask,source=map.art.collisionMaskImage??map.art.background.replace(/\.webp$/,'-walkable.png');
  const png=decodeMaskPng(readFileSync(new URL('../public/'+source,import.meta.url)));
  const rle=decodeRle(mask);
  // The source trace and runtime registration name the exact forest art
  // bytes, so replacing only the artwork cannot quietly leave a stale mask.
  const sourceArt=readFileSync(new URL('../public/'+map.art.background,import.meta.url));
  const artHash=createHash('sha256').update(sourceArt).digest('hex');
  const trace=JSON.parse(readFileSync(new URL('../scripts/explore/bamboo-floor-trace.json',import.meta.url),'utf8'));
  assert.equal(trace.sourceSha256,artHash);
  assert.equal(mask.sourceSha256,artHash);
  assert.deepEqual([trace.width,trace.height,trace.worldScale],[mask.width,mask.height,mask.scale]);
  assert.equal(mask.walkablePixels,rle.count);
  assert.equal(mask.sha256,createHash('sha256').update(Uint8Array.from(rle.pixels,v=>v*255)).digest('hex'));
  assert.deepEqual([png.width,png.height],[mask.width,mask.height]);
  assert.deepEqual([map.width,map.height],[mask.width*mask.scale,mask.height*mask.scale]);
  assert.deepEqual([map.art.textureWidth,map.art.textureHeight],[png.width,png.height]);
  assert.equal(Buffer.compare(Buffer.from(png.pixels),Buffer.from(rle.pixels)),0,'painted collision highlight is not parity-identical to runtime rows');
  assert.ok(rle.count>0&&rle.count<mask.width*mask.height,'mask must contain walkable and blocked terrain');
  let boundaryFootprints=0;
  for(let y=0,index=0;y<mask.height;y++)for(let x=0;x<mask.width;x++,index++){
    const value=png.pixels[index],p=center(x,y,mask.scale);
    // Query the actual deployed collision API, not the independent row
    // decoder alone. This catches off-by-one/empty row indexing bugs.
    if(canOccupyExplorePoint(map,p.x,p.y,0)!==Boolean(value))assert.fail('runtime pixel disagrees at '+x+','+y);
    if(value&&(x===0||y===0||x===mask.width-1||y===mask.height-1||
      png.pixels[index-1]===0||png.pixels[index+1]===0||png.pixels[index-mask.width]===0||png.pixels[index+mask.width]===0)){
      assert.ok(!canOccupyExplorePoint(map,p.x,p.y,R.playerRadius),'player footprint crosses a source-mask edge at '+x+','+y);
      boundaryFootprints++;
    }
  }
  const hash=createHash('sha256').update(rle.pixels).digest('hex');
  console.log('Collision mask parity:',rle.pixels.length,'runtime texels;',rle.count,'walkable;',boundaryFootprints,'blocked edge footprints; SHA-256',hash);
});

test('exact clearance graph connects entrance, all route points and every one of 15 spawn footprints; all five homes in each species\' leash share one reachable region',()=>{
  const allPoints=[...Object.values(map.routes).flat(),...map.zones.flatMap(z=>z.spawns)];
  assert.ok(allPoints.every(p=>canOccupyExplorePoint(map,p.x,p.y,R.playerRadius)));
  const player=reach(map.entrance,allPoints,R.playerRadius);
  const result=[['player',player.step,player.vertices,allPoints.length]];
  for(const z of map.zones){
    assert.equal(z.spawns.length,5);const r=B[z.species].radius;
    assert.ok(z.spawns.every(p=>canOccupyExplorePoint(map,p.x,p.y,r,z)));
    const connected=reach(z.spawns[0],z.spawns,r,z);
    result.push([z.id,connected.step,connected.vertices,z.spawns.length]);
  }
  console.log('Exact clearance graph: actor, spacing, reachable vertices, required anchors',JSON.stringify(result));
});

test('remapped terrain: exact route sweeps plus manual approach and repeated farming in EACH of all three arenas',()=>{
  assert.equal(map.zones.length,3);
  const receipts=[],events=[],model=createExploreModel({map,stats:{hp:100000,maxHp:100000,attack:1000,defense:100},randomSeed:1234,
    onReward:(amount,receipt)=>receipts.push({...receipt,amount}),
    onEvent:e=>{if(e.type==='enemy-respawn'||e.type==='kill')events.push(e);}
  });
  const p=model.state.player, speed=R.moveSpeed*R.tickMs/1000;
  let checkedSteps=0;
  function step(){
    model.stepTicks();checkedSteps++;
    for(const e of [p,...model.state.enemies]){
      if(e.alive===false||e.dead)continue;
      const z=e===p?null:map.zones.find(v=>v.id===e.zoneId), prev=e.previousStep;
      assert.ok(canOccupyExplorePoint(map,e.x,e.y,e.radius,z),'footprint escaped '+(e.id??'player'));
      if(prev&&prev.generation===e.generation&&prev.alive===e.alive&&prev.dead===e.dead){
        assert.ok(canTraverseExploreSegment(map,prev.x,prev.y,e.x,e.y,e.radius,z),'rendered actor chord crosses blocked art');
        assert.ok(Math.abs(e.distanceTravelled-prev.distance-Math.hypot(e.x-prev.x,e.y-prev.y))<.5002,'gait moves independently of actual collision');
      }
    }
  }
  function drive(path){
    for(const goal of path){
      let ticks=0;
      while(pDist(p,goal)>.3&&ticks++<240){
        const dx=goal.x-p.x,dy=goal.y-p.y,denom=Math.max(speed,Math.hypot(dx,dy));
        model.setMove(dx/denom,dy/denom);step();
      }
      assert.ok(pDist(p,goal)<=.3,'manual movement blocked at '+pointKey(goal));
    }
    model.clearInput();
  }
  const routeList=Object.values(map.routes);
  assert.equal(routeList.length,3);
  const result=[];
  for(let i=0;i<3;i++){
    const route=routeList[i],z=map.zones[i];
    for(let j=1;j<route.length;j++)assert.ok(canTraverseExploreSegment(map,route[j-1].x,route[j-1].y,route[j].x,route[j].y,R.playerRadius+.25),'unsafe exact route sweep');
    drive(route);
    assert.equal(model.state.zoneId,z.id);
    const anchor=route.at(-1);
    let closest=[...z.spawns].sort((a,b)=>pDist(p,a)-pDist(p,b)).find(q=>canTraverseExploreSegment(map,p.x,p.y,q.x,q.y,R.playerRadius));
    let path;
    if(closest){path=[{x:p.x,y:p.y},closest];}
    else{
      closest=z.spawns[0];path=shorten(reach({x:p.x,y:p.y},[closest],R.playerRadius).paths[0],R.playerRadius);
    }
    drive(path);
    // The player reached a real home point through manual movement. Camp
    // for four respawn periods: at least 4 distinct receipts for one mob.
    const before=receipts.length;
    for(let n=0;n<240;n++)step();
    const kills=receipts.slice(before).filter(r=>r.species===z.species);
    assert.ok(kills.length>=4,'repeat farming failed in '+z.id);
    assert.ok(new Set(kills.map(r=>r.generation)).size>=3);
    result.push([z.id,kills.length,checkedSteps]);
    drive(path.slice().reverse().concat([anchor]));
  }
  assert.deepEqual(model.state.discoveredZoneIds,map.zones.map(z=>z.id));
  assert.equal(model.state.enemies.length,15);
  assert.equal(model.state.kills,receipts.length);
  assert.equal(new Set(receipts.map(r=>r.id)).size,receipts.length);
  assert.equal(model.state.spiritStonesEarned,receipts.reduce((total,r)=>total+r.amount,0));
  const kills=new Map(events.filter(e=>e.type==='kill').map(e=>[e.enemyId+'/'+e.atMs,e]));
  for(const e of events.filter(e=>e.type==='enemy-respawn'))assert.ok(kills.has(e.enemyId+'/'+(e.atMs-3000)),'respawn timestamp did not match 3000ms from death');
  console.log('Real manual routes and 3 repeated farms:',JSON.stringify(result),checkedSteps,'ticks;',model.state.kills,'kills;',model.state.spiritStonesEarned,'stones');
});

test('new smooth forest artwork landmarks keep traversable floor/deck/stairs and block visible water, rock, cave and bamboo',()=>{
  const world=([x,y])=>({x:x*map.collisionMask.scale,y:y*map.collisionMask.scale});
  // Read from the actual new 1536 x 1024 artwork (not the old polygons).
  const open=[['meadow grass',[420,744]],['middle gravel floor',[847,515]],
    ['upper terrace ground',[1201,216]],['middle bridge deck',[790,638]],['stone staircase',[1176,393]]];
  const blocked=[['river water',[995,712]],['foreground boulder',[592,901]],['dark cave interior',[1320,110]],
    ['foreground bamboo stand',[1480,750]],['waterfall river channel',[345,468]],
    ['near bridge post base',[783,672]],['river beside bridge approach',[755,686]],['near bridge post base',[878,635]]];
  for(const [name,xy] of open){const p=world(xy);assert.ok(canOccupyExplorePoint(map,p.x,p.y,R.playerRadius),name+' unexpectedly blocked');}
  for(const [name,xy] of blocked){const p=world(xy);assert.ok(!canOccupyExplorePoint(map,p.x,p.y,0),name+' incorrectly walkable');}
  const deckEdge=world([812,624]);
  assert.ok(canOccupyExplorePoint(map,deckEdge.x,deckEdge.y,0),'the painted deck edge is ground');
  assert.ok(!canOccupyExplorePoint(map,deckEdge.x,deckEdge.y,R.playerRadius),'a full actor overlaps the bridge rail at the deck edge');
  const a=world([420,744]),b=world([847,515]),c=world([1201,216]);
  assert.ok(!canTraverseExploreSegment(map,a.x,a.y,b.x,b.y,R.playerRadius),'straight meadow→gravel shortcut would cross the river instead of bridge');
  assert.ok(!canTraverseExploreSegment(map,b.x,b.y,c.x,c.y,R.playerRadius),'straight gravel→terrace shortcut would cross the cliff instead of stairs');
});
