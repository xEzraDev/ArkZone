// Geometry is shared by WebGL and the DOM paint fallback. All city landmarks
// are measured on the original, untrimmed 1536×658 illustration, not the HUD.
export const CITY = Object.freeze({w:1536,h:658,gateX:757,deckX:1062,deckY:302});
export const RIG = Object.freeze({
  far:      { factor:.23, kind:'terrain', focalY:.47 },
  panorama: { factor:1, kind:'terrain', focalY:.42, initialCenterX:757/1536 },
  cave:     { factor:1, kind:'structure', worldX:CITY.deckX/CITY.w, worldY:CITY.deckY/CITY.h, paintedWidth:70/CITY.w, footX:.50, footY:280/289, mountX:.50, mountY:.045 },
  plaque:   { parent:'cave', kind:'attachment' },
  fore:     { factor:1.27, kind:'near flora' },
});
export const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
const fract=n=>n-Math.floor(n);
const smooth=(lo,hi,n)=>{const x=clamp((n-lo)/(hi-lo),0,1);return x*x*(3-2*x)};
const rect=(x,y,w,h)=>({x,y,w,h});
const fit=(aspect,fallback)=>Number.isFinite(aspect)&&aspect>0?aspect:fallback;
const sheetWidth=(w,h)=>Math.max(w*1.14,h*CITY.w/CITY.h);
function centerX(w,pw){return .5+(RIG.panorama.initialCenterX-.5)*smooth(1.14,2.15,pw/w);}
export function boundaries(w,h){const width=sheetWidth(w,h),cx=centerX(w,width);
  return {min:w/2-width*cx,max:width*(1-cx)-w/2};
}
export function travel(w,h){const b=boundaries(w,h);return Math.max(-b.min,b.max);}
export const SOLAR_HALF_MS=5*60*1000;
export const SOLAR_CYCLE_MS=2*SOLAR_HALF_MS;
// The session begins at dawn (.25): five minutes to dusk (.75), then five
// minutes to the next dawn. Use elapsed time, never a capped animation delta.
export function solarPhase(elapsedMs,cycleMs=SOLAR_CYCLE_MS,initialPhase=.25){
  return fract(initialPhase+(Math.max(0,elapsedMs)%cycleMs)/cycleMs);
}
export function skyAt(phase){
  const t=fract(phase), altitude=-Math.cos(2*Math.PI*t);
  const daylight=smooth(-.24,.45,altitude),twilight=1-smooth(.05,.56,Math.abs(altitude));
  // Orbit through a strip of empty parchment ABOVE the source's floating ridges.
  function orbit(p){const q=fract(p);return {x:(815+20*clamp((q-.25)/.5,0,1))/CITY.w,y:(56-14*Math.max(0,-Math.cos(2*Math.PI*q)))/CITY.h};}
  return {phase:t,altitude,daylight,twilight,sun:{...orbit(t),opacity:smooth(-.10,.20,altitude)},moon:{...orbit(t+.5),opacity:smooth(-.08,.24,-altitude)}};
}
// Ultra-wide windows trim the sheet vertically; use the uninterrupted paper
// left of the distant tower when the upper valley would be outside the stage.
export function celestialRect(city,star,cs){
  let x=city.x+city.w*star.x,y=city.y+city.h*star.y;
  if(city.y+city.h*35/CITY.h<cs*.20){x=city.x+city.w*(591/CITY.w+(star.x-825/CITY.w));y=city.y+city.h*((174-42)/CITY.h+star.y);}
  return rect(x-cs/2,y-cs/2,cs,cs);
}
export function sceneGeometry(w,h,pan=0,aspects={},time=0){
  w=Math.max(1,w);h=Math.max(1,h);const {min,max}=boundaries(w,h),reach=Math.max(-min,max),p=clamp(pan,min,max);
  const pw=sheetWidth(w,h),ph=pw*CITY.h/CITY.w;
  const farAspect=fit(aspects.far,1923/818),farWidth=Math.max(w+2*reach*RIG.far.factor+4,h*farAspect+4),farHeight=farWidth/farAspect;
  const layers={far:rect((w-farWidth)/2-p*RIG.far.factor,(h-farHeight)*RIG.far.focalY,farWidth,farHeight),
    panorama:rect(w/2-pw*centerX(w,pw)-p,(h-ph)*RIG.panorama.focalY,pw,ph)};
  const pm=layers.panorama,ca=fit(aspects.cave,618/289),cw=pw*RIG.cave.paintedWidth,ch=cw/ca,mount=RIG.cave;
  const anchorX=pm.x+pm.w*mount.worldX,anchorY=pm.y+pm.h*mount.worldY;
  const cave=layers.cave=rect(anchorX-cw*mount.footX,anchorY-ch*mount.footY,cw,ch);
  // The foot sits inside the painted platform (not on its lip or flag). Hang
  // the sign from the cave roof; never pin either of them to screen space.
  const signFootX=cave.x+cw*mount.mountX,signFootY=cave.y+ch*mount.mountY;
  // The broader original jade tablet is intentionally a little taller, but
  // its unscaled art ratio and cave-roof attachment remain invariant. A very
  // short landscape viewport may cap height rather than clip the sign above.
  const signH=Math.min(clamp(67*pw/CITY.w,76,126),Math.max(1,signFootY-4));
  const signW=signH*fit(aspects.plaque,400/879);
  layers.plaque=rect(signFootX-signW/2,signFootY-signH,signW,signH);
  const fa=fit(aspects.fore,3),near=RIG.fore.factor,fw=w+(max-min)*near+12,fh=fw/fa;
  layers.fore=rect(min*near-6-p*near+Math.sin(time*.23)*Math.min(3,w*.005),h-fh,fw,fh);
  return {w,h,reach,min,max,pan:p,layers};
}
export function withinAbode(x,y,{layers}){
  const b=layers.cave,s=layers.plaque,padX=Math.max(3,(44-s.w)/2),padY=Math.max(3,(44-s.h)/2);
  return (x>=s.x-padX&&x<=s.x+s.w+padX&&y>=s.y-padY&&y<=s.y+s.h+padY)||
    (x>=b.x+b.w*.11&&x<=b.x+b.w*.89&&y>=b.y+b.h*.15-7&&y<=b.y+b.h+7);
}
