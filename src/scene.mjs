// The painted game field is presentation only. Both render paths consume the
// same decoded WebPs, crop rectangle and ground anchor. No CDN or game clock.
const ART_BASE = new URL(import.meta.env.BASE_URL, document.baseURI);
const url = name => new URL('art/' + name + '.webp', ART_BASE).href;
const clamp = (n,lo,hi) => Math.min(hi,Math.max(lo,n));
const cssNum = (style,prop,fallback) => {
  const n = parseFloat(style.getPropertyValue(prop)); return Number.isFinite(n) ? n : fallback;
};
const fill = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:hidden;';

function picture(kind) {
  const img = new Image();
  img.alt=''; img.draggable=false; img.decoding='async';
  img.className='scene-'+kind;
  img.style.cssText='position:absolute;display:block;max-width:none;pointer-events:none;user-select:none;';
  img.src=url(kind);
  // Cached image success and 404 both settle without an unhandled rejection.
  const ready = typeof img.decode === 'function' ? img.decode() : new Promise((res,rej)=>{
    if(img.complete) img.naturalWidth ? res() : rej(new Error('Image failed'));
    else {img.addEventListener('load',res,{once:true});img.addEventListener('error',rej,{once:true});}
  });
  return {img,ready:ready.then(()=>img,()=>{img.hidden=true;img.style.display='none';return null;})};
}

export function mountLandscape(host) {
  if (!host) return ()=>{};
  const layer=document.createElement('div');
  layer.className='scene-painted-fallback';layer.style.cssText=fill;
  layer.setAttribute('aria-hidden','true');
  const bg=picture('realm'), body=picture('cultivator');
  const shadow=document.createElement('div');
  shadow.className='scene-contact';shadow.style.cssText='position:absolute;pointer-events:none;border-radius:50%;background:radial-gradient(ellipse,rgba(36,43,36,.23),rgba(40,49,40,.08) 44%,transparent 70%);';
  shadow.hidden=true;
  layer.append(bg.img,shadow,body.img);
  host.prepend(layer);
  host.dataset.renderer='paint';
  let closed=false, lost=false, shown=!document.hidden, inView=true, raf=0,timer=0;
  let px=0,py=0,dx=0,dy=0,paint=null,scene=null,renderer=null,camera=null;
  let bgmesh=null,shadowmesh=null,figure=null,geo=null;
  const materials=[],textures=[];
  const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
  const pointer = e=>{
    if(e.pointerType==='touch'||motion.matches)return;
    const r=host.getBoundingClientRect();
    if(r.width>0&&r.height>0){px=clamp((e.clientX-r.left)/r.width-.5,-.5,.5);py=clamp((e.clientY-r.top)/r.height-.5,-.5,.5);}
  };
  const leave=()=>{px=0;py=0;};
  const box=(el,x,y,w,h)=>{
    el.style.left=x+'px';el.style.top=y+'px';el.style.width=w+'px';el.style.height=h+'px';
  };
  function layout(){
    const w=host.clientWidth,h=host.clientHeight;
    if(w<1||h<1){paint=null;return;}
    const style=getComputedStyle(host);
    const aspectBg=bg.img.naturalWidth/(bg.img.naturalHeight||1)||16/9;
    const aspectBody=body.img.naturalWidth/(body.img.naturalHeight||1)||.9;
    // 2% overscan prevents exposed edges even at maximum layer drift.
    const bh=Math.max(h,w/aspectBg)*1.025,bw=bh*aspectBg;
    const bx=(w-bw)*clamp(cssNum(style,'--scene-world-x',50)/100,0,1);
    const by=(h-bh)*clamp(cssNum(style,'--scene-world-y',57)/100,0,1);
    const fh=Math.min(h*clamp(cssNum(style,'--scene-character-height',67)/100,.30,.90),
      w*.78/aspectBody);
    const fw=fh*aspectBody;
    const cx=clamp(w*cssNum(style,'--scene-character-x',50)/100,fw/2,w-fw/2);
    const foot=clamp(h*cssNum(style,'--scene-character-bottom',92)/100,fh,h);
    const sw=fw*.72,sh=Math.max(5,fh*.06);
    box(bg.img,bx,by,bw,bh);box(body.img,cx-fw/2,foot-fh,fw,fh);
    box(shadow,cx-sw/2,foot-sh*.67,sw,sh);
    shadow.hidden=!body.img.naturalWidth;
    paint={w,h,bw,bh,bx,by,fw,fh,cx,foot,sw,sh};
    if(renderer&&!lost){
      camera.left=0;camera.right=w;camera.top=h;camera.bottom=0;camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(1.75,window.devicePixelRatio||1,2500/Math.max(w,h)));
      renderer.setSize(w,h,false);
    }
    restart();
  }
  function stop(){clearTimeout(timer);cancelAnimationFrame(raf);timer=raf=0;}
  function draw(t){
    if(closed||lost||!renderer||!paint||!inView||!shown)return;
    const {w,h,bw,bh,bx,by,fw,fh,cx,foot,sw,sh}=paint;
    const still=motion.matches;
    dx=still?0:dx+(px-dx)*.2;dy=still?0:dy+(py-dy)*.2;
    const sway=still?0:Math.sin(t/12500);
    const breath=still?0:(1-Math.cos(t/1850))*.5;
    // The figure moves as one sheet, without stretching its face or clothing.
    const scale=1+breath*.003,fx=dx*w*.006+sway*.25;
    bgmesh.scale.set(bw,bh,1);bgmesh.position.set(bx+bw/2-dx*w*.005,h-by-bh/2+dy*h*.004,-2);
    shadowmesh.scale.set(sw,sh,1);shadowmesh.position.set(cx+fx,h-foot+sh*.17,-1);
    figure.scale.set(fw*scale,fh*scale,1);figure.position.set(cx+fx,h-foot+fh*scale/2+breath*.4,0);
    renderer.render(scene,camera);
    if(host.dataset.renderer!=='three'){
      layer.style.visibility='hidden';renderer.domElement.style.visibility='visible';host.dataset.renderer='three';
    }
  }
  function frame(t){
    if(closed||lost||!shown||!inView||!renderer)return;
    draw(t);
    if(!motion.matches)timer=setTimeout(()=>{raf=requestAnimationFrame(frame);},65);
  }
  function restart(){stop();if(!closed&&!lost&&shown&&inView&&renderer&&paint){raf=requestAnimationFrame(frame);}}
  function visibility(){shown=!document.hidden;restart();}
  function onLost(e){e.preventDefault();lost=true;stop();layer.style.visibility='visible';
    if(renderer)renderer.domElement.style.visibility='hidden';host.dataset.renderer='paint';}
  function onRestored(){if(closed)return;lost=false;layout();}
  // Resize or orientation changes update both compositions, even without WebGL.
  const ro=typeof ResizeObserver==='function'?new ResizeObserver(layout):null;ro?.observe(host);
  const io=typeof IntersectionObserver==='function'?new IntersectionObserver(rows=>{inView=rows[0]?.isIntersecting!==false;restart();}):null;io?.observe(host);
  if(!ro)window.addEventListener('resize',layout);
  document.addEventListener('visibilitychange',visibility);motion.addEventListener?.('change',restart);
  host.addEventListener('pointermove',pointer,{passive:true});host.addEventListener('pointerleave',leave,{passive:true});
  bg.ready.then(()=>{if(!closed)layout()});body.ready.then(()=>{if(!closed)layout()});
  layout();
  Promise.all([bg.ready,body.ready]).then(async ([back,person])=>{
    if(closed||!back||!person)return;
    const THREE=await import('three');
    if(closed)return;
    try {renderer=new THREE.WebGLRenderer({antialias:false,alpha:false,powerPreference:'low-power'});}catch{return;}
    renderer.outputColorSpace=THREE.SRGBColorSpace;
    renderer.domElement.style.cssText=fill+'display:block;visibility:hidden;';
    renderer.domElement.setAttribute('aria-hidden','true');
    renderer.domElement.addEventListener('webglcontextlost',onLost);
    renderer.domElement.addEventListener('webglcontextrestored',onRestored);
    host.appendChild(renderer.domElement);
    scene=new THREE.Scene();camera=new THREE.OrthographicCamera(0,1,1,0,.1,20);camera.position.z=5;
    geo=new THREE.PlaneGeometry(1,1);
    function plane(image,isTransparent){
      const t=new THREE.Texture(image);t.colorSpace=THREE.SRGBColorSpace;t.needsUpdate=true;textures.push(t);
      const mat=new THREE.MeshBasicMaterial({map:t,transparent:isTransparent,depthWrite:!isTransparent,toneMapped:false});
      materials.push(mat);const p=new THREE.Mesh(geo,mat);scene.add(p);return p;
    }
    bgmesh=plane(back,false);
    const shade=new THREE.ShaderMaterial({transparent:true,depthWrite:false,depthTest:false,
      vertexShader:'varying vec2 vUv; void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
      fragmentShader:'varying vec2 vUv; void main(){float r=length((vUv-.5)*2.0); float a=(1.0-smoothstep(0.0,1.0,r))*.23; gl_FragColor=vec4(.14,.17,.14,a);}'});
    materials.push(shade);shadowmesh=new THREE.Mesh(geo,shade);shadowmesh.renderOrder=1;scene.add(shadowmesh);
    figure=plane(person,true);figure.renderOrder=2;
    layout();
  }).catch(()=>{
    if(!closed){stop();lost=true;layer.style.visibility='visible';if(renderer)renderer.domElement.style.visibility='hidden';host.dataset.renderer='paint';}
  });
  return ()=>{
    closed=true;stop();ro?.disconnect();io?.disconnect();
    if(!ro)window.removeEventListener('resize',layout);
    document.removeEventListener('visibilitychange',visibility);motion.removeEventListener?.('change',restart);
    host.removeEventListener('pointermove',pointer);host.removeEventListener('pointerleave',leave);
    if(renderer){
      renderer.domElement.removeEventListener('webglcontextlost',onLost);
      renderer.domElement.removeEventListener('webglcontextrestored',onRestored);
      textures.forEach(t=>t.dispose());materials.forEach(m=>m.dispose());geo?.dispose();renderer.dispose();renderer.domElement.remove();
    }
    layer.remove();delete host.dataset.renderer;
  };
}
