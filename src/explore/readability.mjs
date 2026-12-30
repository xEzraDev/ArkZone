// Compact authored-ink presentation only. Neither labels nor a temporary
// silhouette cue participate in combat, contact geometry, rewards or camera.
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const overlap=(a,b)=>Math.max(0,Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x))*Math.max(0,Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y));
const intersects=(a,b)=>overlap(a,b)>0;
const hpFraction=e=>e.maxHp>0?clamp(e.hp/e.maxHp,0,1):0;
const MICRO_SHIFTS=[0,-6,6,-12,12,-18,18,-24,24].flatMap(dy=>[0,-12,12,-24,24,-36,36].map(dx=>[dx,dy]));
export function screenBodyRect(sprite,variant,flip,camera){
  const f=variant.frame,s=variant.scale,k=camera.scale,p=flip?f.w-f.pivotX:f.pivotX;
  return {x:(sprite.drawX-p*s-camera.x)*k,y:(sprite.drawY-f.pivotY*s-camera.y)*k,w:f.w*s*k,h:f.h*s*k};
}
// The complete player/actual-target names get the first visual slots.
// Non-targets retain their individual HP strips without five repeated names.
// All mark anchors use stable authored label height, not a bobbing head crop.
export function planInkMarks(items,{width,height,targetId,top=0,bottom=0,previous=null}={}){
  const view={x:0,y:0,w:width,h:height},live=items.filter(v=>!v.entity.dead&&intersects(v.body,view));
  const player=live.find(v=>v.isPlayer),target=live.find(v=>!v.isPlayer&&v.entity.id===targetId);
  const distance=v=>player?Math.hypot(v.anchorX-player.anchorX,v.anchorY-player.anchorY):Infinity;
  const enemies=live.filter(v=>!v.isPlayer).sort((a,b)=>distance(a)-distance(b)||String(a.entity.id).localeCompare(String(b.entity.id)));
  const nearest=!target&&player&&enemies.length&&distance(enemies[0])<=150?enemies[0]:null;
  const oldFocus=nearest&&enemies.find(v=>v.entity.id===previous?.focusId),focus=oldFocus&&distance(oldFocus)<=170&&distance(oldFocus)<=distance(nearest)+20?oldFocus:nearest;
  const previousMarks=new Map((previous?.marks??[]).map(m=>[m.id,m]));
  const used=[],marks=[],margin=4;
  const yMin=Math.max(margin,Math.min(Math.max(0,top),height*.42)),yMax=Math.max(yMin+18,height-Math.max(margin,bottom));
  function place(v,kind){
    const full=kind!=='micro',w=full?(v.isPlayer?30:Math.max(56,Math.min(82,Math.ceil((v.nameWidth??(v.name?.length??10)*5.3)+10)))):22;
    const h=full?19:4,ax=v.anchorX,ay=v.anchorY-(full?11:4);
    const shifts=full?[[0,0],[0,-20],[-w*.72,-4],[w*.72,-4],[-w*.72,-22],[w*.72,-22],[0,-40],[0,20],[-w,0],[w,0],[-w*1.2,-16],[w*1.2,-16],[-w*1.5,0],[w*1.5,0]]:
      MICRO_SHIFTS;
    let best=null,bestCost=Infinity;const prior=previousMarks.get(v.isPlayer?'player':v.entity.id);
    for(const [dx,dy] of shifts){
      const r={x:clamp(ax+dx-w/2,margin,Math.max(margin,width-margin-w)),y:clamp(ay+dy-h/2,yMin,Math.max(yMin,yMax-h)),w,h};
      // Prioritize zero overlap, then the nearest fixed candidate. Small
      // clamped edge displacements are accounted rather than hiding HP.
      const padded={x:r.x-2,y:r.y-2,w:r.w+4,h:r.h+4};
      const conflict=used.reduce((n,u)=>n+overlap(padded,u),0);
      const ox=r.x+w/2-ax,oy=r.y+h/2-ay;
      const sticky=prior?.kind===kind ? .10*Math.hypot(ox-(prior.rect.x+prior.rect.w/2-prior.anchorX),oy-(prior.rect.y+prior.rect.h/2-prior.anchorY)):0;
      // A target plaque should never unnecessarily sit across the hero's face/robe.
      const heroOcclusion=player?overlap(r,player.body):0;
      const cost=1000*conflict+80*heroOcclusion+Math.hypot(ox,oy)+sticky;
      if(cost<bestCost){best=r;bestCost=cost;}
    }
    const mark={id:v.isPlayer?'player':v.entity.id,kind,rect:best,anchorX:ax,anchorY:ay,footX:v.footX,footY:v.footY,name:v.isPlayer?'You':v.name,health:hpFraction(v.entity),sourceHp:v.entity.hp,sourceMaxHp:v.entity.maxHp,full};
    used.push(best);marks.push(mark);return mark;
  }
  if(player)place(player,'player');
  if(target)place(target,'target');else if(focus)place(focus,'focus');
  for(const v of [...enemies].sort((a,b)=>String(a.entity.id).localeCompare(String(b.entity.id))))if(v!==target&&v!==focus)place(v,'micro');
  return {marks,targetId:target?.entity.id??null,focusId:focus?.entity.id??null,visibleActors:live.length,playerBody:player?.body??null,fullNames:marks.filter(x=>x.full).length,microHealth:marks.filter(x=>!x.full).length};
}
function inkRect(ctx,r,fill,border){ctx.fillStyle=fill;ctx.fillRect(r.x,r.y,r.w,r.h);if(border){ctx.strokeStyle=border;ctx.lineWidth=.8;ctx.strokeRect(r.x+.4,r.y+.4,r.w-.8,r.h-.8);}}
export function paintInkMarks(ctx,plan,scale){
  // One restrained actual target ground ring, no ring for the passive focus.
  const target=plan.marks.find(m=>m.kind==='target');
  if(target){ctx.save();ctx.globalAlpha=.78;ctx.strokeStyle='#d6b77c';ctx.lineWidth=1;for(const [a,b] of [[.18,Math.PI-.18],[Math.PI+.18,Math.PI*2-.18]]){ctx.beginPath();ctx.ellipse(target.footX,target.footY,20*scale,7*scale,0,a,b);ctx.stroke();}ctx.restore();}
  // Secondary health first; primary badges always get top precedence.
  for(const m of [...plan.marks].reverse()){
    const r=m.rect,dx=r.x+r.w/2-m.anchorX,dy=r.y+r.h/2-m.anchorY;
    ctx.save();ctx.globalAlpha=m.kind==='micro'&&m.health>.995?.68:1;
    if(Math.hypot(dx,dy)>8){ctx.strokeStyle='#35413790';ctx.lineWidth=.7;ctx.beginPath();ctx.moveTo(m.anchorX,m.anchorY);ctx.lineTo(r.x+r.w/2,r.y+r.h);ctx.stroke();}
    if(m.kind==='micro'){
      inkRect(ctx,r,'#26372be8',null);ctx.fillStyle='#b77d65';ctx.fillRect(r.x+1,r.y+1,(r.w-2)*m.health,2);
    }else{
      const isPlayer=m.kind==='player';inkRect(ctx,r,'#28372ce9',isPlayer?'#91ad80b8':m.kind==='target'?'#b69a68e0':'#827b60b0');
      ctx.font='600 10px system-ui,sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle=isPlayer?'#f0edcc':'#f0e3c4';ctx.fillText(m.name,r.x+r.w/2,r.y+6.5,r.w-5);
      ctx.fillStyle='#15291fe8';ctx.fillRect(r.x+3,r.y+r.h-5,r.w-6,2.5);ctx.fillStyle=isPlayer?'#9bbd84':'#bd8065';ctx.fillRect(r.x+3,r.y+r.h-5,(r.w-6)*m.health,2.5);
    }
    ctx.restore();
  }
}
function canvasScratch(){const c=document.createElement('canvas');return {canvas:c,ctx:c.getContext('2d',{alpha:true,willReadFrequently:false})};}
function reset(s,w,h){const c=s.canvas;if(c.width!==w||c.height!==h){c.width=w;c.height=h;}const x=s.ctx;x.setTransform(1,0,0,1,0,0);x.globalAlpha=1;x.globalCompositeOperation='source-over';x.clearRect(0,0,w,h);x.imageSmoothingEnabled=true;return x;}
function alphaQuad(ctx,item,left,top,dpr){const f=item.variant.frame,r=item.rect,im=item.variant.image;const x=(r.x-left)*dpr,y=(r.y-top)*dpr,w=r.w*dpr,h=r.h*dpr;
  if(item.flip){ctx.save();ctx.translate(x+w,y);ctx.scale(-1,1);ctx.drawImage(im,f.x,f.y,f.w,f.h,0,0,w,h);ctx.restore();}
  else ctx.drawImage(im,f.x,f.y,f.w,f.h,x,y,w,h);
}
// Inner source-alpha edge, masked by the union of later-drawn authentic
// front BEAST material. A crop rectangle alone never paints an x-ray. No
// readback, blur, per-pose texture or full-screen extra surface. Solid
// foreground scenery keeps natural occlusion; dead players receive no cue.
export function paintOccludedPlayerInk(ctx,player,front,scratch,bounds,dpr){
  const relevant=front.filter(v=>intersects(v.rect,player.rect)),hits=relevant.filter(v=>!v.scenery);if(!hits.length)return 0;
  const res=Math.min(2,Math.max(1,dpr)),left=bounds.x,top=bounds.y,w=Math.ceil(bounds.w*res),h=Math.ceil(bounds.h*res);
  if(w<=0||h<=0||w*h>220000)return 0;
  for(const k of ['player','front','eroded','edge'])scratch[k]??=canvasScratch();
  const p=reset(scratch.player,w,h),f=reset(scratch.front,w,h);alphaQuad(p,player,left,top,res);
  // Rebuild the visible front-beast mask in original painter order. A later
  // solid scenery pixel removes the cue; a still-later animal can cover it.
  for(const q of relevant){f.globalCompositeOperation=q.scenery?'destination-out':'source-over';alphaQuad(f,q,left,top,res);}
  function line(step,color,opacity){
    const e=reset(scratch.eroded,w,h);e.drawImage(scratch.player.canvas,0,0);e.globalCompositeOperation='destination-in';
    for(const [x,y] of [[step,0],[-step,0],[0,step],[0,-step]])e.drawImage(scratch.player.canvas,x,y);
    const c=reset(scratch.edge,w,h);c.drawImage(scratch.player.canvas,0,0);c.globalCompositeOperation='destination-out';c.drawImage(scratch.eroded.canvas,0,0);c.globalCompositeOperation='destination-in';c.drawImage(scratch.front.canvas,0,0);c.globalCompositeOperation='source-in';c.fillStyle=color;c.fillRect(0,0,w,h);
    ctx.save();ctx.globalAlpha=opacity;ctx.drawImage(scratch.edge.canvas,left,top,w/res,h/res);ctx.restore();
  }
  line(Math.max(1,Math.round(1.15*res)),'#2e3d34',.76);line(Math.max(1,Math.round(.48*res)),'#efe1b2',.66);
  return hits.length;
}
function hashId(id){let n=0;for(const c of String(id??''))n=(n*31+c.charCodeAt(0))>>>0;return n;}
export function inkNumberPosition(effect,age,mark,base,width,height,top=0,reduced=false){
  const lift=reduced?7:9+age/45,tag=hashId(effect.entityId),sign=tag%2?1:-1,offset=effect.kind==='reward'?0:sign*(12+5*(tag%3));
  const safeTop=Math.min(height-8,Math.max(9,top+5));let x=(mark?mark.rect.x+mark.rect.w/2:base[0])+offset,y=(mark?mark.rect.y:base[1])-lift;
  // If the HUD leaves no room immediately above a mark, use the open
  // adjacent lane rather than painting the number over its own plaque.
  if(mark&&y<safeTop){x=mark.rect.x+(sign>0?mark.rect.w+14:-14);y=mark.rect.y+mark.rect.h/2-(reduced?0:age/85);}
  return [clamp(x,16,width-16),clamp(y,safeTop,height-8)];
}
