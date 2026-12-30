import {MAP_1} from './map.mjs';
import {createExploreModel,EXPLORE_RULES} from './model.mjs';
import {EXPLORE_SPRITES} from './sprites.mjs';
import {prepareExploreAssets,createExploreRenderer,cameraFor} from './render.mjs';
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
    hp=$('explore-hp'),loadStatus=$('explore-load-state');
  let assets=null,loadingPromise=null,assetLoadAttempt=0,renderer=null,model=null,mode='city',raf=0,last=0,lastHud=-Infinity,camera=null,
    disposed=false,loadVersion=0,viewportSyncRaf=0,viewportSyncTimer=0,joy=null,joyTouch=null,joyMove={x:0,y:0},touchBlocked=false,effects=[],unlistenModel=null,lastSizeKey='',cameraInsets={top:0,bottom:0,touch:false};
  const listeners=[],keys=new Set(),activeTouchPointers=new Set(),visited=new Set(),locationCard=scene.querySelector('.explore-location'),sceneHeader=scene.querySelector('.explore-scene-header'),combatHud=scene.querySelector('.explore-combat-hud');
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
  function clearMove(resetTouches=true){
    // Cancel held input on rotate, hidden, death, blur, exit or a second
    // touch. Keep the multi-touch latch active until all fingers release.
    const oldJoy=joy;
    keys.clear();joyMove={x:0,y:0};joy=null;joyTouch=null;
    if(resetTouches){activeTouchPointers.clear();touchBlocked=false;}
    if(oldJoy!==null)try{if(joystick.hasPointerCapture(oldJoy))joystick.releasePointerCapture(oldJoy);}catch{}
    thumb.style.transform='translate(-50%,-50%)';model?.clearInput();
  }
  function stop(){
    cancelAnimationFrame(raf);raf=0;last=0;lastHud=-Infinity;clearMove();
    unlistenModel?.();unlistenModel=null;model?.dispose();renderer?.dispose();renderer=null;
    model=null;camera=null;effects=[];visited.clear();lastSizeKey='';
    cameraInsets={top:0,bottom:0,touch:false};scene.style.removeProperty('--explore-resolved-hud-top');scene.removeAttribute('data-combat');scene.removeAttribute('data-renderer');$('explore-death').hidden=true;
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
    if(!loadingPromise)loadingPromise=prepareExploreAssets(map,EXPLORE_SPRITES,base,assetLoadAttempt++)
      .then(value=>{assets=value;return value;}).finally(()=>{loadingPromise=null;});
    return loadingPromise;
  }
  function layoutCombatHud(bounds){
    // On narrow phones with side safe insets, the zone/title can wrap to
    // three lines. Keep combat HUD below every header item that actually
    // crosses its horizontal span instead of relying on a guessed height.
    const hud=combatHud.getBoundingClientRect();let top=0;
    for(const control of sceneHeader.children){
      const box=control.getBoundingClientRect();
      if(box.width&&box.height&&Math.min(box.right,hud.right)>Math.max(box.left,hud.left)+.5)
        top=Math.max(top,Math.ceil(box.bottom-bounds.top+7));
    }
    const value=top+'px';if(scene.style.getPropertyValue('--explore-resolved-hud-top')!==value)scene.style.setProperty('--explore-resolved-hud-top',value);
  }
  function measuredCameraInsets(bounds,safeBottom){
    const titleBottom=locationCard.getBoundingClientRect().bottom;
    return {top:Math.max(0,Math.ceil(titleBottom-bounds.top+6)),
      bottom:Math.max(0,Math.ceil(safeBottom+8)),touch:touchView()};
  }
  const readSafeBottom=()=>Math.max(0,parseFloat(getComputedStyle(scene).getPropertyValue('--safe-b'))||0);
  function size(){
    if(mode!=='play'||!renderer)return;const bounds=scene.getBoundingClientRect();
    const width=Math.round(bounds.width),height=Math.round(bounds.height);
    if(width<1||height<1)return;
    layoutCombatHud(bounds);
    const safeBottom=readSafeBottom();
    const key=width+'x'+height+'|'+safeBottom+'|'+touchView();
    const nextInsets=measuredCameraInsets(bounds,safeBottom);
    const geometryChanged=lastSizeKey!==key,insetsChanged=nextInsets.top!==cameraInsets.top||nextInsets.bottom!==cameraInsets.bottom||nextInsets.touch!==cameraInsets.touch;
    // Only genuine layout/device changes can change automatic framing.
    // Invalidate held capture geometry on resize/orientation changes.
    if(!geometryChanged&&!insetsChanged)return;
    if(lastSizeKey&&geometryChanged){clearMove();model.resetClock();}
    lastSizeKey=key;cameraInsets=nextInsets;renderer.setCameraInsets(cameraInsets);
    if(geometryChanged)renderer.resize(width,height);
    camera=cameraFor({map,width,height,player:model.state.player,insets:cameraInsets,touch:cameraInsets.touch});
    if(!document.hidden)camera=renderer.render(model.state,effects,performance.now())??camera;
    drawMinimap();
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
      if(Number.isFinite(damage)&&effects.length<24)effects.push({kind:'damage',entityId:target===p?'player':target.id,x:target.x,y:target.y-15,text:'−'+formatAmount(damage),at});
    }
    if(type==='reward'&&effects.length<24){
      const amount=event.amount??event.spiritStones??event.reward;
      if(Number.isFinite(amount))effects.push({kind:'reward',entityId:'player',x:p.x,y:p.y-65,text:'+'+formatAmount(amount)+' stones',at});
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
      effects=[];visited.clear();
      // Warm the exact first paper idle on eligible compact Retina devices.
      // A bounded network wait never blocks the complete base art fallback.
      const nextRenderer=createExploreRenderer(canvas,overlay,map,art);renderer=nextRenderer;
      if(art.paper){setText(loadStatus,'Preparing detailed paper textures.');await nextRenderer.warmRetina();}
      if(disposed||generation!==loadVersion||mode!=='select'){
        if(renderer===nextRenderer){nextRenderer.dispose();renderer=null;}return;
      }
      setText(loadStatus,'');setMode('play');scene.dataset.renderer=renderer.kind;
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
    camera=renderer.render(state,effects,now)??camera;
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
    if(!model||touchBlocked)return;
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
    if(mode!=='play'||joyTouch!==null||touchBlocked||e.touches.length!==1)return;
    const t=e.changedTouches[0];if(!t)return;joyTouch=t.identifier;
    if(e.cancelable)e.preventDefault();positionThumb(t.clientX,t.clientY);
  }
  function touchJoyMove(e){
    if(joyTouch===null||touchBlocked||e.touches.length!==1)return;const t=Array.from(e.touches).find(t=>t.identifier===joyTouch);
    if(t){if(e.cancelable)e.preventDefault();positionThumb(t.clientX,t.clientY);}
  }
  function touchJoyEnd(e){
    if(joyTouch!==null&&Array.from(e.changedTouches).some(t=>t.identifier===joyTouch)){joyTouch=null;joy=null;resetThumb();}
  }
  // Exploration has no multi-touch camera gesture. A second touch cancels
  // single-finger steering, and neither retained finger may restart it.
  function blockMultiTouch(e){
    touchBlocked=true;clearMove(false);if(e.cancelable)e.preventDefault();
  }
  function trackTouchPointerStart(e){
    if(mode!=='play'||e.pointerType!=='touch')return;
    activeTouchPointers.add(e.pointerId);
    if(activeTouchPointers.size>1||touchBlocked)blockMultiTouch(e);
  }
  function trackTouchPointerEnd(e){
    if(e.pointerType!=='touch')return;
    activeTouchPointers.delete(e.pointerId);
    if(activeTouchPointers.size===0)touchBlocked=false;
  }
  function guardTouchGesture(e){
    if(mode==='play'&&(e.touches.length>1||touchBlocked))blockMultiTouch(e);
  }
  function releaseTouchGesture(e){
    if(e.touches.length===0){activeTouchPointers.clear();touchBlocked=false;}
  }

  function visibility(){
    if(document.hidden){cancelAnimationFrame(raf);raf=0;last=0;clearMove();model?.resetClock();}
    else if(mode!=='city'){viewportChanged();if(mode==='play'&&!raf){last=0;raf=requestAnimationFrame(frame);}}
  }
  const ro=typeof ResizeObserver==='function'?new ResizeObserver(size):null;ro?.observe(scene);ro?.observe(locationCard);ro?.observe(sceneHeader);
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
  on(joystick,'pointerdown',e=>{if(mode!=='play'||joy!==null||touchBlocked)return;e.preventDefault();joy=e.pointerId;try{joystick.setPointerCapture(joy);}catch{}joyPosition(e);});
  on(joystick,'pointermove',joyPosition);for(const type of ['pointerup','pointercancel','lostpointercapture'])on(joystick,type,endJoy);
  on(joystick,'touchstart',touchJoyStart,{passive:false});on(joystick,'touchmove',touchJoyMove,{passive:false});for(const type of ['touchend','touchcancel'])on(joystick,type,touchJoyEnd);
  // Keep the world fixed in the viewport. These listeners only prevent
  // native page scrolling/gestures and cancel multi-touch steering.
  on(scene,'wheel',e=>{if(mode==='play'&&e.cancelable)e.preventDefault();},{passive:false});
  on(scene,'pointerdown',trackTouchPointerStart,true);
  on(window,'pointerup',trackTouchPointerEnd,true);on(window,'pointercancel',trackTouchPointerEnd,true);
  on(scene,'touchstart',guardTouchGesture,{capture:true,passive:false});
  on(scene,'touchmove',guardTouchGesture,{capture:true,passive:false});
  on(window,'touchend',releaseTouchGesture,true);on(window,'touchcancel',releaseTouchGesture,true);
  Object.defineProperty(scene,'explorePresentation',{configurable:true,get:()=>renderer?.gait??null});
  Object.defineProperty(scene,'exploreSnapshot',{configurable:true,get(){
    if(!model)return null;
    // A read-only copy makes real browser playtest positions observable. No
    // clock advancement, teleport, input or reward mutation via this hook.
    return {state:structuredClone(model.state),camera:camera?{...camera}:null,renderer:renderer?.kind,
      quality:renderer?.quality,paperTier:renderer?.paperTier,readability:renderer?.readability,gait:renderer?.gait,animationActors:renderer?.poseViews,rules:{...EXPLORE_RULES},map:structuredClone({id:map.id,width:map.width,height:map.height,entrance:map.entrance,zones:map.zones,routes:map.routes,
        collisionMask:map.collisionMask?{width:map.collisionMask.width,height:map.collisionMask.height,scale:map.collisionMask.scale,encoding:map.collisionMask.encoding??'row-rle-u16le',sha256:map.collisionMask.sha256??null}:null})};
  }});
  return {dispose(){disposed=true;++loadVersion;clearViewportSync();stop();root.style.removeProperty('--explore-viewport-height');ro?.disconnect();listeners.splice(0).forEach(remove=>remove());delete scene.exploreSnapshot;delete scene.explorePresentation;}};
}
