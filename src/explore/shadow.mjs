import {decodeCollisionMask} from './pixel-collision.mjs';

// One exact world-ground alpha mask, shared by every shadow. No walking
// terrain is inferred from artwork color; the existing immutable mask is
// the authority and no shadow can alter it. Canvas allocation is lazy.
export function makeGroundShadowMask(mask){
  const grid=decodeCollisionMask(mask),alpha=new Uint8Array(grid.width*grid.height);
  for(let y=0;y<grid.height;y++)
    for(let j=grid.offsets[y],end=grid.offsets[y+1]-1;j<end;j+=2)
      alpha.fill(255,y*grid.width+grid.data[j],y*grid.width+grid.data[j+1]);
  return {width:grid.width,height:grid.height,scale:grid.scale,alpha,runs:grid,canvas:null};
}
export function groundShadowCanvas(ground){
  if(ground.canvas)return ground.canvas;
  const canvas=document.createElement('canvas');canvas.width=ground.width;canvas.height=ground.height;
  const c=canvas.getContext('2d',{alpha:true});if(!c)throw Error('Ground shadow mask canvas unavailable');
  const image=c.createImageData(ground.width,ground.height);
  for(let i=0;i<ground.alpha.length;i++)image.data[i*4+3]=ground.alpha[i];
  c.putImageData(image,0,0);ground.canvas=canvas;return canvas;
}
export function shadowWorldRect(frame,drawX,drawY){
  const sh=frame.shadow;if(!sh)return null;
  const scale=sh.scale;
  return {x:drawX-sh.pivotX*scale,y:drawY-sh.pivotY*scale,w:sh.w*scale,h:sh.h*scale};
}
export function shadowTileBounds(camera,dpr,x,y,w,h,maxW,maxH){
  // x/y/w/h are screen CSS pixels. Snap destination to the real backing
  // pixels, and sample the world mask at exactly those pixel centers.
  const left=Math.max(0,Math.floor(x*dpr)),top=Math.max(0,Math.floor(y*dpr));
  const right=Math.min(maxW,Math.ceil((x+w)*dpr)),bottom=Math.min(maxH,Math.ceil((y+h)*dpr));
  if(right<=left||bottom<=top)return null;
  const worldStep=1/(dpr*camera.scale);
  return {left,top,width:right-left,height:bottom-top,
    worldX:camera.x+left*worldStep,worldY:camera.y+top*worldStep,worldStep};
}
// Deterministic output-pixel center spans from the exact registered RLE.
// WebKit's fractional nearest-image sampling can round at a source-texel
// edge differently from Chromium. Integer filled spans make the mask
// independent of browser image resampling, including outside-world edges.
export function groundShadowClipSpans(ground,t){
  const {data,offsets}=ground.runs,{scale}=ground;
  const W=t.width,H=t.height,step=t.worldStep;
  const centerX=i=>t.worldX+(i+.5)*step;
  const firstCenter=centerX(0),lastCenter=centerX(W-1);
  const lowerBound=target=>{
    let lo=0,hi=W;
    while(lo<hi){const mid=(lo+hi)>>>1;if(centerX(mid)<target)lo=mid+1;else hi=mid;}
    return lo;
  };
  const sourceRow=j=>Math.floor((t.worldY+(j+.5)*step)/scale);
  const rects=[];let allFull=true,prev=null;
  for(let y=0;y<H;){
    const row=sourceRow(y);let endY=y+1;
    while(endY<H&&sourceRow(endY)===row)endY++;
    const spans=[];
    if(row>=0&&row<ground.height){
      for(let k=offsets[row],end=offsets[row+1]-1;k<end;k+=2){
        const min=data[k]*scale,max=data[k+1]*scale;
        if(max<=firstCenter||min>lastCenter)continue;
        const left=lowerBound(min),right=lowerBound(max);
        if(right>left)spans.push(left,right);
      }
    }
    if(spans.length!==2||spans[0]!==0||spans[1]!==W)allFull=false;
    // Consecutive native rows with identical output spans share a single
    // rectangle, not one drawing command per texel. Fully walkable tiles
    // skip the mask composition altogether.
    if(prev&&prev.spans.length===spans.length&&prev.spans.every((v,i)=>spans[i]===v)){
      for(const r of prev.rects)r.height+=endY-y;
    }else{
      const group=[];
      for(let i=0;i<spans.length;i+=2){const r={x:spans[i],y,width:spans[i+1]-spans[i],height:endY-y};rects.push(r);group.push(r);}
      prev={spans,rects:group};
    }
    y=endY;
  }
  return {full:allFull,empty:rects.length===0,rects};
}
function ensureShadowScratch(scratch,w,h){
  const resize=(n,current)=>Math.max(current||0,2**Math.ceil(Math.log2(Math.max(n,32))));
  if(!scratch.canvas){scratch.canvas=document.createElement('canvas');scratch.canvas.width=resize(w,0);scratch.canvas.height=resize(h,0);}
  else{
    if(scratch.canvas.width<w)scratch.canvas.width=resize(w,scratch.canvas.width);
    if(scratch.canvas.height<h)scratch.canvas.height=resize(h,scratch.canvas.height);
  }
  const c=scratch.canvas.getContext('2d',{alpha:true});if(!c)throw Error('Shadow scratch unavailable');
  return c;
}
export function paintClippedShadow(ctx,scratch,ground,camera,dpr,image,sx,sy,sw,sh,x,y,w,h,alpha=1){
  const t=shadowTileBounds(camera,dpr,x,y,w,h,ctx.canvas.width,ctx.canvas.height);if(!t)return;
  const clip=groundShadowClipSpans(ground,t);if(clip.empty)return;
  const c=ensureShadowScratch(scratch,t.width,t.height);
  c.setTransform(1,0,0,1,0,0);c.globalAlpha=1;c.globalCompositeOperation='source-over';
  c.clearRect(0,0,t.width,t.height);c.imageSmoothingEnabled=true;
  c.drawImage(image,sx,sy,sw,sh,x*dpr-t.left,y*dpr-t.top,w*dpr,h*dpr);
  if(!clip.full){
    // Paint the exact half-open run coverage at integer output pixels,
    // then mask in one 1:1 operation. There is no fractional bitmap mask
    // resampling, readback, per-frame blur, or full-screen mask canvas.
    scratch.mask??={canvas:null};
    const m=ensureShadowScratch(scratch.mask,t.width,t.height);
    m.setTransform(1,0,0,1,0,0);m.globalCompositeOperation='source-over';m.globalAlpha=1;
    m.clearRect(0,0,t.width,t.height);m.fillStyle='#000';
    for(const r of clip.rects)m.fillRect(r.x,r.y,r.width,r.height);
    c.globalCompositeOperation='destination-in';c.imageSmoothingEnabled=false;
    c.drawImage(scratch.mask.canvas,0,0,t.width,t.height,0,0,t.width,t.height);
    c.globalCompositeOperation='source-over';
  }
  ctx.save();ctx.setTransform(1,0,0,1,0,0);ctx.globalAlpha=alpha;ctx.imageSmoothingEnabled=false;
  ctx.drawImage(scratch.canvas,0,0,t.width,t.height,t.left,t.top,t.width,t.height);ctx.restore();
}
