import {deviceExploreRenderQuality, observeExploreRetinaHeadroom, preferHardwareContext, isSoftwareWebGL} from '../render-quality.mjs';
import {canTraverseExploreSegment,EXPLORE_RULES} from './model.mjs';
import {EXPLORE_SPRITES} from './sprites.mjs';
import {makeGroundShadowMask,paintClippedShadow,shadowWorldRect} from './shadow.mjs';
import {createPaperTierCache,createPaperEncodedBaseCache,paperBodyVariant,PAPER_BODY_CAP_BYTES} from './paper-tier-cache.mjs';
import {screenBodyRect,planInkMarks,paintInkMarks,paintOccludedPlayerInk,inkNumberPosition} from './readability.mjs';

const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
// Reserve the full approved atlas crop envelope, including sword extensions,
// plus the bounded visual root correction. Never shrink the previous safe
// margins merely because a newly painted frame is cropped more tightly.
export function playerViewEnvelope(actor){
  let above=112,below=28;
  const scale=actor.scale??1;
  for(const animation of Object.values(actor.animations??{}))
    for(const clip of Object.values(animation.directions??{}))
      for(const frame of clip.frames??[]){
        above=Math.max(above,Math.ceil(frame.pivotY*scale+3));
        below=Math.max(below,Math.ceil((frame.h-frame.pivotY)*scale+3));
      }
  return Object.freeze({above,below,labelHeight:Math.max(96,actor.displayHeight??96),labelPad:26});
}
export const PLAYER_VIEW_ENVELOPE=playerViewEnvelope(EXPLORE_SPRITES.actors.cultivator);
const viewInsets=(height,insets)=>({
  top:Math.max(0,insets?.top??Math.min(65,height*.22)),
  bottom:Math.max(0,insets?.bottom??20)
});
const aboveFoot=scale=>Math.max(PLAYER_VIEW_ENVELOPE.above*scale,
  PLAYER_VIEW_ENVELOPE.labelHeight*scale+PLAYER_VIEW_ENVELOPE.labelPad);
// Framing is a device/layout policy, not mutable player state. There is no
// user-controlled camera scale. Keep the normal art scale, adapting only to
// viewport size, measured HUD/safe-area clearance and map coverage.
export function fixedCameraScale({map,width,height,insets,touch=false}){
  const coverage=Math.max(width/map.width,height/map.height);
  const safe=viewInsets(height,insets),available=height-safe.top-safe.bottom;
  const labelFit=(available-PLAYER_VIEW_ENVELOPE.labelPad)/(PLAYER_VIEW_ENVELOPE.labelHeight+PLAYER_VIEW_ENVELOPE.below);
  const bodyFit=available/(PLAYER_VIEW_ENVELOPE.above+PLAYER_VIEW_ENVELOPE.below);
  return Math.max(coverage,Math.min(touch ? .82 : .98,labelFit,bodyFit));
}
export function cameraFor({map,width,height,player,insets,touch=false}){
  // Artwork is a projected 2.5D ground plane. Collision and camera continue
  // using the same original coordinates; neither map edges nor pixels stretch.
  const scale=fixedCameraScale({map,width,height,insets,touch});
  const visibleW=width/scale,visibleH=height/scale;
  const safe=viewInsets(height,insets),upper=safe.top+aboveFoot(scale),lower=height-safe.bottom-PLAYER_VIEW_ENVELOPE.below*scale;
  // Lower the foot anchor only when the normal composition cannot keep the
  // complete sprite/label between the title and the home-indicator inset.
  const desiredFoot=upper<=lower?clamp(height*.52,upper,lower):clamp((upper+lower)/2,0,height);
  return {scale,x:clamp(player.x-visibleW/2,0,Math.max(0,map.width-visibleW)),
    y:clamp(player.y-desiredFoot/scale,0,Math.max(0,map.height-visibleH)),width,height,visibleW,visibleH};
}
export function directionFor(x,y){
  if(!x&&!y)return 'S';
  return ['E','SE','S','SW','W','NW','N','NE'][(Math.round(Math.atan2(y,x)/(Math.PI/4))+8)%8];
}
const imageW=x=>x.naturalWidth||x.width,imageH=x=>x.naturalHeight||x.height;
const loadImage=url=>new Promise((resolve,reject)=>{
  const image=new Image();image.decoding='async';let settled=false;
  const done=error=>{if(settled)return;settled=true;clearTimeout(timer);image.onload=null;image.onerror=null;error?reject(error):resolve(image);};
  const timer=setTimeout(()=>done(new Error('Timed out loading '+url)),20000);
  image.onload=async()=>{try{await image.decode?.();if(!image.naturalWidth)throw Error('Empty image');done();}catch(error){done(error);}};
  image.onerror=()=>done(new Error('Could not load '+url));image.src=url;
});
function cutoutFor(image,occluder,map){
  const points=occluder.points??occluder.polygon??occluder.cutout;
  if(!points?.length)return null;
  const p=points.map(v=>Array.isArray(v)?{x:v[0],y:v[1]}:v);
  const sx=imageW(image)/map.width,sy=imageH(image)/map.height;
  const left=Math.max(0,Math.floor(Math.min(...p.map(v=>v.x))*sx)),
        top=Math.max(0,Math.floor(Math.min(...p.map(v=>v.y))*sy)),
        right=Math.min(imageW(image),Math.ceil(Math.max(...p.map(v=>v.x))*sx)),
        bottom=Math.min(imageH(image),Math.ceil(Math.max(...p.map(v=>v.y))*sy));
  if(right<=left||bottom<=top)return null;
  const canvas=document.createElement('canvas');canvas.width=right-left;canvas.height=bottom-top;
  const ctx=canvas.getContext('2d',{alpha:true});if(!ctx)return null;
  ctx.beginPath();p.forEach((v,i)=>ctx[i?'lineTo':'moveTo'](v.x*sx-left,v.y*sy-top));ctx.closePath();ctx.clip();
  ctx.drawImage(image,-left,-top);return {image:canvas,x:left/sx,y:top/sy,w:canvas.width/sx,h:canvas.height/sy,depthY:occluder.depthY??bottom/sy};
}
// The entry gate validates every decoded atlas once before creating any
// renderer. A missing or stale versioned atlas never turns into a blank
// actor or an out-of-bounds read mid-attack; the existing loading screen
// stays recoverable and can retry the whole asset set.
export function validateSpriteAssets(actors,images,basePageCatalog=null){
  const motions=['idle','walk','jog','run','sprint','attack'];
  const directions=['N','NE','E','SE','S','SW','W','NW'];
  for(const name of ['cultivator','boar','wolf','tiger']){
    const actor=actors[name];
    if(!actor||!Number.isFinite(actor.scale)||actor.scale<=0||!Number.isFinite(actor.displayHeight)||actor.displayHeight<=0)
      throw Error('Invalid exploration actor '+name);
    const extra=actor.movingStrikeVersion?['runstrike','sprintstrike'].filter(m=>Boolean(actor.animations?.[m])):[];
    if(extra.length){
      if(name!=='cultivator')throw Error('Moving sword clips belong to the player');
      for(const motion of extra)for(const direction of directions){
        const clip=actor.animations?.[motion]?.directions?.[direction];
        const base=actor.animations?.[motion.replace('strike','')]?.directions?.[direction];
        if(!clip||!base||clip.baseGait!==motion.replace('strike','')||
          clip.fps!==base.fps||clip.cycleGroundPixels!==base.cycleGroundPixels||clip.frames.length!==base.frames.length||
          clip.frames.some((f,i)=>f.phase!==base.frames[i].phase))
          throw Error('Invalid phase-locked moving strike '+motion+' '+direction);
      }
    }
    for(const motion of [...motions,...extra])for(const direction of directions){
      const clip=actor.animations?.[motion]?.directions?.[direction];
      const label=name+' '+motion+' '+direction;
      if(!clip?.frames?.length||!Number.isFinite(clip.fps)||clip.fps<=0||clip.loop!==(motion!=='attack'))
        throw Error('Invalid exploration animation '+label);
      if(motion!=='idle'&&motion!=='attack'&&(!Number.isFinite(clip.cycleGroundPixels)||clip.cycleGroundPixels<=0))
        throw Error('Invalid exploration stride '+label);
      if(clip.frames.some(frame=>frame.phase!==undefined)){
        let previous=-1;
        for(const f of clip.frames){
          if(!Number.isFinite(f.phase)||f.phase<0||f.phase>1||f.phase<=previous)
            throw Error('Invalid illustrated pose timing '+label);
          previous=f.phase;
        }
        if(clip.frames[0].phase!==0||(clip.loop?previous>=1:previous!==1))
          throw Error('Invalid illustrated pose endpoints '+label);
      }
      for(const frame of clip.frames){
        const path=frame.image??clip.image,meta=basePageCatalog?.[path],image=images.get(path)??(meta?{width:meta.w,height:meta.h}:null);
        if(!image||imageW(image)<1||imageH(image)<1)
          throw Error('Missing decoded exploration atlas '+path);
        const {x,y,w,h,pivotX,pivotY}=frame;
        if(![x,y,w,h].every(Number.isInteger)||x<0||y<0||w<=0||h<=0||
          x+w>imageW(image)||y+h>imageH(image)||!Number.isFinite(pivotX)||!Number.isFinite(pivotY)||
          // A truly airborne illustrated pose may be tightly cropped
          // above its stable world-ground anchor. Preserve that small,
          // finite vertical air gap instead of faking planted feet/padding.
          pivotX<0||pivotX>=w||pivotY<0||Math.max(0,pivotY-h)*actor.scale>16)
          throw Error('Invalid exploration sprite crop '+label+' in '+path);
        if(actor.movingStrikeVersion||actor.paintedMotionVersion){
          // Occluded means source artwork actually hides the blade. It never
          // grants a guessed location or draws a slash through the robe.
          const visibility=frame.weaponVisibility??'drawn';
          const actualPoint=point=>Array.isArray(point)&&point.length===2&&point.every(Number.isFinite)&&
            point[0]+pivotX>=-4&&point[0]+pivotX<=w+4&&point[1]+pivotY>=-4&&point[1]+pivotY<=h+4;
          if(visibility==='occluded'){
            if(frame.weapon!=null)throw Error('Invented visible endpoints on occluded sword '+label);
            if(frame.visibleGrip!=null&&!actualPoint(frame.visibleGrip))throw Error('Invalid visible grip projection '+label);
          }else if(!['visible','drawn','sheathed'].includes(visibility)||!frame.weapon||
            !['grip','tip'].every(k=>actualPoint(frame.weapon[k])))throw Error('Invalid native weapon projection '+label);
        }
        const shadow=frame.shadow;
        if(shadow){
          const sh=images.get(shadow.image);
          if(!sh||![shadow.x,shadow.y,shadow.w,shadow.h].every(Number.isInteger)||shadow.x<0||shadow.y<0||
            shadow.w<=0||shadow.h<=0||shadow.x+shadow.w>imageW(sh)||shadow.y+shadow.h>imageH(sh)||
            !Number.isFinite(shadow.pivotX)||!Number.isFinite(shadow.pivotY)||!Number.isFinite(shadow.scale)||shadow.scale<=0||
            shadow.pivotX<0||shadow.pivotX>=shadow.w||shadow.pivotY<0||shadow.pivotY>=shadow.h)
            throw Error('Invalid exploration shadow crop '+label);
        }else if(actors[name].shadowVersion)throw Error('Missing pose shadow '+label);
      }
    }
  }
}
export function validatePaperRetina(actors,retina){
  if(!retina)return null;
  const {pages,basePages,basePagesByActor,fallbackPages,baseDecodedBytes,fallbackDecodedBytes,poolDecodedBytes,density}=retina;
  const bytes=table=>Object.values(table??{}).reduce((n,p)=>n+p.w*p.h*4,0);
  if(!pages||!basePages||!basePagesByActor||!fallbackPages||!Number.isFinite(density)||density<2.4||
     !Number.isSafeInteger(baseDecodedBytes)||baseDecodedBytes!==bytes(basePages)||baseDecodedBytes>PAPER_BODY_CAP_BYTES||
     !Number.isSafeInteger(fallbackDecodedBytes)||fallbackDecodedBytes!==bytes(fallbackPages)||fallbackDecodedBytes>3*1024**2||
     !Number.isSafeInteger(poolDecodedBytes)||poolDecodedBytes<=0||poolDecodedBytes+fallbackDecodedBytes!==PAPER_BODY_CAP_BYTES||
     (retina.baseEncodedResidentCapBytes==null&&Object.values(basePages).reduce((n,p)=>n+p.encoded,0)>20*1024**2))
    throw Error('Invalid paper Retina tier memory contract');
  const validPage=(path,p,max)=>/^art\/explore\/explore-[\w-]+\.webp$/.test(path)&&
    [p.w,p.h,p.encoded].every(Number.isInteger)&&p.w>0&&p.h>0&&p.w<=max&&p.h<=max&&p.encoded>0&&
    typeof p.sha256==='string'&&/^[a-f0-9]{64}$/.test(p.sha256)&&path.endsWith('-'+p.sha256.slice(0,12)+'.webp');
  for(const [path,p] of Object.entries(basePages))if(!validPage(path,p,2048))throw Error('Invalid paper base page '+path);
  for(const [path,p] of Object.entries(fallbackPages))if(!validPage(path,p,1024))throw Error('Invalid paper fail-safe page '+path);
  for(const [path,p] of Object.entries(pages))if(!validPage(path,p,1024)||!path.includes('-paper-retina-'))throw Error('Invalid paper Retina page '+path);
  if(retina.baseEncodedResidentCapBytes!=null){
    const cap=retina.baseEncodedResidentCapBytes,high=Math.max(...Object.values(pages).map(p=>p.encoded));
    const by=Object.fromEntries(Object.entries(basePagesByActor).map(([n,paths])=>[n,paths.reduce((sum,k)=>sum+(basePages[k]?.encoded??Infinity),0)]));
    const startup=by.cultivator+by.boar,maxActive=by.cultivator+Math.max(by.boar,by.wolf,by.tiger);
    if(!Number.isSafeInteger(cap)||cap<=0||high!==retina.maxOptionalPageEncodedBytes||cap+high!==20*1024**2||startup!==retina.baseStartupEncodedBytes||maxActive!==retina.maxSingleArenaBaseEncodedBytes||maxActive>cap)
      throw Error('Invalid paper active compressed working set');
  }
  const rect=(f,p)=>p&&[f.x,f.y,f.w,f.h].every(Number.isInteger)&&f.x>=0&&f.y>=0&&f.w>0&&f.h>0&&f.x+f.w<=p.w&&f.y+f.h<=p.h&&
    Number.isFinite(f.scale)&&f.scale>0&&Number.isFinite(f.pivotX)&&Number.isFinite(f.pivotY)&&f.pivotX>=0&&f.pivotX<f.w&&f.pivotY>=0&&f.pivotY<f.h;
  const coveredBase=new Set(),coveredHigh=new Set(),coveredFallback=new Set();
  for(const [name,actor] of Object.entries(actors)){
    const actorPaths=new Set();
    if(!actor.paperRigVersion||!actor.paperFallback)throw Error('Missing genuine paper provenance/fail-safe '+name);
    for(const animation of Object.values(actor.animations??{}))
      for(const clip of Object.values(animation.directions??{})){
        const paths=new Set();
        for(const f of clip.frames){
          const base=f.image??clip.image;
          if(!basePages[base])throw Error('Unknown native base page '+base);
          actorPaths.add(base);coveredBase.add(base);
          const h=f.retina,p=h&&pages[h.image];
          if(!h||!rect(h,p)||h.scale>actor.scale||Math.max(0,h.pivotY-h.h)*h.scale>16)
            throw Error('Invalid corresponding paper Retina pose '+base);
          paths.add(h.image);coveredHigh.add(h.image);
        }
        if(!Array.isArray(clip.retinaPages)||clip.retinaPages.length!==paths.size||clip.retinaPages.some(p=>!paths.has(p)))
          throw Error('Incomplete paper Retina clip page set');
      }
    if(!Array.isArray(basePagesByActor[name])||basePagesByActor[name].length!==actorPaths.size||basePagesByActor[name].some(p=>!actorPaths.has(p)))
      throw Error('Incomplete paper base actor page set '+name);
    for(const dir of ['S','SE','E','NE','N','NW','W','SW']){
      const f=actor.paperFallback[dir];if(!f||!rect(f,fallbackPages[f.image])||!f.shadow)
        throw Error('Invalid genuine paper fail-safe '+name+' '+dir);
      coveredFallback.add(f.image);
    }
  }
  if(coveredBase.size!==Object.keys(basePages).length||coveredHigh.size!==Object.keys(pages).length||coveredFallback.size!==Object.keys(fallbackPages).length||Object.keys(basePagesByActor).length!==Object.keys(actors).length||
     [...coveredBase].some(p=>coveredHigh.has(p)||coveredFallback.has(p))||[...coveredHigh].some(p=>coveredFallback.has(p)))
    throw Error('Unexpected orphaned or overlapping paper page catalog');
  return retina;
}
async function fetchPaperBlob(url,expectedBytes=null){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);
  try{
    const response=await fetch(url,{signal:controller.signal});
    if(!response.ok)throw Error('Paper image HTTP '+response.status);
    const blob=await response.blob();if(expectedBytes!==null&&blob.size!==expectedBytes)throw Error('Paper image size mismatch');
    return blob;
  }finally{clearTimeout(timer);}
}
async function decodePaperBlob(blob){
  if(typeof createImageBitmap==='function'){
    try{return await createImageBitmap(blob,{premultiplyAlpha:'premultiply'});}catch{}
  }
  const objectURL=URL.createObjectURL(blob);
  try{return await loadImage(objectURL);}finally{URL.revokeObjectURL(objectURL);}
}
export async function prepareExploreAssets(map,manifest,base,retry=0){
  // HTTP/mobile image caches can retain a bad partial or mismatched response.
  // The first load always uses the normal versioned art URL; only a failed
  // entry retry asks for a fresh copy. Successful expeditions reuse assets.
  const load=path=>{const url=new URL(path,base);if(retry>0)url.searchParams.set('exploreRetry',String(retry));return loadImage(url.href);};
  const background=await load(map.art.background);
  const paths=new Set();
  const actors=manifest.actors??manifest;const paper=validatePaperRetina(actors,manifest.retina);
  const dynamicPaper=Boolean(paper),paperHigh=dynamicPaper&&(globalThis.devicePixelRatio??1)>=1.5;
  for(const actor of Object.values(actors)){
    for(const animation of Object.values(actor.animations??{})){
      for(const direction of Object.values(animation.directions??{})){
        if(direction.image)paths.add(direction.image);
        for(const f of direction.frames??[]){if(f.image)paths.add(f.image);if(f.shadow?.image)paths.add(f.shadow.image);}
      }
    }
  }
  // Fetch only mandatory player + entrance-boar base pages at startup.
  // The remaining species catalog is genuinely optional and uses the same
  // bounded encoded + decoded lookahead on both desktop and Retina.
  const bodies=dynamicPaper?paper.basePages:{},initialBase=dynamicPaper?[...paper.basePagesByActor.cultivator,...paper.basePagesByActor.boar]:[];
  const initialSet=new Set(initialBase);
  const pending=[...paths].filter(p=>!bodies[p]||initialSet.has(p)).concat(dynamicPaper?Object.keys(paper.fallbackPages):[]),entries=[];let cursor=0;
  const urlFor=path=>{const u=new URL(path,base);if(retry>0)u.searchParams.set('exploreRetry',String(retry));return u.href;};
  const encodedBase=dynamicPaper?createPaperEncodedBaseCache(bodies,(path,meta)=>fetchPaperBlob(urlFor(path),meta.encoded),{budget:paper.baseEncodedResidentCapBytes??20*1024**2}):null;
  encodedBase?.prefer(initialBase);
  await Promise.all(Array.from({length:Math.min(4,pending.length)},async()=>{while(cursor<pending.length){
    const path=pending[cursor++];
    if(bodies[path])await encodedBase.prefetch(path);
    else entries.push([path,await load(path)]);
  }}));
  const images=new Map(entries);
  validateSpriteAssets(actors,images,dynamicPaper?bodies:null);
  if(dynamicPaper)for(const [path,meta] of Object.entries(paper.fallbackPages)){
    const im=images.get(path);if(!im||imageW(im)!==meta.w||imageH(im)!==meta.h)throw Error('Invalid decoded paper fail-safe');
  }
  const occluders=(map.art.occluders??[]).map(o=>cutoutFor(background,o,map)).filter(Boolean);
  const groundShadow=makeGroundShadowMask(map.collisionMask);
  const paperBaseEncodedBytes=encodedBase?.stats().totalFetchedEncodedBytes??0;
  return {background,images,occluders,actors,groundShadow,paper:dynamicPaper?paper:null,paperHigh,paperBaseEncodedBytes,
    paperEncodedStats:encodedBase?()=>encodedBase.stats():null,preferPaperBase:encodedBase?keys=>encodedBase.prefer(keys):null,
    loadPaperRetina:dynamicPaper?async(path,meta)=>bodies[path]?encodedBase.use(path,decodePaperBlob):decodePaperBlob(await fetchPaperBlob(urlFor(path),meta.encoded)):null};
}
function canvasPainter(ctx,dpr,camera,shadowScratch,ground,clear=true){
  ctx.setTransform(dpr,0,0,dpr,0,0);if(clear)ctx.clearRect(0,0,camera.width,camera.height);
  ctx.imageSmoothingEnabled=true;
  return {
    quad(image,sx,sy,sw,sh,x,y,w,h,flip=false,alpha=1,clipGround=false){
      if(clipGround){paintClippedShadow(ctx,shadowScratch,ground,camera,dpr,image,sx,sy,sw,sh,x,y,w,h,alpha);return;}
      ctx.globalAlpha=alpha;
      if(flip){ctx.save();ctx.translate(x+w,y);ctx.scale(-1,1);ctx.drawImage(image,sx,sy,sw,sh,0,0,w,h);ctx.restore();}
      else ctx.drawImage(image,sx,sy,sw,sh,x,y,w,h);
    },
    finish(){ctx.globalAlpha=1;}
  };
}
// A single hardware WebGL texture pipeline. Quads use an orthographic
// projection; consecutive actors sharing an atlas are batched into one draw.
// No 3D mesh, shader toy, transparent full-screen effect, or GL readback.
export function minificationHalfOffset(sourcePerPixel){
  return sourcePerPixel>1.25?Math.min(.5,Math.round((sourcePerPixel-1)*16)/32):0;
}
function glPainter(gl,ground){
  const shader=(kind,source)=>{
    const s=gl.createShader(kind);gl.shaderSource(s,source);gl.compileShader(s);
    if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)){const msg=gl.getShaderInfoLog(s);gl.deleteShader(s);throw Error(msg);}
    return s;
  };
  // A low-precision fragment sampler cannot reliably distinguish all
  // 1536 native ground texels at fractional camera offsets. Preserve exact
  // mask clipping via the existing fast Canvas fallback in that case.
  if((gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER,gl.HIGH_FLOAT)?.precision??0)<16)
    throw Error('Insufficient fragment precision for registered ground shadows');
  const precision='highp';
  const v=shader(gl.VERTEX_SHADER,`attribute vec2 pos;attribute vec2 uv;attribute float alpha;uniform vec2 groundOrigin;uniform vec2 groundSpan;varying ${precision} vec2 tex;varying ${precision} vec2 groundUV;varying ${precision} float opacity;void main(){gl_Position=vec4(pos,0.,1.);tex=uv;opacity=alpha;groundUV=groundOrigin+vec2((pos.x+1.)*.5,(1.-pos.y)*.5)*groundSpan;}`);
  // Match native Canvas's premultiplied-alpha filtering, including pale
  // fabric and fur AA edges. Sampling straight alpha in the atlas would
  // otherwise darken subpixel edges while sprite/camera movement changes.
  const f=shader(gl.FRAGMENT_SHADER,`precision ${precision} float;uniform sampler2D image;uniform sampler2D groundMask;uniform float clipGround;uniform vec2 footprint;varying ${precision} vec2 tex;varying ${precision} vec2 groundUV;varying ${precision} float opacity;void main(){float keep=1.;if(clipGround>.5){vec2 valid=step(vec2(0.),groundUV)*step(groundUV,vec2(1.));keep=valid.x*valid.y*texture2D(groundMask,groundUV).a;}vec4 color;if(footprint.x>0.||footprint.y>0.){vec2 d=footprint;vec2 e=vec2(d.x,-d.y);color=.25*(texture2D(image,tex-d)+texture2D(image,tex+d)+texture2D(image,tex-e)+texture2D(image,tex+e));}else{color=texture2D(image,tex);}gl_FragColor=color*(opacity*keep);}`);
  const program=gl.createProgram();gl.attachShader(program,v);gl.attachShader(program,f);gl.linkProgram(program);gl.deleteShader(v);gl.deleteShader(f);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
  const buffer=gl.createBuffer(),textures=new Map(),data=new Float32Array(5*6*128),maxTexture=gl.getParameter(gl.MAX_TEXTURE_SIZE);
  const pos=gl.getAttribLocation(program,'pos'),uv=gl.getAttribLocation(program,'uv'),alphaLoc=gl.getAttribLocation(program,'alpha'),sampler=gl.getUniformLocation(program,'image');
  const footprint=gl.getUniformLocation(program,'footprint');
  const groundSampler=gl.getUniformLocation(program,'groundMask'),groundOrigin=gl.getUniformLocation(program,'groundOrigin'),
    groundSpan=gl.getUniformLocation(program,'groundSpan'),groundClip=gl.getUniformLocation(program,'clipGround');
  const maskTexture=gl.createTexture();
  gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,maskTexture);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);gl.texImage2D(gl.TEXTURE_2D,0,gl.ALPHA,ground.width,ground.height,0,gl.ALPHA,gl.UNSIGNED_BYTE,ground.alpha);
  gl.activeTexture(gl.TEXTURE0);
  if(gl.getError()!==gl.NO_ERROR){gl.deleteTexture(maskTexture);gl.deleteBuffer(buffer);gl.deleteProgram(program);throw Error('Ground shadow mask GPU upload failed');}
  let length=0,lastTexture=null,w=1,h=1,lastGroundClip=false,offX=0,offY=0,bw=1,bh=1;
  function texture(image){
    if(textures.has(image))return textures.get(image);
    if(imageW(image)>maxTexture||imageH(image)>maxTexture)throw Error('Texture exceeds hardware limit');
    const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
    if(gl.getError()!==gl.NO_ERROR){gl.deleteTexture(t);throw Error('Texture upload failed');}textures.set(image,t);return t;
  }
  function flush(){if(!length)return;gl.uniform2f(footprint,offX,offY);gl.uniform1f(groundClip,lastGroundClip?1:0);gl.bindTexture(gl.TEXTURE_2D,lastTexture);gl.bufferData(gl.ARRAY_BUFFER,data.subarray(0,length),gl.STREAM_DRAW);gl.drawArrays(gl.TRIANGLES,0,length/5);length=0;}
  function vertex(x,y,u,v,a){data[length++]=x;data[length++]=y;data[length++]=u;data[length++]=v;data[length++]=a;}
  return {
    prime(images){for(const image of images)texture(image);},
    release(image){const t=textures.get(image);if(t){flush();gl.deleteTexture(t);textures.delete(image);if(lastTexture===t)lastTexture=null;}},
    begin(camera){
      w=camera.width;h=camera.height;bw=gl.drawingBufferWidth;bh=gl.drawingBufferHeight;length=0;lastTexture=null;lastGroundClip=false;offX=offY=0;
      gl.viewport(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight);gl.clearColor(.14,.22,.16,1);gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(program);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.enableVertexAttribArray(pos);gl.enableVertexAttribArray(uv);gl.enableVertexAttribArray(alphaLoc);
      gl.vertexAttribPointer(pos,2,gl.FLOAT,false,20,0);gl.vertexAttribPointer(uv,2,gl.FLOAT,false,20,8);gl.vertexAttribPointer(alphaLoc,1,gl.FLOAT,false,20,16);
      gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,maskTexture);gl.uniform1i(groundSampler,1);
      const gw=ground.width*ground.scale,gh=ground.height*ground.scale;
      gl.uniform2f(groundOrigin,camera.x/gw,camera.y/gh);gl.uniform2f(groundSpan,camera.visibleW/gw,camera.visibleH/gh);
      gl.activeTexture(gl.TEXTURE0);gl.uniform1i(sampler,0);gl.enable(gl.BLEND);gl.blendFuncSeparate(gl.ONE,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    },
    quad(image,sx,sy,sw,sh,x,y,dw,dh,flip=false,a=1,clipGround=false,actor=false){
      if(x+dw<0||y+dh<0||x>w||y>h)return;
      if(!textures.has(image))flush();const t=texture(image);
      const iw=imageW(image),ih=imageH(image);
      // Only minified character art integrates four neighboring samples
      // within its own paint. At 2:1 this matches an exact pixel-area
      // average, avoiding high-frequency shimmer on narrow hair/fur/sword
      // details. No texture is resized or mipmapped. Max tap radius is
      // half a source texel, inside the verified transparent atlas gutter.
      // Quantized offsets permit batching all same-scale actor quads.
      const ox=actor?minificationHalfOffset(sw*w/(dw*bw))/iw:0;
      const oy=actor?minificationHalfOffset(sh*h/(dh*bh))/ih:0;
      if(lastTexture!==t||lastGroundClip!==clipGround||ox!==offX||oy!==offY||length+30>data.length){
        flush();lastTexture=t;lastGroundClip=clipGround;offX=ox;offY=oy;
      }
      const u1=(flip?sx+sw:sx)/iw,u2=(flip?sx:sx+sw)/iw,v1=sy/ih,v2=(sy+sh)/ih;
      const l=x/w*2-1,r=(x+dw)/w*2-1,top=1-y/h*2,bottom=1-(y+dh)/h*2;
      vertex(l,top,u1,v1,a);vertex(l,bottom,u1,v2,a);vertex(r,top,u2,v1,a);
      vertex(r,top,u2,v1,a);vertex(l,bottom,u1,v2,a);vertex(r,bottom,u2,v2,a);
    },
    finish:flush,
    verifyFirstFrame(){
      // One diagnostic pixel after the first complete draw. No repeated GPU
      // readback; a black/invalid hardware context falls back to painted Canvas.
      const pixel=new Uint8Array(4);gl.readPixels(Math.floor(gl.drawingBufferWidth*.5),Math.floor(gl.drawingBufferHeight*.5),1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
      return gl.getError()===gl.NO_ERROR&&pixel[0]+pixel[1]+pixel[2]>10;
    },
    dispose(){for(const t of textures.values())gl.deleteTexture(t);textures.clear();gl.deleteTexture(maskTexture);gl.deleteBuffer(buffer);gl.deleteProgram(program);}
  };
}
// One cycle is driven by actual ground distance, never by a keyboard key or
// animation-root displacement. The image sequence has no duplicate end sample.
export function phaseAfterTravel(phase,delta,cycleDistance){
  const cycle=Number.isFinite(cycleDistance)&&cycleDistance>0?cycleDistance:1;
  const distance=Number.isFinite(delta)?Math.max(0,delta):0;
  if(distance===0&&phase>=0&&phase<1)return phase;
  return ((phase+distance/cycle)%1+1)%1;
}
export function sampleGaitPose(phase,frames,cycleDistance){
  const position=phase*frames,nearest=Math.round(position);
  // Display the nearest real raster pose, not a blended double exposure.
  // Its bounded positional residual eliminates held-frame contact drift
  // without changing the authoritative player position or camera.
  return {index:((nearest%frames)+frames)%frames,offset:(position-nearest)*cycleDistance/frames};
}

// The individual painted pose sheets may include non-uniform authored phase
// labels, e.g. the quick passing/contact poses in a gallop or sword strike.
// Choose one actually painted frame, never blend/warp a generated character.
// On loops compare through the seam; the residual drives only the same old
// bounded visual root correction, not model movement or collision.
export function sampleIllustratedPose(phase,clip,cycleDistance=0){
  const frames=clip.frames;
  if(frames[0]?.phase===undefined){
    return clip.loop?sampleGaitPose(phase,frames.length,cycleDistance):
      {index:Math.round(clamp(phase,0,1)*(frames.length-1)),offset:0};
  }
  const p=clip.loop?(phase>=0&&phase<1?phase:((phase%1)+1)%1):clamp(phase,0,1);
  let lo=0,hi=frames.length;
  while(lo<hi){const mid=(lo+hi)>>>1;if(frames[mid].phase<p)lo=mid+1;else hi=mid;}
  const last=frames.length-1;
  let after=lo<frames.length?lo:clip.loop?0:last;
  let afterPhase=lo<frames.length?frames[after].phase:clip.loop?1:frames[last].phase;
  if(lo>0||clip.loop){
    const before=lo>0?lo-1:last,beforePhase=frames[before].phase-(lo===0?1:0);
    if(Math.abs(beforePhase-p)<Math.abs(afterPhase-p)){after=before;afterPhase=beforePhase;}
  }
  return {index:after,offset:clip.loop?(p-afterPhase)*cycleDistance:0};
}

// Real-time presentation follows the deterministic simulation one fixed step
// behind, so every drawn position stays on a line between two actually
// collision-resolved snapshots. A suspended tab starts a new visual epoch.
export function advancePresentationClock(previous,now,elapsedMs,tickMs=50){
  const step=Math.max(1,Math.min(100,tickMs));
  const reset=!previous||!Number.isFinite(now)||now<previous.now-250||now-previous.now>250||elapsedMs<previous.elapsedMs;
  // ResizeObserver may request an immediate paint with performance.now()
  // just before a RAF timestamp from the same visual tick. Keep the epoch
  // monotonic; a harmless sub-frame clock overlap must not restart a gait.
  const stamp=reset?now:Math.max(now,previous.now);
  const monotonic=previous&&elapsedMs>=previous.elapsedMs;
  const time=reset?(monotonic?clamp(Math.max(elapsedMs,previous.time),elapsedMs,elapsedMs+step):elapsedMs):clamp(previous.time+Math.max(0,stamp-previous.now),elapsedMs,elapsedMs+step);
  return {now:stamp,elapsedMs,time,sampleMs:Math.max(0,time-step),reset};
}
// Long presentation stalls snap the interpolated position, not the gait
// history of a still-living actor on monotonic actual simulation time.
// Only a true simulation rewind retires all identity/distance histories.
export function discardMotionHistoryOnClockReset(previous,clock){
  return Boolean(clock.reset&&previous&&(!Number.isFinite(clock.elapsedMs)||clock.elapsedMs<previous.elapsedMs));
}
const headings=['E','SE','S','SW','W','NW','N','NE'];
export function stableDirectionFor(x,y,last,marginDegrees=8){
  const mag=Math.hypot(x??0,y??0);if(mag<.0001)return last??'S';
  const angle=Math.atan2(y,x),index=headings.indexOf(last);
  if(index>=0){
    const center=index*Math.PI/4,delta=Math.atan2(Math.sin(angle-center),Math.cos(angle-center));
    if(Math.abs(delta)<Math.PI/8+marginDegrees*Math.PI/180)return last;
  }
  return directionFor(x,y);
}
const headingVector=dir=>{
  const i=headings.indexOf(dir),angle=Math.max(0,i)*Math.PI/4;
  return {x:Math.cos(angle),y:Math.sin(angle)};
};
// Snap only identities/teleports/new presentation epochs. In ordinary play
// interpolate the positional and accumulated resolved-distance tracks with
// the *same* fraction. No exponential easing towards a moving 20 Hz target.
export function sampleVisualEntity(previous,e,elapsedMs,clock,safeChord=null){
  const measured=e.distanceTravelled??(previous?.current.distance??0);
  const raw={x:e.x,y:e.y,distance:measured,ms:elapsedMs,generation:e.generation,dead:e.dead};
  const retired=previous?.current;
  const reset=clock.reset||!retired||retired.generation!==e.generation||retired.dead!==e.dead||
    measured<retired.distance-1e-6||elapsedMs<retired.ms||elapsedMs-retired.ms>200||
    Math.hypot(e.x-retired.x,e.y-retired.y)>220;
  let from=reset?raw:previous.from,current=reset?raw:retired;
  let speed=reset?0:(previous.speed??0),moveX=reset?(e.facingX??0):(previous.moveX??0),moveY=reset?(e.facingY??1):(previous.moveY??1);
  // A skipped paint does not erase the actual latest collision-resolved
  // movement vector. Use the model's final real tick (not its attack aim)
  // to recover local speed/heading when the next paint must snap position.
  const sameMovingIdentity=reset&&retired&&retired.generation===e.generation&&retired.dead===e.dead&&
    !e.dead&&e.moving&&measured>=retired.distance-1e-6&&elapsedMs>=retired.ms;
  if(sameMovingIdentity){
    const step=e.previousStep;
    if(step&&step.generation===raw.generation&&step.dead===raw.dead&&step.ms===elapsedMs-50&&step.distance<=raw.distance){
      const dx=raw.x-step.x,dy=raw.y-step.y,mag=Math.hypot(dx,dy),travel=Math.max(0,raw.distance-step.distance);
      if(mag>1e-5&&travel>0){speed=travel/.05;moveX=dx/mag;moveY=dy/mag;}
    }
    if(speed<=0&&previous?.speed>0){speed=previous.speed;moveX=previous.moveX;moveY=previous.moveY;}
  }
  if(!reset&&(raw.ms!==retired.ms||raw.x!==retired.x||raw.y!==retired.y||raw.distance!==retired.distance)){
    from=retired;current=raw;
    // A tick's chord is certified by the collision solver. When rendering
    // skips multiple ticks, however, their straight shortcut may cut a rock
    // or riverbank. Sample the actual final tick instead of inventing a chord.
    if(raw.ms-retired.ms>50&&safeChord&&!safeChord(retired,raw)){
      const step=e.previousStep;
      from=step&&step.ms===raw.ms-50&&step.generation===raw.generation&&step.dead===raw.dead&&
        step.distance>=retired.distance&&step.distance<=raw.distance&&safeChord(step,raw)?step:raw;
    }
    const dt=Math.max(1,raw.ms-from.ms)/1000,travel=Math.max(0,raw.distance-from.distance);
    const actual=travel/dt,dx=raw.x-from.x,dy=raw.y-from.y,mag=Math.hypot(dx,dy);
    if(mag>1e-5){moveX=dx/mag;moveY=dy/mag;}
    // First real movement responds immediately. Subsequent noisy joystick/
    // collision speeds have a short filter only for Gait selection, not travel.
    if(actual>0)speed=speed>0?speed+(actual-speed)*(1-Math.exp(-dt*11)):actual;
    else if(!e.moving)speed=0;
  }
  const span=current.ms-from.ms,t=span>0?clamp((clock.sampleMs-from.ms)/span,0,1):1;
  const lerp=(a,b)=>a+(b-a)*t;
  const x=lerp(from.x,current.x),y=lerp(from.y,current.y),distance=lerp(from.distance,current.distance);
  const inFlight=span>0&&t<1&&current.distance>from.distance+1e-6;
  const distanceDelta=reset?0:Math.max(0,distance-(previous.distance??distance));
  const moving=!e.dead&&(Boolean(e.moving)||inFlight||distanceDelta>.025);
  return {from,current,x,y,distance,speed,visualSpeed:moving?Math.max(speed,reset?0:(previous?.speed??0)):0,moveX,moveY,moving,generation:e.generation,dead:e.dead};
}
// 30 Hz painted pose changes are real animation frames, not interpolated
// double exposures. The exact nearest-pose residual is discontinuous by one
// stride sample; applying it wholesale to the body makes the sprite jump
// against a continuous camera. Ease that *visual-only* correction, bounding
// displacement per paint. The real contact anchor/position and phase are
// untouched. Report exact target vs applied offset for raster/contact QA.
export function smoothPoseOffset(previous,target,dtSeconds){
  const prior=previous??{x:0,y:0};
  const seconds=clamp(Number.isFinite(dtSeconds)?dtSeconds:0,0,.1);
  const gain=1-Math.exp(-seconds*22),dx=(target.x-prior.x)*gain,dy=(target.y-prior.y)*gain;
  const length=Math.hypot(dx,dy),limit=Math.min(.65,seconds*36);
  const f=length>limit&&length>0?limit/length:1;
  return {x:prior.x+dx*f,y:prior.y+dy*f};
}
// Visual intensity only. Native projected stride and authored sampling
// still drive phase from real collision-resolved distance; never modify
// movement speed or the model. All four painted gaits are reachable within
// the existing analog/WASD speed range, independent of the viewing angle.
export const PAINTED_PLAYER_GAIT_INTENSITY=Object.freeze({walk:.23,jog:.46,run:.73,sprint:1});
export function paintedPlayerGaitSpeed(name){return EXPLORE_RULES.moveSpeed*PAINTED_PLAYER_GAIT_INTENSITY[name];}
function candidateGait(actor,entity,isPlayer,dir,previous,now,delta){
  const old=previous?.gait,speed=Math.max(0,entity.visualSpeed??0);
  if(!entity.moving&&old)return {name:old,changedAt:previous.gaitChangedAt??now,pending:null,pendingSince:now};
  if(!isPlayer){
    const best=(entity.mode==='chasing'||entity.mode==='returning')&&actor.animations.sprint?'sprint':speed>105&&actor.animations.jog?'jog':'walk';
    return {name:best,changedAt:best===old?(previous?.gaitChangedAt??now):now,pending:null,pendingSince:now};
  }
  const candidates=[];
  for(const name of ['walk','jog','run','sprint']){
    const directions=actor.animations?.[name]?.directions,clip=directions?.[dir]??directions?.S;if(!clip)continue;
    const distance=clip.cycleGroundPixels??(clip.strideMeters??1)*(clip.projectedPixelsPerMeter??100)*(actor.scale??1)*(clip.projectedForwardFactor??.815215);
    // A genuine painted heading has its own projected ground stride.
    // The screen-space stride can shorten toward north and south. Distance still controls the actual sampled phase per view,
    // but a turn at unchanged input speed must not change the gait itself.
    // Use one common speed scale across all eight genuine projections.
    const reference=actor.paintedVersion===4?
      Object.values(directions).reduce((sum,c)=>sum+c.cycleGroundPixels,0)/Object.keys(directions).length:distance;
    const nominal=actor.paintedVersion===4?paintedPlayerGaitSpeed(name):reference*(clip.fps??30)/(clip.frames?.length??1);
    if(nominal>0)candidates.push({name,score:Math.abs(Math.log(Math.max(1,speed)/nominal))});
  }
  candidates.sort((a,b)=>a.score-b.score);
  const best=candidates[0]??{name:'walk',score:0},oldCandidate=candidates.find(v=>v.name===old);
  const held={name:old??best.name,changedAt:previous?.gaitChangedAt??now,pending:null,pendingSince:now};
  if(!oldCandidate||old===best.name||!previous?.locomoting||previous.dir!==dir)return {name:best.name,changedAt:best.name===old?held.changedAt:now,pending:null,pendingSince:now};
  if(oldCandidate.score<best.score+.20)return held;
  const since=previous.pendingGait===best.name?previous.pendingGaitSince:now;
  const cycle=previous.cycleDistance??1,oldPhase=previous.gaitPhase??0;
  const nextPhase=phaseAfterTravel(oldPhase,delta,cycle);
  const crossedHalf=(Math.floor(oldPhase*2)!==Math.floor(nextPhase*2));
  if(now-since>=220||(now-since>=90&&crossedHalf&&now-held.changedAt>=110)){
    return {name:best.name,changedAt:now,pending:null,pendingSince:now};
  }
  return {...held,pending:best.name,pendingSince:since};
}
export function resolveSpriteFrame(assets,entity,isPlayer,state,previous,presentationMs,paintNow){
  const actors=assets.actors,key=isPlayer?'cultivator':entity.species;
  const actor=actors[key]??actors[isPlayer?'player':String(key).toLowerCase()]??Object.values(actors)[isPlayer?0:1];
  if(!actor)return null;
  const visualDistance=entity.visualDistance??entity.distanceTravelled??0;
  const sameGeneration=Boolean(previous&&previous.generation===entity.generation&&previous.dead===entity.dead&&
    visualDistance>=(previous.visualDistance??visualDistance)-1e-6);
  if(!sameGeneration)previous=null;
  const delta=previous?Math.max(0,visualDistance-(previous.visualDistance??visualDistance)):0;
  const animMs=Number.isFinite(presentationMs)?presentationMs:state.elapsedMs;
  const lastMotion=entity.moving||delta>.025?animMs:(previous?.lastMotion??-Infinity);
  // A brief 50 ms collision/input boundary cannot flash an idle frame. Once
  // stopped the held gait phase freezes; no artificial idle-foot skating.
  const nativeMoving=Boolean(actor.paintedVersion===4||isPlayer&&actor.movingStrikeVersion);
  const attackId=entity.lastAttackAtMs;
  const attacking=!entity.dead&&attackId!=null&&animMs<(entity.attackUntilMs??0)&&(!nativeMoving||animMs>=attackId);
  // A beast's real attack is issued only after its simulation stops chasing.
  // Do not hide the entire charge-following strike behind the player's
  // recent-motion grace. An interpolated, actually travelling beast still
  // uses locomotion until its collision-resolved distance truly settles.
  const locomoting=!entity.dead&&(entity.moving||delta>.025||
    ((!nativeMoving||isPlayer||!attacking)&&previous?.locomoting&&animMs-lastMotion<65));
  const sameAttack=attacking&&previous?.attackId===attackId;
  const travelDir=locomoting?stableDirectionFor(entity.moveX??entity.facingX,entity.moveY??entity.facingY,previous?.travelDir??previous?.dir,8):
    (previous?.travelDir??previous?.dir??stableDirectionFor(entity.facingX,entity.facingY));
  // Remember the paid hit's target direction. Movement can change the model's
  // facing on the following simulation tick, but this does not rotate a hit.
  const attackAimX=attacking?(sameAttack&&Number.isFinite(previous.attackAimX)?previous.attackAimX:entity.attackAimX??entity.facingX):0;
  const attackAimY=attacking?(sameAttack&&Number.isFinite(previous.attackAimY)?previous.attackAimY:entity.attackAimY??entity.facingY):0;
  const attackDir=attacking?(sameAttack&&previous.attackDir?previous.attackDir:
    stableDirectionFor(attackAimX,attackAimY,previous?.dir,3)):null;
  const attackTravelled=attacking&&(locomoting||(isPlayer&&sameAttack&&previous.attackTravelled));
  let dir=entity.dead?(previous?.dir??'S'):nativeMoving?
    (locomoting?travelDir:attacking&&!attackTravelled?attackDir:previous?.dir??travelDir):
    attacking?(sameAttack&&previous?.action==='attack'?previous.dir:attackDir):
    locomoting?travelDir:(previous?.dir??stableDirectionFor(entity.facingX,entity.facingY));
  const selected=candidateGait(actor,{...entity,moving:locomoting},isPlayer,nativeMoving&&locomoting?travelDir:dir,previous,animMs,delta);
  const gait=selected.name;
  // If supplied, the actual run/sprint strike cels are whole-body periodic samples at the
  // exact existing gait phase. They must never restart on an attack trigger
  // or face away from the real travel path. No invented backwards strike:
  // slower, side-on and retreating hits retain the matched travel locomotion.
  const matched=gait+'strike';
  const mx=entity.moveX??entity.facingX,my=entity.moveY??entity.facingY;
  const norm=Math.hypot(mx,my)*Math.hypot(attackAimX,attackAimY);
  const aligned=norm>1e-8&&(mx*attackAimX+my*attackAimY)/norm>=Math.cos(Math.PI/8);
  const nativeStrike=isPlayer&&nativeMoving&&attacking&&locomoting&&travelDir===attackDir&&aligned&&Boolean(actor.animations[matched]);
  const action=nativeMoving?(attacking&&!locomoting&&!attackTravelled?'attack':locomoting?(nativeStrike?matched:gait):'idle'):
    attacking?'attack':locomoting?gait:'idle';
  const attackVisual=attacking?(action==='attack'?'stationary':nativeStrike?'travel-aligned-strike':'travel-preserving-hit'):null;
  const getClip=name=>{const directional=(actor.animations?.[name]??actor.animations?.idle)?.directions??{};return directional[dir]??directional.S??Object.values(directional)[0];};
  const clip=getClip(action),gaitClip=getClip(gait);
  if(!clip?.frames?.length)return previous??null;
  // A late/first render of an in-progress strike must show the pose that
  // belongs to that attack, not restart wind-up or squeeze ten poses into
  // its remaining tail. Birth/respawn and new attacks have distinct IDs.
  const start=attacking?attackId:previous&&previous.action===action?previous.start:animMs;
  const diagonalFactor=Math.sqrt(.5+.5*Math.sin(35*Math.PI/180)**2),fallbackSpeed=isPlayer?220:Math.max(60,entity.visualSpeed??100);
  const cycleDistance=gaitClip?.cycleGroundPixels??gaitClip?.projectedStrideWorldPixels??gaitClip?.strideWorldPixels??
    (Number.isFinite(gaitClip?.strideMeters)?gaitClip.strideMeters*(gaitClip.projectedPixelsPerMeter??100)*(actor.scale??1)*(gaitClip.projectedForwardFactor??diagonalFactor):
      gaitClip?.stridePixels?gaitClip.stridePixels*(actor.scale??1):fallbackSpeed*(gaitClip?.frames?.length??8)/(gaitClip?.fps??10));
  let basePhase=previous?.gaitPhase??0;
  if(previous&&!previous.locomoting&&locomoting&&animMs-(previous.lastMotion??-Infinity)>150)basePhase=0;
  let gaitPhase=entity.dead?0:phaseAfterTravel(basePhase,delta,cycleDistance);
  const fraction=attacking?clamp((animMs-start)/Math.max(1,entity.attackUntilMs-start),0,1):0;
  const walking=action!=='attack'&&action!=='idle',sample=walking?sampleIllustratedPose(gaitPhase,clip,cycleDistance):{index:0,offset:0};
  const idlePhase=Math.max(0,(animMs-start)*(clip.fps??8)/1000)/clip.frames.length;
  // A direct illustrated strike has a drawn ready/recovery endpoint. Give
  // that real terminal pose a final display slot within the unchanged
  // 250ms combat visual window instead of dropping the last painting just
  // as the model changes to idle. No attack/cooldown timing is changed.
  const attackSpan=Math.max(1,(entity.attackUntilMs??start)-start);
  // Reserve a full minimum-tier presentation interval (or one quarter of a
  // genuinely shorter visual window) for the native recovery pose. Dense
  // 24/30-cel paper strips otherwise lost the last pose at actual 30/60Hz.
  const recoveryHold=Math.min(attackSpan*.25,Math.max(attackSpan/Math.max(2,clip.frames.length),1000/30));
  const authoredStrikePhase=clip.frames[0].phase===undefined?fraction:clamp(fraction*attackSpan/Math.max(1,attackSpan-recoveryHold),0,1);
  const index=entity.dead?0:action==='attack'?sampleIllustratedPose(authoredStrikePhase,clip).index:
    action==='idle'?(clip.frames[0].phase===undefined?Math.floor(idlePhase*clip.frames.length)%clip.frames.length:
      sampleIllustratedPose(idlePhase,clip).index):sample.index;
  const frame=clip.frames[index],path=frame?.image??clip.image,image=assets.images.get(path)??assets.paperImage?.(path)??null;
  if(!frame||(!image&&!assets.paper?.basePages[path]))return previous??null;
  const vector=headingVector(dir),targetOffset={x:-vector.x*sample.offset,y:-vector.y*sample.offset};
  const paintSeconds=previous?clamp((paintNow-previous.paintNow)/1000,0,.1):0;
  const displayOffset=smoothPoseOffset(previous?.displayOffset,targetOffset,paintSeconds);
  const drawX=entity.x+displayOffset.x,drawY=entity.y+displayOffset.y,renderScale=actor.scale??1,flip=frame.flipX??clip.flipX??false;
  const toPoint=point=>point?[drawX+(flip?-1:1)*point[0]*renderScale,drawY+point[1]*renderScale]:null;
  const toWorld=weapon=>weapon?Object.fromEntries(['grip','tip'].map(k=>[k,toPoint(weapon[k])])):null;
  const before=clip.frames[index===0?(clip.loop?clip.frames.length-1:0):index-1];
  const weaponVisibility=frame.weaponVisibility??(frame.weapon?'drawn':'occluded');
  const previousDrawn=!['sheathed','occluded'].includes(before.weaponVisibility);
  return {frame,image,poseClip:clip,actorKey:key,scale:renderScale,labelHeight:actor.displayHeight??64,flip,start,action,dir,gait,gaitPhase,
    visualDistance,cycleDistance,frameIndex:index,frameCount:clip.frames.length,generation:entity.generation,dead:entity.dead,visualSpeed:entity.visualSpeed,
    projectionView:clip.projectionView??dir,sampleOffsetDistance:sample.offset,displayOffset,targetOffset,paintNow,
    contactCorrectionError:Math.hypot(displayOffset.x-targetOffset.x,displayOffset.y-targetOffset.y),
    drawX,drawY,locomoting,lastMotion,travelDir,attackDir,attackAimX,attackAimY,attackTravelled,attackVisual,
    weapon:toWorld(frame.weapon),weaponVisibility,weaponGrip:toPoint(frame.visibleGrip??frame.weapon?.grip),previousWeapon:previousDrawn?toWorld(before.weapon):null,
    gaitChangedAt:selected.changedAt,pendingGait:selected.pending,pendingGaitSince:selected.pendingSince,attackId:attacking?attackId:null};
}

// Pure rendered-world sword geometry. grip/tip come from the very same
// decoded complete painted body cel and pivot, including its visual draw correction.
// The narrow crescent follows the blade's current projected angle/preceding
// real pose; its leading end touches the blade. Parent/source-root clipping
// keeps every trail point above the boots instead of a foot-centred flash.
export function weaponSlashGeometry(sprite,aimAngle=0){
  const weapon=sprite?.weapon;
  if(!weapon||sprite.dead||['sheathed','occluded'].includes(sprite.weaponVisibility))return null;
  const [gx,gy]=weapon.grip,[tx,ty]=weapon.tip,dx=tx-gx,dy=ty-gy;
  const length=Math.hypot(dx,dy),groundY=sprite.drawY-9;
  if(!Number.isFinite(length)||length<1e-6||gy>=groundY)return null;
  const bladeAngle=Math.atan2(dy,dx);
  const safeRadius=(theta,r)=>Math.max(0,Math.min(r,Math.sin(theta)>1e-8?(groundY-gy)/Math.sin(theta):r));
  const radius=safeRadius(bladeAngle,length);
  if(radius<1e-6)return null;
  const prior=sprite.previousWeapon;
  const priorAngle=prior?Math.atan2(prior.tip[1]-prior.grip[1],prior.tip[0]-prior.grip[0]):bladeAngle;
  const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
  let arc=clamp(wrap(bladeAngle-priorAngle)*2.0,-1.14,1.14);
  // In held travel-only hits or sub-pixel sweep, a small paid-hit flare is
  // attached to the actual sword. Aim only selects the narrow trailing
  // side; it does not pretend the posed body or blade faces the target.
  if(Math.abs(arc)<.16)arc=(Math.sin(aimAngle-bladeAngle)<0?-1:1)*.38;
  const outer=[],inner=[],segments=10;
  for(let i=0;i<=segments;i++){
    const t=i/segments,theta=bladeAngle-arc*(1-t);
    const r=safeRadius(theta,radius),thickness=Math.min(5.2,Math.max(.3,r*.22))*Math.sin(Math.PI*t);
    outer.push([gx+Math.cos(theta)*r,gy+Math.sin(theta)*r]);
    inner.push([gx+Math.cos(theta)*Math.max(0,r-thickness),gy+Math.sin(theta)*Math.max(0,r-thickness)]);
  }
  return {grip:[gx,gy],tip:[tx,ty],anchor:outer.at(-1),outer,inner,groundY,bladeAngle};
}
// A sheathed or genuinely partially occluded weapon may produce only a
// tiny paid-hit glint at its actually visible hilt, never an invented blade.
export function hiltHitGlintGeometry(sprite){
  if(!sprite||sprite.dead||!['sheathed','occluded'].includes(sprite.weaponVisibility))return null;
  const anchor=sprite.weaponGrip??sprite.weapon?.grip;
  if(!Array.isArray(anchor)||anchor.length!==2||!anchor.every(Number.isFinite))return null;
  const groundY=sprite.drawY-9,radius=Math.min(4.5,groundY-anchor[1]);
  if(!Number.isFinite(radius)||radius<.3)return null;
  return {anchor:[...anchor],groundY,radius};
}
function paintHiltHitGlint(ctx,g,screen,scale,phase){
  if(!g||phase>=1)return;
  const [x,y]=screen(...g.anchor),r=g.radius*scale;
  const intensity=Math.sin(Math.PI*Math.min(1,Math.max(0,phase)))*.58;
  ctx.save();ctx.globalAlpha=intensity;
  const glow=ctx.createRadialGradient(x,y,0,x,y,r);
  glow.addColorStop(0,'#fff9d5e8');glow.addColorStop(.33,'#d5ffe8aa');glow.addColorStop(1,'#9adbbb00');
  ctx.fillStyle=glow;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();
  const q=r*.57;ctx.fillStyle='#fff9df';ctx.beginPath();
  ctx.moveTo(x,y-q);ctx.lineTo(x+q*.22,y-q*.22);ctx.lineTo(x+q,y);
  ctx.lineTo(x+q*.22,y+q*.22);ctx.lineTo(x,y+q);ctx.lineTo(x-q*.22,y+q*.22);
  ctx.lineTo(x-q,y);ctx.lineTo(x-q*.22,y-q*.22);ctx.closePath();ctx.fill();ctx.restore();
}
function paintWeaponSlash(ctx,geometry,screen,scale,phase){
  if(!geometry||phase>=1)return;
  const o=geometry.outer.map(p=>screen(...p)),inn=geometry.inner.map(p=>screen(...p));
  const first=o[0],last=o.at(-1);ctx.save();ctx.globalAlpha=(1-phase)**1.45;
  const fill=ctx.createLinearGradient(...first,...last);
  fill.addColorStop(0,'#62bca600');fill.addColorStop(.42,'#9ce3cda8');fill.addColorStop(.85,'#efffe8f0');fill.addColorStop(1,'#fff9dacc');
  const stroke=ctx.createLinearGradient(...first,...last);
  stroke.addColorStop(0,'#ffffdb00');stroke.addColorStop(.70,'#ebffdbad');stroke.addColorStop(1,'#fffbc9ff');
  ctx.fillStyle=fill;ctx.beginPath();ctx.moveTo(...first);o.slice(1).forEach(p=>ctx.lineTo(...p));
  inn.slice().reverse().forEach(p=>ctx.lineTo(...p));ctx.closePath();ctx.fill();
  ctx.strokeStyle=stroke;ctx.lineWidth=Math.max(.7,1.25*scale);ctx.beginPath();ctx.moveTo(...first);o.slice(1).forEach(p=>ctx.lineTo(...p));ctx.stroke();ctx.restore();
}

// Carry the fractional frame budget across refreshes. Starting the budget
// over at every paint drops a 60 Hz presentation budget to 37.5 Hz at
// 75 Hz, 45 Hz at 90 Hz and 48 Hz at 144 Hz. A pause discards overdue
// slots: never burst through missed paints or replay a frame.
export function advancePaintDeadline(next, now, hz){
  const interval=1000/hz, tolerance=Math.min(.7,interval*.05);
  if(!Number.isFinite(next)||now-next>250)return now+interval;
  if(now+tolerance<next)return null;
  const slots=1+Math.floor((now+tolerance-next)/interval);
  return next+slots*interval;
}

export function createExploreRenderer(canvas,overlay,map,assets){
  const ctx=overlay.getContext('2d',{alpha:true,willReadFrequently:false});if(!ctx)throw Error('2D canvas unavailable');
  let gpu=null,kind='canvas2d',disposed=false,quality,dpr=1,cssW=1,cssH=1,nextPaint=-Infinity,gpuVerified=false,hardwareLimit=Infinity,cameraInsets=null;
  const frameStates=new Map(),visualPositions=new Map(),shadowScratch={canvas:null};let presentationClock=null;const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let lastSlashGeometry=null,lastHiltGlint=null,lastReadability=null;
  const inkScratch={},inkNameWidths=new Map();let playerInkLeft=0,playerInkRight=0;
  for(const a of Object.values(assets.actors.cultivator.animations??{}))for(const clip of Object.values(a.directions??{}))for(const f of clip.frames??[]){
    const k=assets.actors.cultivator.scale;playerInkLeft=Math.max(playerInkLeft,f.pivotX*k,(f.w-f.pivotX)*k);playerInkRight=Math.max(playerInkRight,f.pivotX*k,(f.w-f.pivotX)*k);
  }
  let retinaHeadroom=null,retinaBackingCap=Infinity,retinaBackingChanges=0;
  try{
    const ua=navigator.userAgent??'',gpuQA=new URLSearchParams(location.search).get('gpuQA')==='1';
    const webkitMobile=/iPhone|iPad|iPod/i.test(ua)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
    const safari=/AppleWebKit/i.test(ua)&&!/(Chrome|Chromium|Edg|OPR)/i.test(ua);
    // WebKit's WebGL layer can report a successful context yet composite
    // black over real Canvas HUD content. Use its native Canvas compositor
    // by default on Safari/iOS; explicit QA can still compare hardware GL.
    const gl=(!webkitMobile&&!safari||gpuQA)?canvas.getContext('webgl',{...preferHardwareContext(),alpha:false,antialias:false,preserveDrawingBuffer:false}):null;
    if(gl&&(!isSoftwareWebGL(gl)||gpuQA)){
      gpu=glPainter(gl,assets.groundShadow);kind='webgl';
      hardwareLimit=Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE),gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),...gl.getParameter(gl.MAX_VIEWPORT_DIMS));
      // Every atlas is already decoded by the loading gate. Allocate its
      // hardware texture once here, not when turning to a new direction
      // for the first time in the middle of combat. Canvas/iOS stores no
      // duplicate GPU atlas here.
      gpu.prime([assets.background,...assets.images.values(),...assets.occluders.map(o=>o.image)]);
    }
  }catch{gpu?.dispose();gpu=null;kind='canvas2d';}
  // Keep a decoded optional high-density paper pool separate from the
  // immutable fallback atlases. Desktop 1x and old assets never request it.
  const paperCatalog=assets.paper?{...assets.paper.basePages,...(assets.paperHigh===false?{}:assets.paper.pages)}:null;
  const paperCache=paperCatalog&&assets.loadPaperRetina?
    createPaperTierCache(paperCatalog,assets.loadPaperRetina,{budget:assets.paper.poolDecodedBytes,critical:path=>Object.hasOwn(assets.paper.basePages,path),evict:image=>gpu?.release(image)}):null;
  const renderAssets=paperCache?{...assets,paperImage:path=>paperCache.get(path)}:assets;
  let paperEmergencyDraws=0;
  async function warmRetina(){
    if(!paperCache)return false;
    const base=[...assets.paper.basePagesByActor.cultivator,...assets.paper.basePagesByActor.boar];
    if(!await paperCache.warm(base,{timeout:18000}))throw Error('Complete initial paper poses could not decode');
    if(gpu)try{gpu.prime(base.map(k=>paperCache.get(k)));}catch{gpu.dispose();gpu=null;kind='canvas2d';canvas.style.opacity='0';}
    if(assets.paperHigh===false)return true;
    const clip=assets.actors.cultivator.animations.idle.directions.S;
    return paperCache.warm([...base,...clip.retinaPages],{timeout:4500});
  }
  // Small reusable display list for hardware-context loss. Keep only
  // the already-rendered geometry, never cloned pixels or game state.
  // The game model may advance after the last paint; loss must replay
  // those *same* poses, without resampling animation or reapplying time.
  const presentedQuads=[];let presentedCount=0,presentedCamera=null;
  const lost=e=>{
    e.preventDefault();
    const wasGPU=Boolean(gpu);gpu=null;kind='canvas2d';gpuVerified=false;nextPaint=-Infinity;
    if(wasGPU&&!disposed&&presentedCamera){
      // The overlay contains the old labels and effects. Paint from front
      // to back behind them; this reconstructs the complete world without
      // an extra full-screen texture, GPU readback, or one-frame flash.
      ctx.save();ctx.globalCompositeOperation='destination-over';ctx.globalAlpha=1;
      const fallback=canvasPainter(ctx,dpr,presentedCamera,shadowScratch,assets.groundShadow,false);
      for(let i=presentedCount-1;i>=0;i--)fallback.quad(...presentedQuads[i]);
      fallback.finish();ctx.restore();
    }
    canvas.style.opacity='0';
    presentedCount=0;presentedCamera=null;presentedQuads.length=0;
  };
  canvas.addEventListener('webglcontextlost',lost);
  if(!gpu)canvas.style.opacity='0';
  function resize(w,h){
    if(w<1||h<1)return;
    cssW=w;cssH=h;const maxQuality=deviceExploreRenderQuality(w,h,{touch:cameraInsets?.touch??false,maxTextureSize:hardwareLimit});
    quality=maxQuality.retinaCompact?Object.freeze({...maxQuality,dpr:Math.min(maxQuality.dpr,retinaBackingCap),maximumDpr:maxQuality.dpr,adaptiveBackingChanges:retinaBackingChanges}):maxQuality;
    dpr=quality.dpr;
    const bw=Math.ceil(w*dpr),bh=Math.ceil(h*dpr);
    let cleared=false;
    if(overlay.width!==bw||overlay.height!==bh){overlay.width=bw;overlay.height=bh;cleared=true;}
    if(canvas.width!==bw||canvas.height!==bh){canvas.width=bw;canvas.height=bh;cleared=true;gpuVerified=false;}
    // A backing-store resize clears pixels. Never skip that next redraw on
    // a frame-cap boundary (Safari dynamic viewport/address-bar resize).
    if(cleared)nextPaint=-Infinity;
  }
  function render(state,effects,now){
    if(disposed)return null;
    if(!quality){resize(canvas.clientWidth||1,canvas.clientHeight||1);}
    const clock=advancePresentationClock(presentationClock,now,state.elapsedMs,50);
    if(discardMotionHistoryOnClockReset(presentationClock,clock)){frameStates.clear();visualPositions.clear();}
    presentationClock=clock;
    const player=state.player,visuals=new Map();
    const paid=effects.find(e=>e.kind==='slash'&&e.at===player.lastAttackAtMs);
    const paidAim=paid?{attackAimX:Math.cos(paid.angle??0),attackAimY:Math.sin(paid.angle??0)}:{};
    // Interpolate collision-resolved snapshots on their shared presentation
    // clock. Distance and world position are sampled with exactly the same t.
    for(const e of [...state.enemies,player]){
      const id=e===player?'player':e.id;
      const safeChord=map.collisionMask?(a,b)=>canTraverseExploreSegment(map,a.x,a.y,b.x,b.y,e.radius,e===player?null:map.zones.find(z=>z.id===e.zoneId)):null;
      const next=sampleVisualEntity(visualPositions.get(id),e,state.elapsedMs,clock,safeChord);
      visualPositions.set(id,next);
      visuals.set(id,{...e,...(e===player?paidAim:{}),x:next.x,y:next.y,moving:next.moving,moveX:next.moveX,moveY:next.moveY,
        visualSpeed:next.visualSpeed,visualDistance:next.distance});
    }
    const visualPlayer=visuals.get('player'),camera=cameraFor({map,width:cssW,height:cssH,player:visualPlayer,insets:cameraInsets,touch:cameraInsets?.touch??false});
    // Cap drawing rather than changing the deterministic simulation. Avoid
    // painting an extra frame on high-refresh low-tier hardware.
    const deadline=advancePaintDeadline(nextPaint,now,quality.interactiveHz);
    if(deadline===null)return camera;
    const headroom=observeExploreRetinaHeadroom(retinaHeadroom,now,quality);retinaHeadroom=headroom.state;
    if(headroom.cap!==null&&headroom.cap<quality.dpr){
      retinaBackingCap=Math.min(retinaBackingCap,headroom.cap);retinaBackingChanges++;
      // Resize and fully redraw the SAME existing world/pose in this call;
      // no blank intermediate presentation or altered logical camera.
      resize(cssW,cssH);
    }
    nextPaint=deadline;
    let painter;
    try{
      if(gpu){gpu.begin(camera);painter=gpu;ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,cssW,cssH);}
      else painter=canvasPainter(ctx,dpr,camera,shadowScratch,assets.groundShadow);
      const scale=camera.scale,screen=(x,y)=>[(x-camera.x)*scale,(y-camera.y)*scale];
      if(gpu)presentedCount=0;
      const quad=(image,sx,sy,sw,sh,x,y,w,h,flip,alpha,clipGround=false,actor=false)=>{
        const dx=(x-camera.x)*scale,dy=(y-camera.y)*scale,dw=w*scale,dh=h*scale;
        if(gpu){
          const q=presentedQuads[presentedCount]??(presentedQuads[presentedCount]=new Array(12));
          q[0]=image;q[1]=sx;q[2]=sy;q[3]=sw;q[4]=sh;q[5]=dx;q[6]=dy;q[7]=dw;q[8]=dh;
          q[9]=flip;q[10]=alpha;q[11]=clipGround;presentedCount++;
        }
        painter.quad(image,sx,sy,sw,sh,dx,dy,dw,dh,flip,alpha,clipGround,actor);
      };
      quad(assets.background,0,0,imageW(assets.background),imageH(assets.background),0,0,map.width,map.height);
      const visible=(x,y,r=180)=>x>=camera.x-r&&y>=camera.y-r&&x<=camera.x+camera.visibleW+r&&y<=camera.y+camera.visibleH+r;
      const queue=[],labels=[];
      const entities=[...state.enemies.filter(e=>e.alive).map(e=>visuals.get(e.id)),visualPlayer];
      for(const entity of entities){
        const isPlayer=entity===visualPlayer, id=isPlayer?'player':entity.id;
        const previous=frameStates.get(id),sprite=resolveSpriteFrame(renderAssets,entity,isPlayer,state,previous,clock.time,now);
        if(sprite)frameStates.set(id,{...sprite,x:entity.x,y:entity.y});
        if(!visible(entity.x,entity.y))continue;
        // Cast geometry is from exactly the currently displayed original
        // RGBA frame, including its fixed-light mirror-specific projection
        // and planted contact penumbra. It shares the corrected visible foot
        // origin and cannot advance on its own clock. All cast shadows are
        // painted on the ground before sorted actors/foreground occluders.
        queue.push({depthY:entity.y,type:'actor',entity,isPlayer,sprite,wasRetina:Boolean(previous?.presentedTier==='retina'&&previous?.action===sprite?.action&&previous?.dir===sprite?.dir)});
      }
      if(paperCache){
        const wantHigh=assets.paperHigh!==false&&(quality.dpr*scale)>1.05;
        const visibleActors=queue.filter(q=>q.sprite).sort((a,b)=>Number(b.isPlayer)-Number(a.isPlayer)||Number(b.wasRetina)-Number(a.wasRetina)||
          Math.hypot(a.entity.x-visualPlayer.x,a.entity.y-visualPlayer.y)-Math.hypot(b.entity.x-visualPlayer.x,b.entity.y-visualPlayer.y));
        const required=[],prefetch=[],seen=new Set();let bytes=0;
        const add=(list,target)=>{
          const missing=(list??[]).filter(p=>!seen.has(p));
          const more=missing.reduce((n,p)=>n+paperCatalog[p].w*paperCatalog[p].h*4,0);
          if(!list?.length||bytes+more>assets.paper.poolDecodedBytes)return false;
          for(const k of missing){seen.add(k);target.push(k);}bytes+=more;return true;
        };
        // Base complete actor working sets are mandatory for currently visible
        // entities and player. Retained source Blob decode begins before an
        // arena reaches the visible margin, including timed entrance return.
        add(assets.paper.basePagesByActor.cultivator,required);
        for(const q of visibleActors)add(assets.paper.basePagesByActor[q.sprite.actorKey],required);
        const nearby=pad=>[...new Set(entities.filter(e=>e!==visualPlayer&&visible(e.x,e.y,pad)).map(e=>e.species))];
        // Anticipate an approaching arena before its sprites are visible.
        // The farther lookahead also leaves HTTP time, not just decode time.
        // Far speculative arenas must not displace visible sharp whole clips.
        const urgent=nearby(440);
        if(player.dead&&!urgent.includes('boar'))urgent.unshift('boar');
        for(const name of urgent)add(assets.paper.basePagesByActor[name],required);
        if(wantHigh){
          for(const q of visibleActors)if(q.sprite.scale*quality.dpr*scale>1.05)
            q.retinaWanted=add(q.sprite.poseClip.retinaPages,required);
        }
        const dirs=['E','SE','S','SW','W','NW','N','NE'];
        const playerQueue=visibleActors.find(q=>q.isPlayer);
        const sp=playerQueue?.sprite,pa=sp&&assets.actors[sp.actorKey],at=sp?dirs.indexOf(sp.dir):-1;
        const getPlayer=(action,name)=>pa?.animations[action]?.directions[name]?.retinaPages;
        if(wantHigh&&sp){
          // Predecode the likely immediate turn/stop/strike before distant
          // optional species. These are often used on the next real input.
          for(const n of [dirs[(at+1)%8],dirs[(at+7)%8]])add(getPlayer(sp.action,n),prefetch);
          add(getPlayer('idle',sp.dir),prefetch);add(getPlayer('attack',sp.dir),prefetch);
          if(sp.action==='idle'){
            add(getPlayer('sprint',sp.dir),prefetch);
            add(getPlayer('sprint',dirs[(at+1)%8]),prefetch);
          }
        }
        for(const name of nearby(950))add(assets.paper.basePagesByActor[name],prefetch);
        if(!wantHigh)for(const name of ['boar','wolf','tiger'])add(assets.paper.basePagesByActor[name],prefetch);
        if(wantHigh&&sp){
          // Typical keyboard/full-stick traversal turns through the SAME
          // gait. Keep its actual directional clips ready before unrelated
          // gait variants; no per-frame interpolation or new source poses.
          const likely=sp.action==='idle'?'sprint':sp.action;
          for(const off of [2,6,3,5,4])add(getPlayer(likely,dirs[(at+off)%8]),prefetch);
          for(const k of ['walk','jog','run','sprint'])add(getPlayer(k,sp.dir),prefetch);
          for(const q of visibleActors)if(!q.isPlayer){
            const a=assets.actors[q.sprite.actorKey],d=q.sprite.dir;
            for(const action of ['idle','attack'])add(a.animations[action]?.directions[d]?.retinaPages,prefetch);
          }
        }
        assets.preferPaperBase?.([...required,...prefetch].filter(p=>Object.hasOwn(assets.paper.basePages,p)));
        paperCache.request(required,prefetch);
      }
      // Select each actual body once. The nearest matching original
      // fail-safe idle can never blank the character if a newly visible
      // retained Blob unexpectedly has not decoded. Normal QA requires
      // zero fail-safe presentations. Its own cast follows the exact pose.
      for(const q of queue){
        const s=q.sprite;if(!s)continue;
        const baseImage=paperCache?paperCache.get(s.frame.image):s.image;
        let variant=paperBodyVariant(s.frame,s.poseClip,baseImage,s.scale,q.retinaWanted?paperCache:null),flip=s.flip,shadowFrame=s.frame;
        if(!variant.image&&paperCache){
          const fallback=assets.actors[s.actorKey].paperFallback[s.dir];
          variant={frame:fallback,image:assets.images.get(fallback.image),scale:fallback.scale,tier:'emergency'};
          shadowFrame=fallback;flip=fallback.flipX;paperEmergencyDraws++;
        }
        q.bodyVariant=variant;q.bodyFlip=flip;
        const sh=shadowFrame.shadow,rect=shadowWorldRect(shadowFrame,s.drawX,s.drawY);
        if(sh&&rect){
          const image=assets.images.get(sh.image);
          quad(image,sh.x,sh.y,sh.w,sh.h,rect.x,rect.y,rect.w,rect.h,false,q.entity.dead ? .35 : 1,true);
        }
      }
      for(const o of assets.occluders)if(visible(o.x+o.w/2,o.y+o.h/2,Math.max(o.w,o.h)+100))queue.push({...o,type:'occluder'});
      queue.sort((a,b)=>a.depthY-b.depthY||String(a.entity?.id??a.type).localeCompare(String(b.entity?.id??b.type)));
      for(const item of queue){
        if(item.type==='occluder'){quad(item.image,0,0,imageW(item.image),imageH(item.image),item.x,item.y,item.w,item.h);continue;}
        const {entity,isPlayer,sprite}=item;
        if(sprite){
          const variant=item.bodyVariant??{frame:sprite.frame,image:sprite.image,scale:sprite.scale,tier:'base'};
          const {frame,image,scale:s}=variant,flip=item.bodyFlip??sprite.flip;
          const pose=frameStates.get(entity===visualPlayer?'player':entity.id);
          if(pose){pose.presentedTier=variant.tier;pose.presentedImage=frame.image;pose.presentedScale=s;}
          const pivotX=flip?frame.w-frame.pivotX:frame.pivotX;
          quad(image,frame.x,frame.y,frame.w,frame.h,sprite.drawX-pivotX*s,sprite.drawY-frame.pivotY*s,frame.w*s,frame.h*s,flip,entity.dead ? .4 : 1,false,true);
          const body=screenBodyRect(sprite,variant,flip,camera);item.inkBody=body;item.inkVariant=variant;item.inkFlip=flip;
          const [anchorX,anchorY]=screen(sprite.drawX,sprite.drawY-sprite.labelHeight),[footX,footY]=screen(sprite.drawX,sprite.drawY);
          labels.push({entity,isPlayer,body,anchorX,anchorY,footX,footY,name:isPlayer?'You':entity.name??map.zones.find(z=>z.id===entity.zoneId)?.enemyName??entity.species});
        }
      }
      painter.finish();
      if(gpu&&!gpuVerified){if(!gpu.verifyFirstFrame())throw Error('WebGL first-frame verification failed');gpuVerified=true;}
      // Actual painter depth remains unchanged. Only the authentic alpha
      // edge hidden by a later front BEAST receives the tiny ink cue.
      // No terrain/wall X-ray and no CPU pixel readback.
      ctx.setTransform(dpr,0,0,dpr,0,0);ctx.globalCompositeOperation='source-over';ctx.globalAlpha=1;
      let contourCandidates=0;
      const playerIndex=queue.findIndex(q=>q.type==='actor'&&q.isPlayer&&q.inkVariant);
      if(playerIndex>=0&&!visualPlayer.dead){
        const q=queue[playerIndex],front=queue.slice(playerIndex+1).flatMap(v=>{
          if(v.type==='actor'&&!v.isPlayer&&!v.entity.dead&&v.inkVariant)return [{rect:v.inkBody,variant:v.inkVariant,flip:v.inkFlip}];
          if(v.type==='occluder'){
            const [x,y]=screen(v.x,v.y);
            return [{rect:{x,y,w:v.w*scale,h:v.h*scale},variant:{frame:{x:0,y:0,w:imageW(v.image),h:imageH(v.image)},image:v.image},flip:false,scenery:true}];
          }
          return [];
        });
        const [fx,fy]=screen(q.sprite.drawX,q.sprite.drawY),margin=4;
        const envelope={x:Math.floor(fx-playerInkLeft*scale-margin),y:Math.floor(fy-PLAYER_VIEW_ENVELOPE.above*scale-margin),w:Math.ceil((playerInkLeft+playerInkRight)*scale+2*margin),h:Math.ceil((PLAYER_VIEW_ENVELOPE.above+PLAYER_VIEW_ENVELOPE.below)*scale+2*margin)};
        contourCandidates=paintOccludedPlayerInk(ctx,{rect:q.inkBody,variant:q.inkVariant,flip:q.inkFlip},front,inkScratch,envelope,dpr);
      }
      // Compact, stable prioritization: player + actual target are readable;
      // otherwise nearby focus gets the name, every other HP stays visible.
      ctx.font='600 10px system-ui,sans-serif';
      for(const l of labels){if(!inkNameWidths.has(l.name))inkNameWidths.set(l.name,ctx.measureText(l.name).width);l.nameWidth=inkNameWidths.get(l.name);}
      const inkPlan=planInkMarks(labels,{width:camera.width,height:camera.height,targetId:state.player.targetId,top:cameraInsets?.top??0,bottom:cameraInsets?.bottom??0,previous:lastReadability});
      paintInkMarks(ctx,inkPlan,scale);const inkById=new Map(inkPlan.marks.map(m=>[m.id,m]));
      lastReadability={...inkPlan,contourCandidates,contourPolicy:'source-alpha inner edge over front beasts only; later solid scenery retains depth',scratchMaxPixels:220000,scratchAllocatedPixels:Object.values(inkScratch).reduce((n,v)=>n+v.canvas.width*v.canvas.height,0)};
      lastSlashGeometry=null;lastHiltGlint=null;
      for(const effect of effects){
        const age=clock.time-effect.at;if(age<0||age>950)continue;
        const playerPose=frameStates.get('player');
        if(effect.kind==='slash'&&(assets.actors.cultivator?.movingStrikeVersion||assets.actors.cultivator?.paintedMotionVersion)){
          // Match the original damage event. It fades during the unchanged
          // 250ms visual strike window; never re-anchor an expired hit to a
          // subsequent idle pose. The event, cooldown and damage are intact.
          if(age<250&&playerPose?.attackId===effect.at&&playerPose.presentedTier!=='emergency'){
            const geometry=weaponSlashGeometry(playerPose,effect.angle??0);
            if(geometry){
              paintWeaponSlash(ctx,geometry,screen,scale,age/250);
              lastSlashGeometry={...geometry,at:effect.at,age,action:playerPose.action,dir:playerPose.dir,frameIndex:playerPose.frameIndex};
            }else{
              const glint=hiltHitGlintGeometry(playerPose);
              if(glint){
                paintHiltHitGlint(ctx,glint,screen,scale,age/250);
                lastHiltGlint={...glint,at:effect.at,age,action:playerPose.action,dir:playerPose.dir,frameIndex:playerPose.frameIndex,weaponVisibility:playerPose.weaponVisibility};
              }
            }
          }
          continue;
        }
        const [x,y]=screen(effect.x,effect.y);ctx.globalAlpha=clamp(1-age/850,0,1);
        if(effect.kind==='slash'||effect.kind==='claw'){
          // An actual tapered luminous crescent follows the paid melee strike,
          // not a perpetual aura. Beasts have short amber claw impacts.
          if(age<310){
            const angle=effect.angle??0,r=clamp(52*scale,22,90),phase=clamp(age/310,0,1);
            ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.globalAlpha=(1-phase)**1.6;
            if(effect.kind==='slash'){
              const gradient=ctx.createLinearGradient(.2*r,-r,.75*r,r);
              gradient.addColorStop(0,'#faffd000');gradient.addColorStop(.32,'#f8fce2dc');gradient.addColorStop(.66,'#b9f1d3e8');gradient.addColorStop(1,'#68ac8900');
              ctx.fillStyle=gradient;ctx.beginPath();ctx.moveTo(.1*r,-r*.78);
              ctx.bezierCurveTo(1.23*r,-r*.73,1.19*r,r*.60,.08*r,r*.88);
              ctx.bezierCurveTo(.77*r,r*.3,.86*r,-r*.29,.1*r,-r*.78);ctx.closePath();ctx.fill();
              ctx.strokeStyle='#fffadc';ctx.lineWidth=Math.max(1,1.6*scale);ctx.beginPath();ctx.moveTo(.40*r,-r*.79);ctx.bezierCurveTo(1.27*r,-r*.56,1.14*r,r*.37,.40*r,r*.75);ctx.stroke();
            }else{
              ctx.strokeStyle='#efc79c';ctx.lineWidth=Math.max(1,1.7*scale);
              for(let k=-1;k<=1;k++){ctx.beginPath();ctx.moveTo(.35*r,-.27*r+k*.22*r);ctx.quadraticCurveTo(.67*r,-.10*r+k*.22*r,.75*r,.16*r+k*.22*r);ctx.stroke();}
            }
            ctx.restore();
          }
        }else{
          // Paid damage/reward values are intact, but lean, separated
          // floating ink avoids covering a body or repeating huge outlines.
          const [nx,ny]=inkNumberPosition(effect,age,inkById.get(effect.entityId),[x,y],camera.width,camera.height,cameraInsets?.top??0,reduced.matches);
          ctx.textAlign='center';ctx.textBaseline='middle';ctx.font=effect.kind==='reward'?'650 11px system-ui,sans-serif':'650 10.5px system-ui,sans-serif';ctx.strokeStyle='#28372c';ctx.fillStyle=effect.kind==='reward'?'#d9e6b5':'#f4dfb4';ctx.lineWidth=2;ctx.strokeText(effect.text,nx,ny);ctx.fillText(effect.text,nx,ny);
        }
      }
      ctx.globalAlpha=1;
      if(gpu)presentedCamera=camera;
      paperCache?.completePresentation();
    }catch(error){
      if(gpu){gpu.dispose();gpu=null;kind='canvas2d';canvas.style.opacity='0';nextPaint=-Infinity;return render(state,effects,now);}
      throw error;
    }
    return camera;
  }
  return {resize,render,warmRetina,get paperTier(){return paperCache?{...paperCache.stats(),baseEncodedBytes:assets.paperBaseEncodedBytes,encodedSource:assets.paperEncodedStats?.()??null,staticFallbackDecodedBytes:assets.paper.fallbackDecodedBytes,emergencyDraws:paperEmergencyDraws}:null},setCameraInsets(next){if(cameraInsets?.top!==next.top||cameraInsets?.bottom!==next.bottom||cameraInsets?.touch!==next.touch){cameraInsets={...next};nextPaint=-Infinity;}},get kind(){return kind},get quality(){return quality},get readability(){return lastReadability},get poseViews(){
    // Read-only real presentation diagnostics, not a way to alter game state.
    return Object.fromEntries([...frameStates.entries()].map(([id,v])=>[id,{action:v.action,direction:v.dir,phase:v.gaitPhase,frameIndex:v.frameIndex,frameCount:v.frameCount,locomoting:v.locomoting,image:v.presentedImage??v.frame?.image??v.image?.src??null,presentedTier:v.presentedTier??'base',presentedTexelsPerWorld:1/(v.presentedScale??v.scale),visualX:v.drawX,visualY:v.drawY,attackVisual:v.attackVisual}]));
  },get gait(){
    const v=frameStates.get('player');
    return v?{action:v.action,direction:v.dir,gait:v.gait,attackVisual:v.attackVisual,attackDirection:v.attackDir,travelDirection:v.travelDir,attackId:v.attackId,weapon:v.weapon,weaponVisibility:v.weaponVisibility,weaponGrip:v.weaponGrip,slash:lastSlashGeometry,hiltGlint:lastHiltGlint,phase:v.gaitPhase,cycleDistance:v.cycleDistance,distance:v.visualDistance,
      frameIndex:v.frameIndex,frameCount:v.frameCount,speed:v.visualSpeed,visualX:v.drawX,visualY:v.drawY,smoothX:v.x,smoothY:v.y,projectionView:v.projectionView,sampleOffsetDistance:v.sampleOffsetDistance,flipX:v.flip,contactCorrectionError:v.contactCorrectionError,displayOffsetX:v.displayOffset?.x,displayOffsetY:v.displayOffset?.y,locomoting:v.locomoting,labelHeight:v.labelHeight,presentedTier:v.presentedTier??'base',presentedImage:v.presentedImage??v.frame?.image,presentedTexelsPerWorld:1/(v.presentedScale??v.scale),presentationMs:presentationClock?.time}:null;
  },dispose(){disposed=true;presentedCamera=null;presentedQuads.length=0;paperCache?.dispose();gpu?.dispose();gpu=null;canvas.removeEventListener('webglcontextlost',lost);canvas.style.opacity='';frameStates.clear();visualPositions.clear();ctx.clearRect(0,0,overlay.width,overlay.height);}};
}
