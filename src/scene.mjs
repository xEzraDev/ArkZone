import {preparedArt,decodeImage} from './asset-loading.mjs';
import {CITY,containedCityGeometry,boundedCityOffset,bottomCityMatte,withinAbode} from './abode-rig.mjs';

import {ABODE_MASKS,ABODE_HIT_PATHS} from './abode-hit.mjs';

const SVG='http://www.w3.org/2000/svg';
const artBase=new URL('art/abode/',new URL(import.meta.env.BASE_URL,document.baseURI));
const artFiles={image:'city.jpg',cave:'cave-match.webp',plaque:'plaque-jade.webp'};
function element(tag,cls){const node=document.createElement(tag);node.className=cls;return node}
async function load(id){const url=new URL(artFiles[id],artBase).href;return preparedArt(url)??await decodeImage(url)}
const px=n=>n+'px';
function place(node,r){
  for(const [name,n] of Object.entries({left:r.x,top:r.y,width:r.w,height:r.h})){
    const value=px(n);if(node.style[name]!==value)node.style[name]=value;
  }
}

// Static lobby: no sky clock, RAF, canvas, WebGL, particle system, crop
// compositor, image filter, pointer-drag loop or texture upload. Only real
// asset decode, a changed viewport and the live readiness badge do any work.
export function mountLandscape(host){
  if(!host)return ()=>{};
  const content=element('div','city-scroll-content'),paint=element('div','abode-paint'),matte=element('div','city-head-matte'),leftMatte=element('div','city-side-matte city-side-left'),rightMatte=element('div','city-side-matte city-side-right'),leftCap=element('div','city-side-cap city-side-left'),rightCap=element('div','city-side-cap city-side-right'),label=element('span','abode-plaque-label'),dot=element('span','abode-breakthrough-dot'),entrance=element('button','abode-entrance'),status=element('span','sr-only');
  const lobby=host.closest('.city-lobby'),bottomWash=element('div','city-bottom-wash'),bottomContent=element('div','city-bottom-content'),bottomField=element('div','city-bottom-field'),bottomEdge=element('div','city-bottom-edge'),bottomLeft=element('div','city-bottom-side city-side-left'),bottomRight=element('div','city-bottom-side city-side-right');
  if(lobby){bottomWash.setAttribute('aria-hidden','true');bottomWash.append(bottomContent);bottomContent.append(bottomField,bottomLeft,bottomRight,bottomEdge);host.before(bottomWash)}
  paint.setAttribute('aria-hidden','true');label.setAttribute('aria-hidden','true');dot.setAttribute('aria-hidden','true');dot.hidden=true;
  for(const letter of 'ABODE'){const glyph=document.createElement('span');glyph.textContent=letter;label.append(glyph)}
  status.id=(host.id||'landscape')+'-breakthrough-status';status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  entrance.type='button';entrance.hidden=true;entrance.setAttribute('aria-label','Enter Abode');entrance.setAttribute('aria-describedby',status.id);
  // Native focus/activation resides on the accessible button. Its outer
  // rectangle has no pointer events; the SVG children have true fill-only
  // hit shapes matching the exact approved source pixel runs.
  const hitLayer=document.createElementNS(SVG,'svg');
  hitLayer.setAttribute('class','abode-hit-layer');hitLayer.setAttribute('aria-hidden','true');hitLayer.setAttribute('focusable','false');hitLayer.setAttribute('preserveAspectRatio','none');
  const hitPaths={};
  for(const name of ['platform','cave','plaque']){
    const path=document.createElementNS(SVG,'path');path.setAttribute('class','abode-hit-shape');path.setAttribute('data-hit-art',name);
    path.setAttribute('fill','transparent');path.setAttribute('d',ABODE_HIT_PATHS[name]);hitLayer.append(path);hitPaths[name]=path;
  }
  const hitDot=document.createElementNS(SVG,'circle');hitDot.setAttribute('class','abode-hit-shape');hitDot.setAttribute('data-hit-art','ready-dot');hitDot.setAttribute('fill','transparent');hitDot.setAttribute('display','none');
  hitLayer.append(hitDot);entrance.append(hitLayer);
  function positionHits(v){
    const set=(node,k,value)=>{value=String(value);if(node.getAttribute(k)!==value)node.setAttribute(k,value)};
    set(hitLayer,'viewBox',`0 0 ${v.hit.w} ${v.hit.h}`);
    for(const [name,path] of Object.entries(hitPaths)){
      const r=v[name],m=ABODE_MASKS[name];
      set(path,'transform',`translate(${r.x-v.hit.x} ${r.y-v.hit.y}) scale(${r.w/m.w} ${r.h/m.h})`);
    }
    set(hitDot,'cx',v.dot.x+v.dot.w/2-v.hit.x);set(hitDot,'cy',v.dot.y+v.dot.h/2-v.hit.y);set(hitDot,'r',v.dot.w/2);
  }
  const original={tab:host.getAttribute('tabindex'),aria:host.getAttribute('aria-hidden'),description:host.getAttribute('aria-describedby')};
  host.setAttribute('aria-describedby',[original.description,status.id].filter(Boolean).join(' '));
  host.removeAttribute('aria-hidden');if(!host.hasAttribute('tabindex'))host.tabIndex=0;
  host.dataset.renderer='static';host.dataset.citySource='city.jpg';host.dataset.cityRig='contained-original';host.dataset.sceneAssets='loading';
  content.append(paint,entrance);host.append(content,status);
  const root=host.closest('#ark-app'),rail=root?.querySelector('.player-rail'),instructions=document.getElementById('city-instructions'),coarse=matchMedia('(pointer: coarse)');
  const isTouch=()=>coarse.matches||((navigator.maxTouchPoints??0)>0&&(/iPhone|iPad|iPod/.test(navigator.userAgent)||navigator.platform==='MacIntel'));
  let loaded=null,disposed=false,suspended=false,geometry=null,w=0,h=0,fullHeight=0,reserve=0,touch=false,focusSource=null,offset=0,gesture=null,suppressClick=false,pointerFocus=false,touchClickUntil=0;
  const listeners=[],on=(obj,name,fn,opt)=>{obj.addEventListener(name,fn,opt);listeners.push(()=>obj.removeEventListener(name,fn,opt))};
  function syncBreakthrough(){
    const show=!!geometry&&!suspended&&host.dataset.breakthroughReady==='true';
    if(dot.hidden===show)dot.hidden=!show;
    if(show){if(hitDot.hasAttribute('display'))hitDot.removeAttribute('display')}else if(hitDot.getAttribute('display')!=='none')hitDot.setAttribute('display','none');
    const next=show?'Breakthrough ready at the Abode.':'';
    if(status.textContent!==next)status.textContent=next;
  }
  const readyObserver=typeof MutationObserver==='function'?new MutationObserver(syncBreakthrough):null;
  readyObserver?.observe(host,{attributes:true,attributeFilter:['data-breakthrough-ready']});
  function shift(value){
    const next=boundedCityOffset(value,geometry?.scrollMax??0);
    // One compositor transform only on an actual movement or resize. No
    // scroll container, inertia, animation loop, or native Safari bounce.
    offset=next;
    const transform=next===0?'none':`translateX(${-next}px)`;
    // One shared property changes both the visible source and its decorative
    // lower continuation together. No separate scrolling/animation loop.
    if(lobby){if(lobby.style.getPropertyValue('--city-shift')!==transform)lobby.style.setProperty('--city-shift',transform)}
    else if(content.style.transform!==transform)content.style.transform=transform;
  }
  function revealEntrance(){
    if(!geometry?.scrollMax)return;
    const r=geometry.hit;
    if(r.x<offset+6)shift(r.x-6);
    else if(r.x+r.w>offset+w-6)shift(r.x+r.w-w+6);
  }
  function layout(){
    if(disposed||!loaded)return;
    const {width:W,height:H}=host.getBoundingClientRect(),L=lobby?.getBoundingClientRect().height??H;
    const T=isTouch();
    // Computed inset is the real ornamental overhang in CSS pixels; the
    // original painting starts beyond it and the matched matte meets the
    // nominal bar edge. No overhang is permitted to cover original pixels.
    const R=rail?Math.max(0,-parseFloat(getComputedStyle(rail,'::before').bottom)||0):0;
    if(W===w&&H===h&&L===fullHeight&&R===reserve&&T===touch&&geometry)return;
    // Read the bounded camera only at an actual geometry change. Preserve the
    // visible source center across rotation; normal navigation does not
    // change the offset at all, so returning cannot alter the user's view.
    if(!suspended&&geometry?.scrollMax>0)focusSource=(offset+w/2-geometry.image.x)/geometry.scale;
    gesture=null;
    w=W;h=H;fullHeight=L;reserve=R;touch=T;
    geometry=containedCityGeometry(W,H,{touchScroll:T,topReserve:R,caveAspect:loaded.cave.naturalWidth/loaded.cave.naturalHeight,plaqueAspect:loaded.plaque.naturalWidth/loaded.plaque.naturalHeight});
    if(!geometry){entrance.hidden=true;syncBreakthrough();return}
    const scrolling=geometry.scrollMax>.5,mode=scrolling?'bounded-original':'contained-original';
    if(host.dataset.cityRig!==mode)host.dataset.cityRig=mode;
    if(root&&root.dataset.citySwipe!==String(scrolling))root.dataset.citySwipe=String(scrolling);
    if(instructions){
      const message=scrolling?'Swipe horizontally to view the original city. Tap the solid Abode sign, cave or platform to enter; keyboard users can use arrow keys, Home and End or activate Enter Abode.':'The whole original city is visible. Tap the solid cave, platform or Abode sign to enter, or use the Enter Abode button with your keyboard.';
      if(instructions.textContent!==message)instructions.textContent=message;
    }
    content.style.width=px(geometry.contentW);content.style.height=px(H);
    const lower=bottomCityMatte(geometry,L);
    if(lobby&&lower){
      bottomContent.style.width=px(geometry.contentW);bottomContent.style.height=px(L);
      for(const [node,r] of [[bottomField,lower.field],[bottomEdge,lower.edge],[bottomLeft,lower.left],[bottomRight,lower.right]]){
        const hidden=r.w<=.005||r.h<=.005;if(node.hidden!==hidden)node.hidden=hidden;
        if(!hidden)place(node,r);
      }
    }
    for(const [node,r] of [[leftMatte,geometry.leftMatte],[rightMatte,geometry.rightMatte],[leftCap,geometry.leftCap],[rightCap,geometry.rightCap]]){
      const hidden=r.w<=.005||r.h<=.005;if(node.hidden!==hidden)node.hidden=hidden;
      if(!hidden)place(node,r);
    }
    for(const [node,r] of [[matte,geometry.matte],[loaded.image,geometry.image],[loaded.cave,geometry.cave],[loaded.plaque,geometry.plaque],[label,geometry.label],[dot,geometry.dot],[entrance,geometry.hit]])place(node,r);
    label.style.fontSize=px(geometry.fontSize);positionHits(geometry);entrance.hidden=geometry.plaque.h<=0;
    if(scrolling){
      const desired=focusSource===null?geometry.initialScroll:Math.max(0,Math.min(geometry.scrollMax,geometry.image.x+focusSource*geometry.scale-W/2));
      shift(desired);
    }else shift(0);
    host.dataset.sceneAssets='ready';syncBreakthrough();
  }
  function enter(source){if(!disposed&&!suspended&&geometry&&!entrance.hidden)host.dispatchEvent(new CustomEvent('abode:enter',{bubbles:true,detail:{source}}))}
  // WebKit may report a negative/over-maximum scrollLeft during native
  // rubber-banding even with overscroll-behavior. Avoid native scroll physics
  // entirely. Trusted touch events change exactly one bounded transform
  // during an actual swipe; on release there is no momentum or scheduled work.
  const prevent=e=>{if(e.cancelable)e.preventDefault()};
  const hitAt=(x,y)=>{
    const b=host.getBoundingClientRect();
    return withinAbode(x-b.left,y-b.top,geometry,offset,!dot.hidden);
  };
  const startTouch=e=>{
    if(suspended||!geometry)return;
    // Retain the original physical coordinates. Both Chromium and WebKit
    // can adjust a compatibility click several pixels onto a nearby SVG
    // path even if the actual finger touched the transparent gutter.
    touchClickUntil=performance.now()+1000;
    if(e.touches.length!==1){gesture=null;suppressClick=true;prevent(e);return}
    const t=e.touches[0];suppressClick=false;pointerFocus=e.target?.closest?.('button')===entrance;
    gesture={id:t.identifier,startX:t.clientX,startY:t.clientY,lastX:t.clientX,dragged:false,startSolid:hitAt(t.clientX,t.clientY)};
  };
  const moveTouch=e=>{
    if(!gesture||suspended)return;
    if(e.touches.length!==1){gesture=null;suppressClick=true;prevent(e);return}
    const t=e.touches[0];if(t.identifier!==gesture.id)return;
    const dx=t.clientX-gesture.startX,dy=t.clientY-gesture.startY;
    if(!gesture.dragged&&Math.max(Math.abs(dx),Math.abs(dy))<6)return;
    const first=!gesture.dragged;gesture.dragged=true;suppressClick=true;
    prevent(e);if(geometry?.scrollMax)shift(offset+(first?gesture.startX:gesture.lastX)-t.clientX);gesture.lastX=t.clientX;
  };
  const finishTouch=e=>{
    const prior=gesture;
    if(!prior&&!suppressClick)return;
    const t=prior&&Array.from(e.changedTouches??[]).find(t=>t.identifier===prior.id);
    const solid=e.type==='touchend'&&!suspended&&prior?.startSolid&&!prior.dragged&&t&&Math.max(Math.abs(t.clientX-prior.startX),Math.abs(t.clientY-prior.startY))<6&&hitAt(t.clientX,t.clientY);
    // Never rely on the compatibility click target for a touch. Cancel the
    // actual touchend (including transparent taps), activate exactly once
    // only from the original valid start+end pair, and suppress any late
    // fabricated mouse click even if its pointerType is reported as mouse.
    prevent(e);touchClickUntil=performance.now()+1000;suppressClick=true;pointerFocus=false;gesture=null;
    if(solid)enter('pointer');
  };
  const touchOptions={capture:true,passive:false};
  on(host,'touchstart',startTouch,touchOptions);
  on(host,'touchmove',moveTouch,touchOptions);
  on(host,'touchend',finishTouch,touchOptions);
  on(host,'touchcancel',finishTouch,touchOptions);
  on(host,'pointerdown',e=>{
    pointerFocus=e.target?.closest?.('button')===entrance;
    if(e.pointerType!=='touch'&&(e.sourceCapabilities?.firesTouchEvents===false||performance.now()>=touchClickUntil)){
      suppressClick=false;touchClickUntil=0;
    }
  });
  // Older overflow:hidden implementations may implicitly scroll to a
  // focused control; correct only that actual nonzero native position.
  on(host,'scroll',()=>{if(host.scrollLeft!==0)host.scrollLeft=0},{passive:true});
  // Keyboard/AT focus must reveal the sign; a pointer focus must not pan
  // the artwork out from underneath the exact pixel the user just tapped.
  on(entrance,'focus',()=>{if(!suspended&&!pointerFocus)revealEntrance();pointerFocus=false});
  on(entrance,'click',e=>{
    pointerFocus=false;
    const touchSource=e.pointerType==='touch'||e.sourceCapabilities?.firesTouchEvents===true;
    // A genuine keyboard or assistive-tech activation is detail=0 with no
    // client coordinate. WebKit may fabricate a mouse-typed click near the
    // artwork after the exact finger touched empty paper; block that too.
    const keyboard=e.detail===0&&e.clientX===0&&e.clientY===0&&!touchSource;
    if(touchSource||(!keyboard&&(suppressClick||performance.now()<touchClickUntil))){
      suppressClick=false;prevent(e);e.stopPropagation();return;
    }
    if(!keyboard&&!hitAt(e.clientX,e.clientY)){prevent(e);e.stopPropagation();return}
    enter(keyboard?'keyboard':'pointer');
  });
  on(host,'keydown',e=>{
    pointerFocus=false;touchClickUntil=0;suppressClick=false;
    if(e.target!==host||e.altKey||e.ctrlKey||e.metaKey)return;
    if(e.key==='Enter'&&!e.repeat){e.preventDefault();enter('keyboard');return}
    if(suspended||!geometry?.scrollMax)return;
    const next={ArrowLeft:offset-w*.28,ArrowRight:offset+w*.28,Home:0,End:geometry.scrollMax}[e.key];
    if(next!==undefined){e.preventDefault();shift(next)}
  });
  on(host,'abode:visibility',e=>{
    const hiding=e.detail?.active===false;
    if(hiding&&!suspended&&geometry?.scrollMax>0)focusSource=(offset+w/2-geometry.image.x)/geometry.scale;
    gesture=null;suppressClick=false;pointerFocus=false;suspended=hiding;syncBreakthrough();if(!suspended)layout();
  });
  const resizeObserver=typeof ResizeObserver==='function'?new ResizeObserver(layout):null;
  if(resizeObserver){resizeObserver.observe(host);if(lobby)resizeObserver.observe(lobby)}else on(window,'resize',layout);
  on(coarse,'change',layout);
  Promise.allSettled(Object.keys(artFiles).map(load)).then(results=>{
    if(disposed)return;
    const missing=[];loaded={};Object.keys(artFiles).forEach((id,i)=>{const r=results[i];if(r.status==='fulfilled')loaded[id]=r.value;else missing.push(id)});
    // Original byte identity is asserted by the release tests, and this
    // dimension guard prevents an accidentally swapped crop from being fit.
    if(loaded.image&&(loaded.image.naturalWidth!==CITY.nativeW||loaded.image.naturalHeight!==CITY.nativeH))missing.push('original');
    if(missing.length){loaded=null;host.dataset.sceneAssets='missing:'+missing.join(',');return}
    loaded.image.className='abode-panorama city-original-art';loaded.cave.className='abode-cave';loaded.plaque.className='abode-plaque';
    paint.append(leftMatte,rightMatte,leftCap,rightCap,matte,loaded.image,loaded.cave,loaded.plaque,label,dot);layout();
  }).catch(()=>{if(!disposed)host.dataset.sceneAssets='missing:city'});
  return ()=>{disposed=true;resizeObserver?.disconnect();readyObserver?.disconnect();listeners.splice(0).forEach(fn=>fn());content.remove();status.remove();bottomWash.remove();lobby?.style.removeProperty('--city-shift');if(root)delete root.dataset.citySwipe;
    original.tab===null?host.removeAttribute('tabindex'):host.setAttribute('tabindex',original.tab);
    if(original.aria!==null)host.setAttribute('aria-hidden',original.aria);
    original.description===null?host.removeAttribute('aria-describedby'):host.setAttribute('aria-describedby',original.description);
    for(const k of ['renderer','citySource','cityRig','sceneAssets','breakthroughReady'])delete host.dataset[k];
  };
}
