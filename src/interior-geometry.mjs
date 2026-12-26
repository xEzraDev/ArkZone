// Pure geometry for the owner-approved cave and character. All art registration
// stays unchanged; only the optional transparent GPU foreground is cropped.
const ART={
  wide:{file:'cave.webp',w:1672,h:941,x:.496,y:.733,daisEnd:.85,figure:.188},
  tall:{file:'cave-portrait.jpg',w:864,h:1536,x:434/864,y:1070/1536,daisEnd:1190/1536,figure:.415}
};
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const FIGURE_ASPECT=530/580;
export const INTERIOR_BREATH_AMPLITUDE=.0035;
export const INTERIOR_BREATH_SPEED=1.12;
export function interiorGeometry(w,h,floorNeeded=0) {
  const a=w/h<1?ART.tall:ART.wide;
  const floor=Math.max(h*(w<h?.34:.435),Math.min(floorNeeded,h*.86));
  const scale=Math.max(w/a.w,h/a.h,floor/((1-a.y)*a.h)),bw=a.w*scale,bh=a.h*scale;
  const bx=clamp(w*.5-bw*a.x,w-bw,0),by=clamp(h-floor-bh*a.y,h-bh,0);
  const x=bx+a.x*bw,y=by+a.y*bh;
  const cw=Math.min(bw*a.figure,h*.53*FIGURE_ASPECT,Math.max(1,y-h*.025)*FIGURE_ASPECT),ch=cw/FIGURE_ASPECT;
  return {file:a.file,daisBottom:by+bh*a.daisEnd,room:{x:bx,y:by,w:bw,h:bh},seat:{x,y},figure:{x:x-cw*.5,y:y-ch*.995,w:cw,h:ch},
    shadow:{x:x-cw*.51,y:y-ch*.025,w:cw*1.02,h:ch*.065}};
}
// A fixed envelope contains BOTH meshes and the maximum uniform breath.
// Integer CSS bounds + transparent padding avoid moving resize allocations
// or clipping the sampled transparent edges as the sprite breathes.
export function interiorOverlayBounds(g,w,h){
  const max=1+INTERIOR_BREATH_AMPLITUDE,f=g.figure,s=g.shadow;
  const fw=f.w*max,fh=f.h*max,fx=g.seat.x-fw*.5,fy=g.seat.y-fh*.995;
  const left=Math.max(0,Math.floor(Math.min(fx,s.x)-3));
  const top=Math.max(0,Math.floor(Math.min(fy,s.y)-3));
  const right=Math.min(Math.ceil(w),Math.ceil(Math.max(fx+fw,s.x+s.w)+3));
  const bottom=Math.min(Math.ceil(h),Math.ceil(Math.max(fy+fh,s.y+s.h)+3));
  return {x:left,y:top,w:Math.max(1,right-left),h:Math.max(1,bottom-top)};
}
