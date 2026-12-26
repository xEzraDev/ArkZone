import {preparedArt,decodeImage} from './asset-loading.mjs';
import {sceneGeometry, celestialRect, skyAt, solarPhase, withinAbode, clamp} from './abode-rig.mjs';

const artBase=new URL('art/abode/',new URL(import.meta.env.BASE_URL,document.baseURI));
const surface='position:absolute;inset:0;overflow:hidden;pointer-events:none;';
const layerStyle='position:absolute;left:0;top:0;display:block;max-width:none;user-select:none;pointer-events:none;transform-origin:0 0;';
const slots=['far','panorama','sun','moon','mist','cave','plaque','fore'];
const artFiles={far:'far-match.webp',panorama:'city.jpg',cave:'cave-match.webp',plaque:'plaque-jade.webp',fore:'fore-match.webp'};
const assets=Object.keys(artFiles);
function el(tag,cls,css){const node=document.createElement(tag);node.className=cls;node.style.cssText=css;return node;}
function canvas(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c;}
function disk(kind){
  const c=canvas(160,160),g=c.getContext('2d');const warm=kind==='sun';
  const bloom=g.createRadialGradient(80,80,0,80,80,79),rgb=warm?'255,215,151':'222,236,228';
  bloom.addColorStop(0,`rgba(${rgb},.31)`);bloom.addColorStop(.36,`rgba(${rgb},.19)`);bloom.addColorStop(.65,`rgba(${rgb},.08)`);bloom.addColorStop(1,`rgba(${rgb},0)`);g.fillStyle=bloom;g.fillRect(0,0,160,160);
  const face=g.createLinearGradient(60,58,101,105);face.addColorStop(0,warm?'#ffefd0':'#f6f3df');face.addColorStop(1,warm?'#f6cf99':'#c2cebc');g.fillStyle=face;g.beginPath();g.arc(80,80,25,0,Math.PI*2);g.fill();
  if(!warm){g.fillStyle='rgba(133,153,150,.24)';for(const [x,y,r] of [[72,70,5],[88,89,4],[78,91,3],[91,75,2]]){g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fill();}}
  return c;
}
function mistBrush(){const c=canvas(400,100),g=c.getContext('2d');
  for(let i=0;i<9;i++){const x=35+i*43,y=48+Math.sin(i*1.38)*10;g.save();g.translate(x,y);g.scale(2.7,.64);const gr=g.createRadialGradient(0,0,0,0,0,35);gr.addColorStop(0,'rgba(241,240,218,.32)');gr.addColorStop(1,'rgba(235,241,219,0)');g.fillStyle=gr;g.fillRect(-35,-35,70,70);g.restore();}return c;}
async function loadPaint(id){
  const url=new URL(artFiles[id],artBase).href;
  // The untouched decoded artwork is shared by paint and GPU. The sign's
  // lettering is a native, separately registered DOM label, not a texture.
  return preparedArt(url) ?? await decodeImage(url);
}
function sizeOf(o){return [o.naturalWidth||o.width,o.naturalHeight||o.height];}
function place(n,r){n.style.transform=`translate3d(${r.x}px,${r.y}px,0)`;n.style.width=r.w+'px';n.style.height=r.h+'px';}
const offset=(r,x,y)=>({...r,x:r.x-x,y:r.y-y});

export function mountLandscape(host){
  if(!host)return ()=>{};
  const params=new URLSearchParams(location.search),number=(key,min,max)=>{if(!params.has(key)||params.get(key)==='')return null;const v=Number(params.get(key));return Number.isFinite(v)?clamp(v,min,max):null;};
  const forcedPhase=number('scenePhase',0,1),cycle=number('sceneCycle',1,86400),start=performance.now();
  const cycleMs=cycle===null?undefined:cycle*1000,reduced=matchMedia('(prefers-reduced-motion:reduce)');
  const paint=el('div','abode-paint',surface),group=el('div','abode-structure',layerStyle),effects=el('div','abode-light',surface+'z-index:1;');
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
  host.prepend(paint);host.append(effects,plaqueLabel,breakthroughDot,breakthroughStatus);paint.setAttribute('aria-hidden','true');effects.setAttribute('aria-hidden','true');
  const original={touch:host.style.touchAction,cursor:host.style.cursor,tab:host.getAttribute('tabindex'),aria:host.getAttribute('aria-hidden'),description:host.getAttribute('aria-describedby')};
  host.setAttribute('aria-describedby',[original.description,breakthroughStatus.id].filter(Boolean).join(' '));
  host.removeAttribute('aria-hidden');if(!host.hasAttribute('tabindex'))host.tabIndex=0;
  host.style.touchAction='none';host.style.cursor='grab';host.style.overscrollBehaviorX='none';host.dataset.renderer='paint';host.dataset.citySource=artFiles.panorama;
  const imgs={sun:disk('sun'),moon:disk('moon'),mist:mistBrush()},aspects={},nodes={},mats={},meshes={},textures=[];
  let renderer,scene,camera,quad,caveGroup,webglLost=false,or,oi,inView=true,suspended=false,disposed=false,ready=false,raf=0,timer=0,last=0,previousView='';
  let w=1,h=1,pan=0,velocity=0,drag=null,geometry=null,motionTime=0,previousTrack='';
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
    if(id==='cave'||id==='plaque'){if(!group.isConnected)paint.append(group);group.append(n);}else paint.append(n);}
  function geometryUpdate(now){
    const v=sceneGeometry(w,h,pan,aspects,motionTime);pan=v.pan;geometry=v;const b=v.layers.cave,s=v.layers.plaque;
    const sky=skyAt(phase(now)),t=motionTime,city=v.layers.panorama,cs=clamp(city.w*88/1536,56,145);
    for(const id of ['sun','moon'])v.layers[id]=celestialRect(city,sky[id],cs);
    const mx=Math.sin(t*.063)*w*.018,my=Math.sin(t*.14)*h*.003;
    // A few fine clouds over an already empty mist river in the source. Never
    // wash the whole painting just to simulate atmospheric movement.
    v.layers.mist={x:w*.46-w*.42-pan*.65+mx,y:city.y+city.h*.82+my,w:w*.84,h:h*.09};
    const opacity={sun:sky.sun.opacity,moon:sky.moon.opacity,mist:.115+.09*(1-sky.daylight),fore:.72};
    const key=w+','+h;if(renderer&&key!==previousView){renderer.setSize(w,h,false);camera.right=w;camera.top=h;camera.updateProjectionMatrix();previousView=key;}
    place(group,b);if(caveGroup)caveGroup.position.set(b.x,h-b.y,0);
    if(nodes.plaque){
      // Letter rows occupy only the original tablet's open central panel,
      // away from its gold crest, foot and frame. Text and art move together.
      place(plaqueLabel,{x:s.x+s.w*.20,y:s.y+s.h*.16,w:s.w*.60,h:s.h*.72});
      const font=Math.max(1,Math.min(20,s.h*.165,s.w*.43))+'px';
      if(plaqueLabel.style.fontSize!==font)plaqueLabel.style.fontSize=font;
      if(plaqueLabel.hidden)plaqueLabel.hidden=false;
      // Small red circle sits on the upper-right of the jade plaque, not at
      // a fixed screen coordinate. Keep it within the plaque's hit area even
      // when the slender artwork gets a larger invisible touch box.
      const diameter=clamp(s.w*.25,9,12);
      place(breakthroughDot,{x:s.x+s.w*.87-diameter/2,y:s.y+s.h*.12-diameter/2,w:diameter,h:diameter});
      syncBreakthrough();
    }
    for(const [i,id] of slots.entries()){
      if(!nodes[id])continue;const r=v.layers[id],child=id==='cave'||id==='plaque',local=child?offset(r,b.x,b.y):r;
      place(nodes[id],local);nodes[id].style.opacity=opacity[id]??1;
      if(meshes[id]){const m=meshes[id];m.position.set(local.x+local.w/2,(child?0:h)-local.y-local.h/2,0);m.scale.set(local.w,local.h,1);m.renderOrder=i;mats[id].opacity=opacity[id]??1;}
    }
    // Night is indigo ink, not an opaque black screen; paper detail and the
    // plaque remain readable at midnight. The same grade is above both paths.
    const n=1-sky.daylight,tw=sky.twilight;
    effects.style.background=`linear-gradient(180deg,rgba(31,49,91,${(.47*n).toFixed(3)}),rgba(31,49,77,${(.27*n).toFixed(3)}) 61%,rgba(22,42,67,${(.34*n).toFixed(3)})), linear-gradient(180deg,rgba(225,151,94,${(.29*tw).toFixed(3)}),rgba(236,171,109,${(.08*tw).toFixed(3)}) 56%,transparent 83%)`;
    // Browser QA/assistive diagnostics: centers are relative to #landscape.
    const track=[pan,w,h,b.x,s.x].map(v=>v.toFixed(2)).join('|');
    if(track!==previousTrack){previousTrack=track;for(const [k,val] of Object.entries({pan,panMin:v.min,panMax:v.max,caveX:b.x+b.w/2,caveY:b.y+b.h/2,plaqueX:s.x+s.w/2,plaqueY:s.y+s.h/2})){host.dataset[k]=val.toFixed(2)}}
    host.dataset.phase=sky.phase.toFixed(5);
    if(renderer&&!webglLost){try{renderer.render(scene,camera);renderer.domElement.style.visibility='visible';paint.style.visibility='hidden';host.dataset.renderer='three';}catch{webglLost=true;fallback();}}
  }
  function fallback(){paint.style.visibility='visible';if(renderer)renderer.domElement.style.visibility='hidden';host.dataset.renderer='paint';}
  function cancel(){if(raf)cancelAnimationFrame(raf);if(timer)clearTimeout(timer);raf=timer=0;}
  function wake(){if(!disposed&&!suspended&&!document.hidden&&inView){if(timer){clearTimeout(timer);timer=0}if(!raf)raf=requestAnimationFrame(frame);}}
  function frame(now){raf=0;if(disposed||suspended||!inView||document.hidden)return;
    const dt=Math.min(64,Math.max(0,last?now-last:0));last=now;
    if(!drag&&Math.abs(velocity)>.01){pan+=velocity*dt;velocity*=Math.exp(-dt/150);if(geometry&&(pan<=geometry.min||pan>=geometry.max))velocity=0;}
    if(!reduced.matches)motionTime+=dt*.001;
    if(ready)geometryUpdate(now);
    // Reduced motion removes easing/drift, still updates actual time after idle.
    const wait=drag||Math.abs(velocity)>.01?0:reduced.matches&&!cycle?1000:33;
    if(wait)timer=setTimeout(()=>{timer=0;if(!raf)raf=requestAnimationFrame(frame);},wait);else if(!raf)raf=requestAnimationFrame(frame);
  }
  function resize(){const old=geometry?(pan<0?-geometry.min:geometry.max):1;const frac=pan/old;w=Math.max(1,host.clientWidth);h=Math.max(1,host.clientHeight);geometry=sceneGeometry(w,h,0,aspects);pan=clamp(frac,-1,1)*(frac<0?-geometry.min:geometry.max);previousView='';wake();}
  function down(e){if(drag||e.isPrimary===false||(e.pointerType==='mouse'&&e.button!==0))return;
    velocity=0;drag={id:e.pointerId,pointerType:e.pointerType,ox:e.clientX,oy:e.clientY,x:e.clientX,t:e.timeStamp,moved:false};host.style.cursor='grabbing';try{host.setPointerCapture(e.pointerId)}catch{}wake();}
  function move(e){if(!drag||e.pointerId!==drag.id)return;const d=e.clientX-drag.x,dt=clamp(e.timeStamp-drag.t,4,85);
    drag.moved=drag.moved||Math.abs(e.clientX-drag.ox)>4||Math.abs(e.clientY-drag.oy)>5;
    if(!drag.moved)return;pan=clamp(pan-d,geometry.min,geometry.max);velocity=reduced.matches?0:clamp(velocity*.35-(d/dt)*.65,-1.4,1.4);
    drag.x=e.clientX;drag.t=e.timeStamp;e.preventDefault();wake();}
  function enter(source){host.dispatchEvent(new CustomEvent('abode:enter',{bubbles:true,detail:{source}}))}
  function up(e){if(!drag||e.pointerId!==drag.id)return;const d=drag;drag=null;host.style.cursor='grab';
    if(e.type!=='pointerup'||!d.moved||e.timeStamp-d.t>100)velocity=0;
    if(e.type==='pointerup'&&!d.moved&&geometry){const r=host.getBoundingClientRect();if(withinAbode(e.clientX-r.left,e.clientY-r.top,geometry))enter('pointer');}
    try{host.releasePointerCapture(e.pointerId)}catch{}wake();}
  function key(e){if(e.altKey||e.ctrlKey||e.metaKey)return;const step=Math.max(45,w*.19);if(e.key==='ArrowLeft')pan-=step;else if(e.key==='ArrowRight')pan+=step;else if(e.key==='Home')pan=0;else if(e.key==='Enter'){if(geometry&&Math.abs(geometry.layers.plaque.x+geometry.layers.plaque.w/2-w/2)<w/2)enter('keyboard');}else return;e.preventDefault();velocity=0;pan=clamp(pan,geometry.min,geometry.max);wake();}
  on(host,'abode:visibility',e=>{suspended=e.detail?.active===false;last=0;if(suspended){velocity=0;syncBreakthrough();cancel()}else wake()});
  on(host,'pointerdown',down);on(host,'pointermove',move,{passive:false});for(const evt of ['pointerup','pointercancel','lostpointercapture'])on(host,evt,up);on(host,'keydown',key);
  // A second finger turns this contact into a pinch, not a pan or a cave tap.
  // Listen on the whole game: the second finger may land on a HUD rail.
  on(host.closest('#ark-app')||host,'pointerdown',e=>{
    if(e.pointerType!=='touch'||e.isPrimary!==false)return;
    velocity=0;
    if(drag?.pointerType==='touch')up({type:'pointercancel',pointerId:drag.id});
  },true);
  on(reduced,'change',()=>{if(reduced.matches)velocity=0;wake()});on(document,'visibilitychange',()=>{last=0;if(document.hidden)cancel();else wake()});on(window,'pageshow',()=>{last=0;wake()});
  if(typeof ResizeObserver==='function'){or=new ResizeObserver(resize);or.observe(host);}else on(window,'resize',resize);
  if(typeof IntersectionObserver==='function'){oi=new IntersectionObserver(entries=>{inView=entries[0].isIntersecting;if(!inView)cancel();else {last=0;wake()} });oi.observe(host);}
  resize();
  Promise.allSettled(assets.map(loadPaint)).then(async loaded=>{
    if(disposed)return;const missing=[];loaded.forEach((r,i)=>{if(r.status==='fulfilled')imgs[assets[i]]=r.value;else missing.push(assets[i]);});
    for(const id of slots)if(imgs[id])install(id,imgs[id]);ready=true;host.dataset.sceneAssets=missing.length?'missing:'+missing.join(','):'ready';resize();geometryUpdate(performance.now());
    if(params.get('sceneRenderer')==='paint'||missing.length)return;
    const T=await import('three');if(disposed)return;
    try{renderer=new T.WebGLRenderer({alpha:true,antialias:false,powerPreference:'low-power'});}catch{return;}
    renderer.outputColorSpace=T.SRGBColorSpace;renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.75));renderer.domElement.style.cssText=surface+'width:100%;height:100%;visibility:hidden;';renderer.domElement.setAttribute('aria-hidden','true');host.insertBefore(renderer.domElement,effects);
    on(renderer.domElement,'webglcontextlost',e=>{e.preventDefault();webglLost=true;fallback();wake()});on(renderer.domElement,'webglcontextrestored',()=>{webglLost=false;previousView='';wake()});
    scene=new T.Scene();camera=new T.OrthographicCamera(0,1,1,0,.1,10);camera.position.z=2;quad=new T.PlaneGeometry(1,1);caveGroup=new T.Group();scene.add(caveGroup);
    for(const id of slots){const tex=new T.Texture(imgs[id]);tex.colorSpace=T.SRGBColorSpace;tex.generateMipmaps=id==='cave'||id==='plaque'||id==='fore';tex.minFilter=tex.generateMipmaps?T.LinearMipmapLinearFilter:T.LinearFilter;tex.magFilter=T.LinearFilter;tex.needsUpdate=true;textures.push(tex);
      const mat=mats[id]=new T.MeshBasicMaterial({map:tex,transparent:true,depthTest:false,depthWrite:false,toneMapped:false});const m=meshes[id]=new T.Mesh(quad,mat);(id==='cave'||id==='plaque'?caveGroup:scene).add(m);}
    previousView='';wake();
  }).catch(()=>{if(!disposed){webglLost=true;fallback();}});
  return ()=>{disposed=true;cancel();or?.disconnect();oi?.disconnect();readinessObserver?.disconnect();listeners.splice(0).forEach(fn=>fn());textures.forEach(t=>t.dispose());Object.values(mats).forEach(m=>m.dispose());quad?.dispose();renderer?.dispose();renderer?.domElement.remove();paint.remove();effects.remove();plaqueLabel.remove();breakthroughDot.remove();breakthroughStatus.remove();host.style.touchAction=original.touch;host.style.cursor=original.cursor;
    original.tab===null?host.removeAttribute('tabindex'):host.setAttribute('tabindex',original.tab);if(original.aria!==null)host.setAttribute('aria-hidden',original.aria);
    original.description===null?host.removeAttribute('aria-describedby'):host.setAttribute('aria-describedby',original.description);
    for(const k of ['renderer','sceneAssets','citySource','pan','panMin','panMax','caveX','caveY','plaqueX','plaqueY','phase','breakthroughReady'])delete host.dataset[k];};
}
