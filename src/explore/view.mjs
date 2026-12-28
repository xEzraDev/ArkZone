import {MAP_1} from './map.mjs';
import {createExploreModel,EXPLORE_RULES} from './model.mjs';
import {EXPLORE_SPRITES} from './sprites.mjs';
import {prepareExploreAssets,createExploreRenderer,cameraFor,cameraZoomBounds} from './render.mjs';
import {formatAmount,fullAmount} from '../number-format.mjs';

const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
const setText=(node,text)=>{text=String(text);if(node.textContent!==text)node.textContent=text;};
const coords=p=>Array.isArray(p)?{x:p[0],y:p[1]}:p;
const map=MAP_1;

export function mountExplore({engine,base,canOpen,setView}){
  const $=id=>document.getElementById(id), root=$('ark-app'),selection=$('explore-select'),scene=$('explore-scene'),
    start=$('explore-start'),backSelect=$('explore-select-back'),entry=$('explore-entry'),back=$('explore-back'),
    canvas=$('explore-canvas'),overlay=$('explore-overlay'),minimap=$('explore-map'),joystick=$('explore-joystick'),
    thumb=$('explore-joystick-thumb'),status=$('explore-status'),exitHint=$('explore-exit-hint'),
    hp=$('explore-hp'),zoomin=$('explore-zoom-in'),zoomout=$('explore-zoom-out'),loadStatus=$('explore-load-state');
  let assets=null,loadingPromise=null,renderer=null,model=null,mode='city',raf=0,last=0,lastHud=-Infinity,camera=null,
    zoom=1,disposed=false,loadVersion=0,viewportSyncRaf=0,viewportSyncTimer=0,joy=null,joyTouch=null,joyMove={x:0,y:0},pinch=null,touchPinch=null,effects=[],unlistenModel=null,lastSizeKey='',cameraInsets={top:0,bottom:0};
  const listeners=[],keys=new Set(),touchPoints=new Map(),visited=new Set(),locationCard=scene.querySelector('.explore-location'),zoomBar=scene.querySelector('.explore-zoom');
  const controls=['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'];
  const coarse=matchMedia('(pointer:coarse)'),anyTouch=matchMedia('(any-pointer:coarse)');
  const touchView=()=>coarse.matches||anyTouch.matches;
  const on=(node,event,fn,opts)=>{node.addEventListener(event,fn,opts);listeners.push(()=>node.removeEventListener(event,fn,opts));};

  function syncViewportHeight(){
    if(mode==='city'||!touchView()){
      root.style.removeProperty('--explore-viewport-height');return;
    }
    // iOS browser bars may resize the visual viewport independently of the
    // layout viewport. Fill the actual available surface, not a stale 100vh.
    // Avoid trying to resize the game when system accessibility zoom is active.
    const viewport=window.visualViewport,layoutHeight=window.innerHeight;
    const visualHeight=viewport?.height??layoutHeight;
    const height=Math.min(visualHeight,layoutHeight);
    if(viewport&&Math.abs((viewport.scale??1)-1)>.025){root.style.removeProperty('--explore-viewport-height');return;}
    if(Number.isFinite(height)&&height>0){
      const value=Math.round(height)+'px';
      if(root.style.getPropertyValue('--explore-viewport-height')!==value)root.style.setProperty('--explore-viewport-height',value);
    }
  }
  function clearViewportSync(){cancelAnimationFrame(viewportSyncRaf);clearTimeout(viewportSyncTimer);viewportSyncRaf=viewportSyncTimer=0;}
  function setMode(next){
    clearViewportSync();mode=next;selection.hidden=next!=='select';scene.hidden=next!=='play';
    syncViewportHeight();
    setView(next==='select'?'explore-select':next==='play'?'explore':null);
  }
  function open(){if(disposed||mode!=='city'||!canOpen())return;selection.style.setProperty('--explore-map-art','url("'+new URL(map.art.background,base).href+'")');setMode('select');start.focus({preventScroll:true});}
  function clearMove(){
    // Release actual captures as well as logical input on rotate, hidden,
    // death, blur or exit. A late pointer event must never steer the player.
    const oldJoy=joy,oldPinch=[...touchPoints.keys()];
    keys.clear();joyMove={x:0,y:0};joy=null;joyTouch=null;touchPoints.clear();pinch=null;touchPinch=null;
    if(oldJoy!==null)try{if(joystick.hasPointerCapture(oldJoy))joystick.releasePointerCapture(oldJoy);}catch{}
    for(const id of oldPinch)try{if(canvas.hasPointerCapture(id))canvas.releasePointerCapture(id);}catch{}
    thumb.style.transform='translate(-50%,-50%)';model?.clearInput();
  }
  function stop(){
    cancelAnimationFrame(raf);raf=0;last=0;lastHud=-Infinity;clearMove();
    unlistenModel?.();unlistenModel=null;model?.dispose();renderer?.dispose();renderer=null;
    model=null;camera=null;effects=[];visited.clear();lastSizeKey='';
    cameraInsets={top:0,bottom:0};scene.removeAttribute('data-combat');scene.removeAttribute('data-renderer');$('explore-death').hidden=true;
  }
  function city(){
    if(mode!=='select')return;
    ++loadVersion;start.disabled=false;setText(loadStatus,'');setText(start,'Start Exploration');setMode('city');entry.focus({preventScroll:true});
  }
  function leave(){
    if(mode!=='play'||!model)return;
    if(!model.canLeave()){setText(exitHint,'Move away from the beasts and leave combat first.');return;}
    stop();setMode('select');start.focus({preventScroll:true});
  }
  function getAssets(){
    if(assets)return Promise.resolve(assets);
    if(!loadingPromise)loadingPromise=prepareExploreAssets(map,EXPLORE_SPRITES,base)
      .then(value=>{assets=value;return value;}).finally(()=>{loadingPromise=null;});
    return loadingPromise;
  }
  function measuredCameraInsets(bounds,safeBottom){
    const titleBottom=locationCard.getBoundingClientRect().bottom;
    const controlGap=bounds.bottom-zoomBar.getBoundingClientRect().bottom;
    // The actual resolved control position also covers Safari env() safe-area
    // values, even if a safe-inset-only change does not resize the canvas.
    return {top:Math.max(0,Math.ceil(titleBottom-bounds.top+6)),
      bottom:Math.max(0,Math.ceil(Math.max(safeBottom+6,controlGap)))};
  }
  const readSafeBottom=()=>Math.max(0,parseFloat(getComputedStyle(scene).getPropertyValue('--safe-b'))||0);
  function size(){
    if(mode!=='play'||!renderer)return;const bounds=scene.getBoundingClientRect();
    const width=Math.round(bounds.width),height=Math.round(bounds.height);
    if(width<1||height<1)return;
    const safeBottom=readSafeBottom();
    const key=width+'x'+height+'|'+safeBottom;
    const nextInsets=measuredCameraInsets(bounds,safeBottom);
    const geometryChanged=lastSizeKey!==key,insetsChanged=nextInsets.top!==cameraInsets.top||nextInsets.bottom!==cameraInsets.bottom;
    // Ignore subpixel resize noise. Actual orientation/viewport pixel changes
    // invalidate pointer geometry. A zone title height change doesn't.
    if(!geometryChanged&&!insetsChanged)return;
    if(lastSizeKey&&geometryChanged){clearMove();model.resetClock();}
    lastSizeKey=key;cameraInsets=nextInsets;renderer.setCameraInsets(cameraInsets);
    if(geometryChanged)renderer.resize(width,height);
    updateZoom(zoom);
    // Canvas backing-store resize clears pixels. Paint the *same* current
    // simulation immediately, without another simulation tick, rather than
    // leave an empty frame while Safari's browser bars resize the viewport.
    camera=cameraFor({map,width,height,zoom,player:model.state.player,insets:cameraInsets});
    if(!document.hidden)camera=renderer.render(model.state,zoom,effects,performance.now())??camera;
    drawMinimap();
  }
  function zoomLimits(){
    const width=scene.clientWidth||1,height=scene.clientHeight||1;
    return cameraZoomBounds({map,width,height,insets:cameraInsets});
  }
  function updateZoom(value){
    // Recheck resolved UI geometry on a deliberate zoom input. Safe area
    // padding may move controls without a scene/ResizeObserver size change.
    if(mode==='play'&&renderer){
      const next=measuredCameraInsets(scene.getBoundingClientRect(),readSafeBottom());
      if(next.top!==cameraInsets.top||next.bottom!==cameraInsets.bottom){cameraInsets=next;renderer.setCameraInsets(cameraInsets);}
    }
    const {min,max}=zoomLimits();zoom=clamp(value,min,max);setText($('explore-zoom-level'),Math.round(zoom*100)+'%');
    zoomin.disabled=zoom>=max-.001;zoomout.disabled=zoom<=min+.001;
  }
  function eventEffect(event){
    if(!model||!event)return;
    const state=model.state,p=state.player,type=event.type??event.kind;
    const id=event.enemyId??event.targetId??event.entityId??event.sourceId;
    const enemy=state.enemies.find(e=>e.id===id);
    const at=event.atMs??state.elapsedMs;
    if(type==='player-attack'||type==='enemy-attack'){
      const source=type==='player-attack'?p:enemy;
      if(source&&effects.length<24)effects.push({kind:type==='player-attack'?'slash':'claw',x:source.x,y:source.y-26,angle:Math.atan2((event.y??source.y)-source.y,(event.x??source.x)-source.x),at});
    }
    if(type==='damage'){
      const target=event.targetId==='player'||event.target==='player'?p:state.enemies.find(e=>e.id===event.targetId)??p;
      const damage=event.amount??event.damage??event.value;
      if(Number.isFinite(damage)&&effects.length<24)effects.push({kind:'damage',x:target.x,y:target.y-15,text:'−'+formatAmount(damage),at});
    }
    if(type==='reward'&&effects.length<24){
      const amount=event.amount??event.spiritStones??event.reward;
      if(Number.isFinite(amount))effects.push({kind:'reward',x:p.x,y:p.y-65,text:'+'+formatAmount(amount)+' stones',at});
    }
    if(type==='death'||type==='respawn')clearMove();
  }
  async function begin(){
    if(disposed||mode!=='select'||start.disabled)return;
    const generation=++loadVersion;start.disabled=true;setText(start,'Opening forest…');setText(loadStatus,'Preparing terrain and spirit beasts.');
    try{
      const art=await getAssets();
      if(disposed||generation!==loadVersion||mode!=='select')return;
      const view=engine.getView();
      model=createExploreModel({map,randomSeed:crypto.getRandomValues(new Uint32Array(1))[0],stats:{hp:view.currentHP,maxHp:view.maxHP,attack:view.attack,defense:view.defense},
        onHpChange:value=>engine.setExploreHealth(typeof value==='number'?value:value?.hp),
        onReward:(amount)=>engine.awardExploreStones(amount),
        onEvent:eventEffect});
      const state=model.state;
      // An interrupted expedition cannot create a zero-HP soft lock.
      if(state.player.hp!==view.currentHP)engine.setExploreHealth(state.player.hp);
      effects=[];visited.clear();setText(loadStatus,'');setMode('play');
      zoom=touchView() ? .82 : .98;
      renderer=createExploreRenderer(canvas,overlay,map,art);scene.dataset.renderer=renderer.kind;
      unlistenModel=engine.subscribe(v=>{
        // Only actual character changes are applied to the model; its own HP
        // mutation is already authoritative and does not recursively re-emit.
        if(model&&(v.maxHP!==model.state.player.maxHp||v.attack!==model.state.player.attack||v.defense!==model.state.player.defense))
          model.setStats({hp:v.currentHP,maxHp:v.maxHP,attack:v.attack,defense:v.defense});
      });
      size();updateHud();scene.focus({preventScroll:true});last=0;lastHud=-Infinity;
      raf=requestAnimationFrame(frame);
    }catch(error){
      if(disposed||generation!==loadVersion)return;
      console.warn('Explore could not start',error);
      stop();setMode('select');setText(loadStatus,'The forest could not open. Check your connection and retry.');
    }finally{
      if(!disposed&&generation===loadVersion){start.disabled=false;setText(start,'Start Exploration');}
    }
  }
  function applyMove(){
    if(!model)return;
    const x=Number(keys.has('KeyD')||keys.has('ArrowRight'))-Number(keys.has('KeyA')||keys.has('ArrowLeft'))+joyMove.x;
    const y=Number(keys.has('KeyS')||keys.has('ArrowDown'))-Number(keys.has('KeyW')||keys.has('ArrowUp'))+joyMove.y;
    const distance=Math.max(1,Math.hypot(x,y));model.setMove(x/distance,y/distance);
  }
  function updateHud(){
    if(!model)return;
    const state=model.state,p=state.player,combat=!!state.inCombat,canLeave=model.canLeave();
    if(hp.max!==p.maxHp)hp.max=p.maxHp;if(hp.value!==p.hp)hp.value=p.hp;
    const full=fullAmount(p.hp)+' / '+fullAmount(p.maxHp);hp.setAttribute('aria-valuetext',full+' HP');setText($('explore-hp-text'),formatAmount(p.hp)+' / '+formatAmount(p.maxHp));
    setText($('explore-attack'),formatAmount(p.attack));setText($('explore-defense'),formatAmount(p.defense));
    const kills=$('explore-kills'),stones=$('explore-stones');setText(kills,formatAmount(state.kills));kills.title=fullAmount(state.kills)+' hunts';setText(stones,formatAmount(state.spiritStonesEarned));stones.title=fullAmount(state.spiritStonesEarned)+' Spirit Stones earned';
    const text=p.dead?'Defeated':combat?'In combat':p.hp<p.maxHp?'Recovering health':'Auto-attack ready';
    setText(status,text);back.disabled=!canLeave;
    setText(exitHint,p.dead?'Respawning at entrance.':!canLeave?'Retreat to return.':'Safe to return.');
    scene.dataset.combat=String(combat);scene.dataset.renderer=renderer?.kind??'loading';
    scene.dataset.playerX=p.x.toFixed(3);scene.dataset.playerY=p.y.toFixed(3);
    scene.dataset.zoneCount=String(state.discoveredZoneIds.length);scene.dataset.dead=String(p.dead);
    scene.dataset.kills=String(state.kills);scene.dataset.hp=String(p.hp);
    const activeZone=map.zones.find(z=>z.id===state.zoneId);
    setText($('explore-location'),activeZone?.name??'Bamboo Trail');
    const discovered=state.discoveredZoneIds.length+' / '+map.zones.length;
    const discoveryLabel=$('explore-discovery');setText(discoveryLabel,discovered+' zones');discoveryLabel.setAttribute('aria-label',discovered+' hunting grounds discovered');
    const death=$('explore-death');death.hidden=!p.dead;
    if(p.dead)setText($('explore-death-timer'),'Returning to the entrance in '+Math.max(0,Math.ceil((p.respawnAtMs-state.elapsedMs)/1000))+'s');
    drawMinimap();
  }
  function drawMinimap(){
    if(!model||!assets)return;
    const ctx=minimap.getContext('2d');if(!ctx)return;
    const w=minimap.width,h=minimap.height,sx=w/map.width,sy=h/map.height;
    const p=model.state.player,px=p.x*sx,py=p.y*sy;
    // Discovered zones and the actual traveled corridor reveal the original
    // map's art. Never show enemy positions in unvisited, unexplored terrain.
    const gw=22,gh=15,ix=clamp(Math.floor(p.x/map.width*gw),0,gw-1),iy=clamp(Math.floor(p.y/map.height*gh),0,gh-1);
    for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++)if(ix+dx>=0&&ix+dx<gw&&iy+dy>=0&&iy+dy<gh)visited.add((iy+dy)*gw+ix+dx);
    ctx.fillStyle='#24382e';ctx.fillRect(0,0,w,h);ctx.save();ctx.beginPath();
    for(const index of visited)ctx.rect(index%gw*w/gw,Math.floor(index/gw)*h/gh,w/gw+.5,h/gh+.5);
    for(const z of map.zones)if(model.state.discoveredZoneIds.includes(z.id)){
      const points=z.polygon?.map(coords);
      if(points?.length){ctx.moveTo(points[0].x*sx,points[0].y*sy);for(const q of points.slice(1))ctx.lineTo(q.x*sx,q.y*sy);ctx.closePath();}
      else{ctx.moveTo((z.x+z.radius)*sx,z.y*sy);ctx.ellipse(z.x*sx,z.y*sy,z.radius*sx,z.radius*sy,0,0,Math.PI*2);}
    }
    ctx.clip();ctx.drawImage(assets.background,0,0,w,h);ctx.restore();
    for(const z of map.zones)if(model.state.discoveredZoneIds.includes(z.id)){
      const zx=z.x*sx,zy=z.y*sy;ctx.strokeStyle='#f2d097';ctx.lineWidth=1.5;ctx.beginPath();ctx.arc(zx,zy,5,0,Math.PI*2);ctx.stroke();ctx.fillStyle='#fff1c6';ctx.fillRect(zx-1,zy-1,2,2);
    }
    if(camera){ctx.strokeStyle='#e6e1b7a0';ctx.lineWidth=1;ctx.strokeRect(camera.x*sx,camera.y*sy,camera.visibleW*sx,camera.visibleH*sy);}
    ctx.fillStyle='#f6edcd';ctx.strokeStyle='#132f20';ctx.lineWidth=1.5;ctx.beginPath();ctx.arc(px,py,3.4,0,Math.PI*2);ctx.fill();ctx.stroke();
  }
  function frame(now){
    if(disposed||mode!=='play'||!model||!renderer)return;
    if(document.hidden){last=0;raf=0;return;}
    if(last){
      applyMove();
      // No suspended-tab catch-up or multi-second burst of invisible combat.
      model.advance(Math.max(0,(now-last)/1000));
    }
    last=now;const state=model.state;effects=effects.filter(e=>state.elapsedMs-e.at<950);
    camera=renderer.render(state,zoom,effects,now)??camera;
    if(now-lastHud>=95||lastHud===-Infinity){lastHud=now;updateHud();}
    raf=requestAnimationFrame(frame);
  }
  function keyboard(e,pressed){
    if(disposed||mode!=='play'||!model)return;
    if(e.key==='Escape'&&pressed){e.preventDefault();leave();return;}
    const code=controls.includes(e.code)?e.code:({'w':'KeyW','a':'KeyA','s':'KeyS','d':'KeyD'}[e.key.toLowerCase()]??e.key);
    if(!controls.includes(code))return;e.preventDefault();
    if(pressed)keys.add(code);else keys.delete(code);
    applyMove();
  }
  function positionThumb(clientX,clientY){
    if(!model)return;
    const bounds=joystick.getBoundingClientRect(),dx=clientX-(bounds.left+bounds.width/2),dy=clientY-(bounds.top+bounds.height/2),max=bounds.width*.31;
    const dist=Math.hypot(dx,dy),fraction=Math.min(1,dist/max),nx=dist?dx/dist:0,ny=dist?dy/dist:0;
    const mag=fraction<.12?0:(fraction-.12)/.88;
    joyMove={x:nx*mag,y:ny*mag};thumb.style.transform='translate(calc(-50% + '+(nx*fraction*max)+'px),calc(-50% + '+(ny*fraction*max)+'px))';applyMove();
  }
  function joyPosition(e){if(joy===e.pointerId)positionThumb(e.clientX,e.clientY);}
  function resetThumb(){joyMove={x:0,y:0};thumb.style.transform='translate(-50%,-50%)';applyMove();}
  function endJoy(e){if(joy!==e.pointerId)return;joy=null;if(joyTouch===null)resetThumb();}
  // Actual Safari touch events provide a fallback when the browser cancels
  // a captured pointer during a multitouch gesture. Duplicate pointer/touch
  // samples describe the same continuous joystick position, never two moves.
  function touchJoyStart(e){
    if(mode!=='play'||joyTouch!==null)return;
    const t=e.changedTouches[0];if(!t)return;joyTouch=t.identifier;
    if(e.cancelable)e.preventDefault();positionThumb(t.clientX,t.clientY);
  }
  function touchJoyMove(e){
    if(joyTouch===null)return;const t=Array.from(e.touches).find(t=>t.identifier===joyTouch);
    if(t){if(e.cancelable)e.preventDefault();positionThumb(t.clientX,t.clientY);}
  }
  function touchJoyEnd(e){
    if(joyTouch!==null&&Array.from(e.changedTouches).some(t=>t.identifier===joyTouch)){joyTouch=null;joy=null;resetThumb();}
  }
  function pinchDistance(){const [a,b]=[...touchPoints.values()];return a&&b?Math.hypot(a.x-b.x,a.y-b.y):0;}
  function pinchStart(e){
    if(mode!=='play'||e.pointerType!=='touch'||touchPoints.size>=2)return;
    touchPoints.set(e.pointerId,{x:e.clientX,y:e.clientY});try{canvas.setPointerCapture(e.pointerId);}catch{}
    if(touchPoints.size===2)pinch={distance:pinchDistance(),zoom};
  }
  function pinchMove(e){
    if(!touchPoints.has(e.pointerId))return;
    touchPoints.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(pinch&&!touchPinch&&touchPoints.size===2){const current=pinchDistance();if(pinch.distance>5)updateZoom(pinch.zoom*current/pinch.distance);}
  }
  function pinchEnd(e){touchPoints.delete(e.pointerId);pinch=null;}
  function touchPair(e){return Array.from(e.touches).filter(t=>t.target===canvas||t.target===scene).slice(0,2);}
  function touchPinchStart(e){
    const [a,b]=touchPair(e);if(mode!=='play'||!a||!b)return;
    touchPinch={distance:Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY),zoom};
    if(e.cancelable)e.preventDefault();
  }
  function touchPinchMove(e){
    const [a,b]=touchPair(e);if(!touchPinch||!a||!b)return;
    const distance=Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);
    if(touchPinch.distance>5)updateZoom(touchPinch.zoom*distance/touchPinch.distance);
    if(e.cancelable)e.preventDefault();
  }
  function touchPinchEnd(e){if(touchPair(e).length<2)touchPinch=null;}

  // On software fallback the original canvas remains the pointer target. The
  // overlay is a single pointer-transparent render surface.
  function visibility(){
    if(document.hidden){cancelAnimationFrame(raf);raf=0;last=0;clearMove();model?.resetClock();}
    else if(mode!=='city'){viewportChanged();if(mode==='play'&&!raf){last=0;raf=requestAnimationFrame(frame);}}
  }
  const ro=typeof ResizeObserver==='function'?new ResizeObserver(size):null;ro?.observe(scene);ro?.observe(locationCard);
  function viewportChanged(){
    clearViewportSync();if(mode==='city')return;
    const settle=()=>{if(mode==='city')return;syncViewportHeight();if(mode==='play')size();};
    settle();
    // WebKit can report the previous visualViewport during its resize event;
    // reconcile once on paint and once after toolbar/rotation metrics settle.
    viewportSyncRaf=requestAnimationFrame(()=>{viewportSyncRaf=0;settle();});
    viewportSyncTimer=setTimeout(()=>{viewportSyncTimer=0;settle();},100);
  }
  on(window,'resize',viewportChanged);on(coarse,'change',viewportChanged);on(anyTouch,'change',viewportChanged);
  if(window.visualViewport)on(window.visualViewport,'resize',viewportChanged);
  on(entry,'click',open);on(backSelect,'click',city);on(start,'click',begin);on(back,'click',leave);
  on(window,'keydown',e=>{if(mode==='select'&&e.key==='Escape'){e.preventDefault();city();}else keyboard(e,true);});
  on(window,'keyup',e=>keyboard(e,false));on(window,'blur',clearMove);on(document,'visibilitychange',visibility);
  on(joystick,'pointerdown',e=>{if(mode!=='play'||joy!==null)return;e.preventDefault();joy=e.pointerId;try{joystick.setPointerCapture(joy);}catch{}joyPosition(e);});
  on(joystick,'pointermove',joyPosition);for(const type of ['pointerup','pointercancel','lostpointercapture'])on(joystick,type,endJoy);
  on(joystick,'touchstart',touchJoyStart,{passive:false});on(joystick,'touchmove',touchJoyMove,{passive:false});for(const type of ['touchend','touchcancel'])on(joystick,type,touchJoyEnd);
  on(scene,'wheel',e=>{if(mode!=='play')return;e.preventDefault();updateZoom(zoom*Math.exp(-clamp(e.deltaY,-300,300)*.0017));},{passive:false});
  on(zoomin,'click',()=>updateZoom(zoom*1.22));on(zoomout,'click',()=>updateZoom(zoom/1.22));
  // Scene rather than hidden GL canvas receives pointer input in fallback.
  on(scene,'pointerdown',e=>{if(e.target===canvas||e.target===scene)pinchStart(e);});
  on(scene,'pointermove',pinchMove);for(const type of ['pointerup','pointercancel','lostpointercapture'])on(scene,type,pinchEnd);
  on(scene,'touchstart',touchPinchStart,{passive:false});on(scene,'touchmove',touchPinchMove,{passive:false});for(const type of ['touchend','touchcancel'])on(scene,type,touchPinchEnd);
  Object.defineProperty(scene,'exploreSnapshot',{configurable:true,get(){
    if(!model)return null;
    // A read-only copy makes real browser playtest positions observable. No
    // clock advancement, teleport, input or reward mutation via this hook.
    return {state:structuredClone(model.state),camera:camera?{...camera}:null,zoom,renderer:renderer?.kind,
      quality:renderer?.quality,gait:renderer?.gait,rules:{...EXPLORE_RULES},map:structuredClone({id:map.id,width:map.width,height:map.height,entrance:map.entrance,zones:map.zones,
        collisionMask:map.collisionMask?{width:map.collisionMask.width,height:map.collisionMask.height,scale:map.collisionMask.scale,encoding:map.collisionMask.encoding??'row-rle-u16le',sha256:map.collisionMask.sha256??null}:null})};
  }});
  return {dispose(){disposed=true;++loadVersion;clearViewportSync();stop();root.style.removeProperty('--explore-viewport-height');ro?.disconnect();listeners.splice(0).forEach(remove=>remove());delete scene.exploreSnapshot;}};
}
