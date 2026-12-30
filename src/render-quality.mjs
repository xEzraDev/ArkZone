// Shared conservative budget for the optional, active Abode GPU effects.
// Device-memory/core hints are coarse, may be absent, and are never required.
// Use the hardware implementation the browser supplies; never install/force a
// software GL renderer. Only explicit browser QA can permit one.
const positive=(n,fallback)=>Number.isFinite(n)&&n>0?n:fallback;
const TIER=Object.freeze({
  low:{ceiling:1,pixels:1_250_000,interactiveHz:30,idleHz:10},
  balanced:{ceiling:1.5,pixels:2_250_000,interactiveHz:60,idleHz:15},
  high:{ceiling:1.75,pixels:3_500_000,interactiveHz:120,idleHz:20},
});
export function renderQuality({width,height,dpr,deviceMemory,hardwareConcurrency,slow=false,maxTextureSize}={}){
  const w=positive(width,1),h=positive(height,1),native=positive(dpr,1);
  const memory=positive(deviceMemory,Infinity),cores=positive(hardwareConcurrency,Infinity);
  const low=slow||memory<=4||cores<=4;
  const high=!low&&Number.isFinite(memory)&&memory>=8&&Number.isFinite(cores)&&cores>=8;
  const tier=low?'low':high?'high':'balanced',policy=TIER[tier];
  // Bound real compositor pixels, not CSS dimensions. Quantize downward so
  // small resizes do not repeatedly allocate a differently sized buffer.
  const raw=Math.min(native,policy.ceiling,Math.sqrt(policy.pixels/(w*h)),positive(maxTextureSize,Infinity)/Math.max(w,h));
  const scale=raw<.125?raw:Math.max(.125,Math.floor(raw*8+1e-9)/8);
  return Object.freeze({tier,dpr:scale,pixelBudget:policy.pixels,interactiveHz:policy.interactiveHz,idleHz:policy.idleHz});
}
export function deviceRenderQuality(width,height,{slow=false,maxTextureSize}={}){
  const n=globalThis.navigator;
  return renderQuality({width,height,dpr:globalThis.devicePixelRatio,deviceMemory:n?.deviceMemory,hardwareConcurrency:n?.hardwareConcurrency,slow,maxTextureSize});
}
// Exploration has a compact, continuous painted world. On a Retina touch
// phone, the old global DPR ceiling needlessly enlarged a 1x backing into
// 2x/3x device pixels even when it was far below the same pixel budget.
// Keep the exact quality tier, cadence, memory and hardware limits; only
// spend the available backing pixel budget on this compact phone scene.
export function exploreRenderQuality(options={}){
  const base=renderQuality(options);
  const w=positive(options.width,1),h=positive(options.height,1),native=positive(options.dpr,1);
  if(!options.touch||native<1.5||Math.min(w,h)>600||Math.max(w,h)>1100)return base;
  const raw=Math.min(native,3,Math.sqrt(base.pixelBudget/(w*h)),positive(options.maxTextureSize,Infinity)/Math.max(w,h));
  let dpr=raw<.125?raw:Math.max(.125,Math.floor(raw*8+1e-9)/8);
  while(dpr>.125&&Math.ceil(w*dpr)*Math.ceil(h*dpr)>base.pixelBudget)dpr-=.125;
  return Object.freeze({...base,dpr,retinaCompact:true,nativeDpr:native});
}
// Compact Retina starts at the same measured pixel budget, then only steps
// DOWN after two sustained presentation windows miss the actual target.
// No rapid quality oscillation, no pose/clock changes, and no reduction from
// a single hidden-tab/long stall/initial decoded page. Physical DPR and the
// original high-density authored source remain independent of backing scale.
export function observeExploreRetinaHeadroom(previous,now,quality){
  const current=quality?.dpr??1;
  if(!quality?.retinaCompact||current<=1.5||!Number.isFinite(now))return {state:null,cap:null};
  const target=Math.min(quality.interactiveHz,60);
  if(!previous||!Number.isFinite(previous.last)||now<=previous.last||now-previous.last>500)
    return {state:{start:now,last:now,intervals:0,poorWindows:0,measuredHz:null},cap:null};
  const span=now-previous.start,intervals=previous.intervals+1;
  if(span<1200)return {state:{...previous,last:now,intervals},cap:null};
  const measuredHz=intervals*1000/span,poorWindows=measuredHz<target*.90?previous.poorWindows+1:0;
  let cap=null;
  if(poorWindows>=2){
    // One discrete half/quarter-step, followed by a fresh observation
    // window. Never raise the cap again during this expedition.
    const step=measuredHz<target*.85?.5:.25;
    cap=Math.max(1.5,Math.floor((current-step)*8+1e-9)/8);
  }
  return {state:{start:now,last:now,intervals:0,poorWindows:cap==null?poorWindows:0,measuredHz},cap};
}
export function deviceExploreRenderQuality(width,height,{touch=false,slow=false,maxTextureSize}={}){
  const n=globalThis.navigator;
  return exploreRenderQuality({width,height,touch,dpr:globalThis.devicePixelRatio,deviceMemory:n?.deviceMemory,hardwareConcurrency:n?.hardwareConcurrency,slow,maxTextureSize});
}
export function allowSoftwareRendering(params=new URLSearchParams(globalThis.location?.search??'')){
  return params.get('gpuQA')==='1'||params.get('sceneRenderer')==='three'||params.get('qiRenderer')==='webgl';
}
export function preferHardwareContext(params){return {powerPreference:'low-power',failIfMajorPerformanceCaveat:!allowSoftwareRendering(params)};}
export function isSoftwareWebGL(gl){
  try{
    const ext=gl?.getExtension('WEBGL_debug_renderer_info');
    const name=String(gl?.getParameter(ext?.UNMASKED_RENDERER_WEBGL??gl.RENDERER)??'');
    // ANGLE, Mesa and integrated Radeon/Intel/Apple hardware are not by
    // themselves software. If a privacy setting hides the name, trust the
    // browser's performance-caveat decision instead of guessing.
    return /swiftshader|llvmpipe|softpipe|swrast|software renderer|microsoft basic render|mesa offscreen|gdi generic|cpu renderer/i.test(name);
  }catch{return false;}
}
