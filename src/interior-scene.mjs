import {preparedArt,decodeImage} from './asset-loading.mjs';
import {interiorGeometry,interiorOverlayBounds,INTERIOR_BREATH_AMPLITUDE,INTERIOR_BREATH_SPEED} from './interior-geometry.mjs';
import {deviceRenderQuality,preferHardwareContext,allowSoftwareRendering,isSoftwareWebGL} from './render-quality.mjs';
import {breakthroughDuration,breakthroughOverlayBounds,createBreakthroughVFX,paintBreakthrough} from './breakthrough-vfx.mjs';
export {interiorGeometry} from './interior-geometry.mjs';
// The original decoded cave is ALWAYS the permanent, accurately registered
// painted backdrop. A compositor transform breathes the resting character;
// only the short paid scene effect needs a custom foreground GPU surface.
async function load(file,name) {
  const base=new URL('art/interior/',new URL(import.meta.env.BASE_URL,document.baseURI));
  const url=new URL(file,base).href;
  const img=preparedArt(url) ?? await decodeImage(url);
  img.className=name;return img;
}
function pos(el,r){const st=el.style;st.left=r.x+'px';st.top=r.y+'px';st.width=r.w+'px';st.height=r.h+'px';}
function shadowCanvas(){
  const c=document.createElement('canvas');c.width=c.height=128;const g=c.getContext('2d'),r=g.createRadialGradient(64,64,0,64,64,64);
  r.addColorStop(0,'rgba(43,44,31,.30)');r.addColorStop(.52,'rgba(44,40,30,.14)');r.addColorStop(1,'rgba(44,40,30,0)');
  g.fillStyle=r;g.fillRect(0,0,128,128);return c;
}
const BREATH_PERIOD=2*Math.PI/INTERIOR_BREATH_SPEED*1000;
const breathingScale=age=>1+INTERIOR_BREATH_AMPLITUDE*Math.sin(age*INTERIOR_BREATH_SPEED);
const breathKeys=Array.from({length:17},(_,i)=>({offset:i/16,transform:`scale(${1+INTERIOR_BREATH_AMPLITUDE*Math.sin(i*Math.PI/8)})`}));
// Maintain an absolute next presentation deadline, not just 'elapsed since
// last frame'. That avoids 120Hz requests aliasing to 72Hz on 144Hz panels.
// A delayed frame drops missed samples rather than running catch-up draws.
export function advanceEffectDeadline(deadline,now,period,force=false){
  if(force||!deadline)return now+period;
  if(now+.8<deadline)return deadline;
  return deadline+Math.max(1,Math.floor((now+.8-deadline)/period)+1)*period;
}
export function mountInterior(host,{hud=null}={}) {
  const reduce=matchMedia('(prefers-reduced-motion: reduce)'),params=new URLSearchParams(location.search),cache=new Map(),texes=new Map(),meshes=[],mats=[];
  // Explicit renderer QA still exercises the full idle GPU handoff. In real
  // play a 0.35% uniform sprite transform is already compositor-accelerated.
  const idleGPU=params.get('sceneRenderer')==='three'||(params.get('gpuQA')==='1'&&params.get('interiorActiveOnly')!=='1');
  const paint=document.createElement('div'),shadow=document.createElement('div');
  paint.className='interior-paint';shadow.className='interior-shadow';paint.append(shadow);host.append(paint);
  host.dataset.renderer='paint';host.dataset.sceneAssets='loading';host.dataset.breakthroughVfx='idle';host.dataset.breakthroughRenderer='none';host.dataset.breakthroughBufferPixels='0';
  let active=false,disposed=false,g,overlay,w=0,h=0,stackH=-1,figure,background,wanted='',rev=0;
  let T,renderer,scene,cam,quad,contextLost=false,gpuOpening=false,gpuUnavailable=params.get('sceneRenderer')==='paint',epoch=0;
  let frameId=0,timer=0,last=0,age=0,breath=null,breathUnavailable=false,releaseTimer=0,readyFrame1=0,readyFrame2=0;
  let modelReady=false,paintReady=false,needsRender=true,paintedFile='',gpuKey='',gpuPresented=false,quality=null,slow=false,slowFrames=0,warmFrames=0;
  let burst=null,burstTimer=0,burstSequence=0,burstGPU=null,burstPaint=null,burstPaintKey='';
  const measure=()=>{const b=host.getBoundingClientRect();return {W:b.width,H:b.height,stack:hud?.offsetHeight??0}};
  const picture=(file,cls)=>{if(!cache.has(file))cache.set(file,load(file,cls));return cache.get(file)};
  const visible=()=>!disposed&&active&&!document.hidden;
  const wantsGPU=()=>!burst?.gpuFailed&&(idleGPU||!!burst);
  const canGPU=()=>wantsGPU()&&!!renderer&&meshes.length===2&&!contextLost&&paintReady;
  const stop=()=>{if(frameId)cancelAnimationFrame(frameId);if(timer)clearTimeout(timer);frameId=timer=0;last=nativeDeadline=nativePeriod=0};
  let effectCap=120,nativeDeadline=0,nativePeriod=0;
  const pace=()=>{const q=quality??deviceRenderQuality(overlay?.w??1,overlay?.h??1,{slow});return 1000/(burst&&!reduce.matches?Math.min(effectCap,q.interactiveHz):Math.min(24,q.interactiveHz/2))};
  const nativeEffect=()=>burst&&!reduce.matches&&pace()<=1000/60+.01;
  function wake(immediate=false){
    if(!visible()||!modelReady||frameId)return;
    if(immediate&&timer){clearTimeout(timer);timer=0}
    if(timer)return;
    if(!needsRender&&!(burst&&!reduce.matches)&&(reduce.matches||breath||(!canGPU()&&breathUnavailable)))return;
    const request=()=>{timer=0;if(visible()&&!frameId)frameId=requestAnimationFrame(frame)};
    // Only a live paid effect may request native display frames (up to its
    // actual tier target). Resting scenes do not poll RAF to animate a sprite.
    const delay=immediate||needsRender||!last||nativeEffect()?0:Math.max(0,pace()-(performance.now()-last)-2);
    if(delay>3)timer=setTimeout(request,delay);else request();
  }
  function markDirty(){needsRender=true;wake(true)}
  function stopBreath(){
    if(!breath)return;
    const ms=Number(breath.currentTime);if(Number.isFinite(ms))age=(ms%BREATH_PERIOD)/1000;
    breath.cancel();breath=null;
    if(figure){figure.style.transform=`scale(${reduce.matches?1:breathingScale(age)})`;figure.style.removeProperty('will-change')}
  }
  function paintBreathing(){
    if(!visible()||reduce.matches||!figure){stopBreath();return;}
    // Prefer a compositor transform: a device without usable WebGL does NOT
    // need a JS/Canvas/GPU-render loop to animate this uniform painted sprite.
    if(!breath&&!breathUnavailable&&typeof figure.animate==='function')try{
      breath=figure.animate(breathKeys,{duration:BREATH_PERIOD,iterations:Infinity});breath.currentTime=(age*1000)%BREATH_PERIOD;
      figure.style.willChange='transform';
    }catch{breath=null;breathUnavailable=true}
    else if(!breath&&typeof figure.animate!=='function')breathUnavailable=true;
  }
  const wantedPaint=()=>{
    if(shadow.style.visibility!=='visible')shadow.style.visibility='visible';
    if(figure&&figure.style.visibility!=='visible')figure.style.visibility='visible';
    if(renderer&&renderer.domElement.style.visibility!=='hidden')renderer.domElement.style.visibility='hidden';
    if(host.dataset.renderer!=='paint')host.dataset.renderer='paint';gpuPresented=false;
  };
  const wantedGPU=()=>{
    hideBurstPaint();
    if(gpuPresented)return;
    stopBreath();shadow.style.visibility='hidden';figure.style.visibility='hidden';
    renderer.domElement.style.visibility='visible';host.dataset.renderer='three';gpuPresented=true;
  };
  // One paid receipt owns one short visual event. The existing foreground
  // renderer, geometry and pacing are reused; neither shader nor fallback
  // can change Qi, realm, the figure transform or interaction hitboxes.
  function chooseOverlay(){overlay=burst?breakthroughOverlayBounds(g,w,h):interiorOverlayBounds(g,w,h)}
  function publishBurstRenderer(mode,pixels=0){
    if(host.dataset.breakthroughRenderer!==mode)host.dataset.breakthroughRenderer=mode;
    const value=String(pixels);if(host.dataset.breakthroughBufferPixels!==value)host.dataset.breakthroughBufferPixels=value;
  }
  function hideBurstPaint(){if(burstPaint)for(const e of burstPaint.nodes)e.style.visibility='hidden'}
  function releaseBurstPaint(){
    if(!burstPaint)return;
    for(const e of burstPaint.nodes){if(e.nodeName==='CANVAS')e.width=e.height=1;e.remove()}
    burstPaint=null;burstPaintKey='';
  }
  function releaseBurstGPU(){if(burstGPU){burstGPU.dispose();burstGPU=null}}
  function clearBurst(redraw=true){
    if(burstTimer)clearTimeout(burstTimer);burstTimer=0;
    const was=!!burst;burst=null;releaseBurstPaint();releaseBurstGPU();
    host.dataset.breakthroughVfx='idle';publishBurstRenderer('none');
    if(was&&g){chooseOverlay();updateQuality();if(redraw&&visible()){if(wantsGPU())gpuSize();else suspendGPU();markDirty()}}
  }
  function breakthrough(paid){
    // UI invokes this only after an authoritative successful action. The
    // sequence guard also rejects duplicate presentation events independently.
    if(!paid||!Number.isSafeInteger(paid.sequence)||paid.sequence<=burstSequence||!['minor','major'].includes(paid.kind))return false;
    burstSequence=paid.sequence;
    if(!visible())return false;
    if(burstTimer)clearTimeout(burstTimer);
    clearRelease();
    // Replace, never stack. The same GPU batches/canvases can serve a rapid
    // second paid event without retained material or extra contexts.
    burst={kind:paid.kind,start:performance.now(),duration:breakthroughDuration(paid.kind,reduce.matches),sequence:paid.sequence};
    host.dataset.breakthroughVfx=paid.kind;host.dataset.breakthroughSequence=String(paid.sequence);
    const sequence=paid.sequence;burstTimer=setTimeout(()=>{if(burst?.sequence===sequence)clearBurst()},burst.duration);
    if(g){chooseOverlay();updateQuality();gpuSize();initGPU()}
    markDirty();return true;
  }
  function burstArgs(t){return {kind:burst.kind,elapsed:Math.max(0,t-burst.start),reduced:reduce.matches,tier:quality?.tier??'balanced',g,overlay}}
  function ensureBurstPaint(){
    if(!burstPaint){
      let nodes=['rear','front'].map(layer=>{const e=document.createElement('canvas');e.className='interior-breakthrough-fx';e.dataset.layer=layer;e.setAttribute('aria-hidden','true');return e});
      const contexts=nodes.map(e=>{try{return e.getContext('2d',{alpha:true})}catch{return null}});
      const canvas=contexts.every(Boolean);
      if(!canvas){for(const e of nodes)e.width=e.height=1;nodes=['rear','front'].map(layer=>{const e=document.createElement('div');e.className='interior-breakthrough-seal';e.dataset.layer=layer;e.setAttribute('aria-hidden','true');return e})}
      burstPaint={nodes,contexts,canvas};
    }
    // Responsive painting may have replaced the children while a burst is
    // live. Re-attach in exactly the same back/figure/front depth sequence.
    const [rear,front]=burstPaint.nodes;if(rear.parentNode!==paint)paint.insertBefore(rear,figure);if(front.parentNode!==paint)paint.append(front);
    return burstPaint;
  }
  function drawBurstPaint(t){
    if(!burst||!g||!overlay)return;
    const fx=ensureBurstPaint(),a=burstArgs(t),key=[overlay.x,overlay.y,overlay.w,overlay.h,quality.dpr].join(',');
    if(fx.canvas){
      if(key!==burstPaintKey){
        const W=Math.max(1,Math.round(overlay.w*quality.dpr)),H=Math.max(1,Math.round(overlay.h*quality.dpr));
        for(const e of fx.nodes){pos(e,overlay);e.width=W;e.height=H}burstPaintKey=key;
      }
      for(const [i,e] of fx.nodes.entries()){
        const ctx=fx.contexts[i];ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,e.width,e.height);ctx.setTransform(e.width/overlay.w,0,0,e.height/overlay.h,0,0);
        paintBreakthrough(ctx,{...a,layer:i===0?'rear':'front'});e.style.visibility='visible';
      }
      publishBurstRenderer('canvas2d',fx.nodes.reduce((n,e)=>n+e.width*e.height,0));
    }else{
      // Very rare Canvas2D denial still receives a subtle native seal, not a
      // broken icon or a full-screen CSS flash. No added animation scheduler.
      const f=g.figure,major=burst.kind==='major',p=Math.min(1,a.elapsed/burst.duration),alpha=a.reduced ? .64 : Math.sin(Math.PI*Math.min(1,.12+.88*p))*.77;
      const k=major?1.56:1.27,fw=Math.min(f.w*k,2*Math.min(g.seat.x,w-g.seat.x)/1.08),fh=Math.min(g.seat.y,f.h*(major?1.17:1.04));
      const rim=Math.min(f.h*.11,g.seat.y,h-g.seat.y);
      pos(fx.nodes[0],{x:g.seat.x-fw*.5,y:g.seat.y-fh,w:fw,h:fh});
      pos(fx.nodes[1],{x:g.seat.x-fw*.54,y:g.seat.y-rim,w:fw*1.08,h:rim*2});
      for(const e of fx.nodes){e.dataset.kind=burst.kind;e.style.opacity=String(alpha);e.style.visibility='visible'}
      publishBurstRenderer('dom');
    }
  }
  function gpuTexture(im,mipmaps=true) {
    let t=texes.get(im);if(!t){t=new T.Texture(im);t.colorSpace=T.SRGBColorSpace;t.minFilter=mipmaps?T.LinearMipmapLinearFilter:T.LinearFilter;t.generateMipmaps=mipmaps;t.needsUpdate=true;texes.set(im,t)}return t;
  }
  function clearRelease(){if(releaseTimer)clearTimeout(releaseTimer);releaseTimer=0;}
  function releaseGPU(retry=true){
    epoch++;gpuOpening=false;wantedPaint();releaseBurstGPU();
    if(renderer){
      const canvas=renderer.domElement;canvas.removeEventListener('webglcontextlost',lost);canvas.removeEventListener('webglcontextrestored',restored);canvas.remove();
      texes.forEach(t=>t.dispose());mats.forEach(m=>m.dispose());quad?.dispose();renderer.dispose();
      // Only deliberate inactive/disposed teardown loses the context. A rapid
      // return reuses it; an abandoned room does not hold a live GPU slot.
      try{if(!contextLost)renderer.forceContextLoss()}catch{}
    }
    texes.clear();meshes.length=mats.length=0;renderer=scene=cam=quad=null;contextLost=false;gpuKey='';gpuPresented=false;
    if(!retry)gpuUnavailable=true;
    host.dataset.gpuBufferPixels='0';
  }
  function suspendGPU(){
    wantedPaint();
    if(renderer&&!contextLost){
      try{renderer.setSize(1,1,false);host.dataset.gpuBufferPixels=String(renderer.domElement.width*renderer.domElement.height)}catch{}
      gpuKey='';
    }
    clearRelease();
    if(renderer)releaseTimer=setTimeout(()=>{releaseTimer=0;if(!visible()||!wantsGPU())releaseGPU()},quality?.tier==='low'?4_000:12_000);
  }
  async function initGPU(){
    if(gpuOpening||gpuUnavailable||renderer||!visible()||!modelReady||!wantsGPU())return;
    const ticket=++epoch;gpuOpening=true;
    try{
      T=await import('three');if(disposed||ticket!==epoch||!visible()||!wantsGPU())return;
      renderer=new T.WebGLRenderer({alpha:true,antialias:false,depth:false,stencil:false,preserveDrawingBuffer:true,...preferHardwareContext(params)});
      const gl=renderer.getContext();
      if(!allowSoftwareRendering(params)&&isSoftwareWebGL(gl))throw Error('Software foreground renderer unavailable');
      if(gl.getContextAttributes()?.alpha!==true)throw Error('Transparent foreground unavailable');
      renderer.setClearColor(0x000000,0);renderer.outputColorSpace=T.SRGBColorSpace;
      const canvas=renderer.domElement;canvas.className='interior-webgl';canvas.setAttribute('aria-hidden','true');canvas.style.visibility='hidden';canvas.style.inset='auto';host.append(canvas);
      canvas.addEventListener('webglcontextlost',lost);canvas.addEventListener('webglcontextrestored',restored);
      scene=new T.Scene();cam=new T.OrthographicCamera(0,1,1,0,.1,5);cam.position.z=2;quad=new T.PlaneGeometry(1,1);
      // The room is still DOM. Only these two small textures are uploaded.
      for(const [i,image] of [shadowCanvas(),figure].entries()){
        const m=new T.MeshBasicMaterial({map:gpuTexture(image,i===1),transparent:true,depthTest:false,depthWrite:false,toneMapped:false});
        const mesh=new T.Mesh(quad,m);mesh.renderOrder=i;scene.add(mesh);mats.push(m);meshes.push(mesh);
      }
      gpuSize();markDirty();
    }catch{if(ticket===epoch){releaseGPU(false);markDirty()}}
    finally{if(ticket===epoch)gpuOpening=false}
  }
  function lost(e){e.preventDefault();contextLost=true;wantedPaint();releaseBurstGPU();markDirty()}
  function restored(){contextLost=false;gpuKey='';if(visible()){gpuSize();markDirty()}}
  function updateQuality(){
    if(!overlay)return;
    quality=deviceRenderQuality(overlay.w,overlay.h,{slow,maxTextureSize:renderer?.capabilities?.maxTextureSize});
    if(host.dataset.renderTier!==quality.tier)host.dataset.renderTier=quality.tier;
    const dpr=quality.dpr.toFixed(3);if(host.dataset.renderDpr!==dpr)host.dataset.renderDpr=dpr;
  }
  function gpuSize(){
    if(!renderer||!cam||!overlay||contextLost||!visible()||!wantsGPU())return;
    updateQuality();
    const {x,y,w:W,h:H}=overlay,key=[x,y,W,H,quality.dpr].join(',');
    if(key===gpuKey)return;
    // Hand off a freshly sized, tightly bounded foreground only after an
    // actual complete render. Fixed CSS pixels prevent resize stretching.
    wantedPaint();const canvas=renderer.domElement;
    canvas.style.left=x+'px';canvas.style.top=y+'px';
    if(renderer.getPixelRatio()!==quality.dpr){renderer.setSize(1,1,false);renderer.setPixelRatio(quality.dpr)}
    renderer.setSize(W,H,true);gpuKey=key;warmFrames=0;
    cam.right=W;cam.top=H;cam.updateProjectionMatrix();needsRender=true;
    host.dataset.gpuBufferPixels=String(canvas.width*canvas.height);
  }
  function applyLayout(){
    if(!g||!figure||!background)return;
    pos(background,g.room);pos(shadow,g.shadow);pos(figure,g.figure);
    host.dataset.characterX=g.seat.x.toFixed(2);host.dataset.characterY=g.seat.y.toFixed(2);
    updateQuality();gpuSize();markDirty();
  }
  function cancelPaintReady(){if(readyFrame1)cancelAnimationFrame(readyFrame1);if(readyFrame2)cancelAnimationFrame(readyFrame2);readyFrame1=readyFrame2=0;}
  function confirmPaint(current){
    if(!visible()||paintReady||readyFrame1||readyFrame2)return;
    readyFrame1=requestAnimationFrame(()=>{readyFrame1=0;readyFrame2=requestAnimationFrame(()=>{
      readyFrame2=0;if(visible()&&current===rev&&paintedFile===g?.file){paintReady=true;host.dataset.sceneAssets='ready';markDirty();}
    })});
  }
  async function layout() {
    if(!visible())return;
    const {W,H,stack}=measure();if(!W||!H)return;
    if(W===w&&H===h&&stack===stackH&&g&&wanted===g.file&&paintedFile===g.file&&modelReady){
      confirmPaint(rev);gpuSize();initGPU();if(!gpuPresented)markDirty();return;
    }
    w=W;h=H;stackH=stack;g=interiorGeometry(w,h,hud?stack+16:0);chooseOverlay();hideBurstPaint();updateQuality();
    wantedPaint();gpuSize();
    if(hud) {
      hud.style.setProperty('--stack-height',stack+'px');hud.style.setProperty('--dais-bottom',g.daisBottom+'px');hud.style.setProperty('--seat-bottom',g.seat.y+'px');
    }
    const newFile=g.file;
    if(newFile!==wanted||newFile!==paintedFile||!modelReady){
      if(newFile===wanted&&rev&&host.dataset.sceneAssets==='loading')return;
      wanted=newFile;paintReady=false;cancelPaintReady();host.dataset.sceneAssets='loading';const current=++rev;
      try{
        const [bg,person]=await Promise.all([picture(newFile,'interior-background'),picture('meditator.webp','interior-meditator')]);
        if(disposed||current!==rev)return;
        background=bg;figure=person;paint.replaceChildren(background,shadow,figure);
        modelReady=true;paintedFile=newFile;host.dataset.painting=newFile;
        applyLayout();if(visible()){initGPU();confirmPaint(current)}
      }catch{if(!disposed&&current===rev){host.dataset.sceneAssets='unavailable';wantedPaint()}}
    }else{applyLayout();confirmPaint(rev);initGPU()}
  }
  function move(mesh,r){mesh.position.set(r.x-overlay.x+r.w*.5,overlay.h-(r.y-overlay.y)-r.h*.5,0);mesh.scale.set(r.w,r.h,1)}
  function frame(t){
    frameId=0;if(!visible()||!modelReady||!g||paintedFile!==g.file)return;
    if(burst&&t-burst.start>=burst.duration)clearBurst();
    const start=performance.now(),prior=last;
    // A native RAF is synchronized to the display (60/90/120Hz etc.). Do
    // not double-paint on high-refresh panels if this tier calls for 60.
    if(nativeEffect()){
      const period=pace(),next=advanceEffectDeadline(nativeDeadline,t,period,needsRender||nativePeriod!==period);
      if(next===nativeDeadline){wake();return}
      nativeDeadline=next;nativePeriod=period;
    }else nativeDeadline=nativePeriod=0;
    // Validate layout before FIRST/dirty handoffs, not on every breath. The
    // fixed-size cropped canvas cannot stretch while ResizeObserver catches up.
    if(needsRender||canGPU()&&!gpuPresented){const {W,H,stack}=measure();if(W!==w||H!==h||stack!==stackH){wantedPaint();layout();return}}
    const useGPU=canGPU(),hadBreath=!!breath;
    if(useGPU){if(breath)stopBreath();if(!gpuKey)gpuSize()}
    const dt=prior?Math.min(.12,Math.max(0,(t-prior)/1000)):0;last=t;if(!breath&&!hadBreath)age+=dt;
    const scale=reduce.matches?1:breathingScale(age);
    if(!useGPU&&!breath){const transform='scale('+scale+')';if(figure.style.transform!==transform)figure.style.transform=transform;}
    if(useGPU){
      const r=g.figure,fw=r.w*scale,fh=r.h*scale;
      move(meshes[0],g.shadow);move(meshes[1],{x:g.seat.x-fw*.5,y:g.seat.y-fh*.995,w:fw,h:fh});
      if(burst)try{if(!burstGPU)burstGPU=createBreakthroughVFX(T,scene);burstGPU.render(burstArgs(t))}
      catch{burst.gpuFailed=true;releaseBurstGPU();wantedPaint();paintBreathing();drawBurstPaint(t)}
      if(!burst?.gpuFailed)try{
        renderer.render(scene,cam);wantedGPU();
        if(burst){releaseBurstPaint();publishBurstRenderer('three',renderer.domElement.width*renderer.domElement.height)}
      }catch{contextLost=true;releaseBurstGPU();wantedPaint();paintBreathing();if(burst)drawBurstPaint(t)}
    }else{wantedPaint();paintBreathing();if(burst)drawBurstPaint(t)}
    needsRender=false;
    // One-way, hysteretic adaptation only after several costly *steady*
    // frames; a cold context or a single resize must not change quality.
    if((useGPU||burst)&&!reduce.matches&&!slow&&warmFrames++>6){
      const costly=performance.now()-start>pace()*.75||prior&&t-prior>pace()*2.1;
      slowFrames=Math.max(0,Math.min(12,slowFrames+(costly?2:-1)));
      // Sustained expensive 120Hz requests first fall back to normal 60;
      // only sustained pressure there lowers pixel density and effect rate.
      if(slowFrames>=10){
        slowFrames=warmFrames=0;
        if(burst&&effectCap>60&&quality?.interactiveHz>60)effectCap=60;
        else{slow=true;gpuKey='';updateQuality();gpuSize();needsRender=true}
      }
    }
    if(!reduce.matches)wake();
  }
  function visibility(){stop();cancelPaintReady();stopBreath();if(document.hidden||!active){clearBurst(false);suspendGPU();return}clearRelease();layout();markDirty();}
  function motionChange(){stop();stopBreath();clearBurst();markDirty()}
  const ro=typeof ResizeObserver==='function'?new ResizeObserver(layout):null;
  if(ro){ro.observe(host);if(hud)ro.observe(hud)}
  // Window resize is dispatched before the next RAF sample, whereas the
  // ResizeObserver callback can arrive after it. Hide the *previous* GPU
  // crop immediately on rotation so no old portrait framebuffer sits at
  // stale coordinates in a new landscape host for even one compositor frame.
  function viewportResize(){if(!visible())return;wantedPaint();hideBurstPaint();layout();markDirty()}
  window.addEventListener('resize',viewportResize);
  // A browser/device-pixel-ratio change need not alter CSS dimensions.
  let densityMedia;
  function watchDensity(){densityMedia?.removeEventListener('change',densityChange);densityMedia=matchMedia('(resolution: '+(devicePixelRatio||1)+'dppx)');densityMedia.addEventListener('change',densityChange)}
  function densityChange(){watchDensity();if(visible()){gpuSize();markDirty()}}
  watchDensity();reduce.addEventListener('change',motionChange);document.addEventListener('visibilitychange',visibility);
  return {
    breakthrough,
    setActive(yes){active=yes;stop();cancelPaintReady();if(yes){clearRelease();layout();markDirty()}else{clearBurst(false);stopBreath();suspendGPU()}},
    dispose(){disposed=true;active=false;rev++;stop();cancelPaintReady();clearBurst(false);stopBreath();clearRelease();ro?.disconnect();window.removeEventListener('resize',viewportResize);reduce.removeEventListener('change',motionChange);document.removeEventListener('visibilitychange',visibility);densityMedia?.removeEventListener('change',densityChange);releaseGPU(false);paint.remove()}
  };
}
