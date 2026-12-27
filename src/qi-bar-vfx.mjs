import {createGainMeter} from './qi-gain-vfx.mjs';
import {QI_ASPECTS,DEFAULT_QI_ASPECT,resolveQiAspect} from './qi-aspects.mjs';
import {deviceRenderQuality,preferHardwareContext,allowSoftwareRendering,isSoftwareWebGL} from './render-quality.mjs';

// Assemble both original caps and straight rail at 4160x260, then reduce
// the entire frame/mask uniformly to 3328x208 (16:1). Normalized geometry
// therefore uses the unscaled reference coordinates and is shared with UI.
export const QI_CAVITY=Object.freeze({x:125/4160,y:72/260,w:3902/4160,h:119/260});
const REFERENCE_ASPECT=782/119;
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const ratioOf=progress=>Number.isFinite(progress.value)&&progress.max>0?clamp(progress.value/progress.max):0;
const GAIN_TIME=.80,SURGE_TIME=Object.freeze({minor:.72,major:1.5});

// Critically damped appearance; spending or changing realm may snap down, but
// an increasing display never passes the simulation's real, accessible target.
export function advanceQiSpring(current,velocity,target,dt){
  current=clamp(current);target=clamp(target);
  if(current>=target)return {current:target,velocity:0};
  dt=clamp(dt,0,.05);
  velocity=(Math.max(0,velocity)+(target-current)*140*dt)*Math.exp(-18*dt);
  current+=velocity*dt;
  if(current>=target||target-current<.000025)return {current:target,velocity:0};
  return {current,velocity};
}

const VERT=`#version 300 es
precision highp float;
out vec2 v_uv;
void main(){
  vec2 p=gl_VertexID==0?vec2(-1.,-1.):gl_VertexID==1?vec2(3.,-1.):vec2(-1.,3.);
  v_uv=vec2(p.x*.5+.5,.5-p.y*.5);
  gl_Position=vec4(p,0.,1.);
}`;

const FRAG=`#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 pixel;
uniform sampler2D u_mask;
uniform vec2 u_resolution;
uniform vec4 u_rect;
uniform float u_time;
uniform float u_fill;
uniform float u_velocity;
uniform vec3 DEEP;
uniform vec3 MID;
uniform vec3 BRIGHT;
uniform vec3 HIGHLIGHT;
uniform vec3 ACCENT;
float hash(vec2 p){
  p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);
  return fract(p.x*p.y);
}
float noise(vec2 p){
  vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),
             mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);
}
float fbm(vec2 p){
  float n=0.,a=.52;
  for(int i=0;i<4;i++){
    n+=a*noise(p);p=mat2(.8,.6,-.6,.8)*p*2.06+vec2(11.3,7.1);a*=.5;
  }
  return n;
}
float ridge(vec2 p){return pow(max(0.,1.-abs(noise(p)*2.-1.)),4.);}
void main(){
  float mask=texture(u_mask,v_uv).r;
  if(mask<=0.||u_fill<=0.){pixel=vec4(0.);return;}
  vec2 p=(v_uv-u_rect.xy)/u_rect.zw;
  float aspect=u_rect.z*u_resolution.x/max(1.,u_rect.w*u_resolution.y);
  float railUnit=min(1.,6.5714286/max(1.,aspect));
  // Retreat the wave inward, never paint a meniscus ahead of the earned fill.
  float taper=smoothstep(0.,.06,u_fill)*(1.-smoothstep(.965,1.,u_fill));
  // Velocity nudges the local front phase; multiplying absolute session
  // time by a variable velocity would jump the front after long sessions.
  float phase=u_time*2.6+min(1.,abs(u_velocity))*.35;
  float ripple=(.5+.3*sin(p.y*13.-phase)+.2*sin(p.y*27.+phase*1.45))*.016*taper*railUnit;
  float front=u_fill-ripple, dist=front-p.x;
  float fillMask=u_fill>=.999999?1.:smoothstep(0.,.008*railUnit,dist);
  if(u_fill<=0.)fillMask=0.;
  vec3 col=vec3(0.);
  if(fillMask>.0001){
    vec2 x=vec2(p.x*aspect*1.15-u_time*.40,p.y*2.4);
    vec2 q=vec2(fbm(x),fbm(x+vec2(5.2,1.3)+u_time*.14));
    vec2 r=vec2(fbm(x+2.9*q+vec2(1.7,9.2)-u_time*.28),
                fbm(x+2.9*q+vec2(8.3,2.8)+u_time*.18));
    float f=fbm(x+2.6*r);
    float core=pow(max(0.,sin(clamp(p.y,0.,1.)*3.14159265)),.72);
    float vein1=ridge(vec2(p.x*aspect*2.1-u_time*.82,p.y*3.4)+q*1.9);
    float vein2=ridge(vec2(p.x*aspect*3.0-u_time*1.30,p.y*5.2)+r*1.5);
    float veins=smoothstep(.42,.93,vein1*.80+vein2*.55);
    float caustic=pow(max(0.,f),2.1)*(.78+.22*sin(u_time*3.0+p.x*16.));
    col=mix(DEEP,MID,smoothstep(.12,.78,f));
    col=mix(col,BRIGHT,core*(.30+.65*caustic));
    col+=mix(ACCENT,HIGHLIGHT,.55)*veins*(.58+.25*core);
    vec2 d=vec2(1.5,1.5)/u_resolution;
    float rim=max(abs(texture(u_mask,v_uv+vec2(d.x,0.)).r-texture(u_mask,v_uv-vec2(d.x,0.)).r),
                  abs(texture(u_mask,v_uv+vec2(0.,d.y)).r-texture(u_mask,v_uv-vec2(0.,d.y)).r));
    col+=BRIGHT*rim*.34;
    if(u_fill<.9999)col+=HIGHLIGHT*exp(-abs(dist-.008*railUnit)*165./railUnit)*.98+BRIGHT*exp(-abs(dist)*36./railUnit)*.30;
  }
  col=col/(col+vec3(.85))*1.25;
  // The material ALWAYS represents earned Qi. Paid-transition feedback is
  // composited separately; it cannot manufacture fluid in an empty gauge.
  float alpha=mask*fillMask;
  pixel=vec4(clamp(col,0.,1.),alpha);
}`;

function newCanvas(cls){
  const c=document.createElement('canvas');c.width=c.height=1;c.className=cls;c.setAttribute('aria-hidden','true');
  c.style.pointerEvents='none';c.style.visibility='hidden';return c;
}
// Only alpha is sampled by the shader; a native R8 mask is one quarter the
// original RGBA upload. Keep the normal-tier source resolution lossless, and
// use an antialiased half-size mask only on the explicitly constrained tier.
const maskAlphaCache=new WeakMap();
function alphaMask(mask,low){
  let entries=maskAlphaCache.get(mask);if(!entries){entries=new Map();maskAlphaCache.set(mask,entries)}
  const width=low?Math.min(1664,mask.naturalWidth):mask.naturalWidth;
  const height=Math.max(1,Math.round(mask.naturalHeight*width/mask.naturalWidth)),key=width+'x'+height;
  if(entries.has(key))return entries.get(key);
  const c=document.createElement('canvas');c.width=width;c.height=height;
  const g=c.getContext('2d',{willReadFrequently:true});if(!g)throw Error('Qi alpha mask unavailable');
  g.imageSmoothingQuality='high';g.drawImage(mask,0,0,width,height);
  const rgba=g.getImageData(0,0,width,height).data,data=new Uint8Array(width*height);
  for(let i=0;i<data.length;i++)data[i]=rgba[i*4+3];
  c.width=c.height=1;const info={width,height,data};entries.set(key,info);return info;
}
function makeGpu(canvas,mask,params,quality){
  // The Qi layer is presented at 30 fps (or only on change for reduced
  // motion), while the scene compositor can refresh at any time. Retain
  // the last complete frame: a discarded WebGL buffer is transparent on
  // every skipped RAF and can flash when this layer is recomposited.
  const gl=canvas.getContext('webgl2',{alpha:true,antialias:false,premultipliedAlpha:false,
    depth:false,stencil:false,preserveDrawingBuffer:true,...preferHardwareContext(params)});
  if(!gl)return null;
  if(!allowSoftwareRendering(params)&&isSoftwareWebGL(gl)){gl.getExtension('WEBGL_lose_context')?.loseContext();return null;}
  let program,vs,fs,texture,vao,disposed=false;
  const cleanup=(lose=false)=>{
    if(disposed)return;disposed=true;
    if(!gl.isContextLost()){
      if(texture)gl.deleteTexture(texture);
      if(vao)gl.deleteVertexArray(vao);
      if(program)gl.deleteProgram(program);
      if(vs)gl.deleteShader(vs);if(fs)gl.deleteShader(fs);
      if(lose)gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  };
  function compile(type,code){
    const s=gl.createShader(type);if(!s)throw Error('Shader allocation failed');
    gl.shaderSource(s,code);gl.compileShader(s);
    if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)){const note=gl.getShaderInfoLog(s);gl.deleteShader(s);throw Error(note||'Shader compilation failed')}
    return s;
  }
  try{
    vs=compile(gl.VERTEX_SHADER,VERT);fs=compile(gl.FRAGMENT_SHADER,quality.tier==='low'?FRAG.replace('i<4;i++','i<3;i++'):FRAG);
    program=gl.createProgram();if(!program)throw Error('Program allocation failed');
    gl.attachShader(program,vs);gl.attachShader(program,fs);gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program)||'Program linking failed');
    gl.deleteShader(vs);gl.deleteShader(fs);vs=fs=null;
    vao=gl.createVertexArray();gl.bindVertexArray(vao);
    texture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,texture);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);
    const alpha=alphaMask(mask,quality.tier==='low');
    gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,alpha.width,alpha.height,0,gl.RED,gl.UNSIGNED_BYTE,alpha.data);
    if(gl.getError()!==gl.NO_ERROR)throw Error('Qi mask texture unavailable');
    const u=Object.fromEntries(['mask','resolution','rect','time','fill','velocity'].map(k=>[k,gl.getUniformLocation(program,'u_'+k)]));
    const colors=Object.fromEntries(['deep','mid','bright','highlight','accent'].map(k=>[k,gl.getUniformLocation(program,k.toUpperCase())]));
    let lastPalette;
    gl.useProgram(program);gl.uniform1i(u.mask,0);gl.uniform4f(u.rect,QI_CAVITY.x,QI_CAVITY.y,QI_CAVITY.w,QI_CAVITY.h);
    gl.disable(gl.BLEND);gl.disable(gl.DEPTH_TEST);gl.clearColor(0,0,0,0);
    return {maskBytes:alpha.data.byteLength,maxTextureSize:gl.getParameter(gl.MAX_TEXTURE_SIZE),clear(){if(!gl.isContextLost()){gl.viewport(0,0,canvas.width,canvas.height);gl.clear(gl.COLOR_BUFFER_BIT)}},
      draw(time,fill,velocity,palette){
        if(gl.isContextLost())throw Error('Qi WebGL context lost');
        // The fullscreen triangle writes RGBA (including transparent mask
        // pixels) everywhere. No intermediate clear of a committed frame.
        gl.viewport(0,0,canvas.width,canvas.height);
        gl.useProgram(program);gl.bindVertexArray(vao);
        if(palette!==lastPalette){
          for(const k of Object.keys(colors))gl.uniform3fv(colors[k],palette.shader[k]);
          lastPalette=palette;
        }
        gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,texture);
        gl.uniform2f(u.resolution,canvas.width,canvas.height);gl.uniform1f(u.time,time);
        gl.uniform1f(u.fill,fill);gl.uniform1f(u.velocity,velocity);
        gl.drawArrays(gl.TRIANGLES,0,3);
      },dispose:cleanup};
  }catch(error){cleanup(true);throw error}
}
const box=(w,h)=>({x:QI_CAVITY.x*w,y:QI_CAVITY.y*h,w:QI_CAVITY.w*w,h:QI_CAVITY.h*h});
const pathFront=(r,f,time)=>{
  const taper=clamp(f/.06)*(1-clamp((f-.965)/.035));
  const unit=Math.min(1,REFERENCE_ASPECT*r.h/r.w);
  return y=>r.x+r.w*(f-.016*taper*unit*(.5+.3*Math.sin(y*13-time*2.6)+.2*Math.sin(y*27+time*3.77)));
};
function clipped(ctx,mask,w,h){
  ctx.save();ctx.globalCompositeOperation='destination-in';ctx.globalAlpha=1;
  ctx.drawImage(mask,0,0,w,h);ctx.restore();
}
function paintFluid(ctx,mask,w,h,t,f,c){
  ctx.clearRect(0,0,w,h);
  const r=box(w,h);
  if(f>0){
    // A bounded, animated ink wash path for devices without WebGL. The outline
    // follows the same inward leading wave and texture mask as the GPU path.
    const front=pathFront(r,f,t);
    ctx.save();ctx.beginPath();ctx.moveTo(0,0);
    for(let i=0;i<=14;i++){const k=i/14;ctx.lineTo(f>=.999999?w:front(k),r.y+r.h*k)}
    ctx.lineTo(f>=.999999?w:front(1),h);ctx.lineTo(0,h);ctx.closePath();ctx.clip();
    const base=ctx.createLinearGradient(0,r.y,0,r.y+r.h);
    [0,.22,.49,.72,1].forEach((n,i)=>base.addColorStop(n,c.fluid[i]));
    ctx.fillStyle=base;ctx.fillRect(0,0,w,h);
    ctx.globalCompositeOperation='screen';ctx.lineCap='round';
    for(let i=0;i<10;i++){
      const phase=i*1.71+t*(.52+(i%3)*.13),y=r.y+r.h*(.15+.075*i);
      const span=Math.max(1,r.w/(r.h*REFERENCE_ASPECT)),steps=Math.ceil(12*span);
      ctx.beginPath();ctx.moveTo(r.x-r.w*.09,y);
      for(let j=1;j<=steps;j++){
        const u=j/steps;ctx.lineTo(r.x+r.w*u,y+Math.sin(u*18*span+phase)*r.h*.10+
          Math.sin(u*32*span-phase*.78)*r.h*.045);
      }
      ctx.strokeStyle=c.veins[i%3?1:0];ctx.lineWidth=Math.max(.4,r.h*.024);
      ctx.globalAlpha=.10+(i%3)*.06;ctx.stroke();
    }
    if(f<.9999){
      ctx.globalAlpha=.9;ctx.lineWidth=Math.max(1,r.h*.055);ctx.strokeStyle=c.front;
      ctx.shadowColor=c.glow;ctx.shadowBlur=Math.max(2,r.h*.13);ctx.beginPath();
      for(let i=0;i<=14;i++){const k=i/14,x=front(k)-.6,y=r.y+r.h*k;i?ctx.lineTo(x,y):ctx.moveTo(x,y)}
      ctx.stroke();ctx.shadowBlur=0;
    }
    ctx.restore();
  }
  clipped(ctx,mask,w,h);
}
function seeded(n){const k=Math.sin(n*127.1+311.7)*43758.5453123;return k-Math.floor(k)}
function smoke(ctx,r,x,k,seed,c,low=false){
  // Soft tapered calligraphic tails peel back from the fluid front. Every
  // paint operation is subsequently multiplied by the exact cavity mask.
  for(let i=0;i<(low?2:4);i++){
    const t=clamp((k-i*.045)/.9);if(t<=0||t>=1)continue;
    const sy=r.y+r.h*(.34+seeded(seed+i)*.36);
    const len=r.h*(.65+seeded(seed+i+4)*1.0);
    const drift=r.h*(i%2?.24:-.31);
    ctx.beginPath();ctx.moveTo(x,sy);
    ctx.bezierCurveTo(x-len*.38*t,sy+drift,
      x-len*.63*t,sy-r.h*.31*t,x-len*t,sy-r.h*.17*t);
    const fade=Math.sin(t*Math.PI);
    ctx.strokeStyle=c.smoke[i%3?1:0];ctx.lineCap='round';
    ctx.globalAlpha=fade*.18;ctx.lineWidth=Math.max(1.2,r.h*.15);ctx.stroke();
    ctx.globalAlpha=fade*.63;ctx.lineWidth=Math.max(.5,r.h*.034);ctx.stroke();
  }
}
function spark(ctx,r,x,y,k,seed,c,surge=false){
  const angle=(seeded(seed)-.5)*Math.PI;
  const d=r.h*(surge?1.6:.95)*k,xx=x-d*Math.cos(angle),yy=y-d*Math.sin(angle);
  const fade=Math.sin(k*Math.PI);if(fade<=0)return;
  ctx.globalAlpha=fade*.62;ctx.strokeStyle=c.spark[seeded(seed+3)>.4?1:0];
  ctx.lineCap='round';ctx.lineWidth=Math.max(.4,r.h*.028);
  ctx.beginPath();ctx.moveTo(xx,yy);ctx.lineTo(xx+Math.cos(angle)*r.h*.18,yy+Math.sin(angle)*r.h*.18);ctx.stroke();
  ctx.globalAlpha=fade*.97;ctx.fillStyle=c.core;ctx.beginPath();
  ctx.arc(xx,yy,Math.max(.55,r.h*.034),0,Math.PI*2);ctx.fill();
}
function arc(ctx,r,x,age,seed,c){
  if(age<.01||age>.27)return;
  const k=age/.27, y=r.y+r.h*(.65+seeded(seed)*.17);
  ctx.beginPath();ctx.moveTo(x,y);
  for(let i=1;i<=5;i++){
    ctx.lineTo(x-r.h*i*.10+(seeded(seed+i)-.5)*r.h*.24,y-r.h*i*.12);
  }
  ctx.globalAlpha=Math.sin(k*Math.PI)*.36;ctx.strokeStyle=c.arc[0];ctx.lineWidth=Math.max(1.8,r.h*.10);ctx.stroke();
  ctx.globalAlpha=Math.sin(k*Math.PI)*.94;ctx.strokeStyle=c.arc[1];ctx.lineWidth=Math.max(.65,r.h*.029);ctx.stroke();
}
function paintEffects(ctx,mask,w,h,f,gainAge,surgeAge,kind,seq,c,low=false){
  ctx.clearRect(0,0,w,h);
  const r=box(w,h),x=r.x+r.w*clamp(f),seed=seq*29.17;
  ctx.save();ctx.globalCompositeOperation='lighter';
  if(gainAge>=0&&gainAge<GAIN_TIME){
    const k=gainAge/GAIN_TIME;
    smoke(ctx,r,x,k,seed,c,low);arc(ctx,r,x,gainAge,seed+8,c);
    for(let i=0;i<(low?4:8);i++){
      const q=clamp((k-i*.025)/.86);
      if(q>0&&q<1)spark(ctx,r,x,r.y+r.h*(.22+seeded(seed+i)*.58),q,seed+i*5.1,c);
    }
  }
  const duration=SURGE_TIME[kind]??0;
  if(surgeAge>=0&&surgeAge<duration){
    const major=kind==='major',k=surgeAge/duration,waveX=r.x+r.w*clamp(-.08+1.16*k);
    // A minor pulse is a small jade wisp. A major transition has a warmer
    // golden echo and more ascending pinpoints, never a second fluid fill.
    const colors=major?{...c,smoke:['#e9cc85','#f9e8b9'],spark:['#ffd88d','#fff0bc'],core:'#fff6dc',arc:['#cdb777','#fff0c2']}:c;
    smoke(ctx,r,waveX,k,seed+81,colors,low);if(major)arc(ctx,r,waveX,surgeAge,seed+52,colors);
    for(let i=0;i<(major?(low?10:18):(low?4:6));i++){
      const q=clamp((k-i*.017)/.76);
      if(q>0&&q<1)spark(ctx,r,r.x+r.w*(major?.04+.92*seeded(seed+i*3.4):clamp(f-.07+.14*seeded(seed+i*3.4))),
        r.y+r.h*(.15+.70*seeded(seed+i*7.9)),q,seed+i*7.1,colors,major);
    }
  }
  ctx.restore();clipped(ctx,mask,w,h);
}

export function mountQiBarVfx(gauge,progress,{maskImage,aspect=DEFAULT_QI_ASPECT}={}){
  const meter=createGainMeter(),motion=matchMedia('(prefers-reduced-motion: reduce)'),params=new URLSearchParams(location.search);
  let fluid=newCanvas('qi-fluid-vfx'),particle=newCanvas('qi-gain-vfx'),gpu=null,soft=null,pc=null;
  // One lightweight, noninteractive seal works with WebGL, 2D or pure DOM.
  const feedback=document.createElement('div');feedback.className='qi-breakthrough-vfx';feedback.setAttribute('aria-hidden','true');feedback.hidden=true;
  for(let i=0;i<14;i++){
    const dot=document.createElement('i'),x=7+86*seeded(i+19),y=24+52*seeded(i+71);
    dot.style.setProperty('--x',x+'%');dot.style.setProperty('--y',y+'%');
    dot.style.setProperty('--dx',((seeded(i+39)-.5)*16).toFixed(2)+'px');
    dot.style.setProperty('--dy',(-.45-.55*seeded(i+43)).toFixed(3));dot.style.setProperty('--delay',(i%5*.024)+'s');feedback.append(dot);
  }
  gauge.append(fluid,particle,feedback);
  let mode='dom',initialized=false,active=false,disposed=false,raf=null,timer=null,releaseTimer=null,last=0,w=0,h=0,backingDpr=0;
  let quality=deviceRenderQuality(1,1),slow=false,slowFrames=0,warmFrames=0,gpuUnavailable=false,lastFluid=-Infinity,lastParticles=-Infinity;
  let raster=null,bufferW=1,bufferH=1;
  // Renderer selection is not presentation. Keep the masked DOM material
  // available until the selected canvas has drawn a complete, sized frame.
  let frameReady=false,paintedFill=NaN,paintedPalette=null,densityMedia=null;
  let target=0,current=0,velocity=0,gainStart=null,surgeStart=null,surgeKind=null,surgeTimer=null,seq=0;
  const origin=performance.now(),maskReady=!!(maskImage?.naturalWidth&&maskImage?.naturalHeight);
  let aspectKey=resolveQiAspect(aspect)??DEFAULT_QI_ASPECT,palette=QI_ASPECTS[aspectKey];
  function applyAspect(){
    gauge.dataset.qiAspect=aspectKey;
    gauge.style.setProperty('--qi-fallback-material',palette.css.dom);
  }
  applyAspect();
  const permitted=()=>active&&!disposed&&!document.hidden;
  const moving=()=>permitted()&&!motion.matches&&mode!=='dom';
  const age=(start,now)=>start===null?-1:Math.max(0,(now-start)/1000);
  // The masked FBM material is expensive relative to this small gauge.
  // Keep fill transitions responsive, but a constrained device needs no
  // endlessly repainted liquid once authoritative Qi has settled. Actual
  // gains and paid pulses retain their real durations, with fewer flecks.
  const lowQuality=()=>quality.tier==='low';
  const activeHz=()=>lowQuality()?20:Math.min(30,quality.interactiveHz);
  const particleHz=()=>lowQuality()?15:activeHz();
  const isSettling=()=>Math.abs(current-target)>.000025||velocity>0;
  const isEffect=()=>gainStart!==null||surgeStart!==null;
  const ambient=()=>!lowQuality()&&current>0;
  const hasAnimation=()=>isSettling()||isEffect()||ambient();
  const fluidInterval=()=>1000/(isSettling()?activeHz():quality.idleHz);
  const frameInterval=()=>1000/(isSettling()?activeHz():isEffect()?particleHz():quality.idleHz);
  const pixelRatio=()=>quality.dpr;
  const show=(c,visible)=>{const value=visible?'visible':'hidden';if(c.style.visibility!==value)c.style.visibility=value};
  const clear2d=(ctx,c)=>{if(!ctx||ctx.isContextLost?.())return;ctx.save();try{ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,c.width,c.height)}finally{ctx.restore()}};
  const hideParticles=()=>{if(particle.style.visibility==='visible'){clear2d(pc,particle);show(particle,false)}};
  function stop(){
    if(raf!==null)cancelAnimationFrame(raf);if(timer!==null)clearTimeout(timer);raf=timer=null;last=0;
  }
  function clearSurge(){
    if(surgeTimer!==null)clearTimeout(surgeTimer);surgeTimer=null;surgeStart=surgeKind=null;
    feedback.hidden=true;delete feedback.dataset.kind;delete feedback.dataset.motion;
  }
  function clearEffects(){
    gainStart=null;clearSurge();hideParticles();
  }
  function publish(effect=surgeKind?'breakthrough':gainStart!==null?'gain':'idle'){
    const state={qiRenderer:frameReady?mode:'dom',qiFill:current.toFixed(6),
      qiTarget:target.toFixed(6),qiEffect:effect,qiBreakthroughKind:surgeKind??'none',qiMotion:moving()&&hasAnimation()?'active':'static'};
    for(const [key,value] of Object.entries(state))if(gauge.dataset[key]!==value)gauge.dataset[key]=value;
  }
  function fallback(){
    frameReady=false;gpuUnavailable=true;
    if(gpu){fluid.removeEventListener('webglcontextlost',onLost);gpu.dispose(true);gpu=null}
    const replacement=newCanvas('qi-fluid-vfx');fluid.replaceWith(replacement);fluid=replacement;
    try{soft=maskReady?fluid.getContext('2d',{alpha:true}):null}catch{soft=null}
    mode=soft?'canvas2d':'dom';
    if(soft)fluid.addEventListener('contextlost',onSoftLost);
    gauge.dataset.qiMaskBytes='0';if(permitted()&&w&&h)resizeBuffers();else shrinkBacking();
    publish();
  }
  function onLost(e){
    e.preventDefault();if(disposed)return;
    fallback();if(permitted()&&measure()){render(performance.now());wake()}
  }
  function abandonSoft(){
    fluid.removeEventListener('contextlost',onSoftLost);soft=null;mode='dom';frameReady=false;
  }
  function onSoftLost(e){
    if(disposed||!soft||e.currentTarget!==fluid)return;
    e.preventDefault();abandonSoft();
    if(permitted()&&measure())render(performance.now());else publish();
  }
  function ensure(){
    if(initialized||!maskReady)return;initialized=true;
    // Honour the existing paint-renderer test/fallback mode and allow a
    // focused Qi fallback check without taking down the Three.js scene.
    if(!gpuUnavailable&&params.get('sceneRenderer')!=='paint'&&params.get('qiRenderer')!=='canvas2d'){
      try{gpu=makeGpu(fluid,maskImage,params,quality)}catch{gpu=null}
    }
    if(gpu){mode='webgl';fluid.addEventListener('webglcontextlost',onLost);gauge.dataset.qiMaskBytes=String(gpu.maskBytes);resizeBuffers()}
    else fallback();
    try{pc=mode!=='dom'?particle.getContext('2d',{alpha:true}):null}catch{pc=null}
    publish();
  }
  function updateQuality(){
    quality=deviceRenderQuality(w,h,{slow,maxTextureSize:gpu?.maxTextureSize});
    if(gauge.dataset.qiQuality!==quality.tier)gauge.dataset.qiQuality=quality.tier;
    const dpr=quality.dpr.toFixed(3);if(gauge.dataset.qiDpr!==dpr)gauge.dataset.qiDpr=dpr;
  }
  function maskRaster(){
    if(!maskReady)return maskImage;
    if(!raster||raster.width!==bufferW||raster.height!==bufferH){
      raster??=document.createElement('canvas');raster.width=bufferW;raster.height=bufferH;
      const r=raster.getContext('2d');if(!r){raster=null;return maskImage}
      r.imageSmoothingQuality='low';r.drawImage(maskImage,0,0,bufferW,bufferH);
    }
    return raster;
  }
  function sizeParticle(){
    if(!pc||pc.isContextLost?.())return;
    if(particle.width!==bufferW)particle.width=bufferW;
    if(particle.height!==bufferH)particle.height=bufferH;
    pc.setTransform(bufferW/w,0,0,bufferH/h,0,0);
  }
  function resizeBuffers(){
    if(!w||!h)return;
    updateQuality();const dpr=pixelRatio(),W=Math.max(1,Math.round(w*dpr)),H=Math.max(1,Math.round(h*dpr));
    if(backingDpr!==dpr||bufferW!==W||bufferH!==H){frameReady=false;warmFrames=0;}
    backingDpr=dpr;bufferW=W;bufferH=H;
    if(initialized&&mode==='dom'&&!gpu&&!soft){if(fluid.width!==1)fluid.width=1;if(fluid.height!==1)fluid.height=1;gauge.dataset.qiBufferPixels='1';return;}
    // Never reset an unchanged backing store. The particle layer allocates
    // its small surface only when an actual gain or paid surge is painted.
    if(fluid.width!==W){fluid.width=W;frameReady=false}
    if(fluid.height!==H){fluid.height=H;frameReady=false}
    if(soft&&!soft.isContextLost?.())soft.setTransform(W/w,0,0,H/h,0,0);
    if(particle.width>1||particle.height>1)sizeParticle();
    const pixels=String(W*H);if(gauge.dataset.qiBufferPixels!==pixels)gauge.dataset.qiBufferPixels=pixels;
  }
  function measure(){
    if(!permitted())return false;
    const b=gauge.getBoundingClientRect();
    if(!b.width||!b.height){w=h=0;frameReady=false;show(fluid,false);publish();return false}
    if(w!==b.width||h!==b.height)frameReady=false;
    w=b.width;h=b.height;resizeBuffers();return true;
  }
  function render(now,force=false){
    if(!permitted()||!w||!h)return;
    if(soft?.isContextLost?.())abandonSoft();
    if(!moving()){
      current=target;velocity=0;gainStart=null;hideParticles();
      if(frameReady&&paintedFill===current&&paintedPalette===palette&&!force){publish();return}
    }
    let gainAge=age(gainStart,now),surgeAge=age(surgeStart,now);
    if(gainAge>=GAIN_TIME){gainStart=null;gainAge=-1}
    if(surgeAge>=(SURGE_TIME[surgeKind]??Infinity)){clearSurge();surgeAge=-1}
    const t=motion.matches?0:(now-origin)/1000;
    // Slow ambient fluid does not need another expensive FBM shader draw on
    // every particle update or on an unchanged UI balance. Redraw the
    // authoritative spring/resize/palette/empty snap immediately; otherwise
    // pace the liquid at the device's idle animation cadence.
    const paint=force||!frameReady||paintedFill!==current||paintedPalette!==palette||moving()&&ambient()&&now-lastFluid>=fluidInterval()-2;
    if(paint){
      if(gpu){try{gpu.draw(t,current,velocity,palette)}catch{fallback()}}
      if(soft){
        try{if(soft.isContextLost?.())throw Error('Qi Canvas2D context lost');paintFluid(soft,maskRaster(),w,h,t,current,palette.css)}
        catch{abandonSoft();current=target;velocity=0;gainStart=null;hideParticles();gainAge=surgeAge=-1}
      }
      if(mode==='dom'){current=target;velocity=0;gainStart=null;hideParticles();gainAge=surgeAge=-1}
      // Synchronous complete frame: the DOM material stays ready while a
      // newly resized canvas is transparent, never a cleared committed frame.
      frameReady=true;paintedFill=current;paintedPalette=palette;show(fluid,mode!=='dom');lastFluid=now;
    }
    const effect=surgeKind?'breakthrough':gainAge>=0?'gain':'idle';
    if(moving()&&(gainAge>=0||surgeAge>=0)&&pc&&mode!=='dom'){
      if(force||particle.style.visibility!=='visible'||now-lastParticles>=1000/particleHz()-2){
        try{if(pc.isContextLost?.())throw Error('Qi effects context lost');if(particle.width!==bufferW||particle.height!==bufferH)sizeParticle();paintEffects(pc,maskRaster(),w,h,current,gainAge,surgeAge,surgeKind,seq,palette.css,lowQuality());show(particle,true);lastParticles=now}
        catch{pc=null;show(particle,false)}
      }
    }else hideParticles();
    publish(effect);
  }
  function wake(immediate=false){
    if(!moving()||!w||!h||!hasAnimation())return;
    if(immediate&&timer!==null){clearTimeout(timer);timer=null}
    if(raf!==null||timer!==null)return;
    const request=()=>{timer=null;if(moving()&&raf===null)raf=requestAnimationFrame(frame)};
    const delay=immediate||!last?0:Math.max(0,frameInterval()-(performance.now()-last)-2);
    if(delay>3)timer=setTimeout(request,delay);else request();
  }
  function frame(now){
    raf=null;if(!moving()){stop();return}
    const prior=last,start=performance.now(),dt=prior?Math.min(.05,Math.max(0,(now-prior)/1000)):1/60;last=now;
    ({current,velocity}=advanceQiSpring(current,velocity,target,dt));
    render(now);
    if(!slow&&warmFrames++>8){const costly=performance.now()-start>frameInterval()*.70||prior&&now-prior>frameInterval()*2.1;slowFrames=Math.max(0,Math.min(12,slowFrames+(costly?2:-1)));if(slowFrames>=10){slow=true;resizeBuffers();render(now,true);}}
    wake();
  }
  function clearRelease(){if(releaseTimer!==null)clearTimeout(releaseTimer);releaseTimer=null;}
  function releaseIdleGpu(){
    if(permitted()||!gpu)return;
    fluid.removeEventListener('webglcontextlost',onLost);gpu.dispose(true);gpu=null;
    const replacement=newCanvas('qi-fluid-vfx');fluid.replaceWith(replacement);fluid=replacement;
    mode='dom';initialized=false;frameReady=false;gauge.dataset.qiMaskBytes='0';publish();
  }
  function shrinkBacking(){
    // Hidden gauges do not reserve a full active framebuffer or particle
    // surface. Keep only the tiny reusable context for quick navigation, and
    // retire it if the page remains out of the Abode or hidden.
    show(fluid,false);show(particle,false);frameReady=false;
    if(fluid.width!==1)fluid.width=1;if(fluid.height!==1)fluid.height=1;
    if(particle.width!==1)particle.width=1;if(particle.height!==1)particle.height=1;
    if(raster){raster.width=raster.height=1;raster=null;}
    bufferW=bufferH=1;backingDpr=0;lastFluid=lastParticles=-Infinity;gauge.dataset.qiBufferPixels='1';
    if(gpu&&releaseTimer===null)releaseTimer=setTimeout(()=>{releaseTimer=null;releaseIdleGpu()},quality.tier==='low'?4_000:12_000);
  }
  function updateStatic(){
    stop();clearEffects();current=target;velocity=0;frameReady=false;
    if(permitted()){clearRelease();if(measure()){ensure();render(performance.now(),true)}}else shrinkBacking();
    publish();
  }
  function onResize(){
    if(permitted()){clearRelease();if(measure()){ensure();render(performance.now(),!frameReady)}wake()}
  }
  function onDensity(){if(!disposed){watchDensity();onResize()}}
  function watchDensity(){
    densityMedia?.removeEventListener('change',onDensity);
    densityMedia=matchMedia('(resolution: '+(devicePixelRatio||1)+'dppx)');
    densityMedia.addEventListener('change',onDensity);
  }
  watchDensity();
  function onVisibility(){meter.reset();updateStatic();if(permitted())wake()}
  function onMotion(){meter.reset();updateStatic();wake()}
  const ro=typeof ResizeObserver==='function'?new ResizeObserver(onResize):null;
  ro?.observe(gauge);window.addEventListener('resize',onResize);
  document.addEventListener('visibilitychange',onVisibility);motion.addEventListener('change',onMotion);
  function reset(){
    active=false;meter.reset();stop();clearEffects();current=target;velocity=0;
    shrinkBacking();publish();
  }
  publish();
  return {
    observe(view,visible){
      if(disposed)return;
      const enter=Boolean(visible)&&!active,prevTarget=target;
      target=ratioOf(progress);
      if(!visible){if(active)reset();else{meter.reset();current=target;velocity=0;publish()}return}
      active=true;const snapDown=target<current||target<prevTarget;
      if(enter||snapDown||motion.matches||document.hidden){current=target;velocity=0}
      const earned=meter.observe(view,permitted()&&!motion.matches);
      if(!permitted()){updateStatic();return}
      clearRelease();
      if(enter||!w||!h||!backingDpr)measure();
      ensure();
      if(moving()&&earned&&!surgeKind){gainStart=performance.now();seq++}
      if(!moving()){current=target;velocity=0;render(performance.now());return}
      if(enter||snapDown||target===0||!frameReady||earned)render(performance.now(),enter||snapDown||!frameReady);
      publish();wake(earned||snapDown);
    },
    breakthrough(kind){
      // This kind comes exclusively from a newly paid transition event.
      // Restart rather than enqueue effects on consecutive paid actions.
      if(!permitted()||!Object.hasOwn(SURGE_TIME,kind))return;
      clearEffects();surgeKind=kind;seq++;current=target;velocity=0;
      const now=performance.now(),reduced=motion.matches;
      // Layout only this tiny decoration to restart its CSS animation even
      // for two consecutive minor transitions. No gauge resize or redraw gap.
      void feedback.offsetWidth;feedback.dataset.kind=kind;feedback.dataset.motion=reduced?'static':'active';feedback.hidden=false;
      surgeStart=moving()?now:null;
      surgeTimer=setTimeout(()=>{clearSurge();hideParticles();publish();if(permitted()&&measure())render(performance.now())},reduced?350:Math.round(SURGE_TIME[kind]*1000));
      if(measure())render(now,true);publish();wake(true);
    },
    // Visual choice only: don't alter the engine, fill, or effect timestamps.
    // There are deliberately no aspects exposed as gameplay controls yet.
    setAspect(key){
      const next=resolveQiAspect(key);
      if(disposed||next===null)return false;
      if(next===aspectKey)return true;
      aspectKey=next;palette=QI_ASPECTS[next];applyAspect();
      if(permitted()){clearRelease();if(measure()){ensure();render(performance.now(),!frameReady)}wake()}
      return true;
    },
    reset,
    dispose(){
      if(disposed)return;reset();clearRelease();disposed=true;
      ro?.disconnect();window.removeEventListener('resize',onResize);densityMedia?.removeEventListener('change',onDensity);
      document.removeEventListener('visibilitychange',onVisibility);motion.removeEventListener('change',onMotion);
      fluid.removeEventListener('webglcontextlost',onLost);fluid.removeEventListener('contextlost',onSoftLost);gpu?.dispose(true);gpu=null;
      fluid.remove();particle.remove();feedback.remove();
      for(const key of ['qiRenderer','qiFill','qiTarget','qiEffect','qiBreakthroughKind','qiMotion','qiAspect','qiQuality','qiDpr','qiBufferPixels','qiMaskBytes'])delete gauge.dataset[key];
      gauge.style.removeProperty('--qi-fallback-material');
    }
  };
}
