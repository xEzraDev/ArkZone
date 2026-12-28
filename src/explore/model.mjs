/**
 * Explore model: deterministic, foreground-only, fixed-step simulation.
 * Coordinates are logical world pixels (+x right, +y down). No DOM, timers,
 * renderer or save/economy prototype dependencies. The live session receives
 * synchronous HP and reward receipts; the view only reads model.state.
 */
import {maskContainsPoint,maskContainsSegment,validateCollisionRegistration} from './pixel-collision.mjs';

export const EXPLORE_RULES = Object.freeze({
  tickMs:50, maxFrameSeconds:.25, moveSpeed:220, movementSpeed:220,
  playerRadius:14, playerAttackRange:72, swordIntervalMs:650, swordVisualMs:250,
  enemyVisualMs:250, combatGraceMs:2000, respawnMs:3000, deathMs:3000,
  regenIntervalMs:1000, regenFraction:.05
});

// First-map values are intentionally provisional and independent of realm.
// Values escalate in fixed order; the player's actual live attributes are
// provided by the cultivation session, not duplicated/recomputed here.
export const EXPLORE_BEASTS = Object.freeze({
  boar:Object.freeze({name:'Spirit Boar',maxHp:24,attack:8,defense:2,radius:15,speed:108,aggroRange:180,attackRange:46,attackIntervalMs:1200,rewardMin:1,rewardMax:3}),
  wolf:Object.freeze({name:'Spirit Wolf',maxHp:45,attack:14,defense:4,radius:17,speed:142,aggroRange:200,attackRange:48,attackIntervalMs:950,rewardMin:3,rewardMax:5}),
  tiger:Object.freeze({name:'Spirit Tiger',maxHp:84,attack:24,defense:9,radius:21,speed:162,aggroRange:220,attackRange:54,attackIntervalMs:850,rewardMin:6,rewardMax:10})
});
const safeInt=(n,min=0,max=Number.MAX_SAFE_INTEGER)=>Number.isFinite(n)?Math.max(min,Math.min(max,Math.floor(n))):min;
const addBounded=(a,b)=>Math.min(Number.MAX_SAFE_INTEGER,a+b);
const distSq=(a,b)=>(a.x-b.x)**2+(a.y-b.y)**2;
const finitePoint=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y);
const EPS=1e-7;
const RULE=EXPLORE_RULES;
const RING=Array.from({length:12},(_,i)=>[Math.cos(i*Math.PI/6),Math.sin(i*Math.PI/6)]);
let instanceCounter=0;

// Inclusive point containment. Shapes use circle center, rect top-left,
// ellipse center or world-space polygon points; polygon edges are included.
function pointsOf(shape){return Array.isArray(shape)?shape:shape?.points??shape?.polygon;}
function contains(shape,x,y){
  const pts=pointsOf(shape);
  if(Array.isArray(pts)){
    let inside=false;
    for(let i=0,j=pts.length-1;i<pts.length;j=i++){
      const a=pts[j],b=pts[i],dx=b.x-a.x,dy=b.y-a.y;
      if(Math.abs((x-a.x)*dy-(y-a.y)*dx)<EPS&&x>=Math.min(a.x,b.x)-EPS&&x<=Math.max(a.x,b.x)+EPS&&y>=Math.min(a.y,b.y)-EPS&&y<=Math.max(a.y,b.y)+EPS)return true;
      if((a.y>y)!==(b.y>y)&&x<(b.x-a.x)*(y-a.y)/(b.y-a.y)+a.x)inside=!inside;
    }
    return inside;
  }
  if(!shape)return false;
  if(Number.isFinite(shape.width)&&Number.isFinite(shape.height))return x>=shape.x-EPS&&x<=shape.x+shape.width+EPS&&y>=shape.y-EPS&&y<=shape.y+shape.height+EPS;
  const rx=shape.radiusX??shape.radius,ry=shape.radiusY??shape.radius;
  return rx>0&&ry>0&&((x-shape.x)/rx)**2+((y-shape.y)/ry)**2<=1+EPS;
}

// Point-to-segment distance rejects obstacles even when the obstacle is
// smaller than the footprint (sampling only a ring would miss little rocks).
function distanceSegmentSq(x,y,a,b){
  const vx=b.x-a.x,vy=b.y-a.y,len=vx*vx+vy*vy;
  const u=len?Math.max(0,Math.min(1,((x-a.x)*vx+(y-a.y)*vy)/len)):0;
  return (x-a.x-u*vx)**2+(y-a.y-u*vy)**2;
}
function hitsObstacle(ob,x,y,r){
  if(contains(ob,x,y))return true;
  const pts=pointsOf(ob);
  if(Array.isArray(pts))return pts.some((p,i)=>distanceSegmentSq(x,y,p,pts[(i+1)%pts.length])<r*r);
  if(Number.isFinite(ob.width)&&Number.isFinite(ob.height)){
    const dx=x-Math.max(ob.x,Math.min(x,ob.x+ob.width)),dy=y-Math.max(ob.y,Math.min(y,ob.y+ob.height));return dx*dx+dy*dy<r*r;
  }
  if(Number.isFinite(ob.radiusX)||Number.isFinite(ob.radiusY)){
    // Conservative inflated ellipse. Authored obstacles use polygons.
    const rx=(ob.radiusX??ob.radius)+r,ry=(ob.radiusY??ob.radius)+r;return ((x-ob.x)/rx)**2+((y-ob.y)/ry)**2<1;
  }
  return (x-ob.x)**2+(y-ob.y)**2<((ob.radius??0)+r)**2;
}
function shapeOK(s){
  const p=pointsOf(s);
  return Array.isArray(p)?p.length>=3&&p.every(finitePoint):finitePoint(s)&&
    ((Number.isFinite(s.width)&&s.width>0&&Number.isFinite(s.height)&&s.height>0)||
     (Number.isFinite(s.radiusX??s.radius)&&(s.radiusX??s.radius)>0&&Number.isFinite(s.radiusY??s.radius)&&(s.radiusY??s.radius)>0));
}

// For a leash polygon, reject contact between an interior actor disk and any
// of its edges. This is exact for simple polygons and makes the raster mask
// authoritative for terrain, while the separate arena only constrains enemies.
function insideZone(zone,x,y,r){
  if(!zone)return true;
  if(!contains(zone,x,y))return false;
  if(!r)return true;
  const pts=pointsOf(zone);
  if(Array.isArray(pts))return !pts.some((a,i)=>distanceSegmentSq(x,y,a,pts[(i+1)%pts.length])<r*r-EPS);
  if(Number.isFinite(zone.width)&&Number.isFinite(zone.height))
    return x-r>=zone.x-EPS&&x+r<=zone.x+zone.width+EPS&&y-r>=zone.y-EPS&&y+r<=zone.y+zone.height+EPS;
  const rx=zone.radiusX??zone.radius,ry=zone.radiusY??zone.radius;
  if(rx===ry)return Math.hypot(x-zone.x,y-zone.y)+r<=rx+EPS;
  // Conservative elliptical fallback; shipped arenas use exact polygons.
  return r<Math.min(rx,ry)&&Math.hypot((x-zone.x)/rx,(y-zone.y)/ry)+r/Math.min(rx,ry)<=1+EPS;
}
function segmentsCross(a,b,c,d){
  const cross=(p,q,r)=>(q.x-p.x)*(r.y-p.y)-(q.y-p.y)*(r.x-p.x);
  const ac=cross(a,b,c),ad=cross(a,b,d),ca=cross(c,d,a),cb=cross(c,d,b);
  if(Math.max(Math.min(a.x,b.x),Math.min(c.x,d.x))>Math.min(Math.max(a.x,b.x),Math.max(c.x,d.x))+EPS||
     Math.max(Math.min(a.y,b.y),Math.min(c.y,d.y))>Math.min(Math.max(a.y,b.y),Math.max(c.y,d.y))+EPS)return false;
  return ((ac<=EPS&&ad>=-EPS)||(ad<=EPS&&ac>=-EPS))&&((ca<=EPS&&cb>=-EPS)||(cb<=EPS&&ca>=-EPS));
}
function segmentDistanceSq(a,b,c,d){
  if(segmentsCross(a,b,c,d))return 0;
  return Math.min(distanceSegmentSq(a.x,a.y,c,d),distanceSegmentSq(b.x,b.y,c,d),
    distanceSegmentSq(c.x,c.y,a,b),distanceSegmentSq(d.x,d.y,a,b));
}
function zoneSweep(zone,x0,y0,x1,y1,r){
  if(!zone)return true;
  if(!insideZone(zone,x0,y0,r)||!insideZone(zone,x1,y1,r))return false;
  const pts=pointsOf(zone);
  if(!Array.isArray(pts))return true; // the supported primitives are convex
  const a={x:x0,y:y0},b={x:x1,y:y1};
  return !pts.some((p,i)=>{
    const q=pts[(i+1)%pts.length];
    return r>0?segmentDistanceSq(a,b,p,q)<r*r-EPS:segmentsCross(a,b,p,q);
  });
}

// Production uses a source-grid mask: every overlapped pixel must be
// permitted. Polygons remain available for small synthetic/tests or old maps.
export function canOccupyExplorePoint(map,x,y,radius=RULE.playerRadius,zone=null){
  if(!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(radius)||radius<0)return false;
  if(x-radius<0||y-radius<0||x+radius>map.width||y+radius>map.height||!insideZone(zone,x,y,radius))return false;
  if(map.collisionMask){
    if(!maskContainsPoint(map.collisionMask,x,y,radius))return false;
  }else{
    const can=(a,b)=>map.walkable.some(s=>contains(s,a,b));
    if(!can(x,y))return false;
    if(radius>0){
      const rr=radius/Math.cos(Math.PI/12);
      for(const [dx,dy] of RING)if(!can(x+dx*rr,y+dy*rr))return false;
    }
  }
  for(const ob of map.obstacles??[])if(hitsObstacle(ob,x,y,radius))return false;
  return true;
}

/** Continuous terrain/arena sweep. With a production mask the pixel capsule
 * is exact; legacy fixture obstacles/polygons keep conservative subdivision. */
export function canTraverseExploreSegment(map,x0,y0,x1,y1,radius=RULE.playerRadius,zone=null){
  if(![x0,y0,x1,y1,radius].every(Number.isFinite)||radius<0)return false;
  if(!zoneSweep(zone,x0,y0,x1,y1,radius))return false;
  if(map.collisionMask){
    if(!maskContainsSegment(map.collisionMask,x0,y0,x1,y1,radius))return false;
    if(!(map.obstacles?.length))return true;
  }
  const d=Math.hypot(x1-x0,y1-y0),steps=Math.max(1,Math.ceil(d/Math.max(2,radius*.2)));
  for(let i=0;i<=steps;i++){
    const t=i/steps;
    if(!canOccupyExplorePoint(map,x0+(x1-x0)*t,y0+(y1-y0)*t,radius,zone))return false;
  }
  return true;
}
function validateMap(map){
  if(!map||typeof map.id!=='string'||!Number.isFinite(map.width)||map.width<=0||!Number.isFinite(map.height)||map.height<=0||!finitePoint(map.entrance))throw new TypeError('Invalid Explore map bounds or entrance');
  validateCollisionRegistration(map);
  if((!map.collisionMask&&(!Array.isArray(map.walkable)||!map.walkable.length||!map.walkable.every(shapeOK)))||!(map.obstacles??[]).every(shapeOK))throw new TypeError('Invalid Explore navigation shapes');
  if(!canOccupyExplorePoint(map,map.entrance.x,map.entrance.y))throw new RangeError('Entrance must be a walkable safe footprint');
  if(!Array.isArray(map.zones)||map.zones.length!==3)throw new RangeError('First exploration map requires three arena zones');
  const ids=new Set(),species=new Set();
  for(const zone of map.zones){
    const beast=EXPLORE_BEASTS[zone.species];
    if(typeof zone.id!=='string'||ids.has(zone.id)||!beast||species.has(zone.species)||!shapeOK(zone)||!Array.isArray(zone.spawns)||zone.spawns.length!==5)
      throw new TypeError('Each arena requires one unique species and exactly five unique-area spawns');
    ids.add(zone.id);species.add(zone.species);
    for(const p of zone.spawns){
      if(!finitePoint(p)||!canOccupyExplorePoint(map,p.x,p.y,beast.radius,zone))throw new RangeError('Invalid spawn footprint in '+zone.id);
      if(distSq(p,map.entrance)<(beast.aggroRange+beast.radius)**2)throw new RangeError('Entrance too close to spawn in '+zone.id);
    }
    for(let i=0;i<zone.spawns.length;i++)for(let j=i+1;j<zone.spawns.length;j++)
      if(distSq(zone.spawns[i],zone.spawns[j])<(2*beast.radius)**2)throw new RangeError('Overlapping spawn footprints in '+zone.id);
  }
}

function cleanStats(stats){
  const maxHp=safeInt(stats?.maxHp??stats?.maxHP,1);
  return {maxHp,hp:safeInt(stats?.hp??stats?.currentHP??maxHp,0,maxHp),attack:safeInt(stats?.attack,1),defense:safeInt(stats?.defense)};
}
function face(actor,dx,dy){
  const d=Math.hypot(dx,dy);
  if(d>1e-5){actor.facingX=dx/d;actor.facingY=dy/d;}
}
function seededRandom(seed){
  let s=(seed>>>0)||0x6d2b79f5;
  return ()=>{s^=s<<13;s^=s>>>17;s^=s<<5;return (s>>>0)/4294967296;};
}
function boundedDamage(attack,defense){return Math.max(1,attack-defense);}

/**
 * Fixed-step model API. advance(deltaSeconds) caps foreground catch-up to
 * 250 ms and ignores longer suspensions entirely (there is no offline combat).
 * For simulation/tests stepTicks(n) runs explicit fixed steps.
 * onReward(amount, receipt) runs once per kill after the state is committed.
 * state is a live read-only-by-contract view, not a copy or a save document.
 */
export function createExploreModel({map,stats,randomSeed=0xa2ef21,runId,onReward=()=>{},onHpChange=()=>{},onEvent=()=>{}}={}){
  validateMap(map);
  const seed=seededRandom(randomSeed);
  const instanceId=runId??'explore-'+(++instanceCounter);
  const zones=new Map(map.zones.map(z=>[z.id,z]));
  const player={...cleanStats(stats),x:map.entrance.x,y:map.entrance.y,radius:RULE.playerRadius,
    facingX:0,facingY:1,moving:false,dead:false,distanceTravelled:0,respawnAtMs:null,attackUntilMs:0,
    nextAttackMs:0,lastAttackAtMs:null,targetId:null,zoneId:null};
  const enemies=map.zones.flatMap(z=>z.spawns.map((s,index)=>{
    const b=EXPLORE_BEASTS[z.species];
    return {id:z.id+'-'+(index+1),zoneId:z.id,species:z.species,name:b.name,index,generation:0,
      x:s.x,y:s.y,spawnX:s.x,spawnY:s.y,radius:b.radius,hp:b.maxHp,maxHp:b.maxHp,attack:b.attack,defense:b.defense,
      alive:true,moving:false,distanceTravelled:0,mode:'idle',facingX:0,facingY:1,nextAttackMs:0,lastAttackAtMs:null,
      attackUntilMs:0,respawnAtMs:null,returnPath:null,chasePath:null,chaseTarget:null,stalledSince:null,nextPathAtMs:0};
  }));
  // Every beast remembers a simplified sequence of its own actual traversed
  // segments. Reversing that terrain-valid trail guarantees a route home
  // even where a coarse nav grid misses a tight gap or concave mask cutout.
  const homeTrails=new WeakMap(enemies.map(e=>[e,[{x:e.spawnX,y:e.spawnY}]]));
  const tickOrigins=new WeakMap();
  const state={mapId:map.id,elapsedMs:0,tick:0,player,enemies,discoveredZoneIds:[],inCombat:false,
    combatUntilMs:0,lastEvent:null,kills:0,spiritStonesEarned:0,zoneId:null};
  let inputX=0,inputY=0,carryMs=0,nextRegenMs=RULE.regenIntervalMs,eventSeq=0,pending=[],busy=false,disposed=false;
  const now=()=>state.elapsedMs;
  const emit=(type,data={})=>{
    const event=Object.freeze({type,sequence:++eventSeq,atMs:now(),...data});
    state.lastEvent=event;pending.push(()=>onEvent(event));return event;
  };
  const postHp=()=>{
    const hp=player.hp;pending.push(()=>onHpChange(hp));
  };
  const flush=()=>{
    // Mutations and cooldowns are committed before any adapter callback.
    // A failed callback cannot double-award if the same frame is retried.
    const batch=pending;pending=[];
    let firstError;
    for(const fn of batch)try{fn();}catch(e){firstError??=e;}
    if(firstError)throw firstError;
  };
  function setCombat(value){
    if(state.inCombat!==value){state.inCombat=value;emit('combat-change',{inCombat:value});}
  }
  function touchCombat(){
    state.combatUntilMs=now()+RULE.combatGraceMs;
    setCombat(true);nextRegenMs=state.combatUntilMs+RULE.regenIntervalMs;
  }
  function beginReturn(e){
    if(!e.alive||e.mode==='returning')return;
    e.mode='returning';e.hp=e.maxHp;
    const trail=homeTrails.get(e);e.returnPath=trail?.slice(0,-1).reverse().map(p=>({...p}))??null;
    e.chasePath=null;e.stalledSince=null;e.nextPathAtMs=0;e.attackUntilMs=0;e.nextAttackMs=now();
  }
  function death(){
    if(player.dead)return;
    player.hp=0;player.dead=true;player.respawnAtMs=now()+RULE.deathMs;player.moving=false;
    player.attackUntilMs=0;player.targetId=null;inputX=inputY=0;
    setCombat(false);state.combatUntilMs=0;
    for(const e of enemies)if(e.alive&&e.mode!=='idle')beginReturn(e);
    emit('death',{respawnAtMs:player.respawnAtMs});
  }
  if(player.hp===0){death();pending=[];state.lastEvent=null;}
  function revive(){
    player.x=map.entrance.x;player.y=map.entrance.y;player.dead=false;player.respawnAtMs=null;
    player.hp=player.maxHp;player.facingX=0;player.facingY=1;player.nextAttackMs=now();player.lastAttackAtMs=null;
    player.targetId=null;player.moving=false;player.distanceTravelled=0;player.zoneId=null;state.zoneId=null;
    inputX=inputY=0;nextRegenMs=now()+RULE.regenIntervalMs;
    postHp();emit('respawn',{hp:player.hp,x:player.x,y:player.y});
  }
  function respawnEnemy(e){
    e.x=e.spawnX;e.y=e.spawnY;e.hp=e.maxHp;e.alive=true;e.generation++;e.distanceTravelled=0;
    homeTrails.set(e,[{x:e.spawnX,y:e.spawnY}]);
    e.mode='idle';e.respawnAtMs=null;e.attackUntilMs=0;e.nextAttackMs=now();
    e.lastAttackAtMs=null;e.returnPath=null;e.chasePath=null;e.stalledSince=null;e.nextPathAtMs=0;e.facingX=0;e.facingY=1;e.moving=false;
    emit('enemy-respawn',{enemyId:e.id,zoneId:e.zoneId,generation:e.generation,x:e.x,y:e.y});
  }
  function damagePlayer(e,amount){
    if(player.dead)return;
    const old=player.hp;player.hp=Math.max(0,player.hp-amount);
    postHp();emit('damage',{sourceId:e.id,targetId:'player',amount:old-player.hp,hp:player.hp,maxHp:player.maxHp});
    if(!player.hp)death();
  }
  function killEnemy(e){
    if(!e.alive)return;
    e.alive=false;e.hp=0;e.moving=false;e.mode='dead';e.attackUntilMs=0;e.nextAttackMs=0;e.returnPath=null;
    e.respawnAtMs=now()+RULE.respawnMs;
    if(player.targetId===e.id)player.targetId=null;
    state.kills=addBounded(state.kills,1);
    const b=EXPLORE_BEASTS[e.species],rolled=b.rewardMin+Math.floor(seed()*(b.rewardMax-b.rewardMin+1));
    const before=state.spiritStonesEarned;
    state.spiritStonesEarned=addBounded(before,rolled);
    const amount=state.spiritStonesEarned-before;
    const receipt=Object.freeze({id:instanceId+'/'+e.id+'/'+e.generation,runId:instanceId,enemyId:e.id,zoneId:e.zoneId,species:e.species,generation:e.generation,amount,atMs:now(),x:e.x,y:e.y});
    emit('kill',{enemyId:e.id,zoneId:e.zoneId,species:e.species,respawnAtMs:e.respawnAtMs,x:e.x,y:e.y,reward:amount,receiptId:receipt.id});
    if(amount){pending.push(()=>onReward(amount,receipt));emit('reward',{receipt,amount,reward:amount,enemyId:e.id,x:e.x,y:e.y});}
  }
  const walkable=(x,y,r,z=null)=>canOccupyExplorePoint(map,x,y,r,z);
  // A complete capsule sweep validates the full physical move. When blocked,
  // follow the local safe tangent in source-pixel-sized moves. Each submove
  // also has a continuous sweep, so even a one-texel block cannot tunnel.
  function move(actor,dx,dy,zone=null,avoid=false){
    const x=actor.x,y=actor.y;
    let origin=tickOrigins.get(actor);
    if(origin?.tick!==state.tick){origin={tick:state.tick,x,y,distance:actor.distanceTravelled};tickOrigins.set(actor,origin);}
    const ok=(a,b)=>{
      if(!canTraverseExploreSegment(map,actor.x,actor.y,a,b,actor.radius,zone))return false;
      // The renderer interpolates between fixed-step positions. Each net
      // chord must itself be safe, even when micro-sliding around a corner.
      if(map.collisionMask&&(actor.x!==origin.x||actor.y!==origin.y)&&
         !canTraverseExploreSegment(map,origin.x,origin.y,a,b,actor.radius,zone))return false;
      const movingPlayer=actor===player;
      // Permit escape from a pre-existing overlap (e.g. spawn under player);
      // never allow movement deeper into the actor's collision footprint.
      function blocks(other){
        if(other===actor||other.alive===false||other.dead)return false;
        const r=(actor.radius+other.radius)*.86;
        const d=distSq({x:a,y:b},other);
        return d<r*r&&d<distSq(actor,other)-EPS;
      }
      if(movingPlayer&&enemies.some(blocks))return false;
      if(avoid&&(blocks(player)||enemies.some(blocks)))return false;
      return true;
    };
    let travelled=0;
    function accept(u,v){
      actor.x+=u;actor.y+=v;travelled+=Math.hypot(u,v);
      if(actor!==player&&actor.mode!=='returning'&&map.collisionMask){
        const trail=homeTrails.get(actor),point={x:actor.x,y:actor.y};
        // Collapse the final two segments only when the full shortcut capsule
        // is clear. Occasionally check an earlier node to erase kiting loops.
        if(trail?.length){
          let first=trail.length-1;
          for(let j=Math.max(0,trail.length-2);j>=0;j--){
            if(j!==trail.length-2&&j!==0&&trail.length<32)continue;
            const anchor=trail[j];
            if(rayClear(anchor.x,anchor.y,point.x,point.y,actor.radius,zone))first=j;
            if(first===0)break;
          }
          trail.length=first+1;
          if(distSq(trail.at(-1),point)>1e-12)trail.push(point);
        }
      }
    }
    if(ok(x+dx,y+dy))accept(dx,dy);
    else if(!map.collisionMask){
      // Preserve the simple fixture behavior; production always uses mask.
      if(dx&&ok(actor.x+dx,actor.y))accept(dx,0);
      if(dy&&ok(actor.x,actor.y+dy))accept(0,dy);
      travelled=Math.hypot(actor.x-x,actor.y-y);
    }else{
      const length=Math.hypot(dx,dy),steps=Math.max(1,Math.ceil(length/map.collisionMask.scale));
      const sx=dx/steps,sy=dy/steps,step=Math.hypot(sx,sy);
      if(step>EPS){
        const ux=sx/step,uy=sy/step;
        // Tangent candidates sorted by forward projection; never add random
        // sideways drift, rotate controls, or accelerate at wall contact.
        const options=[[sx,0,null],[0,sy,null],[sx*.5,sy*.5,null],[sx*.25,sy*.25,null]];
        for(const angle of [Math.PI/8,Math.PI/4,Math.PI*3/8,Math.PI*7/16]){
          const scale=step*Math.cos(angle);
          for(const sign of [1,-1]){
            const cos=Math.cos(angle),sin=Math.sin(angle)*sign;
            options.push([(ux*cos-uy*sin)*scale,(ux*sin+uy*cos)*scale,angle*sign]);
          }
        }
        options.sort((a,b)=>(b[0]*ux+b[1]*uy)-(a[0]*ux+a[1]*uy));
        for(let i=0;i<steps;i++){
          if(ok(actor.x+sx,actor.y+sy)){accept(sx,sy);continue;}
          let accepted=false;
          for(const [u,v,angle] of options){
            if(Math.hypot(u,v)<step*.03)continue;
            if(!ok(actor.x+u,actor.y+v))continue;
            // For a cardinal head-on approach, equal left/right validity is
            // not a preferred wall tangent. Stay on input axis rather than
            // drifting along a perfectly flat wall with no sideways input.
            if(angle!==null&&(Math.abs(ux)<EPS||Math.abs(uy)<EPS)){
              const other=options.find(o=>o[2]===-angle);
              if(other&&ok(actor.x+other[0],actor.y+other[1]))continue;
            }
            accept(u,v);accepted=true;break;
          }
          if(!accepted)break;
        }
      }
    }
    // The render positions are the collision-safe fixed-step chord, so gait
    // advances by that same displacement rather than a hidden detour arc.
    // Multiple fallback attempts within one tick replace its contribution.
    if(map.collisionMask)actor.distanceTravelled=origin.distance+Math.hypot(actor.x-origin.x,actor.y-origin.y);
    else actor.distanceTravelled+=travelled;
    return Math.hypot(actor.x-x,actor.y-y);
  }
  function walkToward(e,tx,ty,zone,maxMove,stop=0,avoid=false){
    const dx=tx-e.x,dy=ty-e.y,d=Math.hypot(dx,dy);
    if(d<=stop+EPS){e.moving=false;return true;}
    const length=Math.min(maxMove,d-stop),ux=dx/d,uy=dy/d;
    const oldX=e.x,oldY=e.y;let progress=move(e,length*ux,length*uy,zone,avoid);
    if(progress<length*.05&&avoid){
      const angle=(e.index%2?1:-1)*Math.PI/3;
      let remaining=length-progress;
      for(const a of [angle,-angle,angle*1.3,-angle*1.3]){
        if(remaining<=EPS)break;
        const moved=move(e,remaining*(ux*Math.cos(a)-uy*Math.sin(a)),remaining*(ux*Math.sin(a)+uy*Math.cos(a)),zone,avoid);
        progress+=moved;remaining-=moved;
        if(progress>length*.05)break;
      }
    }
    e.moving=Math.hypot(e.x-oldX,e.y-oldY)>EPS;
    if(e.moving)face(e,e.x-oldX,e.y-oldY);else face(e,dx,dy);
    return progress>length*.05;
  }
  // Bounded deterministic nav search used only if blocked on a return path.
  // Grid vertices and diagonal edges respect a monster's full footprint. A
  // direct ray is preferred, so the ordinary open arenas never need A*.
  function rayClear(x0,y0,x1,y1,r,z){
    return canTraverseExploreSegment(map,x0,y0,x1,y1,r,z);
  }
  // Coarse routes are sufficient in open ground. If irregular raster edges
  // block a coarse route, a finer deterministic search follows the same mask.
  // Parent pointers avoid copying whole routes at every discovered vertex.
  function findRoute(e,z,goal,predicate=null){
    const origin={x:e.x,y:e.y};
    for(const cell of [24,12,6]){
      const start=[Math.round(origin.x/cell),Math.round(origin.y/cell)],nodes=[],seen=new Set();
      const push=(a,b,parent)=>{
        const key=a+','+b;if(seen.has(key))return;
        const x=a*cell,y=b*cell,prev=parent===-1?origin:nodes[parent];
        if(!rayClear(prev.x,prev.y,x,y,e.radius,z))return;
        seen.add(key);nodes.push({a,b,x,y,parent});
      };
      for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)push(start[0]+a,start[1]+b,-1);
      const limit=cell===24?1600:cell===12?5000:11000;
      for(let i=0;i<nodes.length&&i<limit;i++){
        const n=nodes[i];
        const found=predicate?predicate(n):rayClear(n.x,n.y,goal.x,goal.y,e.radius,z);
        if(found){
          const path=[];let v=i;
          while(v>=0){const next=nodes[v];path.push({x:next.x,y:next.y});v=next.parent;}
          path.reverse();if(!predicate)path.push(goal);return path;
        }
        for(const [a,b] of [[1,0],[0,1],[-1,0],[0,-1],[1,1],[-1,1],[-1,-1],[1,-1]])push(n.a+a,n.b+b,i);
      }
    }
    return null;
  }
  function followRoute(e,field,z,step,avoid=false){
    const path=e[field];
    if(!path?.length)return false;
    while(path.length&&distSq(e,path[0])<1e-10)path.shift();
    if(!path.length){e[field]=null;return false;}
    const dest=path[0],before=distSq(e,dest);
    walkToward(e,dest.x,dest.y,z,step,0,avoid);
    if(distSq(e,dest)<before-EPS)return true;
    e[field]=null;return false;
  }
  function enemyReturns(e,z,b){
    const home={x:e.spawnX,y:e.spawnY};
    if(distSq(e,home)<=.25&&rayClear(e.x,e.y,home.x,home.y,e.radius,z)){
      e.x=home.x;e.y=home.y;e.mode='idle';e.hp=e.maxHp;e.moving=false;e.returnPath=null;homeTrails.set(e,[home]);return;
    }
    const step=(b.speed+45)*RULE.tickMs/1000;
    if(rayClear(e.x,e.y,home.x,home.y,e.radius,z))e.returnPath=null;
    if(followRoute(e,'returnPath',z,step))return;
    const before=distSq(e,home);
    walkToward(e,e.spawnX,e.spawnY,z,step);
    if(distSq(e,home)>=before-EPS&&now()>=(e.nextPathAtMs??0)){
      e.nextPathAtMs=now()+750;e.returnPath=findRoute(e,z,home);
    }
  }
  function enemyChase(e,z,b,visible){
    const step=b.speed*RULE.tickMs/1000,dist=distSq(e,player);
    if(e.chaseTarget&&distSq(e.chaseTarget,player)>28*28)e.chasePath=null;
    // Never keep a stale route if a direct capsule is available.
    if(visible&&rayClear(e.x,e.y,player.x,player.y,e.radius,z))e.chasePath=null;
    if(followRoute(e,'chasePath',z,step,true)){e.stalledSince=null;return;}
    walkToward(e,player.x,player.y,z,step,visible?b.attackRange*.94:0,true);
    if(distSq(e,player)<dist-EPS){e.stalledSince=null;return;}
    if(!map.collisionMask)return;
    if(now()>=(e.nextPathAtMs??0)){
      e.nextPathAtMs=now()+750;e.chaseTarget={x:player.x,y:player.y};
      const target=e.chaseTarget;
      e.chasePath=findRoute(e,z,target,cell=>
        distSq(cell,target)<=b.attackRange*b.attackRange&&rayClear(cell.x,cell.y,target.x,target.y,0,null));
      if(e.chasePath?.length){e.stalledSince=null;return;}
    }
    // A blocked line of sight plus impossible path must not lock the player
    // in combat forever. The monster retreats, retaining its original zone.
    if(!visible){e.stalledSince??=now();if(now()-e.stalledSince>=1500)beginReturn(e);}
  }
  function discover(){
    const zone=map.zones.find(z=>contains(z,player.x,player.y));
    player.zoneId=zone?.id??null;state.zoneId=player.zoneId;
    if(zone&&!state.discoveredZoneIds.includes(zone.id)){state.discoveredZoneIds.push(zone.id);emit('discover',{zoneId:zone.id,name:zone.name});}
  }
  function playerSwing(){
    if(now()<player.nextAttackMs)return;
    const r2=RULE.playerAttackRange**2;
    let nearest=null,nearestD=Infinity;
    for(const e of enemies){
      // Auto-attack is range/line-of-sight based, even across an arena
      // boundary. Returning beasts cannot be hit until they're home; they
      // never chase outside their own zone.
      if(!e.alive||e.mode==='returning')continue;
      const d=distSq(e,player);
      if(d<=r2&&d<nearestD&&rayClear(player.x,player.y,e.x,e.y,0,null)){nearestD=d;nearest=e;}
    }
    if(!nearest){player.targetId=null;return;}
    const e=nearest;player.targetId=e.id;
    player.nextAttackMs=now()+RULE.swordIntervalMs;player.attackUntilMs=now()+RULE.swordVisualMs;player.lastAttackAtMs=now();
    face(player,e.x-player.x,e.y-player.y);touchCombat();e.mode='chasing';
    const amount=Math.min(e.hp,boundedDamage(player.attack,e.defense));
    e.hp-=amount;
    emit('player-attack',{targetId:e.id,x:e.x,y:e.y,fromX:player.x,fromY:player.y,amount,attackUntilMs:player.attackUntilMs});
    emit('damage',{sourceId:'player',targetId:e.id,amount,hp:e.hp,maxHp:e.maxHp,x:e.x,y:e.y});
    if(!e.hp)killEnemy(e);
  }
  function enemyTick(e){
    if(!e.alive)return;
    const z=zones.get(e.zoneId),b=EXPLORE_BEASTS[e.species];
    if(e.mode==='returning'){enemyReturns(e,z,b);return;}
    if(player.dead||!contains(z,player.x,player.y)){
      if(e.mode!=='idle'||distSq(e,{x:e.spawnX,y:e.spawnY})>.25){beginReturn(e);enemyReturns(e,z,b);}
      else e.moving=false;
      return;
    }
    const d=distSq(e,player);
    if(e.mode==='idle'&&d<=b.aggroRange*b.aggroRange&&(!map.collisionMask||rayClear(e.x,e.y,player.x,player.y,0,null))){e.mode='chasing';e.nextAttackMs=now();}
    if(e.mode==='idle'){e.moving=false;return;}
    // Central zone leash applies even after initial aggro. Chasing remains
    // active anywhere within its home arena, including after line-of-sight loss.
    touchCombat();
    const visible=rayClear(e.x,e.y,player.x,player.y,0,null);
    if(d>b.attackRange*b.attackRange||!visible){e.mode='chasing';enemyChase(e,z,b,visible);return;}
    face(e,player.x-e.x,player.y-e.y);e.moving=false;e.mode='attacking';e.chasePath=null;e.stalledSince=null;
    if(now()>=e.nextAttackMs){
      e.nextAttackMs=now()+b.attackIntervalMs;e.lastAttackAtMs=now();e.attackUntilMs=now()+RULE.enemyVisualMs;
      const damage=boundedDamage(e.attack,player.defense);
      emit('enemy-attack',{enemyId:e.id,targetId:'player',fromX:e.x,fromY:e.y,x:player.x,y:player.y,amount:Math.min(player.hp,damage),attackUntilMs:e.attackUntilMs});
      damagePlayer(e,damage);
    }
  }
  function step(){
    // Renderer needs the immediate prior fixed-step endpoint even when a
    // browser frame spans multiple simulation ticks. These are the actual
    // collision-safe endpoints, never a predicted movement or respawn snap.
    for(const actor of [player,...enemies]){
      actor.previousStep={x:actor.x,y:actor.y,distance:actor.distanceTravelled,ms:state.elapsedMs,
        generation:actor.generation,dead:actor.dead,alive:actor.alive};
    }
    state.tick++;state.elapsedMs=state.tick*RULE.tickMs;
    for(const e of enemies)if(!e.alive&&now()>=e.respawnAtMs)respawnEnemy(e);
    if(player.dead){
      if(now()>=player.respawnAtMs)revive();
      for(const e of enemies)if(e.alive&&e.mode==='returning')enemyTick(e);
      return;
    }
    const oldX=player.x,oldY=player.y;
    const moved=(inputX||inputY)?move(player,inputX*RULE.moveSpeed*RULE.tickMs/1000,inputY*RULE.moveSpeed*RULE.tickMs/1000):0;
    player.moving=moved>EPS;
    if(player.moving&&now()>=player.attackUntilMs)face(player,player.x-oldX,player.y-oldY);
    discover();
    playerSwing();
    for(const e of enemies)enemyTick(e);
    if(player.dead)return;
    if(now()>=state.combatUntilMs){
      setCombat(false);
      if(now()>=nextRegenMs){
        nextRegenMs=now()+RULE.regenIntervalMs;
        const old=player.hp;player.hp=Math.min(player.maxHp,player.hp+Math.max(1,Math.floor(player.maxHp*RULE.regenFraction)));
        if(old!==player.hp){postHp();emit('heal',{amount:player.hp-old,hp:player.hp,maxHp:player.maxHp});}
      }
    }else setCombat(true);
  }
  function stepTicks(count=1){
    if(disposed||busy)return 0;
    if(!Number.isInteger(count)||count<0||count>100000)throw new RangeError('Invalid number of exploration ticks');
    let ran=0;busy=true;
    try{while(ran<count){step();ran++;flush();}}
    finally{busy=false;}
    return ran;
  }
  function advance(dtSeconds){
    if(disposed||busy||!Number.isFinite(dtSeconds)||dtSeconds<=0)return 0;
    if(dtSeconds>RULE.maxFrameSeconds){
      // No queued inputs, retrodicted farming or burst of rewards after tab
      // suspension / device resume. Render loop resumes at the next RAF.
      carryMs=0;clearInput();return 0;
    }
    carryMs+=dtSeconds*1000;
    const count=Math.floor((carryMs+1e-6)/RULE.tickMs);
    carryMs=Math.max(0,carryMs-count*RULE.tickMs);
    return stepTicks(count);
  }
  function setMove(x,y){
    if(disposed||player.dead){inputX=inputY=0;return;}
    const a=Number.isFinite(x)?x:0,b=Number.isFinite(y)?y:0;
    const scale=Math.max(1,Math.hypot(a,b));inputX=a/scale;inputY=b/scale;
  }
  function clearInput(){inputX=inputY=0;player.moving=false;}
  function setStats(next){
    if(disposed)return;
    // Can be called from live-session updates. No HP feedback loop: the
    // session itself is authoritative for its supplied HP value.
    const values=cleanStats({...player,...next,maxHp:next?.maxHp??next?.maxHP??player.maxHp,hp:next?.hp??next?.currentHP??player.hp});
    player.maxHp=values.maxHp;player.attack=values.attack;player.defense=values.defense;
    if(!player.dead){
      player.hp=values.hp;
      if(player.hp===0){death();if(!busy)flush();}
    }
  }
  function dispose(){disposed=true;carryMs=0;clearInput();pending=[];}
  return Object.freeze({state,rules:RULE,setMove,advance,stepTicks,clearInput,
    resetClock(){carryMs=0;clearInput();},setStats,canLeave:()=>!disposed&&!player.dead&&!state.inCombat,dispose});
}

