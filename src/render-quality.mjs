// Shared, conservative device budget for the three independent visual surfaces.
// Device-memory/core hints are coarse, may be absent, and are never required.
// Use the hardware implementation the browser supplies; never install/force a
// software GL renderer. Only explicit browser QA can permit one.
const positive=(n,fallback)=>Number.isFinite(n)&&n>0?n:fallback;
const TIER=Object.freeze({
  low:{ceiling:1,pixels:1_250_000,interactiveHz:30,idleHz:10,atmosphereSize:512},
  balanced:{ceiling:1.5,pixels:2_250_000,interactiveHz:45,idleHz:15,atmosphereSize:768},
  high:{ceiling:1.75,pixels:3_500_000,interactiveHz:60,idleHz:20,atmosphereSize:1024},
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
  return Object.freeze({tier,dpr:scale,pixelBudget:policy.pixels,interactiveHz:policy.interactiveHz,idleHz:policy.idleHz,atmosphereSize:policy.atmosphereSize});
}
export function deviceRenderQuality(width,height,{slow=false,maxTextureSize}={}){
  const n=globalThis.navigator;
  return renderQuality({width,height,dpr:globalThis.devicePixelRatio,deviceMemory:n?.deviceMemory,hardwareConcurrency:n?.hardwareConcurrency,slow,maxTextureSize});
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
