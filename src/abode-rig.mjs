// Geometry is shared by WebGL and the DOM paint fallback. All city landmarks
// are measured on the original, untrimmed 1536×658 illustration, not the HUD.
export const CITY = Object.freeze({w:1536,h:658,gateX:757,deckX:1062,deckY:302});
export const RIG = Object.freeze({
  far:      { factor:.23, kind:'sky' },
  distant:  { factor:.78, kind:'floating shrines', crop:[345,0,585,300] },
  panorama: { factor:1, kind:'terrain', focalY:.42, initialCenterX:757/1536 },
  cave:     { factor:1, kind:'structure', worldX:CITY.deckX/CITY.w, worldY:CITY.deckY/CITY.h, paintedWidth:70/CITY.w, footX:.50, footY:280/289, mountX:.50, mountY:.045 },
  plaque:   { parent:'cave', kind:'attachment' },
  cityNear: { factor:1.14, kind:'connected near mountain islands', west:[0,0,490,658], east:[810,0,1536,658] },
  deck:     { factor:1, kind:'interactive original platform', x:965, y:250, w:186, h:142 },
  fore:     { factor:1.27, kind:'near flora' },
});
export const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
const smooth=(lo,hi,n)=>{const x=clamp((n-lo)/(hi-lo),0,1);return x*x*(3-2*x)};
const rect=(x,y,w,h)=>({x,y,w,h});
const fit=(aspect,fallback)=>Number.isFinite(aspect)&&aspect>0?aspect:fallback;
const sheetWidth=(w,h)=>Math.max(w*1.14,h*CITY.w/CITY.h);
function centerX(w,pw){return .5+(RIG.panorama.initialCenterX-.5)*smooth(1.14,2.15,pw/w);}
export function boundaries(w,h){const width=sheetWidth(w,h),cx=centerX(w,width);
  return {min:w/2-width*cx,max:width*(1-cx)-w/2};
}
export function travel(w,h){const b=boundaries(w,h);return Math.max(-b.min,b.max);}
export {solarPhase,skyAt,celestialRect,celestialSize,SOLAR_HALF_MS,SOLAR_CYCLE_MS} from './solar-atmosphere.mjs';
export function sceneGeometry(w,h,pan=0,aspects={},time=0){
  w=Math.max(1,w);h=Math.max(1,h);const {min,max}=boundaries(w,h),reach=Math.max(-min,max),p=clamp(pan,min,max);
  const pw=sheetWidth(w,h),ph=pw*CITY.h/CITY.w;
  // All decomposed textures share the original untrimmed design coordinates.
  // The clean paper and distant cutouts move more slowly than the city.
  const origin=w/2-pw*centerX(w,pw),top=(h-ph)*RIG.panorama.focalY;
  const scale=pw/CITY.w,plane=factor=>rect(origin-p*factor,top,pw,ph);
  // Native cropped textures stay registered in the full untrimmed source.
  // The two foreground island crops share a virtual near-plane translation,
  // not a changed aspect or independent stretch; its source edges remain
  // outside the viewport even when the near translation reaches a clamp.
  const crop=(plane,[x0,y0,x1,y1])=>rect(plane.x+x0*scale,plane.y+y0*scale,(x1-x0)*scale,(y1-y0)*scale);
  const layers={far:plane(RIG.far.factor),distant:crop(plane(RIG.distant.factor),RIG.distant.crop),panorama:plane(1)};
  const nearest=clamp(origin-p*RIG.cityNear.factor,w-pw,0),nearPlane=rect(nearest,top,pw,ph);
  layers.cityNear=nearPlane; // logical reference only, not an uploaded texture
  layers.cityNearWest=crop(nearPlane,RIG.cityNear.west);
  layers.cityNearEast=crop(nearPlane,RIG.cityNear.east);
  const pm=layers.panorama,deck=RIG.deck;
  layers.deck=rect(pm.x+deck.x*scale,pm.y+deck.y*scale,deck.w*scale,deck.h*scale);
  const ca=fit(aspects.cave,618/289),cw=pw*RIG.cave.paintedWidth,ch=cw/ca,mount=RIG.cave;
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
