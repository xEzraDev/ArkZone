// Passive income is simulated elsewhere. This observer consumes balance changes only:
// opening a room, spending Qi, or changing realms never fabricates a gain.
export function createGainMeter() {
  let last=null, realm=null, remainder=0;
  function reset(){last=null;realm=null;remainder=0;}
  return {reset,observe(view,visible) {
    const amount=view.qi, rate=view.realm.qiPerSecond, tier=view.realm.name;
    if(!visible||!view.hasCultivated||!Number.isFinite(amount)||!Number.isFinite(rate)||rate<=0){reset();return false}
    if(last===null||realm!==tier||amount<last){last=amount;realm=tier;remainder=0;return false}
    const diff=amount-last;last=amount;
    if(!diff)return false;
    remainder+=diff;
    if(remainder+1e-9<rate)return false;
    remainder=Math.max(0,remainder%rate);
    return true; // coalesce a delayed tick into one visual, never a queue
  }};
}
const clamp01=n=>Math.min(1,Math.max(0,n));
const smooth=t=>t*t*(3-2*t);
// Compact 2D particles stay registered to the responsive HUD in both Three.js and
// the no-WebGL painted path. No render loop runs between receipt events.
export function mountQiGainVfx(gauge,progress){
  const meter=createGainMeter(),motion=matchMedia('(prefers-reduced-motion: reduce)');
  const canvas=document.createElement('canvas');canvas.className='qi-gain-vfx';canvas.setAttribute('aria-hidden','true');
  gauge.append(canvas);
  let c=null,id=null,pulse=null,sequence=0;
  function stop(){
    if(id!==null)cancelAnimationFrame(id);id=null;pulse=null;
    if(c){c.save();c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,canvas.width,canvas.height);c.restore()}
    canvas.style.visibility='hidden';
  }
  const reset=()=>{meter.reset();stop()};
  function begin(){
    if(motion.matches||document.hidden||!gauge.isConnected)return;
    const b=canvas.getBoundingClientRect(),p=progress.getBoundingClientRect();
    if(!b.width||!p.width)return;
    if(!c)c=canvas.getContext('2d',{alpha:true});if(!c)return;
    const dpr=Math.max(1,Math.min(devicePixelRatio||1,2)),W=Math.round(b.width*dpr),H=Math.round(b.height*dpr);
    if(canvas.width!==W||canvas.height!==H){canvas.width=W;canvas.height=H}
    c.setTransform(W/b.width,0,0,H/b.height,0,0);
    const y=p.top-b.top+p.height*.50,x=p.left-b.left+p.width*clamp01(progress.value/progress.max);
    pulse={start:null,w:b.width,h:b.height,x,y,side:++sequence%2?1:-1};canvas.style.visibility='visible';
    if(id===null)id=requestAnimationFrame(frame);
  }
  function frame(time){
    id=null;
    if(!pulse||motion.matches||document.hidden){stop();return}
    if(pulse.start===null)pulse.start=time;
    const s=pulse,t=(time-s.start)/840;
    c.clearRect(0,0,s.w,s.h);if(t>=1){stop();return}
    // Three ink-wash filaments gather above the changing fill edge. The heads
    // lead short tapering tails, converge into the reservoir and leave one ring.
    for(let i=0;i<3;i++){
      const f=clamp01((t-i*.055)/.66);if(f<=0||f>=1)continue;
      const direction=(i===1?-1:1)*s.side;
      const startX=Math.min(s.w-5,Math.max(5,s.x+direction*(15+6*i)));
      const startY=s.y-29-i*2;
      const cx=(s.x+startX)*.5+(direction*15),cy=startY+2+i;
      const point=k=>{const u=smooth(clamp01(k)),v=1-u;return [v*v*startX+2*v*u*cx+u*u*s.x,v*v*startY+2*v*u*cy+u*u*s.y]};
      const a=Math.min(1,f*7,(1-f)*7)*(.95-i*.12);
      for(let j=0;j<7;j++){
        const k=f-(6-j)*.035;if(k<=0)continue;
        const [ax,ay]=point(k-.035),[bx,by]=point(k);
        c.beginPath();c.moveTo(ax,ay);c.lineTo(bx,by);
        c.strokeStyle=i===1?'#aa8852':'#60968b';c.lineCap='round';c.lineWidth=.55+j*.21;c.globalAlpha=a*(j+1)/8;c.stroke();
      }
      const [hx,hy]=point(f);c.beginPath();c.arc(hx,hy,1.4,0,Math.PI*2);
      c.fillStyle=i===1?'#ffdf9b':'#ddf6db';c.globalAlpha=a;c.fill();
    }
    if(t>.57){
      const k=clamp01((t-.57)/.43);c.globalAlpha=(1-k)*.72;c.strokeStyle='#d5b579';c.lineWidth=1.45*(1-k)+.35;
      c.beginPath();c.ellipse(s.x,s.y,2+9*k,1.5+3.3*k,0,0,Math.PI*2);c.stroke();
      c.globalAlpha=(1-k)*.9;c.fillStyle='#fff1b9';c.beginPath();c.arc(s.x,s.y,1.6*(1-k)+.45,0,Math.PI*2);c.fill();
    }
    c.globalAlpha=1;id=requestAnimationFrame(frame);
  }
  const onVis=()=>{if(document.hidden)reset()};
  const onPref=()=>{if(motion.matches)reset()};
  document.addEventListener('visibilitychange',onVis);motion.addEventListener('change',onPref);
  return {observe(view,visible){if(meter.observe(view,visible&&!document.hidden&&!motion.matches))begin()},reset,dispose(){
    reset();document.removeEventListener('visibilitychange',onVis);motion.removeEventListener('change',onPref);canvas.remove();
  }};
}
