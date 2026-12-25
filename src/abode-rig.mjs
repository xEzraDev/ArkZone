// Single authored 2.5D rig, in CSS pixels. The native and painted renderers use
// these very same rectangles, registration points, and camera travel limits.
export const RIG = Object.freeze({
  far:      { factor: .23, kind:'terrain', focalY:.47 },
  panorama: { factor: 1, kind:'terrain', focalY:.46, initialCenterX:.580 },
  cave:     { factor: 1, kind:'structure', worldX:.697, worldY:.646, paintedWidth:.249, footX:.49, footY:.71, mountX:.558, mountY:.351 },
  plaque:   { parent:'cave', kind:'attachment' },
  fore:     { factor:1.27, kind:'near flora' },
});
export const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
const fract=n=>n-Math.floor(n);
const smooth=(lo,hi,n)=>{const x=clamp((n-lo)/(hi-lo),0,1);return x*x*(3-2*x)};
const rect=(x,y,w,h)=>({x,y,w,h});
const fit=(aspect,fallback)=>Number.isFinite(aspect)&&aspect>0?aspect:fallback;
function sheetWidth(w,h){
  // In portrait, do not 'cover' a tall screen with an extremely wide scroll:
  // that zooms into a single hall and hides its neighbouring floating islands.
  return Math.max(w*1.45,Math.min(h*2.95,w*3.02));
}
export function boundaries(w,h){const width=sheetWidth(w,h),cx=RIG.panorama.initialCenterX;
  return {min:Math.min(-1,w/2-width*cx+2),max:Math.max(1,width*(1-cx)-w/2-2)};
}
export function travel(w,h){const b=boundaries(w,h);return Math.max(-b.min,b.max);}
export function solarPhase(date){return (date.getHours()*3600000+date.getMinutes()*60000+date.getSeconds()*1000+date.getMilliseconds())/86400000;}
export function skyAt(phase){
  const t=fract(phase), altitude=-Math.cos(2*Math.PI*t);
  const daylight=smooth(-.24,.45,altitude),twilight=1-smooth(.05,.56,Math.abs(altitude));
  function orbit(p){const q=fract(p);return {x:.14+.72*clamp((q-.25)/.5,0,1),y:.42-.27*Math.max(0,-Math.cos(2*Math.PI*q))};}
  return {phase:t,altitude,daylight,twilight,sun:{...orbit(t),opacity:smooth(-.10,.20,altitude)},moon:{...orbit(t+.5),opacity:smooth(-.08,.24,-altitude)}};
}
export function sceneGeometry(w,h,pan=0,aspects={},time=0){
  w=Math.max(1,w);h=Math.max(1,h); const {min,max}=boundaries(w,h),reach=Math.max(-min,max),p=clamp(pan,min,max), mid=w/2;
  function cover(id,a){const {factor,focalY}=RIG[id],iw=Math.max(w+2*reach*factor+4,h*a+4),ih=iw/a;
    return rect((w-iw)/2-p*factor,(h-ih)*focalY,iw,ih);}
  const pw=sheetWidth(w,h),ph=pw/fit(aspects.panorama,2.9);
  const layers={far:cover('far',fit(aspects.far,2.9)),panorama:rect(mid-pw*RIG.panorama.initialCenterX-p,(h-ph)*RIG.panorama.focalY,pw,ph)};
  const pm=layers.panorama,ca=fit(aspects.cave,1.4),cw=pw*RIG.cave.paintedWidth,ch=cw/ca;
  // An authored empty pocket on the scroll. This is NOT a screen coordinate:
  // foreground rock and cave share the terrain's camera factor exactly.
  const anchorX=pm.x+pm.w*RIG.cave.worldX,anchorY=pm.y+pm.h*RIG.cave.worldY;
  const cave=layers.cave=rect(anchorX-cw*RIG.cave.footX,anchorY-ch*RIG.cave.footY,cw,ch);
  const pa=fit(aspects.plaque,.27),signH=Math.min(ch*.56,Math.max(77,ch*.245)),signW=signH*pa;
  // One mount expressed in cave-local coordinates, not a camera/HUD anchor.
  const mount=RIG.cave;
  layers.plaque=rect(cave.x+cw*mount.mountX-signW/2,cave.y+ch*mount.mountY-signH,signW,signH);
  const fa=fit(aspects.fore,3),near=RIG.fore.factor,fw=w+(max-min)*near+12,fh=fw/fa;
  // The generated foreground is a full-width painting (ink is cut at both
  // canvas ends). Overscan by total possible parallax rather than exposing a
  // severed corner/tree edge in mid-air when the player moves the camera.
  layers.fore=rect(min*near-6-p*near+Math.sin(time*.23)*Math.min(3,w*.005),h-fh*.89,fw,fh);
  return {w,h,reach,min,max,pan:p,layers};
}
export function withinAbode(x,y,{layers}){
  const b=layers.cave,s=layers.plaque;
  return (x>=s.x-5&&x<=s.x+s.w+5&&y>=s.y-5&&y<=s.y+s.h+5)||
    (x>=b.x+b.w*.25&&x<=b.x+b.w*.71&&y>=b.y+b.h*.30&&y<=b.y+b.h*.90);
}
