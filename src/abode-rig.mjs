import {ABODE_MASKS,hitAbodeArtwork} from './abode-hit.mjs';
// The live city is now a static, complete original painting. Landmark values
// remain measured in the original 1536 x 658 logical art, regardless of
// viewport or source resolution. Desktop fits all edges; touch uses native
// horizontal bounded swipe at a complete, uniform height fit. No animated camera or elastic overscroll.
export const CITY=Object.freeze({w:1536,h:658,nativeW:3072,nativeH:1316,gateX:757,deckX:1062,deckY:302});
export const CAVE=Object.freeze({worldX:1062/1536,worldY:302/658,width:70/1536,footX:.50,footY:280/289,mountX:.50,mountY:.045,aspect:618/289});
export const PLAQUE_ASPECT=400/879;
const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
const rect=(x,y,w,h)=>({x,y,w,h});
const end=(r)=>({right:r.x+r.w,bottom:r.y+r.h});
export function containedCityGeometry(w,h,{caveAspect=CAVE.aspect,plaqueAspect=PLAQUE_ASPECT,touchScroll=false,topReserve=0}={}){
  // The host already excludes both ornamental HUD plates and safe insets.
  // Desktop contains the whole artwork. On touch, keep the whole height
  // and let bounded touch input reveal the original-width content only if necessary.
  if(!(Number.isFinite(w)&&Number.isFinite(h)&&w>0&&h>0))return null;
  if(!(Number.isFinite(caveAspect)&&caveAspect>0))caveAspect=CAVE.aspect;
  if(!(Number.isFinite(plaqueAspect)&&plaqueAspect>0))plaqueAspect=PLAQUE_ASPECT;
  const reserve=clamp(Number.isFinite(topReserve)?topReserve:0,0,h);
  const usableH=h-reserve;if(usableH<=0)return null;
  const scale=touchScroll?usableH/CITY.h:Math.min(w/CITY.w,usableH/CITY.h),iw=CITY.w*scale,ih=CITY.h*scale;
  const contentW=Math.max(w,iw),scrollMax=Math.max(0,contentW-w);
  // Top-align the painting at the actual end of the HUD overhang. A
  // separate, source-colored matte fills only the reserved strip; never
  // enlarge or obscure a single original source pixel.
  const image=rect((contentW-iw)/2,reserve,iw,ih),matte=rect((contentW-iw)/2,0,iw,reserve);
  // If a desktop/landscape viewport is wider than the complete image,
  // continue only the edge colors into the adjacent decorative matte.
  // These rectangles fill the side spaces without resizing source art.
  const leftMatte=rect(0,image.y,image.x,image.h),rightMatte=rect(image.x+image.w,image.y,contentW-image.x-image.w,image.h);
  const leftCap=rect(0,0,leftMatte.w,reserve),rightCap=rect(rightMatte.x,0,rightMatte.w,reserve);
  const anchorX=image.x+iw*CAVE.worldX,anchorY=image.y+ih*CAVE.worldY;
  const cw=iw*CAVE.width,ch=cw/caveAspect;
  const cave=rect(anchorX-cw*CAVE.footX,anchorY-ch*CAVE.footY,cw,ch);
  const mountX=cave.x+cw*CAVE.mountX,mountY=cave.y+ch*CAVE.mountY;
  // Retain the existing readable tablet wherever its mounted height permits.
  // At a very small whole-picture fit, cap it at the source top edge, rather
  // than cropping art, overlapping the HUD or displacing the sign's anchor.
  const ph=Math.min(clamp(67*scale,76,126),Math.max(0,mountY-image.y-2));
  const pw=ph*plaqueAspect,plaque=rect(mountX-pw/2,mountY-ph,pw,ph);
  const pm=ABODE_MASKS.platform;
  const platform=rect(image.x+image.w*pm.x/CITY.nativeW,image.y+image.h*pm.y/CITY.nativeH,image.w*pm.w/CITY.nativeW,image.h*pm.h/CITY.nativeH);
  const right=Math.max(end(cave).right,end(plaque).right,end(platform).right),left=Math.min(cave.x,plaque.x,platform.x);
  const bottom=Math.max(end(cave).bottom,end(plaque).bottom,end(platform).bottom),top=Math.min(cave.y,plaque.y,platform.y);
  // The native focusable button includes all three registered artworks.
  // Its box is only an accessibility/focus envelope (at least 44px where
  // possible). Pointer input is limited to the exact SVG ink silhouettes.
  const tw=Math.min(contentW,Math.max(44,right-left)),th=Math.min(h,Math.max(44,bottom-top));
  const hit=rect(clamp((left+right-tw)/2,0,contentW-tw),clamp((top+bottom-th)/2,0,h-th),tw,th);
  const d=Math.min(clamp(ph*.095,9,12),pw*.65,ph*.23);
  const dot=rect(clamp(plaque.x+pw*.87-d/2,plaque.x,plaque.x+pw-d),clamp(plaque.y+ph*.12-d/2,plaque.y,plaque.y+ph-d),d,d);
  const label=rect(plaque.x+pw*.20,plaque.y+ph*.16,pw*.60,ph*.72);
  // On a narrow phone show the civic complex and entrance together when
  // possible. If they cannot both fit, guarantee the entrance is discoverable.
  const midpoint=image.x+(CITY.gateX+CITY.deckX)*.5*scale;
  const minVisible=Math.max(0,hit.x+hit.w-w+8),maxVisible=Math.min(scrollMax,hit.x-8);
  const initialScroll=scrollMax>0?clamp(clamp(midpoint-w/2,minVisible,Math.max(minVisible,maxVisible)),0,scrollMax):0;
  return {w,h,reserve,scale,contentW,scrollMax,initialScroll,image,matte,leftMatte,rightMatte,leftCap,rightCap,cave,plaque,platform,hit,dot,label,fontSize:Math.max(1,Math.min(20,ph*.165,pw*.43))};
}
export function withinAbode(x,y,v,offset=0,ready=false){return hitAbodeArtwork(x,y,v,offset,ready)}

// No browser-native scroll physics: touch deltas and keyboard navigation
// can only change the viewport position inside the original source extent.
export function boundedCityOffset(value,reach){
  const max=Number.isFinite(reach)?Math.max(0,reach):0;
  return Number.isFinite(value)?clamp(value,0,max):0;
}

// The image geometry ends above the HUD. A separate decorative field may
// continue from that original bottom row under the menu rail, without adding
// any source pixels within or beneath the controls.
export function bottomCityMatte(v,totalHeight){
  if(!v||!Number.isFinite(totalHeight))return null;
  const y=v.image.y+v.image.h,h=Math.max(0,totalHeight-y);
  return {
    field:rect(0,y,v.contentW,h),
    edge:rect(v.image.x,y,v.image.w,h),
    left:rect(0,y,v.leftMatte.w,h),
    right:rect(v.rightMatte.x,y,v.rightMatte.w,h)
  };
}
