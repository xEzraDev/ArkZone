import {ABODE_MASKS} from './abode-hit-masks.mjs';
export {ABODE_MASKS,HIT_ALPHA} from './abode-hit-masks.mjs';

// The generated masks contain exactly the accepted native cells. SVG uses
// the same rectangle union as the final click guard; no image canvas or
// per-frame readback is needed on even the lowest-end browser.
export function maskContains(mask,x,y){
  if(!Number.isFinite(x)||!Number.isFinite(y)||x<0||y<0||x>=mask.w||y>=mask.h)return false;
  const r=mask.rects;
  for(let i=0;i<r.length;i+=4)if(x>=r[i]&&y>=r[i+1]&&x<r[i+2]&&y<r[i+3])return true;
  return false;
}
export function maskPath(mask){
  let d='';for(let i=0;i<mask.rects.length;i+=4){
    const [l,t,r,b]=mask.rects.slice(i,i+4);
    d+=`M${l} ${t}H${r}V${b}H${l}Z`;
  }return d;
}
export const ABODE_HIT_PATHS=Object.freeze(Object.fromEntries(Object.entries(ABODE_MASKS).map(([name,mask])=>[name,maskPath(mask)])));
export function hitSource(name,rect,x,y){
  const mask=ABODE_MASKS[name];
  if(!mask||!rect||!(rect.w>0&&rect.h>0))return false;
  return maskContains(mask,(x-rect.x)*mask.w/rect.w,(y-rect.y)*mask.h/rect.h);
}
export function hitAbodeArtwork(x,y,geometry,offset=0,ready=false){
  if(!geometry||!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(offset))return false;
  if(x<0||x>geometry.w||y<0||y>geometry.h)return false;
  const worldX=x+offset;
  if(ready&&geometry.dot){
    const d=geometry.dot,dx=worldX-d.x-d.w/2,dy=y-d.y-d.h/2;
    if(dx*dx+dy*dy<=(d.w/2)**2)return true;
  }
  return ['plaque','cave','platform'].some(name=>hitSource(name,geometry[name],worldX,y));
}
