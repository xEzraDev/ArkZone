import {preparedArt,decodeImage} from './asset-loading.mjs';
// The dais is registered to two different paintings, not a fixed point on the
// screen. The decoded cave stays as the permanent painted backdrop; the optional
// WebGL overlay and DOM foreground share one cover transform and sprite foot.
const base=new URL('art/interior/',new URL(import.meta.env.BASE_URL,document.baseURI));
const ART={
  wide:{file:'cave.webp',w:1672,h:941,x:.496,y:.733,daisEnd:.85,figure:.188},
  // Owner-supplied portrait painting, measured directly in native source pixels.
  tall:{file:'cave-portrait.jpg',w:864,h:1536,x:434/864,y:1070/1536,daisEnd:1190/1536,figure:.415}
};
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const FIGURE_ASPECT=530/580;
export function interiorGeometry(w,h,floorNeeded=0) {
  const a=w/h<1?ART.tall:ART.wide;
  // The long cultivation HUD now sits on the platform just below the seated
  // figure, not beyond the platform's front edge. Reframe the original image
  // uniformly around the same painted seat, reserving room beneath the feet.
  // On narrow or compact screens the measured controls take priority.
  const floor=Math.max(h*(w<h?.34:.435),Math.min(floorNeeded,h*.86));
  const scale=Math.max(w/a.w,h/a.h,floor/((1-a.y)*a.h)),bw=a.w*scale,bh=a.h*scale;
  const bx=clamp(w*.5-bw*a.x,w-bw,0);
  const by=clamp(h-floor-bh*a.y,h-bh,0);
  const x=bx+a.x*bw,y=by+a.y*bh;
  const cw=Math.min(bw*a.figure,h*.53*FIGURE_ASPECT,Math.max(1,y-h*.025)*FIGURE_ASPECT),ch=cw/FIGURE_ASPECT;
  return {file:a.file,daisBottom:by+bh*a.daisEnd,room:{x:bx,y:by,w:bw,h:bh},seat:{x,y},figure:{x:x-cw*.5,y:y-ch*.995,w:cw,h:ch},
    shadow:{x:x-cw*.51,y:y-ch*.025,w:cw*1.02,h:ch*.065}};
}
async function load(file,name) {
  const url=new URL(file,base).href;
  const img=preparedArt(url) ?? await decodeImage(url);
  img.className=name;
  return img;
}
function pos(el,r){const st=el.style;st.left=r.x+'px';st.top=r.y+'px';st.width=r.w+'px';st.height=r.h+'px';}
function shadowCanvas(){
  const c=document.createElement('canvas');c.width=c.height=128;const g=c.getContext('2d'),r=g.createRadialGradient(64,64,0,64,64,64);
  r.addColorStop(0,'rgba(43,44,31,.30)');r.addColorStop(.52,'rgba(44,40,30,.14)');r.addColorStop(1,'rgba(44,40,30,0)');
  g.fillStyle=r;g.fillRect(0,0,128,128);return c;
}
export function mountInterior(host,{hud=null}={}) {
  const reduce=matchMedia('(prefers-reduced-motion: reduce)'),cache=new Map(),texes=new Map(),meshes=[],mats=[];
  const paint=document.createElement('div'),shadow=document.createElement('div');
  paint.className='interior-paint';shadow.className='interior-shadow';paint.append(shadow);host.append(paint);
  host.dataset.renderer='paint';host.dataset.sceneAssets='loading';
  let active=false,disposed=false,g,w=0,h=0,stackH=-1,figure,background,wanted='',rev=0;
  let T,renderer,scene,cam,quad,contextLost=false,gpuAttempted=false,frameId=0,last=0,age=0;
  let modelReady=false,paintReady=false,needsRender=true,paintedFile='',gpuW=0,gpuH=0;
  const measure=()=>{const b=host.getBoundingClientRect();return {W:b.width,H:b.height,stack:hud?.offsetHeight??0}};
  const picture=(file,cls)=>{if(!cache.has(file))cache.set(file,load(file,cls));return cache.get(file)};
  const stop=()=>{cancelAnimationFrame(frameId);frameId=0;last=0};
  const wake=()=>{if(!disposed&&active&&!document.hidden&&modelReady&&!frameId)frameId=requestAnimationFrame(frame)};
  // Keep the original decoded cave visible at all times. WebGL is only an
  // optional transparent foreground; a bad texture or context must never
  // replace the entire cave with its black clear color.
  const wantedPaint=()=>{
    paint.style.visibility='visible';shadow.style.visibility='visible';
    if(figure)figure.style.visibility='visible';
    if(renderer)renderer.domElement.style.visibility='hidden';
    host.dataset.renderer='paint';
  };
  const wantedGPU=()=>{
    shadow.style.visibility='hidden';figure.style.visibility='hidden';
    renderer.domElement.style.visibility='visible';host.dataset.renderer='three';
  };
  function gpuTexture(im) {
    let t=texes.get(im);if(!t){t=new T.Texture(im);t.colorSpace=T.SRGBColorSpace;t.minFilter=T.LinearMipmapLinearFilter;t.generateMipmaps=true;t.needsUpdate=true;texes.set(im,t)}return t;
  }
  async function initGPU(){
    if(gpuAttempted||new URLSearchParams(location.search).get('sceneRenderer')==='paint')return;gpuAttempted=true;
    try{
      T=await import('three');if(disposed)return;
      renderer=new T.WebGLRenderer({alpha:true,antialias:false,powerPreference:'low-power'});
      if(renderer.getContext().getContextAttributes()?.alpha!==true)throw Error('Transparent foreground unavailable');
      renderer.setClearColor(0x000000,0);
      renderer.outputColorSpace=T.SRGBColorSpace;renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.75));
      const canvas=renderer.domElement;canvas.className='interior-webgl';canvas.setAttribute('aria-hidden','true');canvas.style.visibility='hidden';host.append(canvas);
      canvas.addEventListener('webglcontextlost',lost);canvas.addEventListener('webglcontextrestored',restored);
      scene=new T.Scene();cam=new T.OrthographicCamera(0,w,h,0,.1,5);cam.position.z=2;quad=new T.PlaneGeometry(1,1);
      // Do not upload either large cave illustration to this GPU at all. Only
      // the character and shadow are rendered above the DOM painting.
      for(const [i,image] of [shadowCanvas(),figure].entries()){
        const m=new T.MeshBasicMaterial({map:gpuTexture(image),transparent:true,depthTest:false,depthWrite:false,toneMapped:false});
        const mesh=new T.Mesh(quad,m);mesh.renderOrder=i;scene.add(mesh);mats.push(m);meshes.push(mesh);
      }
      gpuSize();needsRender=true;wake();
    }catch{contextLost=true;wantedPaint()}
  }
  function lost(e){e.preventDefault();contextLost=true;wantedPaint();needsRender=true;wake()}
  function restored(){contextLost=false;gpuSize(true);needsRender=true;wake()}
  function gpuSize(force=false){
    if(!renderer||!cam)return;
    // A CSS-only 100% canvas can scale an old framebuffer when the host
    // resizes, before the camera has caught up. Match its display dimensions
    // to the actual viewport used by the renderer; hand off only after drawing.
    wantedPaint();
    if(!force&&gpuW===w&&gpuH===h)return;
    renderer.setSize(w,h,true);gpuW=w;gpuH=h;
    cam.right=w;cam.top=h;cam.updateProjectionMatrix();
  }
  function applyLayout(){
    if(!g||!figure||!background)return;
    pos(background,g.room);pos(shadow,g.shadow);pos(figure,g.figure);
    host.dataset.characterX=g.seat.x.toFixed(2);host.dataset.characterY=g.seat.y.toFixed(2);
    needsRender=true;wake();
  }
  async function layout() {
    if(!active||disposed)return;
    const {W,H,stack}=measure();if(!W||!H)return;
    if(W===w&&H===h&&stack===stackH&&g&&wanted===g.file&&paintedFile===g.file&&modelReady){needsRender=true;wake();return}
    w=W;h=H;stackH=stack;g=interiorGeometry(w,h,hud?stack+16:0);
    wantedPaint();gpuSize();
    if(hud) {
      hud.style.setProperty('--stack-height',stack+'px');
      hud.style.setProperty('--dais-bottom',g.daisBottom+'px');
      hud.style.setProperty('--seat-bottom',g.seat.y+'px');
    }
    const newFile=g.file;
    if(newFile!==wanted||newFile!==paintedFile||!modelReady){
      if(newFile===wanted&&rev&&host.dataset.sceneAssets==='loading')return;
      wanted=newFile;paintReady=false;host.dataset.sceneAssets='loading';const current=++rev;
      try {
        const [bg,person]=await Promise.all([picture(newFile,'interior-background'),picture('meditator.webp','interior-meditator')]);
        if(disposed||current!==rev)return;
        background=bg;figure=person;paint.replaceChildren(background,shadow,figure);
        modelReady=true;paintedFile=newFile;
        host.dataset.painting=newFile;
        applyLayout();initGPU();
        // A network load alone does not guarantee the fallback was composited.
        // Publish readiness after decoded pixels have been laid out and painted.
        requestAnimationFrame(()=>requestAnimationFrame(()=>{
          if(!disposed&&current===rev){
            paintReady=true;host.dataset.sceneAssets='ready';needsRender=true;wake();
          }
        }));
      }catch{if(!disposed&&current===rev){host.dataset.sceneAssets='unavailable';wantedPaint()}}
    }else applyLayout();
  }
  function move(mesh,r){mesh.position.set(r.x+r.w*.5,h-r.y-r.h*.5,0);mesh.scale.set(r.w,r.h,1)}
  function frame(t) {
    frameId=0;if(!active||document.hidden||disposed||!modelReady)return;
    if(!needsRender && t-last<40){if(!reduce.matches)wake();return}
    // Recheck the actual host layout before making a GPU frame visible. A
    // resize may happen after booking a frame but before ResizeObserver fires.
    const {W,H,stack}=measure();
    if(W!==w||H!==h||stack!==stackH){wantedPaint();layout();return}
    if(!g||paintedFile!==g.file)return;
    const dt=last?Math.min(.08,(t-last)/1000):0;last=t;age+=dt;
    const scale=1+(reduce.matches?0:.0035*Math.sin(age*1.12));
    // Breathe uniformly around the seated hem. Independent x/y scaling
    // stretches the original drawing, especially during the first handoff.
    // Paint and WebGL use the same natural aspect and fixed foot anchor.
    figure.style.transform='scale('+scale+')';
    if(renderer&&meshes.length===2&&!contextLost&&paintReady){
      const r=g.figure,fw=r.w*scale,fh=r.h*scale;
      move(meshes[0],g.shadow);move(meshes[1],{x:g.seat.x-fw*.5,y:g.seat.y-fh*.995,w:fw,h:fh});
      try {renderer.render(scene,cam);wantedGPU()}
      catch{contextLost=true;wantedPaint()}
    }
    needsRender=false;
    if(!reduce.matches)wake();
  }
  function visibility(){stop();if(!document.hidden){needsRender=true;wake()}}
  function motionChange(){needsRender=true;wake()}
  const ro=typeof ResizeObserver==='function'?new ResizeObserver(layout):null;
  if(ro){ro.observe(host);if(hud)ro.observe(hud)}else window.addEventListener('resize',layout);
  reduce.addEventListener('change',motionChange);document.addEventListener('visibilitychange',visibility);
  return {
    setActive(yes){active=yes;stop();if(yes){layout();needsRender=true;wake()}},
    dispose(){disposed=true;active=false;rev++;stop();ro?.disconnect();window.removeEventListener('resize',layout);reduce.removeEventListener('change',motionChange);document.removeEventListener('visibilitychange',visibility);
      if(renderer){renderer.domElement.removeEventListener('webglcontextlost',lost);renderer.domElement.removeEventListener('webglcontextrestored',restored);renderer.domElement.remove()}
      texes.forEach(t=>t.dispose());mats.forEach(m=>m.dispose());quad?.dispose();renderer?.dispose();paint.remove()}
  };
}
