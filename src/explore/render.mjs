import {deviceRenderQuality, preferHardwareContext, isSoftwareWebGL} from '../render-quality.mjs';
import {canTraverseExploreSegment} from './model.mjs';

const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
// Verified original player frames extend up to 108.58 logical px above
// their ground pivot and 23.79 below it. Reserve extra space for the eased
// visual correction and the fixed-height name/HP label, not just the 96px body.
export const PLAYER_VIEW_ENVELOPE=Object.freeze({above:112,below:28,labelHeight:96,labelPad:26});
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
export async function prepareExploreAssets(map,manifest,base){
  const load=path=>loadImage(new URL(path,base).href);
  const background=await load(map.art.background);
  const paths=new Set();
  const actors=manifest.actors??manifest;
  for(const actor of Object.values(actors)){
    for(const animation of Object.values(actor.animations??{})){
      for(const direction of Object.values(animation.directions??{})){
        if(direction.image)paths.add(direction.image);
        for(const f of direction.frames??[])if(f.image)paths.add(f.image);
      }
    }
  }
  const pending=[...paths],entries=[];let cursor=0;
  await Promise.all(Array.from({length:Math.min(4,pending.length)},async()=>{while(cursor<pending.length){const path=pending[cursor++];entries.push([path,await load(path)]);}}));
  const images=new Map(entries), occluders=(map.art.occluders??[]).map(o=>cutoutFor(background,o,map)).filter(Boolean);
  const shadow=document.createElement('canvas');shadow.width=64;shadow.height=32;
  const c=shadow.getContext('2d');if(c){c.setTransform(1,0,0,.5,0,0);const g=c.createRadialGradient(32,32,2,32,32,31);g.addColorStop(0,'rgba(17,27,19,.46)');g.addColorStop(.52,'rgba(17,27,19,.27)');g.addColorStop(1,'rgba(17,27,19,0)');c.fillStyle=g;c.fillRect(0,0,64,64);}
  return {background,images,occluders,actors,shadow};
}
function canvasPainter(ctx,dpr,camera){
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,camera.width,camera.height);
  ctx.imageSmoothingEnabled=true;
  return {
    quad(image,sx,sy,sw,sh,x,y,w,h,flip=false,alpha=1){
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
function glPainter(gl){
  const shader=(kind,source)=>{
    const s=gl.createShader(kind);gl.shaderSource(s,source);gl.compileShader(s);
    if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)){const msg=gl.getShaderInfoLog(s);gl.deleteShader(s);throw Error(msg);}
    return s;
  };
  const precision=gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER,gl.HIGH_FLOAT)?.precision>0?'highp':'mediump';
  const v=shader(gl.VERTEX_SHADER,`attribute vec2 pos;attribute vec2 uv;attribute float alpha;varying ${precision} vec2 tex;varying ${precision} float opacity;void main(){gl_Position=vec4(pos,0.,1.);tex=uv;opacity=alpha;}`);
  // Match native Canvas's premultiplied-alpha filtering, including pale
  // fabric and fur AA edges. Sampling straight alpha in the atlas would
  // otherwise darken subpixel edges while sprite/camera movement changes.
  const f=shader(gl.FRAGMENT_SHADER,`precision ${precision} float;uniform sampler2D image;varying ${precision} vec2 tex;varying ${precision} float opacity;void main(){gl_FragColor=texture2D(image,tex)*opacity;}`);
  const program=gl.createProgram();gl.attachShader(program,v);gl.attachShader(program,f);gl.linkProgram(program);gl.deleteShader(v);gl.deleteShader(f);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
  const buffer=gl.createBuffer(),textures=new Map(),data=new Float32Array(5*6*128),maxTexture=gl.getParameter(gl.MAX_TEXTURE_SIZE);
  const pos=gl.getAttribLocation(program,'pos'),uv=gl.getAttribLocation(program,'uv'),alphaLoc=gl.getAttribLocation(program,'alpha'),sampler=gl.getUniformLocation(program,'image');
  let length=0,lastTexture=null,w=1,h=1;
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
  function flush(){if(!length)return;gl.bindTexture(gl.TEXTURE_2D,lastTexture);gl.bufferData(gl.ARRAY_BUFFER,data.subarray(0,length),gl.STREAM_DRAW);gl.drawArrays(gl.TRIANGLES,0,length/5);length=0;}
  function vertex(x,y,u,v,a){data[length++]=x;data[length++]=y;data[length++]=u;data[length++]=v;data[length++]=a;}
  return {
    prime(images){for(const image of images)texture(image);},
    begin(camera){
      w=camera.width;h=camera.height;length=0;lastTexture=null;
      gl.viewport(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight);gl.clearColor(.14,.22,.16,1);gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(program);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.enableVertexAttribArray(pos);gl.enableVertexAttribArray(uv);gl.enableVertexAttribArray(alphaLoc);
      gl.vertexAttribPointer(pos,2,gl.FLOAT,false,20,0);gl.vertexAttribPointer(uv,2,gl.FLOAT,false,20,8);gl.vertexAttribPointer(alphaLoc,1,gl.FLOAT,false,20,16);
      gl.activeTexture(gl.TEXTURE0);gl.uniform1i(sampler,0);gl.enable(gl.BLEND);gl.blendFuncSeparate(gl.ONE,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    },
    quad(image,sx,sy,sw,sh,x,y,dw,dh,flip=false,a=1){
      if(x+dw<0||y+dh<0||x>w||y>h)return;
      if(!textures.has(image))flush();const t=texture(image);
      if(lastTexture!==t||length+30>data.length){flush();lastTexture=t;}
      const iw=imageW(image),ih=imageH(image),u1=(flip?sx+sw:sx)/iw,u2=(flip?sx:sx+sw)/iw,v1=sy/ih,v2=(sy+sh)/ih;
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
    dispose(){for(const t of textures.values())gl.deleteTexture(t);textures.clear();gl.deleteBuffer(buffer);gl.deleteProgram(program);}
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
  const time=reset?elapsedMs:clamp(previous.time+Math.max(0,stamp-previous.now),elapsedMs,elapsedMs+step);
  return {now:stamp,elapsedMs,time,sampleMs:Math.max(0,time-step),reset};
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
  return {from,current,x,y,distance,speed,visualSpeed:moving?Math.max(speed,previous?.speed??0):0,moveX,moveY,moving,generation:e.generation,dead:e.dead};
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
    const nominal=distance*(clip.fps??30)/(clip.frames?.length??1);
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
  const sameGeneration=Boolean(previous&&previous.generation===entity.generation&&previous.dead===entity.dead);
  if(!sameGeneration)previous=null;
  const visualDistance=entity.visualDistance??entity.distanceTravelled??0;
  const delta=previous?Math.max(0,visualDistance-(previous.visualDistance??visualDistance)):0;
  const animMs=Number.isFinite(presentationMs)?presentationMs:state.elapsedMs;
  const lastMotion=entity.moving||delta>.025?animMs:(previous?.lastMotion??-Infinity);
  // A brief 50 ms collision/input boundary cannot flash an idle frame. Once
  // stopped the held gait phase freezes; no artificial idle-foot skating.
  const locomoting=!entity.dead&&(entity.moving||delta>.025||(previous?.locomoting&&animMs-lastMotion<65));
  const attackId=entity.lastAttackAtMs;
  const attacking=!entity.dead&&attackId!=null&&animMs<(entity.attackUntilMs??0);
  const dir=entity.dead?(previous?.dir??'S'):attacking?
    (previous?.action==='attack'&&previous.attackId===attackId?previous.dir:stableDirectionFor(entity.facingX,entity.facingY,previous?.dir,3)):
    locomoting?stableDirectionFor(entity.moveX??entity.facingX,entity.moveY??entity.facingY,previous?.dir,8):
    (previous?.dir??stableDirectionFor(entity.facingX,entity.facingY));
  const selected=candidateGait(actor,{...entity,moving:locomoting},isPlayer,dir,previous,animMs,delta);
  const gait=selected.name,action=attacking?'attack':locomoting?gait:'idle';
  const getClip=name=>{const directional=(actor.animations?.[name]??actor.animations?.idle)?.directions??{};return directional[dir]??directional.S??Object.values(directional)[0];};
  const clip=getClip(action),gaitClip=getClip(gait);
  if(!clip?.frames?.length)return previous??null;
  const start=previous&&previous.action===action&&(action!=='attack'||previous.attackId===attackId)?previous.start:animMs;
  const diagonalFactor=Math.sqrt(.5+.5*Math.sin(35*Math.PI/180)**2),fallbackSpeed=isPlayer?220:Math.max(60,entity.visualSpeed??100);
  const cycleDistance=gaitClip?.cycleGroundPixels??gaitClip?.projectedStrideWorldPixels??gaitClip?.strideWorldPixels??
    (Number.isFinite(gaitClip?.strideMeters)?gaitClip.strideMeters*(gaitClip.projectedPixelsPerMeter??100)*(actor.scale??1)*(gaitClip.projectedForwardFactor??diagonalFactor):
      gaitClip?.stridePixels?gaitClip.stridePixels*(actor.scale??1):fallbackSpeed*(gaitClip?.frames?.length??8)/(gaitClip?.fps??10));
  let basePhase=previous?.gaitPhase??0;
  if(previous&&!previous.locomoting&&locomoting&&animMs-(previous.lastMotion??-Infinity)>150)basePhase=0;
  let gaitPhase=entity.dead?0:phaseAfterTravel(basePhase,delta,cycleDistance);
  const fraction=attacking?clamp((animMs-start)/Math.max(1,entity.attackUntilMs-start),0,1):0;
  const walking=action!=='attack'&&action!=='idle',sample=walking?sampleGaitPose(gaitPhase,clip.frames.length,cycleDistance):{index:0,offset:0};
  const index=entity.dead?0:action==='attack'?Math.round(fraction*(clip.frames.length-1)):
    action==='idle'?Math.max(0,Math.floor((animMs-start)*(clip.fps??8)/1000))%clip.frames.length:sample.index;
  const frame=clip.frames[index],image=assets.images.get(frame?.image??clip.image);
  if(!frame||!image)return previous??null;
  const vector=headingVector(dir),targetOffset={x:-vector.x*sample.offset,y:-vector.y*sample.offset};
  const paintSeconds=previous?clamp((paintNow-previous.paintNow)/1000,0,.1):0;
  const displayOffset=smoothPoseOffset(previous?.displayOffset,targetOffset,paintSeconds);
  return {frame,image,scale:actor.scale??1,labelHeight:actor.displayHeight??64,flip:frame.flipX??clip.flipX??false,start,action,dir,gait,gaitPhase,
    visualDistance,cycleDistance,frameIndex:index,frameCount:clip.frames.length,generation:entity.generation,dead:entity.dead,visualSpeed:entity.visualSpeed,
    projectionView:clip.projectionView??dir,sampleOffsetDistance:sample.offset,displayOffset,targetOffset,paintNow,
    contactCorrectionError:Math.hypot(displayOffset.x-targetOffset.x,displayOffset.y-targetOffset.y),
    drawX:entity.x+displayOffset.x,drawY:entity.y+displayOffset.y,locomoting,lastMotion,
    gaitChangedAt:selected.changedAt,pendingGait:selected.pending,pendingGaitSince:selected.pendingSince,attackId:attacking?attackId:null};
}

export function createExploreRenderer(canvas,overlay,map,assets){
  const ctx=overlay.getContext('2d',{alpha:true,willReadFrequently:false});if(!ctx)throw Error('2D canvas unavailable');
  let gpu=null,kind='canvas2d',disposed=false,quality,dpr=1,cssW=1,cssH=1,lastRender=-Infinity,gpuVerified=false,hardwareLimit=Infinity,cameraInsets=null;
  const frameStates=new Map(),visualPositions=new Map();let presentationClock=null;const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  try{
    const ua=navigator.userAgent??'',gpuQA=new URLSearchParams(location.search).get('gpuQA')==='1';
    const webkitMobile=/iPhone|iPad|iPod/i.test(ua)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
    const safari=/AppleWebKit/i.test(ua)&&!/(Chrome|Chromium|Edg|OPR)/i.test(ua);
    // WebKit's WebGL layer can report a successful context yet composite
    // black over real Canvas HUD content. Use its native Canvas compositor
    // by default on Safari/iOS; explicit QA can still compare hardware GL.
    const gl=(!webkitMobile&&!safari||gpuQA)?canvas.getContext('webgl',{...preferHardwareContext(),alpha:false,antialias:false,preserveDrawingBuffer:false}):null;
    if(gl&&(!isSoftwareWebGL(gl)||gpuQA)){
      gpu=glPainter(gl);kind='webgl';
      hardwareLimit=Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE),gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),...gl.getParameter(gl.MAX_VIEWPORT_DIMS));
      // Every atlas is already decoded by the loading gate. Allocate its
      // hardware texture once here, not when turning to a new direction
      // for the first time in the middle of combat. Canvas/iOS stores no
      // duplicate GPU atlas here.
      gpu.prime([assets.background,assets.shadow,...assets.images.values(),...assets.occluders.map(o=>o.image)]);
    }
  }catch{gpu?.dispose();gpu=null;kind='canvas2d';}
  const lost=e=>{e.preventDefault();gpu=null;kind='canvas2d';gpuVerified=false;lastRender=-Infinity;canvas.style.opacity='0';};
  canvas.addEventListener('webglcontextlost',lost);
  if(!gpu)canvas.style.opacity='0';
  function resize(w,h){
    if(w<1||h<1)return;
    cssW=w;cssH=h;quality=deviceRenderQuality(w,h,{maxTextureSize:hardwareLimit});dpr=quality.dpr;
    const bw=Math.ceil(w*dpr),bh=Math.ceil(h*dpr);
    let cleared=false;
    if(overlay.width!==bw||overlay.height!==bh){overlay.width=bw;overlay.height=bh;cleared=true;}
    if(canvas.width!==bw||canvas.height!==bh){canvas.width=bw;canvas.height=bh;cleared=true;gpuVerified=false;}
    // A backing-store resize clears pixels. Never skip that next redraw on
    // a frame-cap boundary (Safari dynamic viewport/address-bar resize).
    if(cleared)lastRender=-Infinity;
  }
  function render(state,effects,now){
    if(disposed)return null;
    if(!quality){resize(canvas.clientWidth||1,canvas.clientHeight||1);}
    const clock=advancePresentationClock(presentationClock,now,state.elapsedMs,50);
    if(clock.reset&&presentationClock){frameStates.clear();visualPositions.clear();}
    presentationClock=clock;
    const player=state.player,visuals=new Map();
    // Interpolate collision-resolved snapshots on their shared presentation
    // clock. Distance and world position are sampled with exactly the same t.
    for(const e of [...state.enemies,player]){
      const id=e===player?'player':e.id;
      const safeChord=map.collisionMask?(a,b)=>canTraverseExploreSegment(map,a.x,a.y,b.x,b.y,e.radius,e===player?null:map.zones.find(z=>z.id===e.zoneId)):null;
      const next=sampleVisualEntity(visualPositions.get(id),e,state.elapsedMs,clock,safeChord);
      visualPositions.set(id,next);
      visuals.set(id,{...e,x:next.x,y:next.y,moving:next.moving,moveX:next.moveX,moveY:next.moveY,
        visualSpeed:next.visualSpeed,visualDistance:next.distance});
    }
    const visualPlayer=visuals.get('player'),camera=cameraFor({map,width:cssW,height:cssH,player:visualPlayer,insets:cameraInsets,touch:cameraInsets?.touch??false});
    // Cap drawing rather than changing the deterministic simulation. Avoid
    // painting an extra frame on high-refresh low-tier hardware.
    if(now-lastRender+.7<1000/quality.interactiveHz)return camera;
    lastRender=now;
    let painter;
    try{
      if(gpu){gpu.begin(camera);painter=gpu;ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,cssW,cssH);}
      else painter=canvasPainter(ctx,dpr,camera);
      const scale=camera.scale,screen=(x,y)=>[(x-camera.x)*scale,(y-camera.y)*scale];
      const quad=(image,sx,sy,sw,sh,x,y,w,h,flip,alpha)=>{let [dx,dy]=screen(x,y);painter.quad(image,sx,sy,sw,sh,dx,dy,w*scale,h*scale,flip,alpha);};
      quad(assets.background,0,0,imageW(assets.background),imageH(assets.background),0,0,map.width,map.height);
      const visible=(x,y,r=180)=>x>=camera.x-r&&y>=camera.y-r&&x<=camera.x+camera.visibleW+r&&y<=camera.y+camera.visibleH+r;
      const queue=[],labels=[];
      const entities=[...state.enemies.filter(e=>e.alive).map(e=>visuals.get(e.id)),visualPlayer];
      for(const entity of entities){
        const isPlayer=entity===visualPlayer, id=isPlayer?'player':entity.id;
        const previous=frameStates.get(id),sprite=resolveSpriteFrame(assets,entity,isPlayer,state,previous,clock.time,now);
        if(sprite)frameStates.set(id,{...sprite,x:entity.x,y:entity.y});
        if(!visible(entity.x,entity.y))continue;
        const shadowSize=isPlayer?60:58;
        quad(assets.shadow,0,0,64,32,entity.x-shadowSize/2,entity.y-12,shadowSize,24,false,entity.dead ? .25 : 1);
        queue.push({depthY:entity.y,type:'actor',entity,isPlayer,sprite});
      }
      for(const o of assets.occluders)if(visible(o.x+o.w/2,o.y+o.h/2,Math.max(o.w,o.h)+100))queue.push({...o,type:'occluder'});
      queue.sort((a,b)=>a.depthY-b.depthY||String(a.entity?.id??a.type).localeCompare(String(b.entity?.id??b.type)));
      for(const item of queue){
        if(item.type==='occluder'){quad(item.image,0,0,imageW(item.image),imageH(item.image),item.x,item.y,item.w,item.h);continue;}
        const {entity,isPlayer,sprite}=item;
        if(sprite){
          const {frame,image,flip,scale:s}=sprite;
          const pivotX=flip?frame.w-frame.pivotX:frame.pivotX;
          quad(image,frame.x,frame.y,frame.w,frame.h,sprite.drawX-pivotX*s,sprite.drawY-frame.pivotY*s,frame.w*s,frame.h*s,flip,entity.dead ? .4 : 1);
          labels.push({entity,isPlayer,height:sprite.labelHeight});
        }else labels.push({entity,isPlayer,height:65});
      }
      painter.finish();
      if(gpu&&!gpuVerified){if(!gpu.verifyFirstFrame())throw Error('WebGL first-frame verification failed');gpuVerified=true;}
      // Tiny foreground UI marks remain readable across terrain and use the
      // same projected camera as the sprites. No per-monster DOM elements.
      ctx.setTransform(dpr,0,0,dpr,0,0);
      ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='600 11px system-ui,sans-serif';
      for(const {entity,isPlayer,height} of labels){
        const [x,y]=screen(entity.x,entity.y-height);
        const ox=x,oy=y-9,label=isPlayer?'You':entity.name??map.zones.find(z=>z.id===entity.zoneId)?.enemyName??entity.species;
        if(!isPlayer&&entity.id===state.player.targetId){const [fx,fy]=screen(entity.x,entity.y);ctx.strokeStyle='#efcf8c';ctx.lineWidth=1.5;ctx.beginPath();ctx.ellipse(fx,fy,20*scale,7*scale,0,0,Math.PI*2);ctx.stroke();}
        ctx.fillStyle='#152b21df';ctx.fillRect(ox-22,oy-2,44,5);ctx.fillStyle=isPlayer?'#a5d99a':'#c98667';ctx.fillRect(ox-21,oy-1,42*clamp(entity.hp/entity.maxHp,0,1),3);
        ctx.strokeStyle='#19301f';ctx.lineWidth=3;ctx.strokeText(label,ox,oy-9);ctx.fillStyle=isPlayer?'#e5f7c2':'#fff2ce';ctx.fillText(label,ox,oy-9);
      }
      for(const effect of effects){
        const age=clock.time-effect.at;if(age<0||age>950)continue;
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
          const lift=reduced.matches?15:22+age/22;ctx.font='700 13px system-ui,sans-serif';ctx.strokeStyle='#1b2e21';ctx.fillStyle=effect.kind==='reward'?'#d7ffcf':'#ffedc2';ctx.lineWidth=3;ctx.strokeText(effect.text,x,y-lift);ctx.fillText(effect.text,x,y-lift);
        }
      }
      ctx.globalAlpha=1;
    }catch(error){
      if(gpu){gpu.dispose();gpu=null;kind='canvas2d';canvas.style.opacity='0';lastRender=-Infinity;return render(state,effects,now);}
      throw error;
    }
    return camera;
  }
  return {resize,render,setCameraInsets(next){if(cameraInsets?.top!==next.top||cameraInsets?.bottom!==next.bottom||cameraInsets?.touch!==next.touch){cameraInsets={...next};lastRender=-Infinity;}},get kind(){return kind},get quality(){return quality},get gait(){
    const v=frameStates.get('player');
    return v?{action:v.action,direction:v.dir,phase:v.gaitPhase,cycleDistance:v.cycleDistance,distance:v.visualDistance,
      frameIndex:v.frameIndex,frameCount:v.frameCount,speed:v.visualSpeed,visualX:v.drawX,visualY:v.drawY,smoothX:v.x,smoothY:v.y,projectionView:v.projectionView,sampleOffsetDistance:v.sampleOffsetDistance,flipX:v.flip,contactCorrectionError:v.contactCorrectionError,displayOffsetX:v.displayOffset?.x,displayOffsetY:v.displayOffset?.y,locomoting:v.locomoting,labelHeight:v.labelHeight,presentationMs:presentationClock?.time}:null;
  },dispose(){disposed=true;gpu?.dispose();gpu=null;canvas.removeEventListener('webglcontextlost',lost);canvas.style.opacity='';frameStates.clear();visualPositions.clear();ctx.clearRect(0,0,overlay.width,overlay.height);}};
}
