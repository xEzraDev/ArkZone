// Figure-local texels match the authored Unity sprite (top-left origin).
// Keep registration independent of viewport, DPR and the current Qi HUD.
export const SOURCE_WIDTH=530,SOURCE_HEIGHT=580;
export const CORE=Object.freeze({x:265,y:399,bound:30});
export const UNITY_VFX_ART=Object.freeze(['art/vfx/divine-atlas.png','art/vfx/meditator-guard.png']);
export const tierOf=index=>Number.isInteger(index)&&index>0?Math.min(8,Math.ceil(index/10)):0;
export function divineDuration(kind,reduced=false){
  return kind==='minor'?(reduced?850:2400):kind==='major'?(reduced?1150:4500):0;
}
export function registerReceipt(paid,previousSequence){
  if(!paid||!Number.isSafeInteger(paid.sequence)||paid.sequence<=previousSequence||
    !Number.isInteger(paid.fromIndex)||!Number.isInteger(paid.toIndex)||
    paid.fromIndex<0||paid.toIndex>80||paid.toIndex!==paid.fromIndex+1)return null;
  const fromTier=tierOf(paid.fromIndex),toTier=tierOf(paid.toIndex);
  if(paid.kind!==(fromTier===toTier?'minor':'major'))return null;
  return {kind:paid.kind,fromTier,toTier,sequence:paid.sequence};
}
// The active crop is constant for the event: no canvas reallocations as
// quads rotate or expand. A resting core needs only its ~60-texel diameter.
export function effectBounds(f,w,h,paid){
  const sx=f.w/SOURCE_WIDTH,sy=f.h/SOURCE_HEIGHT;
  const local=paid?[-281,-73,811,578]:[CORE.x-CORE.bound,CORE.y-CORE.bound,CORE.x+CORE.bound,CORE.y+CORE.bound];
  const l=Math.max(0,Math.floor(f.x+local[0]*sx)-2),t=Math.max(0,Math.floor(f.y+local[1]*sy)-2);
  const r=Math.min(w,Math.ceil(f.x+local[2]*sx)+2),b=Math.min(h,Math.ceil(f.y+local[3]*sy)+2);
  return {x:l,y:t,w:Math.max(1,r-l),h:Math.max(1,b-t)};
}
export function advanceEffectDeadline(deadline,now,period,force=false){
  if(force||!deadline)return now+period;
  if(now+.8<deadline)return deadline;
  return deadline+Math.max(1,Math.floor((now+.8-deadline)/period)+1)*period;
}
