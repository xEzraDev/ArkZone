import {preparedArt,decodeImage} from './asset-loading.mjs';
import {sceneGeometry, withinAbode, clamp} from './abode-rig.mjs';
import {solarPhase,skyAt,celestialRect,celestialSize,createCelestialArt,clipCelestialArt,createAtmosphereArt,paintAtmosphere,atmosphereClear,terrainGrade} from './solar-atmosphere.mjs';
import {deviceRenderQuality,allowSoftwareRendering,preferHardwareContext,isSoftwareWebGL} from './render-quality.mjs';

const artBase=new URL('art/abode/',new URL(import.meta.env.BASE_URL,document.baseURI));
const surface='position:absolute;inset:0;overflow:hidden;pointer-events:none;';
const layerStyle='position:absolute;left:0;top:0;display:block;max-width:none;user-select:none;pointer-events:none;transform-origin:0 0;';
// Celestial art and its sky canvas are BELOW every registered terrain crop.
const slots=['far','sky','sun','moon','distant','panorama','mist','cityNearWest','cityNearEast','deck','cave','plaque','fore'];
const artFiles={far:'city-sky.webp',distant:'city-distant.webp',panorama:'city-middle.webp',cityNearWest:'city-near-west.webp',cityNearEast:'city-near-east.webp',deck:'city-deck.webp',cave:'cave-match.webp',plaque:'plaque-jade.webp',fore:'fore-match.webp'};
const assets=Object.keys(artFiles);
function el(tag,cls,css){const node=document.createElement(tag);node.className=cls;node.style.cssText=css;return node;}
function canvas(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c;}
function mistBrush(){const c=canvas(400,100),g=c.getContext('2d');
  for(let i=0;i<9;i++){const x=35+i*43,y=48+Math.sin(i*1.38)*10;g.save();g.translate(x,y);g.scale(2.7,.64);const gr=g.createRadialGradient(0,0,0,0,0,35);gr.addColorStop(0,'rgba(241,240,218,.32)');gr.addColorStop(1,'rgba(235,241,219,0)');g.fillStyle=gr;g.fillRect(-35,-35,70,70);g.restore();}return c;}
async function loadPaint(id){
  const url=new URL(artFiles[id],artBase).href;
  // The untouched decoded artwork is shared by paint and GPU. The sign's
  // lettering is a native, separately registered DOM label, not a texture.
  return preparedArt(url) ?? await decodeImage(url);
}
function sizeOf(o){return [o.naturalWidth||o.width,o.naturalHeight||o.height];}
const placements=new WeakMap(),px=x=>Number(x.toFixed(3))+'px';
function place(n,r){
  const transform=`translate3d(${px(r.x)},${px(r.y)},0)`,width=px(r.w),height=px(r.h),previous=placements.get(n);
  if(previous?.transform!==transform)n.style.transform=transform;
  if(previous?.width!==width)n.style.width=width;
  if(previous?.height!==height)n.style.height=height;
  placements.set(n,{transform,width,height});
}
const setStyle=(n,k,v)=>{if(n.style[k]!==v)n.style[k]=v};
const inFrame=(r,w,h)=>r.x+r.w>0&&r.y+r.h>0&&r.x<w&&r.y<h;
const offset=(r,x,y)=>({...r,x:r.x-x,y:r.y-y});

export function mountLandscape(host){
  if(!host)return ()=>{};
  const params=new URLSearchParams(location.search),number=(key,min,max)=>{if(!params.has(key)||params.get(key)==='')return null;const v=Number(params.get(key));return Number.isFinite(v)?clamp(v,min,max):null;};
  const forcedPhase=number('scenePhase',0,1),cycle=number('sceneCycle',1,86400),start=performance.now();
  const cycleMs=cycle===null?undefined:cycle*1000,reduced=matchMedia('(prefers-reduced-motion:reduce)');
  // All published crops share ONE camera translation. The mirrored paint
  // hierarchy is still available on context loss, but input moves one parent
  // (and the GPU group) rather than rewriting thirteen hidden child styles.
  const worldTransform='position:absolute;inset:0;pointer-events:none;overflow:visible;transform:translate3d(var(--city-camera-x,0px),0,0);transform-origin:0 0;';
  const paint=el('div','abode-paint',surface),worldPaint=el('div','abode-paint-world',worldTransform),overlayWorld=el('div','abode-overlay-world',worldTransform+'z-index:1;'),group=el('div','abode-structure',layerStyle),effects=el('div','abode-light',layerStyle+'z-index:1;');
  paint.append(worldPaint);overlayWorld.append(effects);
  // The same world-space label sits above either scene renderer. It never
  // intercepts cave/plaque pointer input and inherits the locally installed
  // ComicNeueSansID body stack with the project's public fallbacks.
  const plaqueLabel=el('span','abode-plaque-label',layerStyle+'z-index:2;display:grid;grid-template-rows:repeat(5,minmax(0,1fr));place-items:center;font-family:var(--body,ComicNeueSansID,Comic Sans MS,sans-serif);font-style:normal;font-weight:600;line-height:1;color:#fff4d7;text-shadow:0 1px 1px #14251d,0 0 2px #14251d;');
  plaqueLabel.setAttribute('aria-hidden','true');plaqueLabel.hidden=true;
  for(const letter of 'ABODE'){const glyph=document.createElement('span');glyph.textContent=letter;plaqueLabel.append(glyph)}
  // A readiness marker is a UI overlay, never part of the painted texture.
  // It shares the sign's geometry in the paint and Three.js renderers and
  // does not intercept any of the existing plaque/cave touch target.
  const breakthroughDot=el('span','abode-breakthrough-dot',layerStyle+'z-index:3;border-radius:50%;background:#d83b34;border:1px solid #fff1d5;box-shadow:0 1px 2px #39211daa;animation:none;transition:none;');
  breakthroughDot.setAttribute('aria-hidden','true');breakthroughDot.hidden=true;
  const breakthroughStatus=el('span','sr-only','');
  breakthroughStatus.id=(host.id||'landscape')+'-breakthrough-status';breakthroughStatus.setAttribute('role','status');breakthroughStatus.setAttribute('aria-live','polite');
  host.prepend(paint);overlayWorld.append(plaqueLabel,breakthroughDot);host.append(overlayWorld,breakthroughStatus);paint.setAttribute('aria-hidden','true');effects.setAttribute('aria-hidden','true');
  const original={touch:host.style.touchAction,cursor:host.style.cursor,cameraX:host.style.getPropertyValue('--city-camera-x'),tab:host.getAttribute('tabindex'),aria:host.getAttribute('aria-hidden'),description:host.getAttribute('aria-describedby')};
  host.setAttribute('aria-describedby',[original.description,breakthroughStatus.id].filter(Boolean).join(' '));
  host.removeAttribute('aria-hidden');if(!host.hasAttribute('tabindex'))host.tabIndex=0;
  host.style.touchAction='none';host.style.cursor='grab';host.style.overscrollBehaviorX='none';host.dataset.renderer='paint';host.dataset.citySource='city.jpg';host.dataset.cityRig='layered';
  const imgs={sky:createAtmosphereArt(),sun:createCelestialArt('sun'),moon:createCelestialArt('moon'),mist:mistBrush()},aspects={},nodes={},mats={},meshes={},textures=[];
  let renderer,scene,camera,quad,caveGroup,gpuWorld,webglLost=false,or,oi,inView=true,suspended=false,characterCovered=false,disposed=false,ready=false,raf=0,timer=0,timerKind='',last=0,lastRender=0,forceFrame=true,previousView='';
  let w=1,h=1,pan=0,velocity=0,drag=null,geometry=null,motionTime=0,lastInput=-Infinity,previousTrack='',layoutKey='',staticKey='',gradeKey='',quality=deviceRenderQuality(1,1),glMax,slow=false,slowFrames=0,parked=false;
  const softwareQA=allowSoftwareRendering(params),meshRects=new WeakMap();
  const publishQuality=()=>{host.dataset.renderQuality=quality.tier;host.dataset.renderDpr=quality.dpr.toFixed(3);host.dataset.renderIdleHz=String(quality.idleHz);host.dataset.renderInteractiveHz=String(quality.interactiveHz)};
  function refreshQuality(){const next=deviceRenderQuality(w,h,{slow,maxTextureSize:glMax});if(next.tier!==quality.tier||next.dpr!==quality.dpr||next.atmosphereSize!==quality.atmosphereSize){quality=next;previousView='';gradeKey='';publishQuality()}else quality=next;}publishQuality();
  const listeners=[];const on=(obj,name,fn,opt)=>{obj.addEventListener(name,fn,opt);listeners.push(()=>obj.removeEventListener(name,fn,opt))};
  function syncBreakthrough(){
    // UI publishes the live engine's canBreakthrough result (never infer it
    // from rounded Qi text). A hidden city never exposes a stale marker.
    const visible=!suspended&&!!nodes.plaque&&host.dataset.breakthroughReady==='true';
    if(breakthroughDot.hidden===visible)breakthroughDot.hidden=!visible;
    const hint=visible?'Breakthrough ready at the Abode.':'';
    if(breakthroughStatus.textContent!==hint)breakthroughStatus.textContent=hint;
  }
  const readinessObserver=typeof MutationObserver==='function'?new MutationObserver(syncBreakthrough):null;
  readinessObserver?.observe(host,{attributes:true,attributeFilter:['data-breakthrough-ready']});
  // The city clock keeps running while the scene is paused in the Abode, a
  // hidden tab, or during rendering. It does not use the animation delta.
  function phase(now){return forcedPhase!==null&&cycle===null?forcedPhase:solarPhase(now-start,cycleMs,forcedPhase??undefined);}
  function install(id,img){const n=img;n.className='abode-'+id;n.style.cssText=layerStyle;n.setAttribute('aria-hidden','true');nodes[id]=n;imgs[id]=img;
    const [ww,hh]=sizeOf(img);aspects[id]=ww/hh;
    // group occurs exactly once in the shared depth order.
    if(id==='cave'||id==='plaque'){if(!group.isConnected)worldPaint.append(group);group.append(n);}else worldPaint.append(n);}
  function eligible(){return ready&&!disposed&&!suspended&&!document.hidden&&inView}
  function geometryUpdate(now){
    // Only recalculate original static geometry on input or resize. Celestial
    // rects are separately time-derived and never change source registration.
    const requestKey=w+','+h+','+pan;
    if(!geometry||requestKey!==layoutKey){geometry=sceneGeometry(w,h,pan,aspects);pan=geometry.pan;layoutKey=w+','+h+','+pan;}
    const v=geometry,b=v.layers.cave,s=v.layers.plaque,city=v.layers.panorama,localWorld=r=>({...r,x:r.x+pan});
    const nextStatic=w+','+h+','+(renderer?'gpu':'paint'),staticDirty=nextStatic!==staticKey;staticKey=nextStatic;
    const sky=skyAt(phase(now)),t=motionTime,cs=celestialSize(v),clear=atmosphereClear(sky);
    const cameraX=px(-pan);if(host.style.getPropertyValue('--city-camera-x')!==cameraX)host.style.setProperty('--city-camera-x',cameraX);
    if(gpuWorld&&gpuWorld.position.x!==-pan)gpuWorld.position.x=-pan;
    v.layers.sky={...city};
    const phaseSteps=quality.tier==='low'?1024:quality.tier==='balanced'?1536:2048;
    // A cleared sky mesh is invisible. It needs no update on camera input;
    // even opaque/night atmospheres use one world-space texture per phase.
    if(paintAtmosphere(imgs.sky,v,sky,t,reduced.matches,{worldSpace:true,maxSize:quality.atmosphereSize,phaseSteps})&&mats.sky?.map)mats.sky.map.needsUpdate=true;
    for(const id of ['sun','moon']){
      const r=v.layers[id]=celestialRect(v,sky[id],cs);
      if(clipCelestialArt(imgs[id],r.clip)&&mats[id]?.map)mats[id].map.needsUpdate=true;
    }
    const mx=Math.sin(t*.063)*city.w*.018,my=Math.sin(t*.14)*city.h*.003;
    v.layers.mist={x:city.x+city.w*.04+mx,y:city.y+city.h*.82+my,w:city.w*.84,h:city.h*.09};
    const opacity={sky:clear?0:1,sun:sky.sun.opacity,moon:sky.moon.opacity,mist:.115+.09*(1-sky.daylight),fore:.72};
    const key=w+','+h+','+quality.dpr;
    if(renderer&&!webglLost&&key!==previousView){
      if(renderer.getPixelRatio()!==quality.dpr)renderer.setPixelRatio(quality.dpr);
      renderer.setSize(w,h,false);camera.right=w;camera.top=h;camera.updateProjectionMatrix();previousView=key;parked=false;
    }
    if(staticDirty){place(group,localWorld(b));if(caveGroup)caveGroup.position.set(b.x+pan,h-b.y,0);}
    if(nodes.plaque&&staticDirty){
      place(plaqueLabel,localWorld({x:s.x+s.w*.20,y:s.y+s.h*.16,w:s.w*.60,h:s.h*.72}));
      const font=Math.max(1,Math.min(20,s.h*.165,s.w*.43))+'px';if(plaqueLabel.style.fontSize!==font)plaqueLabel.style.fontSize=font;
      if(plaqueLabel.hidden)plaqueLabel.hidden=false;
      const diameter=clamp(s.w*.25,9,12);
      place(breakthroughDot,localWorld({x:s.x+s.w*.87-diameter/2,y:s.y+s.h*.12-diameter/2,w:diameter,h:diameter}));
    }
    syncBreakthrough();
    for(const [i,id] of slots.entries()){
      if(!nodes[id])continue;const r=v.layers[id],child=id==='cave'||id==='plaque',local=child?offset(r,b.x,b.y):localWorld(r),alpha=opacity[id]??1;
      // Native DOM nodes remain exact mirrors for a seamless paint fallback,
      // but stationary source crops have zero per-pan style changes.
      const moving=id==='sun'||id==='moon'||id==='mist';
      if(staticDirty||moving)place(nodes[id],local);
      const alphaRounded=Number(alpha.toFixed(5));if(nodes[id].style.opacity===''||Number(nodes[id].style.opacity)!==alphaRounded)nodes[id].style.opacity=String(alphaRounded);
      if(meshes[id]){
        const m=meshes[id];
        if(staticDirty||moving||!meshRects.has(m)){const lastRect=meshRects.get(m),nextKey=[local.x,local.y,local.w,local.h,h].map(x=>x.toFixed(3)).join('|');
          if(lastRect!==nextKey){m.position.set(local.x+local.w/2,(child?0:h)-local.y-local.h/2,0);m.scale.set(local.w,local.h,1);meshRects.set(m,nextKey)}}
        m.renderOrder=i;if(mats[id].opacity!==alpha)mats[id].opacity=alpha;
        // Three need not draw transparent skies, below-horizon bodies or
        // terrain crops far outside a portrait viewport. Textures upload only
        // when first visible; do not discard/reupload as the player pans.
        m.visible=alpha>.0001&&inFrame(r,w,h)&&(!(id==='sun'||id==='moon')||r.clip>0);
      }
    }
    // A second compositor-translated world wash; no CSS background repaint
    // on fixed-phase pan. Slow phase changes update a broad gradient only.
    if(staticDirty)place(effects,localWorld(city));const nextGrade=clear?'clear':[w,h,city.w,city.h,city.y,Math.round(sky.phase*phaseSteps)].join('|');
    if(nextGrade!==gradeKey){gradeKey=nextGrade;setStyle(effects,'background',terrainGrade(sky,v,{worldSpace:true}));effects.hidden=clear;}
    const track=[pan,w,h,b.x,s.x].map(v=>v.toFixed(2)).join('|');
    if(track!==previousTrack){previousTrack=track;for(const [k,val] of Object.entries({pan,panMin:v.min,panMax:v.max,caveX:b.x+b.w/2,caveY:b.y+b.h/2,plaqueX:s.x+s.w/2,plaqueY:s.y+s.h/2})){host.dataset[k]=val.toFixed(2)}}
    for(const [k,val] of Object.entries({phase:sky.phase,daylight:sky.daylight})){const n=val.toFixed(5);if(host.dataset[k]!==n)host.dataset[k]=n;}
    if(renderer&&!webglLost){try{renderer.render(scene,camera);setStyle(renderer.domElement,'visibility','visible');setStyle(paint,'visibility','hidden');if(host.dataset.renderer!=='three')host.dataset.renderer='three';}catch{webglLost=true;fallback();}}
  }
  function fallback(){setStyle(paint,'visibility','visible');if(renderer)setStyle(renderer.domElement,'visibility','hidden');if(host.dataset.renderer!=='paint')host.dataset.renderer='paint';}
  function cancel(){if(raf)cancelAnimationFrame(raf);if(timer)clearTimeout(timer);raf=timer=0;timerKind='';}
  function schedule(wait,kind='idle'){
    if(!eligible()||raf||timer)return;
    if(wait>2){timerKind=kind;timer=setTimeout(()=>{timer=0;timerKind='';if(eligible()&&!raf)raf=requestAnimationFrame(frame)},wait)}
    else raf=requestAnimationFrame(frame);
  }
  function wake(force=false){
    if(!eligible())return;if(force){forceFrame=true;lastRender=0;}
    if(timer&&(force||timerKind==='idle')){clearTimeout(timer);timer=0;timerKind='';}
    schedule(0);
  }
  function interacting(now){return Math.abs(velocity)>.01||now-lastInput<120}
  function wakeInput(){lastInput=performance.now();wake()}
  function idleInterval(){return reduced.matches&&!cycle?1000:1000/quality.idleHz}
  function frame(now){
    raf=0;if(!eligible())return;
    const active=interacting(now),interval=active?1000/quality.interactiveHz:idleInterval();
    if(!forceFrame&&lastRender&&now-lastRender<interval-2){schedule(interval-(now-lastRender),'throttle');return}
    forceFrame=false;const dt=Math.min(150,Math.max(0,last?now-last:0));last=now;
    if(!drag&&Math.abs(velocity)>.01){const decay=Math.exp(-dt/150);pan+=velocity*150*(1-decay);velocity*=decay;if(geometry&&(pan<=geometry.min||pan>=geometry.max))velocity=0;}
    if(!reduced.matches)motionTime+=dt*.001;
    const started=performance.now();geometryUpdate(now);lastRender=now;
    // Conservative one-way reduction after sustained expensive submission,
    // not a device-name guess or a single startup/resize spike. A software
    // QA override deliberately keeps synthetic timing out of this decision.
    if(renderer&&!webglLost&&!softwareQA&&!slow&&quality.tier!=='low'){
      slowFrames=performance.now()-started>24?slowFrames+1:Math.max(0,slowFrames-1);
      if(slowFrames>=8){slow=true;refreshQuality();forceFrame=true;}
    }
    if(!drag&&Math.abs(velocity)>.01){schedule(Math.max(0,1000/quality.interactiveHz-10));return}
    // A QA fixed phase and reduced motion has literally no idle visual work.
    // The real 600-second clock still wakes at its proper idle cadence.
    if(forcedPhase!==null&&cycle===null&&reduced.matches)return;
    schedule(idleInterval());
  }
  function park(force=false){
    if((!force&&quality.tier!=='low')||!renderer||webglLost||parked)return;
    // Hidden GPU buffers need not consume the whole phone screen while the
    // Abode owns it. Keep decoded art and texture cache to avoid re-uploading
    // the city; mirror paint remains available until the next complete frame.
    setStyle(renderer.domElement,'visibility','hidden');setStyle(paint,'visibility','visible');renderer.setSize(1,1,false);previousView='';parked=true;
  }
  function resize(){
    const old=geometry?(pan<0?-geometry.min:geometry.max):1,frac=pan/old;
    w=Math.max(1,host.clientWidth);h=Math.max(1,host.clientHeight);geometry=sceneGeometry(w,h,0,aspects);pan=clamp(frac,-1,1)*(frac<0?-geometry.min:geometry.max);
    layoutKey='';staticKey='';previousView='';gradeKey='';refreshQuality();wake(true);
  }
  function down(e){if(drag||e.isPrimary===false||(e.pointerType==='mouse'&&e.button!==0))return;
    velocity=0;drag={id:e.pointerId,pointerType:e.pointerType,ox:e.clientX,oy:e.clientY,x:e.clientX,t:e.timeStamp,moved:false};host.style.cursor='grabbing';try{host.setPointerCapture(e.pointerId)}catch{}wakeInput();}
  function move(e){if(!drag||e.pointerId!==drag.id)return;const d=e.clientX-drag.x,dt=clamp(e.timeStamp-drag.t,4,85);
    drag.moved=drag.moved||Math.abs(e.clientX-drag.ox)>4||Math.abs(e.clientY-drag.oy)>5;
    if(!drag.moved)return;pan=clamp(pan-d,geometry.min,geometry.max);velocity=reduced.matches?0:clamp(velocity*.35-(d/dt)*.65,-1.4,1.4);
    drag.x=e.clientX;drag.t=e.timeStamp;e.preventDefault();wakeInput();}
  function enter(source){host.dispatchEvent(new CustomEvent('abode:enter',{bubbles:true,detail:{source}}))}
  function up(e){if(!drag||e.pointerId!==drag.id)return;const d=drag;drag=null;host.style.cursor='grab';
    if(e.type!=='pointerup'||!d.moved||e.timeStamp-d.t>100)velocity=0;
    if(e.type==='pointerup'&&!d.moved&&geometry){const r=host.getBoundingClientRect();if(withinAbode(e.clientX-r.left,e.clientY-r.top,geometry))enter('pointer');}
    try{host.releasePointerCapture(e.pointerId)}catch{}wakeInput();}
  function key(e){if(e.altKey||e.ctrlKey||e.metaKey)return;const step=Math.max(45,w*.19);if(e.key==='ArrowLeft')pan-=step;else if(e.key==='ArrowRight')pan+=step;else if(e.key==='Home')pan=0;else if(e.key==='Enter'){if(geometry&&Math.abs(geometry.layers.plaque.x+geometry.layers.plaque.w/2-w/2)<w/2)enter('keyboard');}else return;e.preventDefault();velocity=0;pan=clamp(pan,geometry.min,geometry.max);wakeInput();}
  on(host,'abode:visibility',e=>{suspended=e.detail?.active===false;characterCovered=suspended&&e.detail?.character===true;last=0;if(suspended){if(drag)up({type:'pointercancel',pointerId:drag.id});velocity=0;syncBreakthrough();cancel();park(characterCovered)}else wake(true)});
  on(host,'pointerdown',down);on(host,'pointermove',move,{passive:false});for(const evt of ['pointerup','pointercancel','lostpointercapture'])on(host,evt,up);on(host,'keydown',key);
  // A second finger turns this contact into a pinch, not a pan or a cave tap.
  // Listen on the whole game: the second finger may land on a HUD rail.
  on(host.closest('#ark-app')||host,'pointerdown',e=>{
    if(e.pointerType!=='touch'||e.isPrimary!==false)return;
    velocity=0;
    if(drag?.pointerType==='touch')up({type:'pointercancel',pointerId:drag.id});
  },true);
  on(reduced,'change',()=>{if(reduced.matches)velocity=0;wake(true)});on(document,'visibilitychange',()=>{last=0;if(document.hidden){cancel();park()}else wake(true)});on(window,'pageshow',()=>{last=0;wake(true)});
  if(typeof ResizeObserver==='function'){or=new ResizeObserver(resize);or.observe(host);}else on(window,'resize',resize);
  if(typeof IntersectionObserver==='function'){oi=new IntersectionObserver(entries=>{inView=entries[0].isIntersecting;if(!inView){cancel();park()}else {last=0;wake(true)} });oi.observe(host);}
  resize();
  Promise.allSettled(assets.map(loadPaint)).then(async loaded=>{
    if(disposed)return;const missing=[];loaded.forEach((r,i)=>{if(r.status==='fulfilled')imgs[assets[i]]=r.value;else missing.push(assets[i]);});
    for(const id of slots)if(imgs[id])install(id,imgs[id]);ready=true;host.dataset.sceneAssets=missing.length?'missing:'+missing.join(','):'ready';resize();geometryUpdate(performance.now());
    if(params.get('sceneRenderer')==='paint'||missing.length)return;
    const T=await import('three');if(disposed)return;
    try{renderer=new T.WebGLRenderer({alpha:true,antialias:false,preserveDrawingBuffer:true,...preferHardwareContext(params)});}catch{return;}
    if(!softwareQA&&isSoftwareWebGL(renderer.getContext())){renderer.dispose();renderer.forceContextLoss?.();renderer=null;return;}
    glMax=renderer.capabilities.maxTextureSize;refreshQuality();
    renderer.outputColorSpace=T.SRGBColorSpace;renderer.setPixelRatio(quality.dpr);renderer.domElement.className='abode-webgl';renderer.domElement.style.cssText=surface+'width:100%;height:100%;visibility:hidden;';renderer.domElement.setAttribute('aria-hidden','true');host.insertBefore(renderer.domElement,overlayWorld);
    on(renderer.domElement,'webglcontextlost',e=>{e.preventDefault();webglLost=true;fallback();wake(true)});on(renderer.domElement,'webglcontextrestored',()=>{webglLost=false;previousView='';wake(true)});
    scene=new T.Scene();camera=new T.OrthographicCamera(0,1,1,0,.1,10);camera.position.z=2;quad=new T.PlaneGeometry(1,1);gpuWorld=new T.Group();scene.add(gpuWorld);caveGroup=new T.Group();gpuWorld.add(caveGroup);
    for(const id of slots){const tex=new T.Texture(imgs[id]);tex.colorSpace=T.SRGBColorSpace;tex.generateMipmaps=['cave','plaque','fore','distant','panorama','cityNearWest','cityNearEast','deck'].includes(id);tex.minFilter=tex.generateMipmaps?T.LinearMipmapLinearFilter:T.LinearFilter;tex.magFilter=T.LinearFilter;tex.needsUpdate=true;textures.push(tex);
      const mat=mats[id]=new T.MeshBasicMaterial({map:tex,transparent:true,depthTest:false,depthWrite:false,toneMapped:false});const m=meshes[id]=new T.Mesh(quad,mat);(id==='cave'||id==='plaque'?caveGroup:gpuWorld).add(m);}
    previousView='';if(suspended)park(characterCovered);else wake(true);
  }).catch(()=>{if(!disposed){webglLost=true;fallback();}});
  return ()=>{disposed=true;cancel();or?.disconnect();oi?.disconnect();readinessObserver?.disconnect();listeners.splice(0).forEach(fn=>fn());textures.forEach(t=>t.dispose());Object.values(mats).forEach(m=>m.dispose());quad?.dispose();renderer?.dispose();renderer?.domElement.remove();paint.remove();overlayWorld.remove();breakthroughStatus.remove();host.style.touchAction=original.touch;host.style.cursor=original.cursor;if(original.cameraX)host.style.setProperty('--city-camera-x',original.cameraX);else host.style.removeProperty('--city-camera-x');
    original.tab===null?host.removeAttribute('tabindex'):host.setAttribute('tabindex',original.tab);if(original.aria!==null)host.setAttribute('aria-hidden',original.aria);
    original.description===null?host.removeAttribute('aria-describedby'):host.setAttribute('aria-describedby',original.description);
    for(const k of ['renderer','sceneAssets','citySource','cityRig','daylight','pan','panMin','panMax','caveX','caveY','plaqueX','plaqueY','phase','breakthroughReady','renderQuality','renderDpr','renderIdleHz','renderInteractiveHz'])delete host.dataset[k];};
}
