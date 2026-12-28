// No-WebGL path: sample the same Unity choreography and verified RGBA atlas.
// Only the small core is shaded on CPU. Rear motion is source-over textured
// quads; expensive per-pixel distortion belongs to the optional GPU material.
const SAT=x=>Math.min(1,Math.max(0,x)),ease=(a,b,x)=>{x=SAT((x-a)/(b-a));return x*x*(3-2*x)};
const band=(x,a,w)=>Math.exp(-Math.pow((x-a)/w,2));
function surface(w,h,read=false){const c=document.createElement('canvas');c.width=w;c.height=h;
 const ctx=c.getContext('2d',{alpha:true,willReadFrequently:read});if(!ctx)throw Error('Canvas unavailable');return [c,ctx]}
function pixels(im,x,y,w,h){const [c,ctx]=surface(w,h,true);ctx.drawImage(im,x,y,w,h,0,0,w,h);const data=ctx.getImageData(0,0,w,h);c.width=c.height=1;return data}
function renderCore(target,core,noise,cloth,clock){
 const {image,data}=target,radius=core.r;
 const rgb=core.color,div=core.divinity??0,t=clock,nx=.055*Math.cos(t*.91),ny=.045*Math.sin(t*.83);
 // Source native texel centers. A hard local cap and a registered native
 // robe crop bound every displacement. Alpha can never escape the abdomen.
 for(let y=0,n=0;y<60;y++)for(let x=0;x<60;x++,n+=4){
   const dx=x+.5-30,dy=30-y-.5,px=dx/radius,py=dy/radius,r=Math.hypot(px,py);
   if(r>=1||Math.hypot(dx,dy)>=29.5){data[n+3]=0;continue}
   const th=Math.atan2(py,px),z=Math.sqrt(1-r*r),light=SAT(-.42*px+.40*py+.815*z);
   const ang=th+r*(2.2+.72*div)-t*.64+.18*Math.sin(th*3+r*8-t*2.2),rr=r+.035*Math.sin(th*5+r*9-t*3);
   const ix=Math.max(0,Math.min(255,(128+127*Math.cos(ang)*rr)|0)),iy=Math.max(0,Math.min(255,(128-127*Math.sin(ang)*rr)|0));
   const flow=.64*noise[(iy*256+ix)*4]/255+.36*(.5+.5*Math.sin(th*3-r*10+t*1.9));
   const shell=band(r,.80+.036*Math.sin(th*4-t*2.2)+.022*Math.sin(th*7+t*1.8),.084)*(.54+.46*flow);
   const stream=Math.pow(.5+.5*Math.sin(th*3+r*11-t*3.1+.84*Math.sin(th*4-r*7+t*2.4)),2.5)*ease(.10,.24,r)*(1-ease(.74,.92,r));
   const caustic=band(flow,.57+.085*Math.sin(th*3+t*1.6+r*4),.09)*ease(.08,.24,r)*(1-ease(.7,.91,r));
   const nd=Math.hypot(px-nx,py-ny),nucleus=band(nd,0,.155),halo=band(nd,0,.305),shade=band(r,.65,.11),fres=Math.pow(1-z,1.75);
   const lotus=ease(.31,.95,div)*band(r,.425+.165*Math.cos((th-t*.24+.19*Math.sin(r*5+t*.68))*6),.068);
   const pearl=SAT(nucleus*.87+halo*.22+lotus*.36),strength=.16*z+.19*shade+.61*shell+.26*fres+.39*stream+.31*caustic+.48*halo+.78*nucleus+.40*lotus;
   const warp=(.55+.9*flow)*z*.85,ox=Math.max(1,Math.min(58,Math.round(x+px*warp))),oy=Math.max(1,Math.min(58,Math.round(y-py*warp))),cn=(oy*60+ox)*4;
   const lens=.12*z*(1-ease(.72,.97,r))*(1-.78*nucleus);
   for(let k=0;k<3;k++){
     let color=rgb[k]*(.42+.39*light+.22*flow)+.29*shell+.20*stream+.15*caustic+.12*lotus;
     color=color*(1-pearl)+(k===0?1:k===1?.995:.975)*pearl;
     data[n+k]=255*SAT(color*(1-lens)+cloth[cn+k]/255*lens);
   }
   data[n+3]=255*Math.min(.56,core.alpha*SAT(strength*.83)*(1-ease(.86,1,r)));
 }
 target.ctx.putImageData(image,0,0);
}
export function createDivineFallback(canvas,{atlas,guard,figure,module}){
 const ctx=canvas.getContext('2d',{alpha:true});if(!ctx)return {unsupported:true};
 const [nativeMask,mx]=surface(530,580,true);mx.drawImage(guard,0,0);const d=mx.getImageData(0,0,530,580);
 for(let i=0;i<d.data.length;i+=4){d.data[i+3]=d.data[i];d.data[i]=d.data[i+1]=d.data[i+2]=0}
 mx.putImageData(d,0,0);
 const noise=pixels(atlas,0,256,256,256).data,cloth=pixels(figure,235,369,60,60).data;
 const [small,smallCtx]=surface(60,60);const image=smallCtx.createImageData(60,60);const center={image,data:image.data,ctx:smallCtx};
 const [matte,matteCtx]=surface(1,1);let guardKey='',coreKey='';
 const tiles=new Map();
 function tile(id,color){
   const c=color.map(v=>Math.round(31*SAT(v))),key=id+':'+c.join('/');
   if(tiles.has(key))return tiles.get(key);
   // Render medium-resolution sprite tints lazily; capped independent of
   // the number of realms or paid events in a session.
   const [s,b]=surface(144,144);b.drawImage(atlas,(id%4)*256,(id>>2)*256,256,256,0,0,144,144);
   b.globalCompositeOperation='multiply';b.fillStyle='rgb('+c.map(v=>Math.round(255*v/31)).join(',')+')';b.fillRect(0,0,144,144);
   b.globalCompositeOperation='destination-in';b.drawImage(atlas,(id%4)*256,(id>>2)*256,256,256,0,0,144,144);
   if(tiles.size>=64){const old=tiles.keys().next().value;tiles.get(old).width=1;tiles.delete(old)}
   tiles.set(key,s);return s;
 }
 function render(a){
   const f=a.figureRect,o=a.overlay,w=canvas.width,h=canvas.height,dx=w/o.w,dy=h/o.h,sx=f.w/530,sy=f.h/580;
   const pose=module.sampleUnityDivineFrame(a),core=pose.core;ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,w,h);
   if(a.burst){
     ctx.save();ctx.setTransform(dx*sx,0,0,dy*sy,(f.x-o.x)*dx,(f.y-o.y)*dy);
     const top=Math.max(-72.5,(2/dy-f.y)/sy),bottom=Math.min(577.1,(a.hudTop-f.y)/sy);
     ctx.beginPath();ctx.rect(-280.2,top,1090.4,Math.max(0,bottom-top));ctx.clip();
     for(const q of pose.rear){if(!(q.alpha>.003))continue;ctx.save();ctx.translate(q.x,q.y);ctx.rotate(q.rotation);ctx.globalAlpha=SAT(q.alpha);ctx.drawImage(tile(q.cell,q.color),-q.w/2,-q.h/2,q.w,q.h);ctx.restore()}
     ctx.restore();
     // Build the dilated physical AA silhouette once for this figure/crop.
     // Source cells are never read back from the gameplay framebuffer.
     const key=[w,h,o.x,o.y,f.x,f.y,f.w,f.h,dx,dy].join('|');
     if(key!==guardKey){
       matte.width=w;matte.height=h;
       for(const gx of [-2,0,2])for(const gy of [-2,0,2])matteCtx.drawImage(nativeMask,(f.x-o.x)*dx+gx,(f.y-o.y)*dy+gy,f.w*dx,f.h*dy);
       guardKey=key;
     }
     ctx.globalCompositeOperation='destination-out';ctx.drawImage(matte,0,0);ctx.globalCompositeOperation='source-over';
   }else if(guardKey){matte.width=matte.height=1;guardKey=''}
   if(core&&core.alpha>.001){
     const clock=core.clock??a.idleTime,quant=a.reduced?clock:Math.floor(clock*24)/24;
     const k=[quant,core.r.toFixed(1),core.alpha.toFixed(2),core.color.map(v=>Math.round(v*96))].join('|');
     if(k!==coreKey){coreKey=k;renderCore(center,core,noise,cloth,quant)}
     ctx.setTransform(dx,0,0,dy,0,0);ctx.drawImage(small,f.x-o.x+235*sx,f.y-o.y+369*sy,60*sx,60*sy);
   }
   return pose;
 }
 return {render,dispose(){tiles.forEach(c=>{c.width=c.height=1});tiles.clear();nativeMask.width=matte.width=small.width=1}};
}
