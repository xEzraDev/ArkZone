// Original scene-scale breakthrough art. World-local coordinates are in
// units of the meditator's natural-height; the origin is the seated artist's
// platform anchor. No simulation, timers, DOM measurement or extra GL context.
const TAU=2*Math.PI;
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const smooth=(a,b,t)=>{const k=clamp((t-a)/(b-a));return k*k*(3-2*k)};
const fade=(t,a,b,c,d)=>smooth(a,b,t)*(1-smooth(c,d,t));
const mix=(a,b,k)=>a+(b-a)*k;
const fract=v=>v-Math.floor(v);
const rand=(i,s)=>fract(Math.sin((i+11)*197.71+s*71.93)*43837.43517);
const PALETTES=Object.freeze({
  minor:Object.freeze({ink:'#286359',body:'#65b29f',light:'#e2fff0',veil:'#9ad9c2',spark:'#c1f2d5'}),
  major:Object.freeze({ink:'#93602d',body:'#d7a14a',light:'#fff2c0',veil:'#f0c470',spark:'#ffdb91'})
});
const ACTIVE_BOUNDS=Object.freeze({left:-.865,right:.865,top:-1.35,bottom:.13});
export function breakthroughDuration(kind,reduced=false){
  return kind==='minor'?(reduced?420:940):kind==='major'?(reduced?620:1860):0;
}
// While the one-shot is active, the foreground may expand just enough to
// contain its furthest possible brush/particle. Resting size stays unchanged.
export function breakthroughOverlayBounds(g,w,h){
  const f=g.figure,s=g.shadow,H=f.h,x=g.seat.x,y=g.seat.y;
  const left=Math.max(0,Math.floor(Math.min(f.x,s.x,x+H*ACTIVE_BOUNDS.left)-3));
  const top=Math.max(0,Math.floor(Math.min(f.y,s.y,y+H*ACTIVE_BOUNDS.top)-3));
  const right=Math.min(Math.ceil(w),Math.ceil(Math.max(f.x+f.w,s.x+s.w,x+H*ACTIVE_BOUNDS.right)+3));
  const bottom=Math.min(Math.ceil(h),Math.ceil(Math.max(f.y+f.h,s.y+s.h,y+H*ACTIVE_BOUNDS.bottom)+3));
  return {x:left,y:top,w:Math.max(1,right-left),h:Math.max(1,bottom-top)};
}
const taper=(k)=>Math.max(.065,Math.pow(Math.sin(Math.PI*clamp(k)),.65));
function path(count,fn,thinEnds=true){
  const out=[];for(let i=0;i<=count;i++){const k=i/count,p=fn(k);out.push([p[0],p[1],thinEnds?taper(k):1]);}return out;
}
const ellipse=(n,x,y,rx,ry,a,b,ends=true)=>path(n,k=>{
  const t=mix(a,b,k);return [x+rx*Math.cos(t),y+ry*Math.sin(t)];
},ends);
function stroke(out,points,width,color,alpha){
  if(points.length>1&&alpha>.001&&width>0)out.push({shape:'stroke',points,width,color,alpha:clamp(alpha)});
}
function glow(out,x,y,rx,ry,color,alpha){
  if(alpha>.001&&rx>0&&ry>0)out.push({shape:'glow',x,y,rx,ry,color,alpha:clamp(alpha)});
}
function diamond(out,x,y,r,aspect,rotation,color,alpha){
  if(alpha>.001&&r>0)out.push({shape:'diamond',x,y,r,aspect,rotation,color,alpha:clamp(alpha)});
}
function brush(out,points,width,p,alpha,halo=true){
  // A semi-transparent ink edge contrasts against the light cave painting.
  // A narrower luminous core and broad feather make a hand-painted Qi stroke,
  // not a neon line (normal blending, no full-screen additive pass).
  if(halo)stroke(out,points,width*3.3,p.veil,alpha*.14);
  stroke(out,points,width*1.38,p.ink,alpha*.72);
  stroke(out,points,width,p.body,alpha*.83);
  stroke(out,points,width*.37,p.light,alpha*.92);
}
function splitGround(rear,front,points,width,p,alpha,halo=true){
  let run=[points[0]],isFront=points[0][1]>=-.007;
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],next=b[1]>=-.007;
    if(next!==isFront){
      const k=clamp((-.007-a[1])/(b[1]-a[1])),q=[mix(a[0],b[0],k),-.007,mix(a[2],b[2],k)];
      run.push(q);brush(isFront?front:rear,run,width,p,alpha,halo);run=[q,b];isFront=next;
    }else run.push(b);
  }
  brush(isFront?front:rear,run,width,p,alpha,halo);
}
function ground(rear,front,p,t,major,low){
  const a=major?fade(t,.025,.25,1.08,1.71):fade(t,.02,.17,.53,.92);
  const arrive=smooth(0,major?.26:.17,t);
  const rx=(major?.748:.615)*mix(.73,1,arrive),ry=(major?.076:.064)*mix(.84,1,arrive);
  const y=-.007;
  glow(rear,0,y,rx*.97,ry*1.46,p.ink,a*.20);
  glow(rear,0,y,rx*.95,ry*1.22,p.veil,a*.48);
  // Two opposed expanding arcs join as the first ring is sealed.
  const sweep=TAU*mix(.06,.50,arrive),spin=(major?.35:-.19)+t*(major?.32:.7);
  for(let i=0;i<2;i++){
    const start=spin+i*Math.PI;
    splitGround(rear,front,ellipse(low?20:34,0,y,rx,ry,start,start+sweep,true),major?.012:.011,p,a*.95);
  }
  if(!major)return;
  const line=fade(t,.10,.38,1.03,1.62),inner=rx*.761;
  // Inner and outer fine double seals plus engraved arc marks.
  splitGround(rear,front,ellipse(low?42:60,0,y,inner,ry*.75,spin,spin+TAU,false),.0052,p,line*.9,false);
  splitGround(rear,front,ellipse(low?44:66,0,y,rx*1.055,ry*1.13,spin,spin+TAU,false),.0037,p,line*.66,false);
  const marks=low?9:14,markAngle=-t*.28;
  for(let i=0;i<marks;i++){
    const q=i*TAU/marks+markAngle,d=.065;
    const arr=[[rx*.82*Math.cos(q-d),y+ry*.82*Math.sin(q-d),.4],
      [rx*.95*Math.cos(q),y+ry*.95*Math.sin(q),1],
      [rx*.82*Math.cos(q+d),y+ry*.82*Math.sin(q+d),.4]];
    stroke(Math.sin(q)>0?front:rear,arr,.0048,p.light,line*.89);
    // The dark-gold body keeps glyph marks legible on the pale stone.
    stroke(Math.sin(q)>0?front:rear,ellipse(4,0,y,rx*.88,ry*.88,q-.08,q+.08),.0035,p.ink,line*.84);
  }
}
function halo(rear,p,t,major,low){
  const e=major?fade(t,.12,.48,1.12,1.75):fade(t,.03,.26,.49,.91);
  const spread=major?mix(.87,1,smooth(.12,.62,t)):mix(.74,1,smooth(.05,.43,t));
  // A cloud of warm/celadon light is behind the figure. No glow paints over
  // its face, and the wide/portrait painted art does not move.
  glow(rear,0,-.50,.615*spread,.55*spread,p.ink,e*(major?.20:.14));
  glow(rear,0,-.49,.58*spread,.54*spread,p.veil,e*(major?.54:.47));
  if(major){
    const turn=.22+t*.30,rx=.548*spread,ry=.582*spread,y=-.526;
    for(let i=0;i<4;i++){
      const a=turn+i*Math.PI/2;
      brush(rear,ellipse(low?15:23,0,y,rx,ry,a+.14,a+1.28),.0077,p,e*.93);
      stroke(rear,ellipse(low?12:20,0,y,rx*.917,ry*.917,a+.19,a+1.38),.0037,p.body,e*.70);
      const q=a+Math.PI/4;
      const px=rx*Math.cos(q),py=y+ry*Math.sin(q);
      diamond(rear,px,py,.015,1.45,q,p.light,e*.85);
      // Angular ornamental cuts outside the ring suggest a celestial seal;
      // they are abstract, not invented Chinese lettering.
      const b=ellipse(5,0,y,rx*1.035,ry*1.035,q-.085,q+.085);
      stroke(rear,b,.0045,p.light,e*.73);
    }
  }else{
    // A compact broken jade orbit rather than a full major-realm seal.
    const rx=.49*spread,ry=.43*spread,y=-.38,rot=t*.76-.20;
    for(let i=0;i<3;i++){
      const a=rot+i*TAU/3;
      brush(rear,ellipse(low?12:19,0,y,rx,ry,a,a+1.18),.009,p,e*.68);
    }
  }
}
function ribbons(rear,front,p,t,major,low){
  const count=major?(low?3:4):2,n=major?(low?26:40):(low?19:28);
  const appear=major?.16:.06,life=major?1.40:.79;
  for(let i=0;i<count;i++){
    const delay=i*(major?.071:.070),a=t-delay;
    const u=clamp((a-appear)/life),seed=rand(i,8);
    const e=fade(a,appear,appear+(major?.23:.13),appear+life*.57,appear+life);
    if(e<.001)continue;
    const lift=smooth(0,.98,u)*(major?(.53+.10*seed):(.40+.06*seed));
    const span=major?(.45+.14*rand(i,9)):(.37+.15*rand(i,9));
    const rot=i*TAU/count+(major?-.65:.15)+u*(1.80+.65*seed);
    const turns=major?(.55+.28*rand(i,11)):(.52+.22*rand(i,11));
    const angle=k=>rot+(k*turns-.21)*TAU;
    const points=path(n,k=>{
      const q=angle(k),r=(major?.57:.515)*(1-.34*k)*(1+.12*Math.sin(k*TAU+i));
      return [r*Math.cos(q)+.052*Math.sin(k*7+i+u),-.025-lift-span*k+.068*Math.sin(q)];
    }).map((v,j)=>[v[0],v[1],v[2]*(.65+.35*Math.sin(j/n*Math.PI*1.45+seed)**2)]);
    let run=[points[0]],back=true;
    const behind=(k)=>{
      const q=angle(k),xy=points[Math.round(k*n)];
      return Math.sin(q)<.08||(xy[1]<-.36&&Math.abs(xy[0])<.38);
    };
    back=behind(0);
    for(let j=1;j<points.length;j++){
      const next=behind(j/n),pt=points[j];
      run.push(pt);
      if(next!==back||j===points.length-1){
        brush(back?rear:front,run,major?(.014+.008*seed):(.012+.005*seed),p,e*(back?.85:.72));
        run=[pt];back=next;
      }
    }
  }
  if(!major)return;
  // The major release has two distinct calligraphic vapor sweeps. Unequal
  // curled tips fan away from the platform and dissolve upwards, preventing
  // the revolving strands from becoming a repetitive coil.
  const release=fade(t,.25,.46,.81,1.47),rise=smooth(.25,1.30,t);
  for(let side of [-1,1]){
    const asym=side>0?.07:0,peak=.48+.115*rise+asym,lift=.16+.32*rise;
    const q=path(low?21:32,k=>[
      side*(.37+.25*Math.sin(Math.PI*k)+.045*Math.sin(k*8+t*4)-.18*k+asym),
      -.04-lift-peak*k+.045*Math.sin(k*7+side+t*2)
    ]).map((v,j,arr)=>[v[0],v[1],v[2]*(.87+.13*Math.sin(j/arr.length*7+side))]);
    glow(rear,side*.45,-.43-.25*rise,.22,.35,p.veil,release*.20);
    brush(rear,q,.025,p,release*.82);
    if(!low){
      const filament=q.map(([x,y,k],j)=>[x+side*.047*Math.sin(j/(q.length-1)*Math.PI),y+.035,k]);
      stroke(rear,filament,.008,p.light,release*.48);
    }
  }
}
function sparks(rear,front,p,t,major,low){
  const count=major?(low?21:37):(low?9:15);
  for(let i=0;i<count;i++){
    const r0=rand(i,1),r1=rand(i,2),r2=rand(i,3),r3=rand(i,4);
    const birth=(major?.10:.05)+r0*(major?.52:.24),life=(major?.72:.40)+r1*(major?.61:.28),u=(t-birth)/life;
    if(u<=0||u>=1)continue;
    const a=fade(u,0,.14,.48,1)*(major?.95:.86),side=i%2?1:-1;
    const angle=r2*TAU+t*(.6+r3*.6);
    let x=side*(.36+.25*r2)+Math.cos(angle)*.075+side*u*.025;
    const y=-.015-(major?.98:.65)*(u*(.58+.40*r1))-.14*u*u;
    const s=(major?.0066:.0053)*(1.30+.65*r3)*mix(1,.55,u);
    const layer=(r3>.58&&Math.abs(x)>.42&&y>-.51)?front:rear;
    if(i%3===0)glow(layer,x,y,s*3.6,s*3.6,p.body,a*.47);
    diamond(layer,x,y,s,1.6+r1,angle*.31,p.spark,a*.88);
    if(i%4===0)diamond(layer,x,y,s*.38,1.42,angle*.31,p.light,a);
    if(i%5===0){
      const tail=path(5,k=>[x-side*.022*k,y+.075*k]);
      stroke(layer,tail,s*.43,p.body,a*.55);
    }
  }
}
export function sampleBreakthrough(kind,elapsed,{reduced=false,tier='balanced'}={}){
  const duration=breakthroughDuration(kind,reduced),rear=[],front=[];
  const active=duration>0&&Number.isFinite(elapsed)&&elapsed>=0&&elapsed<duration;
  if(!active)return {active:false,duration,rear,front};
  const major=kind==='major',p=PALETTES[kind],low=tier==='low';
  const t=reduced?(major?.61:.37):elapsed/1000;
  ground(rear,front,p,t,major,low);halo(rear,p,t,major,low);
  if(reduced){
    // A brief single static seal+halo frame, with neither traveling strokes
    // nor sparks. The owner of the scene stops it on its transition timer.
    return {active,duration,rear,front};
  }
  ribbons(rear,front,p,t,major,low);sparks(rear,front,p,t,major,low);
  return {active,duration,rear,front};
}

// Shared path outlines. Point width is tapered along, and the same hand-
// authored centerline is used by both renderers. No procedural art assets.
function normals(points,i){
  const a=points[Math.max(0,i-1)],b=points[Math.min(points.length-1,i+1)];
  const dx=b[0]-a[0],dy=b[1]-a[1],length=Math.hypot(dx,dy)||1;
  return [-dy/length,dx/length];
}
function canvasOutline(ctx,p,width){
  const pts=p.points;ctx.beginPath();
  for(let i=0;i<pts.length;i++){
    const [x,y,k]=pts[i],n=normals(pts,i),q=width*k;
    if(i===0)ctx.moveTo(x+n[0]*q,y+n[1]*q);else ctx.lineTo(x+n[0]*q,y+n[1]*q);
  }
  for(let i=pts.length-1;i>=0;i--){
    const [x,y,k]=pts[i],n=normals(pts,i),q=width*k;
    ctx.lineTo(x-n[0]*q,y-n[1]*q);
  }
  ctx.closePath();ctx.fill();
}
function colorAlpha(hex,a){return 'rgba('+parseInt(hex.slice(1,3),16)+','+parseInt(hex.slice(3,5),16)+','+parseInt(hex.slice(5,7),16)+','+a+')'}
function drawCanvas(ctx,primitives){
  for(const p of primitives){
    if(p.shape==='stroke'){
      ctx.fillStyle=p.color;
      // A wide low-opacity shoulder and a narrow central brush are cheaper
      // than per-segment shadows/blur and approximate GPU vertex feathering.
      ctx.globalAlpha=p.alpha*.34;canvasOutline(ctx,p,p.width);
      ctx.globalAlpha=p.alpha*.74;canvasOutline(ctx,p,p.width*.64);
    }else if(p.shape==='glow'){
      ctx.save();ctx.translate(p.x,p.y);ctx.scale(p.rx,p.ry);ctx.globalAlpha=1;
      const g=ctx.createRadialGradient(0,0,0,0,0,1);
      g.addColorStop(0,colorAlpha(p.color,p.alpha));g.addColorStop(.40,colorAlpha(p.color,p.alpha*.62));
      g.addColorStop(.76,colorAlpha(p.color,p.alpha*.13));g.addColorStop(1,colorAlpha(p.color,0));
      ctx.fillStyle=g;ctx.beginPath();ctx.arc(0,0,1,0,TAU);ctx.fill();ctx.restore();
    }else{
      ctx.save();ctx.translate(p.x,p.y);ctx.rotate(p.rotation);ctx.globalAlpha=p.alpha;ctx.fillStyle=p.color;
      ctx.beginPath();ctx.moveTo(p.r,0);ctx.lineTo(0,p.r*p.aspect);ctx.lineTo(-p.r,0);ctx.lineTo(0,-p.r*p.aspect);ctx.closePath();ctx.fill();ctx.restore();
    }
  }
}
// Caller owns clear, adaptive DPR transform, and lifetime; either draw both
// layers or the specified layer inside separate transient foreground canvases.
export function paintBreakthrough(ctx,{kind,elapsed,reduced=false,tier='balanced',g,overlay,layer}){
  const sample=sampleBreakthrough(kind,elapsed,{reduced,tier});
  if(!sample.active)return false;
  ctx.save();ctx.translate(g.seat.x-overlay.x,g.seat.y-overlay.y);ctx.scale(g.figure.h,g.figure.h);
  if(!layer||layer==='rear')drawCanvas(ctx,sample.rear);
  if(!layer||layer==='front')drawCanvas(ctx,sample.front);
  ctx.restore();return true;
}

// Exactly two batched transparent meshes on the caller's existing renderer.
// Every effect frame updates only bounded vertex ranges. No offscreen texture
// uploads, dynamic texture allocations, shader loops, lights, post-processing,
// or new WebGL contexts. Buffers are lazy: no cost on first Abode entry.
const LANES=[[-1,0],[-.60,.88],[.60,.88],[1,0]];
const MAX_VERTICES=9_500,MAX_INDICES=42_000;
const toLinear=x=>x<=.04045?x/12.92:Math.pow((x+.055)/1.055,2.4);
const colors=new Map();
function linearColor(hex){
  if(!colors.has(hex))colors.set(hex,[1,3,5].map(i=>toLinear(parseInt(hex.slice(i,i+2),16)/255)));
  return colors.get(hex);
}
function batch(T,scene,order){
  const pos=new Float32Array(MAX_VERTICES*3),col=new Float32Array(MAX_VERTICES*4),indices=new Uint16Array(MAX_INDICES);
  const geom=new T.BufferGeometry(),pa=new T.BufferAttribute(pos,3),ca=new T.BufferAttribute(col,4),ia=new T.BufferAttribute(indices,1);
  pa.setUsage(T.DynamicDrawUsage);ca.setUsage(T.DynamicDrawUsage);ia.setUsage(T.DynamicDrawUsage);
  geom.setAttribute('position',pa);geom.setAttribute('color',ca);geom.setIndex(ia);geom.setDrawRange(0,0);
  const mat=new T.MeshBasicMaterial({vertexColors:true,transparent:true,depthTest:false,depthWrite:false,side:T.DoubleSide,toneMapped:false,forceSinglePass:true});
  const mesh=new T.Mesh(geom,mat);mesh.renderOrder=order;mesh.frustumCulled=false;mesh.visible=false;scene.add(mesh);
  let nv=0,ni=0,X,Y,H,rgb,opacity,shapeCount=0;
  function vert(x,y,a){
    if(nv>=MAX_VERTICES)throw Error('Breakthrough vertex budget exceeded');
    const j=nv*3,c=nv*4;
    pos[j]=X+x*H;pos[j+1]=Y-y*H;pos[j+2]=0;
    col[c]=rgb[0];col[c+1]=rgb[1];col[c+2]=rgb[2];col[c+3]=a*opacity;
    return nv++;
  }
  function tris(...v){
    if(ni+v.length>MAX_INDICES)throw Error('Breakthrough index budget exceeded');
    indices.set(v,ni);ni+=v.length;
  }
  function strip(p){
    const first=nv;
    for(let i=0;i<p.points.length;i++){
      const [x,y,k]=p.points[i],n=normals(p.points,i),d=p.width*k;
      for(const [lane,a] of LANES)vert(x+n[0]*d*lane,y+n[1]*d*lane,a);
    }
    for(let i=0;i<p.points.length-1;i++){
      const from=first+i*LANES.length,to=from+LANES.length;
      for(let j=0;j<LANES.length-1;j++)tris(from+j,to+j,from+j+1,from+j+1,to+j,to+j+1);
    }
  }
  function disc(p){
    const n=32,steps=[[.40,.62],[.76,.13],[1,0]];
    const center=vert(p.x,p.y,1);let prev=-1;
    for(const [d,a] of steps){
      const edge=nv;
      for(let i=0;i<n;i++){const q=i*TAU/n;vert(p.x+p.rx*d*Math.cos(q),p.y+p.ry*d*Math.sin(q),a);}
      for(let i=0;i<n;i++){
        const j=(i+1)%n;
        if(prev<0)tris(center,edge+i,edge+j);else tris(prev+i,edge+i,prev+j,prev+j,edge+i,edge+j);
      }
      prev=edge;
    }
  }
  function fleck(p){
    const c=Math.cos(p.rotation),s=Math.sin(p.rotation),start=nv;
    for(const [x,y] of [[p.r,0],[0,p.r*p.aspect],[-p.r,0],[0,-p.r*p.aspect]])vert(p.x+x*c-y*s,p.y+x*s+y*c,1);
    tris(start,start+1,start+2,start,start+2,start+3);
  }
  function update(primitives,g,overlay){
    nv=ni=0;shapeCount=primitives.length;X=g.seat.x-overlay.x;Y=overlay.h-(g.seat.y-overlay.y);H=g.figure.h;
    for(const p of primitives){
      rgb=linearColor(p.color);opacity=p.alpha;
      if(p.shape==='stroke')strip(p);else if(p.shape==='glow')disc(p);else fleck(p);
    }
    geom.setDrawRange(0,ni);mesh.visible=ni>0;
    for(const [attr,count] of [[pa,nv*3],[ca,nv*4],[ia,ni]])if(count){
      attr.clearUpdateRanges();attr.addUpdateRange(0,count);attr.needsUpdate=true;
    }
  }
  function hide(){mesh.visible=false;geom.setDrawRange(0,0);nv=ni=shapeCount=0}
  return {update,hide,stats:()=>({vertices:nv,indices:ni,shapes:shapeCount}),
    dispose(){scene.remove(mesh);geom.dispose();mat.dispose()}};
}
export function createBreakthroughVFX(T,scene){
  let rear,front;
  return {
    render({kind,elapsed,reduced=false,tier='balanced',g,overlay}){
      const s=sampleBreakthrough(kind,elapsed,{reduced,tier});
      if(!s.active){rear?.hide();front?.hide();return false}
      rear??=batch(T,scene,.5);front??=batch(T,scene,2);
      rear.update(s.rear,g,overlay);front.update(s.front,g,overlay);return true;
    },
    hide(){rear?.hide();front?.hide()},
    stats(){return {rear:rear?.stats()??null,front:front?.stats()??null}},
    dispose(){rear?.dispose();front?.dispose();rear=front=null}
  };
}
