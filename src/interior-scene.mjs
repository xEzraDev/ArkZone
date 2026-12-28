import {preparedArt,decodeImage} from './asset-loading.mjs';
import {interiorGeometry,INTERIOR_BREATH_AMPLITUDE,INTERIOR_BREATH_SPEED} from './interior-geometry.mjs';
import {deviceRenderQuality,preferHardwareContext,allowSoftwareRendering,isSoftwareWebGL} from './render-quality.mjs';
import {CORE,UNITY_VFX_ART,divineDuration,registerReceipt,effectBounds,advanceEffectDeadline} from './unity-vfx-registration.mjs';
import {createDivineFallback} from './unity-divine-fallback.mjs';
export {interiorGeometry,advanceEffectDeadline};
const BREATH_MS=2000*Math.PI/INTERIOR_BREATH_SPEED;
const keys=Array.from({length:17},(_,i)=>({offset:i/16,transform:'scale('+(1+INTERIOR_BREATH_AMPLITUDE*Math.sin(i*Math.PI/8))+')'}));
function element(tag,cls){
  const el=document.createElement(tag);el.className=cls;el.setAttribute('aria-hidden','true');return el;
}
function place(el,x,y,w,h){
  const key=[x,y,w,h].join(',');if(el._arkRect===key)return;el._arkRect=key;
  Object.assign(el.style,{left:x+'px',top:y+'px',width:w+'px',height:h+'px'});
}
const locate=(el,r)=>place(el,r.x,r.y,r.w,r.h);
export function mountInterior(host,{hud=null}={}){
  const params=new URLSearchParams(location.search),reduce=matchMedia('(prefers-reduced-motion: reduce)');
  const base=new URL(import.meta.env.BASE_URL,document.baseURI),cache=new Map();
  const paint=element('div','interior-paint'),shadow=element('div','interior-shadow'),rig=element('div','interior-vfx-rig');
  const cosmetic=element('div','interior-dom-divine'),core=element('i','interior-dom-core');
  const wings=[element('i','interior-dom-wing'),element('i','interior-dom-wing')];cosmetic.append(...wings,core);
  rig.append(cosmetic);paint.append(shadow,rig);host.append(paint);
  Object.assign(host.dataset,{sceneAssets:'loading',renderer:'paint',dantian:'hidden',dantianTier:'0',dantianRenderer:'none',breakthroughVfx:'idle',breakthroughRenderer:'none',breakthroughBufferPixels:'0',gpuBufferPixels:'0',unityVfxAssets:'loading'});
  let active=false,dead=false,g,figure,background,hudTop=Infinity,W=0,H=0,r=0,realmTier=0,sequence=0,burst=null,lifeTimer=0;
  let atlas=null,guard=null,module=null,three=null,gpu=null,renderer=null,gpuBlocked=params.get('sceneRenderer')==='paint',gpuOpening=false;
  let lastCore=null,canvas2d=null,fallback=null,assetsWork=null,motion=null,lastTime=0,lifeTime=0,deadline=0,frame=0,timer=0,release=0;
  let dprWatch,slow=false,expensive=0,resizeKey='',gpuMode=false,ticket=0,dirty=true;
  const drawAllowed=()=>!dead&&active&&!document.hidden&&!!figure&&!!g;
  const ds=(name,v)=>{const s=String(v);if(host.dataset[name]!==s)host.dataset[name]=s};
  function picture(path){if(!cache.has(path)){
    const url=new URL(path,base).href,p=Promise.resolve(preparedArt(url)??decodeImage(url)).catch(e=>{cache.delete(path);throw e});cache.set(path,p);
  }return cache.get(path)}
  function attachAssets(){
    if(assetsWork||dead)return;ds('unityVfxAssets','loading');
    // A texture/shader failure cannot stall the painted cave or gameplay.
    assetsWork=Promise.all([picture(UNITY_VFX_ART[0]),picture(UNITY_VFX_ART[1]),import('./unity-divine-gpu.mjs')])
      .then(([a,m,lib])=>{if(dead)return;atlas=a;guard=m;module=lib;ds('unityVfxAssets','ready');if(drawAllowed()){openGPU();invalidate()}})
      .catch(()=>{assetsWork=null;if(!dead){ds('unityVfxAssets','fallback');invalidate()}});
  }
  function releaseGPU(){
    ++ticket;gpuOpening=false;gpu?.dispose();gpu=null;
    if(renderer){const c=renderer.domElement;c.removeEventListener('webglcontextlost',lost);c.removeEventListener('webglcontextrestored',restored);c.remove();
      renderer.dispose();try{renderer.forceContextLoss()}catch{}renderer=null}
    gpuMode=false;resizeKey='';ds('gpuBufferPixels',0);
  }
  function lost(e){e.preventDefault();gpuMode=false;renderer.domElement.hidden=true;resizeKey='';invalidate()}
  function restored(){gpu?.dispose();gpu=null;releaseGPU();if(drawAllowed()){openGPU();invalidate()}}
  async function openGPU(){
    if(!drawAllowed()||!module||renderer||gpuOpening||gpuBlocked)return;
    const stamp=++ticket;gpuOpening=true;
    try{
      three??=await import('three');if(stamp!==ticket||!drawAllowed())return;
      renderer=new three.WebGLRenderer({alpha:true,antialias:false,depth:false,stencil:false,preserveDrawingBuffer:false,...preferHardwareContext(params)});
      const gl=renderer.getContext();if(!gl.getContextAttributes()?.alpha||(!allowSoftwareRendering(params)&&isSoftwareWebGL(gl)))throw Error('Unavailable hardware alpha surface');
      renderer.setClearColor(0,0);const c=renderer.domElement;c.className='interior-webgl';c.hidden=true;c.setAttribute('aria-hidden','true');rig.append(c);
      c.addEventListener('webglcontextlost',lost);c.addEventListener('webglcontextrestored',restored);
      gpu=module.createUnityDivineGPU(three,renderer,{figure,atlas,guard});resizeKey='';invalidate();
    }catch{if(stamp===ticket){releaseGPU();gpuBlocked=true;invalidate()}}
    finally{if(stamp===ticket)gpuOpening=false}
  }
  function ensureFallback(){
    if(fallback||!module||!atlas||!guard)return fallback;
    if(!canvas2d){canvas2d=element('canvas','interior-unity-canvas');rig.append(canvas2d)}
    try{fallback=createDivineFallback(canvas2d,{atlas,guard,figure,module});}catch{fallback={unsupported:true}}
    return fallback;
  }
  function releaseFallback(){
    fallback?.dispose?.();fallback=null;
    if(canvas2d){canvas2d.width=canvas2d.height=1;canvas2d.remove();canvas2d=null}
  }
  function stopLoop(){
    if(timer)clearTimeout(timer);if(frame)cancelAnimationFrame(frame);timer=frame=0;deadline=lastTime=0;
  }
  function schedule(delay=0){
    if(!drawAllowed()||frame||timer)return;
    const run=()=>{timer=0;if(drawAllowed()&&!frame)frame=requestAnimationFrame(draw)};
    if(delay>5)timer=setTimeout(run,delay);else run();
  }
  function invalidate(){dirty=true;if(timer){clearTimeout(timer);timer=0}schedule()}
  function syncMotion(){
    if(!drawAllowed()||reduce.matches){if(motion)motion.pause();if(reduce.matches&&motion)motion.currentTime=0;return}
    if(!motion&&rig.animate){try{motion=rig.animate(keys,{duration:BREATH_MS,iterations:Infinity})}catch{}}
    if(motion?.playState==='paused')motion.play();
  }
  function clearBurst(redraw=true){
    if(lifeTimer)clearTimeout(lifeTimer);lifeTimer=0;
    if(burst&&!reduce.matches){const seconds=Math.min(burst.duration,Math.max(0,performance.now()-burst.start))/1000;lifeTime=Math.max(0,(burst.coreClockAtPlay+.60*seconds-.73)/.44)}
    burst=null;
    ds('breakthroughVfx','idle');ds('breakthroughRenderer','none');ds('breakthroughBufferPixels',0);
    if(redraw)invalidate();
  }
  function breakthrough(paid){
    const receipt=registerReceipt(paid,sequence);if(!receipt)return false;sequence=receipt.sequence;realmTier=receipt.toTier;ds('dantianTier',realmTier);
    clearBurst(false);if(!active||document.hidden||dead)return false;
    const duration=divineDuration(receipt.kind,reduce.matches);
    burst={...receipt,start:performance.now(),duration,coreClockAtPlay:lastCore?.clock??(.73+.44*lifeTime),coreFrom:lastCore};ds('breakthroughVfx',receipt.kind);ds('breakthroughSequence',sequence);
    lifeTimer=setTimeout(()=>{if(burst?.sequence===receipt.sequence)clearBurst()},duration);
    invalidate();return true;
  }
  function setRealm(tier){if(!Number.isInteger(tier)||tier<0||tier>8||realmTier===tier)return;realmTier=tier;ds('dantianTier',tier);invalidate()}
  const domTones=['174 179 183','90 187 147','90 166 227','238 177 66','176 127 224','102 109 192','213 109 108','140 201 236','231 221 255'];
  function domDraw(a){
    const f=g.figure,s=f.w/530,t=a.burst,color=domTones[realmTier];
    cosmetic.hidden=false;cosmetic.style.setProperty('--divine-tone',color);
    const dia=(realmTier?48:42)*s;place(core,CORE.x*s-dia/2,CORE.y*s-dia/2,dia,dia);
    for(const [i,wing] of wings.entries()){
      wing.hidden=!t;if(!t)continue;
      const h=(t.kind==='major'?.72:.39)*f.h,ww=f.w*(t.kind==='major'?.19:.11);
      // In the no-canvas fallback, keep both ornaments entirely outside the
      // character rectangle. Never put even translucent glow over an edge.
      place(wing,i?f.w+2:-2-ww,(f.h-h)*.56,ww,h);
    }
  }
  function draw(ts){
    frame=0;if(!drawAllowed())return;
    if(burst&&ts-burst.start>=burst.duration)clearBurst(false);
    const f=g.figure,overlay=effectBounds(f,W,H,!!burst),q=deviceRenderQuality(overlay.w,overlay.h,{slow,maxTextureSize:renderer?.capabilities.maxTextureSize});
    const period=1000/(burst?q.interactiveHz:(q.tier==='low'?12:18));
    if(!dirty&&ts+.8<deadline){schedule(Math.max(0,deadline-ts-4));return}
    const costStart=performance.now();deadline=advanceEffectDeadline(deadline,ts,period,dirty);dirty=false;
    if(lastTime&&!reduce.matches)lifeTime=(lifeTime+Math.min(.25,Math.max(0,(ts-lastTime)/1000)))%600;lastTime=ts;
    const event=burst&&{kind:burst.kind,fromTier:burst.fromTier,toTier:burst.toTier,elapsed:Math.max(0,(ts-burst.start)/1000),duration:burst.duration/1000,coreClockAtPlay:burst.coreClockAtPlay,coreFrom:burst.coreFrom};
    const a={g,figureRect:f,overlay,dpr:q.dpr,tier:q.tier,realmTier,idleTime:reduce.matches?0:lifeTime,reduced:reduce.matches,burst:event,hudTop};
    ds('renderTier',q.tier);ds('renderDpr',q.dpr.toFixed(3));ds('dantian','idle');
    let mode='dom',pix=0;
    if(gpu&&renderer&&!renderer.getContext().isContextLost()){
      try{
        const c=renderer.domElement,k=[overlay.w,overlay.h,q.dpr].join(':');
        if(resizeKey!==k){
          if(renderer.getPixelRatio()!==q.dpr)renderer.setPixelRatio(q.dpr);
          renderer.setSize(overlay.w,overlay.h,false);resizeKey=k;
        }
        place(c,overlay.x-f.x,overlay.y-f.y,overlay.w,overlay.h);lastCore=gpu.render(a)?.core??lastCore;c.hidden=false;mode='three';pix=c.width*c.height;
      }catch{releaseGPU();gpuBlocked=true}
    }
    if(mode!=='three'&&ensureFallback()&&!fallback.unsupported){
      try{
        const c=canvas2d,w=Math.max(1,Math.round(overlay.w*q.dpr)),h=Math.max(1,Math.round(overlay.h*q.dpr));
        if(c.width!==w)c.width=w;if(c.height!==h)c.height=h;
        place(c,overlay.x-f.x,overlay.y-f.y,overlay.w,overlay.h);lastCore=fallback.render(a)?.core??lastCore;c.hidden=false;mode='canvas2d';pix=w*h;
      }catch{fallback.dispose?.();fallback={unsupported:true}}
    }
    gpuMode=mode==='three';if(gpuMode&&canvas2d)releaseFallback();if(renderer)renderer.domElement.hidden=!gpuMode;
    if(canvas2d)canvas2d.hidden=mode!=='canvas2d';if(mode==='dom')domDraw(a);else cosmetic.hidden=true;
    ds('renderer',gpuMode?'three':'paint');ds('dantianRenderer',mode);ds('gpuBufferPixels',gpuMode?pix:0);
    ds('breakthroughRenderer',burst?mode:'none');ds('breakthroughBufferPixels',burst?pix:0);
    if(!slow&&burst&&!reduce.matches){
      expensive=Math.max(0,Math.min(15,expensive+(performance.now()-costStart>period*.8?2:-1)));
      if(expensive>12)slow=true;
    }
    // Reduced motion keeps exactly one static sample, no RAF polling.
    if(!reduce.matches&&mode!=='dom')schedule(Math.max(0,deadline-performance.now()-4));
  }
  function suspend(){
    stopLoop();motion?.pause();clearBurst(false);ds('dantian','hidden');ds('dantianRenderer','none');ds('renderer','paint');ds('gpuBufferPixels',0);
    cosmetic.hidden=true;if(canvas2d){canvas2d.hidden=true;canvas2d.width=canvas2d.height=1}
    if(renderer){renderer.domElement.hidden=true;if(!renderer.getContext().isContextLost())renderer.setSize(1,1,false);resizeKey=''}
    clearTimeout(release);release=setTimeout(()=>{if(!drawAllowed()){releaseGPU();releaseFallback()}},4000);
  }
  function layout(){
    if(!active||document.hidden||dead)return;const box=host.getBoundingClientRect();if(!box.width||!box.height)return;
    W=box.width;H=box.height;const stack=hud?.offsetHeight??0;g=interiorGeometry(W,H,hud?stack+16:0);
    if(hud){hud.style.setProperty('--stack-height',stack+'px');hud.style.setProperty('--dais-bottom',g.daisBottom+'px');hud.style.setProperty('--seat-bottom',g.seat.y+'px')}
    hudTop=hud?hud.getBoundingClientRect().top-box.top:Infinity;
    locate(shadow,g.shadow);locate(rig,g.figure);
    ds('characterX',g.seat.x.toFixed(2));ds('characterY',g.seat.y.toFixed(2));
    if(background?.dataset.file===g.file&&figure){locate(background,g.room);invalidate();syncMotion();return}
    const n=++r,name=g.file;ds('sceneAssets','loading');
    Promise.all([picture('art/interior/'+name),picture('art/interior/meditator.webp')]).then(([bg,fig])=>{
      if(dead||r!==n)return;
      if(bg!==background){background?.remove();bg.className='interior-background';bg.dataset.file=name;paint.prepend(bg);background=bg}
      if(fig!==figure){fig.className='interior-meditator';rig.prepend(fig);figure=fig}
      locate(bg,g.room);ds('painting',name);ds('sceneAssets','ready');
      if(drawAllowed()){attachAssets();openGPU();syncMotion();invalidate()}
    }).catch(()=>{if(!dead&&r===n)ds('sceneAssets','unavailable')});
  }
  function visibility(){
    if(!active||document.hidden){suspend();return}
    clearTimeout(release);layout();if(drawAllowed()){attachAssets();openGPU();syncMotion();invalidate()}
  }
  function changeMotion(){clearBurst(false);stopLoop();syncMotion();invalidate()}
  const ro=typeof ResizeObserver==='function'?new ResizeObserver(layout):null;ro?.observe(host);if(hud)ro?.observe(hud);
  function density(){dprWatch?.removeEventListener('change',density);dprWatch=matchMedia('(resolution: '+(devicePixelRatio||1)+'dppx)');dprWatch.addEventListener('change',density);invalidate()}
  density();window.addEventListener('resize',layout);document.addEventListener('visibilitychange',visibility);reduce.addEventListener('change',changeMotion);
  return {setRealm,breakthrough,setActive(yes){if(active===yes)return;active=yes;visibility()},
    dispose(){dead=true;active=false;stopLoop();clearBurst(false);clearTimeout(release);motion?.cancel();releaseGPU();releaseFallback();ro?.disconnect();
      dprWatch?.removeEventListener('change',density);reduce.removeEventListener('change',changeMotion);window.removeEventListener('resize',layout);document.removeEventListener('visibilitychange',visibility);paint.remove()}};
}
