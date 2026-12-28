// Web adapter for the ArkZone Unity's native BreakthroughEffect mesh. No game
// state, frame clock, RNG state, texture fetches or renderer dependency here.
// Coordinates are original figure texels, top left; widths are full extents.
const W=530,H=580,SEAT=.995*H,TAU=2*Math.PI;
const sat=x=>Math.max(0,Math.min(1,x));
const mix=(x,y,t)=>x+(y-x)*t;
const ease=(a,b,t)=>{const u=sat((t-a)/(b-a));return u*u*(3-2*u);};
const fade=(t,a,b,c,d)=>ease(a,b,t)*(1-ease(c,d,t));
const burstEase=u=>1-(1-sat(u))**3;
const tier=v=>Math.min(8,Math.max(0,Math.trunc(v)||0));
const quant=x=>Math.round(sat(x)*255)/255;
const rgbMix=(a,b,t)=>a.map((x,i)=>quant(mix(x,b[i],t)));
const palette=(...v)=>Object.freeze(Array.from({length:5},(_,i)=>
  Object.freeze(v.slice(i*3,i*3+3).map(x=>x/255))));
// ink, pigment, highlight, veil, ember. Only realm 0 at the *source*
// of a transition uses the neutral gray palette rather than warming to gold.
const P=[
  palette(100,91,72,195,187,161,255,249,225,219,211,188,245,236,208),
  palette(22,89,65,36,220,143,221,255,229,113,248,185,225,255,231),
  palette(24,75,128,29,161,250,211,245,255,105,211,255,178,237,255),
  palette(142,79,22,255,170,39,255,251,214,255,222,114,255,237,152),
  palette(94,43,150,180,93,255,248,223,255,217,149,255,241,199,255),
  palette(32,39,125,85,99,243,203,223,255,66,214,220,153,246,239),
  palette(133,33,59,244,67,106,255,222,232,255,148,164,255,190,203),
  palette(53,86,160,165,213,255,247,253,255,198,229,255,92,167,255),
  palette(171,121,85,255,242,193,255,255,248,208,195,255,165,247,233),
];
const NEUTRAL=palette(91,97,106,174,179,183,244,247,249,205,214,224,231,238,246);
function rand(i,salt){
  let v=(Math.imul(i+1,0x9e3779b9)+Math.imul(salt,0x85ebca6b))|0;
  v=Math.imul(v^(v>>>16),0x7feb352d);
  v=Math.imul(v^(v>>>15),0x846ca68b);
  return ((v^(v>>>16))&65535)/65536;
}
function idleCore(i,clock){
  const d=i/8, breath=.5+.5*Math.sin(clock*3.2+.3);
  return {x:265,y:399,r:21.2+3.8*d+breath*.80,cell:4,clock,divinity:d,
    color:i===0?NEUTRAL[1]:rgbMix(P[i][1],P[i][2],.12),
    alpha:(i===0?.45:.53+.16*d)*(.94+.06*breath)};
}
function mixCore(a,b,u){
  return {...b,r:mix(a.r,b.r,u),alpha:mix(a.alpha,b.alpha,u),
    divinity:mix(a.divinity,b.divinity,u),color:rgbMix(a.color,b.color,u)};
}
export function sampleUnityDivineFrame({realmTier=0,idleTime=0,tier:quality='balanced',reduced=false,burst=null}={}){
  const low=quality==='low',rear=[];
  const isBurst=burst && (burst.kind==='minor'||burst.kind==='major');
  const major=!!isBurst&&burst.kind==='major';
  const length=major?(reduced?1.15:4.50):(reduced?.85:2.40);
  const elapsed=isBurst?Math.max(0,Number(burst.elapsed)||0):0;
  const active=isBurst&&elapsed<length;
  const idleClock=.73+(reduced?0:Math.max(0,idleTime)*.44);
  if(!active)return {rear,core:idleCore(tier(realmTier),idleClock),major:false,time:0,divinity:tier(realmTier)/8};
  const t=reduced?(major?2.35:1.35):elapsed;
  const from=tier(burst.fromTier),to=tier(burst.toTier),d=to/8;
  const hold=major?1.62:.96,end=major?3.26:1.84;
  const blend=(!major||reduced)?1:ease(.95*.83,1.62*.90,t);
  const sceneD=mix(from/8,d,blend);
  // If the caller doesn't retain a restart pose, infer the beginning clock
  // from this view's advancing idle time rather than resetting the Dantian.
  const startClock=burst.coreClockAtPlay??(.73+(reduced?0:Math.max(0,idleTime-elapsed)*.44));
  const clock=startClock+t*.60;
  const oldCore=idleCore(from,clock),newCore=idleCore(to,clock);
  const prev=burst.coreFrom?mixCore(burst.coreFrom,oldCore,reduced?1:ease(0,.20,t)):oldCore;
  const core=mixCore(prev,newCore,(major||reduced)?blend:ease(0,.20,t));
  if(!major&&!reduced){
    const tiny=ease(.06,.23,t)*(1-ease(.42,.80,t));
    core.r+=tiny*.35;core.alpha=Math.min(.77,core.alpha+tiny*.035);
  }
  const finish=reduced?1:1-ease(end,(major?4.5:2.4)-.035,t);
  function quad(cell,x,y,sx,sy,angle,color,opacity){
    if(opacity<=.004||sx<=0||sy<=0||rear.length>=(low?25:40))return;
    const co=Math.cos(angle),si=Math.sin(angle);
    const dx=Math.abs(co*sx)+Math.abs(si*sy),dy=Math.abs(si*sx)+Math.abs(co*sy);
    if(x+dx<-.94||x-dx>.94||y+dy<-.008||y-dy>1.12)return;
    rear.push({x:W/2+H*x,y:SEAT-H*y,w:2*H*sx,h:2*H*sy,rotation:-angle,cell,color,alpha:quant(opacity)});
  }
  function oldGather(p,a){
    const inward=ease(.025,.95*.89,t),rx=mix(.82,.52,inward),ry=mix(.57,.46,inward),y=.48+.03*Math.sin(t*3.2);
    quad(3,0,y,rx,ry,.045*Math.sin(t*2.1),p[1],a*.87);
    quad(0,0,y,rx*.93,ry*.92,-t*.10,p[3],a*.49);
    quad(6,0,.13,mix(.73,.53,inward),.16,0,p[1],a*.66);
    if(!low)quad(1,0,.13,.62,.15,.03,p[2],a*.36);
    for(let i=0;i<(low?6:11);i++){
      const aa=rand(i,31),b=rand(i,32),c=rand(i,33),u=(t-.02-aa*.24)/(.55+.24*b);
      if(u<=0||u>=1)continue;
      const side=i%2===0?-1:1,move=u*u;
      const x=mix(side*(.65+.14*c),side*.23,move)+side*.045*Math.sin(u*TAU+i);
      const y=mix(.18+.69*b,.17+aa*.17,move)+.035*Math.sin(u*Math.PI);
      const alpha=fade(u,0,.13,.68,1)*a,size=(.018+.009*c)*(1-.3*move);
      quad(2,x,y,size,size,0,p[1],alpha*.95);
      if(!low&&i%3===0)quad(5,x,y,size*.44,size*1.65,side*.96,p[2],alpha*.62);
    }
  }
  function opening(p){
    for(let i=0;i<(low?1:2);i++){
      const u=(t-.95*.87-i*.19)/(1.12-i*.12);
      if(u<=0||u>=1)continue;
      const r=mix(.27,.90-i*.06,burstEase(u)),a=fade(u,0,.10,.48,1)*finish*(i===0?.80:.47);
      quad(1,0,.39,r,.80*r,.05*i,i===0?p[1]:p[2],a);
    }
  }
  function formation(p,a,open,still){
    if(a<=.004)return;
    const phase=still?0:t*.18,breath=still?0:.5+.5*Math.sin(t*(major?3.4:4.4));
    const rx=mix(major?.32:.37,major?.69+.13*d:.53+.08*d,open)*(1+.018*breath);
    const ry=mix(major?.34:.37,major?.57+.045*d:.48+.035*d,open),y=major?.48:.43;
    if(!still&&!low)quad(0,0,y,rx*1.035,ry*1.025,0,p[0],a*(major?.28:.18));
    quad(0,0,y,rx,ry,0,p[1],a*(major?.91:.69));
    quad(3,0,y,rx*.92,ry*.99,.035*Math.sin(phase*3.4),p[3],a*(major?.76:.55));
    quad(6,0,.14,mix(.38,major?.68+.10*d:.53+.06*d,open),major?.185:.145,0,p[1],a*(major?.79:.63));
    if(major){
      const r=(.25+.14*d)*(.58+.42*open);
      quad(6,0,.70,r,r,phase,p[2],a*(.42+.35*d));
      if(to>=5)quad(7,0,.55,(.50+.10*d)*open,(.41+.035*d)*open,-phase*.80,p[4],a*(.53+.16*d));
      if(to>=7)quad(6,0,.84,(.18+.045*d)*open,(.18+.035*d)*open,-phase*1.45,p[4],a*(.71+.14*d));
    }else if(!still&&to>=4)quad(6,0,.67,(.21+.08*d)*open,(.21+.05*d)*open,-phase,p[2],a*(.39+.14*d));
  }
  function motes(p,a,open){
    if(a<=.004||open<.14)return;
    const n=major?(low?6+Math.floor(to/4):9+Math.floor(to/2)):(low?3:5+Math.floor(to/3));
    const radius=major?.65+.10*d:.49+.08*d,visible=ease(.16,.70,open);
    for(let i=0;i<n;i++){
      const seed=rand(i,81),j=rand(i,82),angle=TAU*i/n+t*(major?.53:.69)+(seed-.5)*.21;
      const x=Math.sin(angle)*radius*(.90+.12*j),y=(major?.48:.43)+Math.cos(angle)*(major?.49:.40)*(.94+.07*j);
      const glow=.64+.36*Math.sin(t*(3.1+seed)+i*1.64),s=(major?.023:.018)*(1+.30*d+.19*j);
      const alpha=a*visible*(.61+.30*glow);
      quad(2,x,y,s,s,0,i%3===0?p[4]:p[2],alpha);
      if(!low&&major&&i%4===0)quad(5,x,y,s*.46,s*1.7,-angle,p[1],alpha*.55);
    }
  }
  if(finish>.004){
    const old=from===0?NEUTRAL:P[from],p=P[to];
    if(reduced)formation(p,1,1,true);
    else if(major){
      const a=fade(t,.015,.30,.95*.78,1.62*.89)*(1-blend*.85)*finish;
      if(a>.004)oldGather(old,a);
      const open=ease(.95*.86,hold,t),reveal=ease(.95*.86,hold*.94,t)*finish;
      if(reveal>.004){
        const col=blend===1?p:old.map((c,i)=>rgbMix(c,p[i],blend));
        opening(col); formation(col,reveal,burstEase(open),false);motes(col,reveal,open);
      }
    }else{
      const a=ease(.018,.24,t)*finish,open=burstEase(ease(.10,hold,t));
      formation(p,a,open,false);motes(p,a,open);
    }
  }
  return {rear,core,major,time:t,divinity:sceneD};
}
