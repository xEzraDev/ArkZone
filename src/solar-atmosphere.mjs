// Renderer-neutral celestial clock, projection, and restrained painted-sky art.
// Phase 0/.25/.5/.75 = midnight/dawn/noon/dusk. A session has two exact
// five-minute halves; QA can accelerate the full orbit without changing it.
export const SOLAR_HALF_MS=300_000;
export const SOLAR_CYCLE_MS=2*SOLAR_HALF_MS;
const TAU=2*Math.PI;
const HORIZON=.42;
// Measured openings in the owner's city matte, in its original (1536x658)
// untrimmed coordinates. The full disk normally passes through one open vault
// around transit; real floating mountains are allowed to occlude other parts
// of both arcs. Select once from neutral framing; the orbit remains on the registered artwork.
const SKY_WINDOWS=[
  [620,78,31],[600,95,32],[606,161,30],[591,174,31],[562,182,32],
  [827,83,16],[827,70,20],[830,23,21],[819,23,17]
];
const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n));
const fract=n=>n-Math.floor(n);
const smooth=(lo,hi,n)=>{const f=clamp((n-lo)/(hi-lo),0,1);return f*f*(3-2*f)};
const finite=(n,fallback)=>Number.isFinite(n)?n:fallback;
// One coordinate system for both the heavens and the registered artwork.
// The standalone atmosphere fixture has no terrain, so use its viewport as
// the neutral world; camera panning still means an exact unit translation.
const worldRect=view=>{const p=view.layers?.panorama;
  return p&&p.w>0&&p.h>0?p:{x:-finite(view.pan,0),y:0,w:Math.max(1,finite(view.w,1)),h:Math.max(1,finite(view.h,1))};};

export function solarPhase(elapsedMs,cycleMs=SOLAR_CYCLE_MS,initialPhase=.25){
  const cycle=Number.isFinite(cycleMs)&&cycleMs>0?cycleMs:SOLAR_CYCLE_MS;
  return fract(finite(initialPhase,.25)+(Math.max(0,finite(elapsedMs,0))%cycle)/cycle);
}

export function skyAt(phase){
  const t=fract(finite(phase,.25)),theta=TAU*(t-.25),altitude=Math.sin(theta),east=Math.cos(theta);
  // A continuously rotating pair on opposite sides of the same sky.
  // East is the screen's right; both visible arcs travel right to left.
  const body=(x,a,lo,hi)=>({x,altitude:a,opacity:smooth(lo,hi,a)});
  const sun=body(.5+.42*east,altitude,-.11,.17);
  const moon=body(.5-.42*east,-altitude,-.12,.19);
  const daylight=smooth(-.25,.42,altitude);
  const twilight=1-smooth(.02,.55,Math.abs(altitude));
  const blueHour=(1-daylight)*twilight;
  const stars=smooth(.14,.72,-altitude);
  return {phase:t,altitude,daylight,twilight,blueHour,stars,sun,moon};
}

export function celestialSize(view){
  const side=Math.max(1,Math.min(finite(view.w,1),finite(view.h,1)));
  return Math.min(side*.5,clamp(side*.205,52,138));
}

export function celestialVault(view,size=celestialSize(view)){
  const w=Math.max(1,finite(view.w,1)),h=Math.max(1,finite(view.h,1)),p=worldRect(view),pan=finite(view.pan,0);
  const r=size*.17,horizon=p.y+p.h*HORIZON;
  const fallback={x:w*.5-pan,y:Math.min(horizon*.65,Math.max(h*.095,size*.20+3))};
  if(!view.layers?.panorama)return fallback;
  // Use neutral framing to select a clear transit corridor. Once selected it
  // is a SOURCE coordinate: camera pan translates the orb exactly as much
  // as every mountain. No tracking or slipping into a different sky gap.
  const neutralX=p.x+pan,scale=p.w/1536,sourceR=r/scale;
  let best=null;
  for(const [sx,sy,clearance] of SKY_WINDOWS){
    const x=neutralX+sx*scale,y=p.y+sy*p.h/658;
    if(x<w*.19||x>w*.81||x-r<2||x+r>w-2||y<r+3||y>horizon*.58)continue;
    const score=Math.min(1,clearance/sourceR)-.30*Math.abs(x/w-.5)-.50*Math.abs(y/h-.095);
    if(!best||score>best.score)best={x,y,score};
  }
  return best?{x:best.x-pan,y:best.y}:fallback;
}

export function celestialRect(view,body,size=celestialSize(view)){
  const p=worldRect(view),cs=Math.max(.5,finite(size,celestialSize(view))),horizon=p.y+p.h*HORIZON,zenith=celestialVault(view,cs);
  // A continuous east-to-west orbit across the ORIGINAL PANORAMA, not the
  // viewport. Both horizon endpoints and every intermediate world position
  // stay registered to the same mountain silhouettes during camera input.
  const u=clamp((finite(body.x,.5)-.08)/.84,0,1),a=clamp(((zenith.x-p.x)/p.w-.08)/.84,.1,.9),k=(1-a)/a;
  const centerX=p.x+p.w*(.08+.84*u/(u+k*(1-u)));
  const centerY=horizon-(horizon-zenith.y)*clamp(finite(body.altitude,0),-1,1);
  const x=centerX-cs/2,y=centerY-cs/2;
  // Natural mountain/structure alpha occludes the body ABOVE this horizon.
  // Only the lower orbital horizon itself clips the sprite at rise and set.
  return {x,y,w:cs,h:cs,centerX,centerY,horizon,clip:clamp((horizon-y)/cs,0,1)};
}

function canvas(w=1,h=1){const c=document.createElement('canvas');c.width=w;c.height=h;return c}
const bodies=new WeakMap(),atmospheres=new WeakMap();
function rgba(r,g,b,a){return `rgba(${r},${g},${b},${clamp(a,0,1).toFixed(4)})`}

function ellipseGlow(ctx,x,y,rx,ry,rgb,strength,middle=.27){
  if(!(rx>0&&ry>0&&strength>.0001))return;
  ctx.save();ctx.translate(x,y);ctx.scale(rx,ry);
  const gr=ctx.createRadialGradient(0,0,0,0,0,1);
  gr.addColorStop(0,rgba(...rgb,strength));gr.addColorStop(.44,rgba(...rgb,strength*middle));gr.addColorStop(1,rgba(...rgb,0));
  ctx.fillStyle=gr;ctx.fillRect(-1,-1,2,2);ctx.restore();
}

function sourceDisk(kind){
  const c=canvas(192,192),g=c.getContext('2d');if(!g)return c;
  const warm=kind==='sun',cx=96,cy=96,r=30;
  // Mineral-pigment palette: gentle cream and amber sunlight, silver/jade
  // moonlight. No large lens flares or saturated neon overlays.
  const rgb=warm?[255,213,145]:[222,236,228];
  const halo=g.createRadialGradient(cx,cy,r*.40,cx,cy,92);
  halo.addColorStop(0,rgba(...rgb,warm?.29:.22));halo.addColorStop(.29,rgba(...rgb,warm?.21:.16));
  halo.addColorStop(.62,rgba(...rgb,.065));halo.addColorStop(1,rgba(...rgb,0));
  g.fillStyle=halo;g.fillRect(0,0,192,192);
  const face=g.createRadialGradient(cx-9,cy-11,1,cx,cy,r+1);
  if(warm){
    face.addColorStop(0,'#fff5d8');face.addColorStop(.55,'#ffebba');face.addColorStop(.94,'#e8c38a');
    face.addColorStop(1,'rgba(235,197,137,.12)');
  }else{
    face.addColorStop(0,'#fff9e4');face.addColorStop(.58,'#e4ebdf');face.addColorStop(.94,'#b6c9bf');
    face.addColorStop(1,'rgba(164,184,173,.10)');
  }
  g.fillStyle=face;g.beginPath();g.arc(cx,cy,r+1,0,TAU);g.fill();
  g.save();g.beginPath();g.arc(cx,cy,r-1,0,TAU);g.clip();
  if(!warm){
    // Opposed to the sun this orb is a full moon. Ink-wash mare/crater
    // detail is fixed; do not run a lunar month in a ten-minute solar day.
    for(const [x,y,rx,ry,a] of [[87,83,8,5,.19],[105,94,7,8,.16],[83,106,4,7,.12],[102,116,6,3,.18],[112,82,3,2,.12]]){
      ellipseGlow(g,x,y,rx,ry,[107,139,140],a,.52);
    }
  }else{
    ellipseGlow(g,105,109,18,13,[226,167,96],.10,.55);
  }
  // Quiet paper-grain detail survives close inspection without flickering.
  let seed=warm?1081:2027;
  for(let i=0;i<83;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;const x=66+(seed/4294967296)*60;
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;const y=66+(seed/4294967296)*60;
    g.fillStyle=warm?'rgba(177,132,91,.045)':'rgba(109,133,128,.055)';g.fillRect(x,y,.7,.7);
  }
  g.restore();
  return c;
}

// One canvas per body in the existing scene depth slots. The underlying
// original texture is cached; only the last tiny horizon mask is repainted.
export function createCelestialArt(kind){
  const source=sourceDisk(kind==='sun'?'sun':'moon'),art=canvas(source.width,source.height),g=art.getContext('2d');
  g?.drawImage(source,0,0);bodies.set(art,{source,g,rows:art.height});return art;
}
export function clipCelestialArt(art,fraction){
  const state=bodies.get(art);if(!state?.g)return false;
  const rows=Math.round(clamp(finite(fraction,0),0,1)*art.height*2)/2;
  if(rows===state.rows)return false;
  const g=state.g;g.clearRect(0,0,art.width,art.height);
  if(rows>0){
    g.save();g.beginPath();g.rect(0,0,art.width,rows);g.clip();g.drawImage(state.source,0,0);g.restore();
  }
  state.rows=rows;return true;
}

// Stable, sparse sky points. Position and phase never depend on wall clock,
// random reads, visibility changes, or how often RAF ran while panning.
const STARS=(()=>{let seed=5719;const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
  return Array.from({length:31},(_,i)=>({x:.035+.93*rnd(),y:.035+.34*rnd(),r:.60+.63*rnd(),a:.29+.39*rnd(),phase:rnd()*TAU,bright:i%9===0}));
})();

export function createAtmosphereArt(){const art=canvas(),g=art.getContext('2d');atmospheres.set(art,{g,key:''});return art}

// Draw one transparent atmospheric layer behind the mountain masks, above
// the clean parchment plane. Cache locally: a 600s orbit does not need a
// new full-viewport texture upload every RAF. The sun and moon still move
// continuously on their independent, much smaller meshes.
export function atmosphereClear(sky){
  // At broad sunny midday the atmospheric texture is genuinely transparent.
  // Pan, phase and ornamental twinkle must not repeatedly upload empty pixels.
  return sky.daylight>=1&&sky.twilight<=.0001&&sky.blueHour<=.001&&sky.stars<=.001;
}
export function paintAtmosphere(art,view,sky,motionTime=0,reduced=false,{worldSpace=false,maxSize=1024,phaseSteps=2048}={}){
  const state=atmospheres.get(art);if(!state?.g)return false;
  const w=Math.max(1,finite(view.w,1)),h=Math.max(1,finite(view.h,1)),p=worldRect(view);
  // The live game registers the sky canvas to the complete original world.
  // Moving the camera moves that ONE texture with every source silhouette,
  // rather than CPU-repainting it and uploading a viewport on every input.
  // The standalone educational/QA canvas retains viewport-space behavior.
  const ox=worldSpace?p.x:0,oy=worldSpace?p.y:0,W=worldSpace?p.w:w,H=worldSpace?p.h:h;
  const dpr=Math.min(1,Math.max(32,maxSize)/Math.max(W,H)),cw=Math.max(1,Math.round(W*dpr)),ch=Math.max(1,Math.round(H*dpr));
  const clear=atmosphereClear(sky),tick=reduced||sky.stars<=.001?0:Math.floor(Math.max(0,finite(motionTime,0))*.75);
  const key=clear?`clear:${cw}:${ch}`:[cw,ch,Math.round(sky.phase*phaseSteps),worldSpace?'world':p.x.toFixed(3),p.y.toFixed(3),p.w.toFixed(3),p.h.toFixed(3),w,h,tick,reduced?1:0].join(':');
  if(key===state.key)return false;
  state.key=key;
  if(art.width!==cw)art.width=cw;if(art.height!==ch)art.height=ch;
  const g=state.g;g.setTransform(cw/W,0,0,ch/H,0,0);g.clearRect(0,0,W,H);
  if(clear)return true;
  const size=celestialSize(view),sun=celestialRect(view,sky.sun,size),moon=celestialRect(view,sky.moon,size);
  const night=1-sky.daylight,hz=p.y+p.h*HORIZON;
  // Keep the existing visible-viewport grade even if the world is taller;
  // draw its gradient at the corresponding position in the registered sky.
  const base=g.createLinearGradient(0,-oy,0,h-oy);
  base.addColorStop(0,rgba(26,42,71,.21*night));base.addColorStop(.44,rgba(51,68,83,.115*night));
  base.addColorStop(.78,rgba(76,88,90,.05*night));base.addColorStop(1,rgba(83,93,94,.025*night));
  g.fillStyle=base;g.fillRect(0,0,W,H);
  ellipseGlow(g,sun.centerX-ox,hz-oy,p.w*.64,p.h*.22,[227,155,100],.31*sky.twilight,.51);
  ellipseGlow(g,sun.centerX-ox,hz-p.h*.03-oy,p.w*.39,p.h*.16,[248,199,139],.18*sky.twilight,.42);
  if(sky.blueHour>.001)ellipseGlow(g,p.x+p.w*.52-ox,p.y+p.h*.04-oy,p.w*.90,p.h*.48,[73,106,145],.17*sky.blueHour,.55);
  ellipseGlow(g,moon.centerX-ox,moon.centerY-oy,size*1.35,size*1.10,[187,215,222],.11*night*sky.moon.opacity,.38);
  if(sky.stars>.001){
    g.save();g.beginPath();g.rect(0,-oy,W,hz*.94);g.clip();
    for(const star of STARS){
      const x=p.x+p.w*star.x-ox,y=p.y+p.h*star.y-oy;
      const pulse=reduced?1:.90+.10*Math.sin(tick*.44+star.phase),a=star.a*sky.stars*pulse;
      // Subpixel points remain legible on a small, low-end atmosphere canvas.
      const r=worldSpace?Math.max(star.r,.43/dpr):star.r;
      if(star.bright)ellipseGlow(g,x,y,r*2.35,r*2.35,[208,224,218],a*.20,.35);
      g.fillStyle=rgba(227,235,223,a);g.beginPath();g.arc(x,y,r,0,TAU);g.fill();
    }
    g.restore();
  }
  return true;
}

// Shared above-world grade: the original ink textures retain contrast at
// night, with muted cool moonlight and warm directional twilight. The
// expensive sky canvas remains below the mountain/structure layers.
export function terrainGrade(sky,view,{worldSpace=false}={}){
  const n=1-sky.daylight,tw=sky.twilight;
  const p=worldRect(view),sun=celestialRect(view,sky.sun),moon=celestialRect(view,sky.moon),ox=worldSpace?p.x:0,oy=worldSpace?p.y:0;
  const px=v=>v.toFixed(2)+'px',radius=`${px(p.w*.8)} ${px(p.h*.75)}`;
  // Same shared grade, anchored to the world on live scenes: the compositor
  // translates its cached color wash rather than redrawing a giant gradient.
  const y=screen=>((screen-oy)/p.h*100).toFixed(4)+'%',h=Math.max(1,finite(view.h,1));
  const low=worldSpace?' '+y(0):'',mid=worldSpace?y(h*.58):'58%',end=worldSpace?' '+y(h):'';
  return `radial-gradient(ellipse ${radius} at ${px(sun.centerX-ox)} ${px(sun.horizon-oy)},${rgba(223,155,101,.21*tw)},${rgba(239,184,125,.045*tw)} 38%,transparent 72%), radial-gradient(ellipse ${radius} at ${px(moon.centerX-ox)} ${px(moon.centerY-oy)},${rgba(166,197,211,.10*n*sky.moon.opacity)},transparent 65%), linear-gradient(180deg,${rgba(29,45,76,.71*n)}${low},${rgba(35,48,70,.45*n)} ${mid},${rgba(23,40,61,.36*n)}${end})`;
}
