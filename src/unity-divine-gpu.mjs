// Bounded GPU playback of the Unity-authored source atlas and plasma field.
// One rear batch in painter order + one independently guarded front organ.
import {sampleUnityDivineFrame} from './unity-divine-choreography.mjs';
import {divineVert,divineCoreFrag,divineRearFrag} from './unity-divine-material.mjs';
export {sampleUnityDivineFrame};

function uploadedTexture(T,image){
  const t=new T.Texture(image);
  t.wrapS=t.wrapT=T.ClampToEdgeWrapping;
  t.magFilter=t.minFilter=T.LinearFilter;
  t.generateMipmaps=false;t.flipY=true;t.premultiplyAlpha=false;
  t.colorSpace=T.NoColorSpace;t.needsUpdate=true;return t;
}
function quadBatch(T,capacity){
  const geometry=new T.BufferGeometry(),index=new Uint16Array(capacity*6);
  const pos=new T.BufferAttribute(new Float32Array(capacity*12),3).setUsage(T.DynamicDrawUsage);
  const uv=new T.BufferAttribute(new Float32Array(capacity*8),2).setUsage(T.DynamicDrawUsage);
  const paint=new T.BufferAttribute(new Float32Array(capacity*16),4).setUsage(T.DynamicDrawUsage);
  for(let i=0;i<capacity;i++){const a=i*4;index.set([a,a+1,a+2,a,a+2,a+3],i*6);}
  geometry.setIndex(new T.BufferAttribute(index,1));geometry.setAttribute('position',pos);
  geometry.setAttribute('paint',paint);geometry.setAttribute('uv',uv);geometry.setDrawRange(0,0);
  const corners=[[-1,-1],[-1,1],[1,1],[1,-1]]; // TL BL BR TR in image space
  return {geometry,update(quads){
    const n=Math.min(quads.length,capacity);
    for(let i=0;i<n;i++){
      const q=quads[i],cell=q.cell,col=cell%4,row=cell>>2;
      const c=Math.cos(q.rotation),s=Math.sin(q.rotation),idx=i*4;
      for(let k=0;k<4;k++){
        const [cx,cy]=corners[k],x=cx*q.w*.5,y=cy*q.h*.5,j=idx+k;
        pos.setXYZ(j,q.x+c*x-s*y,q.y+s*x+c*y,0);
        uv.setXY(j,(col*256+(cx===-1?.5:255.5))/1024,1-(row*256+(cy===-1?.5:255.5))/512);
        paint.setXYZW(j,q.color[0],q.color[1],q.color[2],q.alpha);
      }
    }
    geometry.setDrawRange(0,n*6);
    if(n>0)for(const attr of [pos,uv,paint]){
      attr.clearUpdateRanges();attr.addUpdateRange(0,n*4*attr.itemSize);attr.needsUpdate=true;
    }
  }};
}
export function createUnityDivineGPU(T,renderer,{figure,atlas,guard}){
  if(!figure||!atlas||!guard)throw new Error('Divine VFX needs decoded character, atlas and guard');
  const figureMap=uploadedTexture(T,figure),atlasMap=uploadedTexture(T,atlas),guardMap=uploadedTexture(T,guard);
  const scene=new T.Scene(),camera=new T.Camera(),back=quadBatch(T,40),front=quadBatch(T,1);
  const frontQuad=[{x:265,y:399,cell:4,rotation:0,w:0,h:0,alpha:0,color:[1,1,1]}];
  function material(frag){
    const v=value=>({value});
    return new T.ShaderMaterial({vertexShader:divineVert,fragmentShader:frag,
      uniforms:{figureBox:v(new T.Vector4()),overlayBox:v(new T.Vector4()),
        guardStep:v(new T.Vector2()),floorY:v(1),ceilingY:v(0),dpr:v(1),
        figureMap:v(figureMap),atlasMap:v(atlasMap),guardMap:v(guardMap),
        coreRadius:v(21.2),clockTime:v(.73),quality:v(1),majorPower:v(0),divinity:v(0)},
      transparent:true,depthWrite:false,depthTest:false,toneMapped:false,
      blending:T.NormalBlending,premultipliedAlpha:false});
  }
  const rearMat=material(divineRearFrag),coreMat=material(divineCoreFrag);
  const re=new T.Mesh(back.geometry,rearMat),fr=new T.Mesh(front.geometry,coreMat);
  re.frustumCulled=fr.frustumCulled=false;re.renderOrder=0;fr.renderOrder=1;scene.add(re,fr);
  let disposed=false;
  return {render(args){
    if(disposed)return null;
    const frame=sampleUnityDivineFrame(args),f=args.figureRect,o=args.overlay;
    const dpr=Math.max(.01,args.dpr||1);
    const floor=Math.min(f.y+f.h*.995,Number.isFinite(args.hudTop)?args.hudTop:Infinity);
    const ceiling=(args.roomTop||0)+2/dpr;
    for(const m of [rearMat,coreMat]){
      const u=m.uniforms;
      u.figureBox.value.set(f.x,f.y,f.w,f.h);u.overlayBox.value.set(o.x,o.y,o.w,o.h);
      u.guardStep.value.set(2/(Math.max(1,f.w)*dpr),2/(Math.max(1,f.h)*dpr));
      u.dpr.value=dpr;u.floorY.value=floor;u.ceilingY.value=ceiling;u.quality.value=args.tier==='low'?0:1;
    }
    const {core}=frame;
    rearMat.uniforms.majorPower.value=frame.major?1:0;
    rearMat.uniforms.clockTime.value=frame.time;rearMat.uniforms.divinity.value=frame.divinity;
    coreMat.uniforms.clockTime.value=core.clock;coreMat.uniforms.divinity.value=core.divinity;
    coreMat.uniforms.coreRadius.value=core.r;
    const q=frontQuad[0];q.color=core.color;q.w=q.h=core.r*2;q.alpha=Math.round(core.alpha*255)/255;
    back.update(frame.rear);front.update(frontQuad);
    re.visible=frame.rear.length!==0;
    renderer.render(scene,camera);
    return frame;
  },dispose(){
    if(disposed)return;disposed=true;
    scene.clear();back.geometry.dispose();front.geometry.dispose();rearMat.dispose();coreMat.dispose();
    figureMap.dispose();atlasMap.dispose();guardMap.dispose();
  }};
}
