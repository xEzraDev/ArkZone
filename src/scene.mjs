import {preparedArt,decodeImage} from './asset-loading.mjs';
import {CITY,containedCityGeometry} from './abode-rig.mjs';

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
  const content=element('div','city-scroll-content'),paint=element('div','abode-paint'),matte=element('div','city-head-matte'),label=element('span','abode-plaque-label'),dot=element('span','abode-breakthrough-dot'),entrance=element('button','abode-entrance'),status=element('span','sr-only');
  paint.setAttribute('aria-hidden','true');label.setAttribute('aria-hidden','true');dot.setAttribute('aria-hidden','true');dot.hidden=true;
  for(const letter of 'ABODE'){const glyph=document.createElement('span');glyph.textContent=letter;label.append(glyph)}
  status.id=(host.id||'landscape')+'-breakthrough-status';status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  entrance.type='button';entrance.hidden=true;entrance.setAttribute('aria-label','Enter Abode');entrance.setAttribute('aria-describedby',status.id);
  const original={tab:host.getAttribute('tabindex'),aria:host.getAttribute('aria-hidden'),description:host.getAttribute('aria-describedby')};
  host.setAttribute('aria-describedby',[original.description,status.id].filter(Boolean).join(' '));
  host.removeAttribute('aria-hidden');if(!host.hasAttribute('tabindex'))host.tabIndex=0;
  host.dataset.renderer='static';host.dataset.citySource='city.jpg';host.dataset.cityRig='contained-original';host.dataset.sceneAssets='loading';
  content.append(paint,entrance);host.append(content,status);
  const root=host.closest('#ark-app'),rail=root?.querySelector('.player-rail'),instructions=document.getElementById('city-instructions'),coarse=matchMedia('(pointer: coarse)');
  const isTouch=()=>coarse.matches||((navigator.maxTouchPoints??0)>0&&(/iPhone|iPad|iPod/.test(navigator.userAgent)||navigator.platform==='MacIntel'));
  let loaded=null,disposed=false,suspended=false,geometry=null,w=0,h=0,reserve=0,touch=false,focusSource=null;
  const listeners=[],on=(obj,name,fn,opt)=>{obj.addEventListener(name,fn,opt);listeners.push(()=>obj.removeEventListener(name,fn,opt))};
  function syncBreakthrough(){
    const show=!!geometry&&!suspended&&host.dataset.breakthroughReady==='true';
    if(dot.hidden===show)dot.hidden=!show;
    const next=show?'Breakthrough ready at the Abode.':'';
    if(status.textContent!==next)status.textContent=next;
  }
  const readyObserver=typeof MutationObserver==='function'?new MutationObserver(syncBreakthrough):null;
  readyObserver?.observe(host,{attributes:true,attributeFilter:['data-breakthrough-ready']});
  function layout(){
    if(disposed||!loaded)return;
    const {width:W,height:H}=host.getBoundingClientRect();
    const T=isTouch();
    // Computed inset is the real ornamental overhang in CSS pixels; the
    // original painting starts beyond it and the matched matte meets the
    // nominal bar edge. No overhang is permitted to cover original pixels.
    const R=rail?Math.max(0,-parseFloat(getComputedStyle(rail,'::before').bottom)||0):0;
    if(W===w&&H===h&&R===reserve&&T===touch&&geometry)return;
    // Read native scroll only at an actual geometry change. Preserve the
    // visible source center across rotation; normal navigation does not
    // assign scrollLeft at all, so returning cannot alter the user's view.
    if(!suspended&&geometry?.scrollMax>0)focusSource=(host.scrollLeft+w/2-geometry.image.x)/geometry.scale;
    w=W;h=H;reserve=R;touch=T;
    geometry=containedCityGeometry(W,H,{touchScroll:T,topReserve:R,caveAspect:loaded.cave.naturalWidth/loaded.cave.naturalHeight,plaqueAspect:loaded.plaque.naturalWidth/loaded.plaque.naturalHeight});
    if(!geometry){entrance.hidden=true;syncBreakthrough();return}
    const scrolling=geometry.scrollMax>.5,mode=scrolling?'scroll-original':'contained-original';
    if(host.dataset.cityRig!==mode)host.dataset.cityRig=mode;
    if(root&&root.dataset.citySwipe!==String(scrolling))root.dataset.citySwipe=String(scrolling);
    if(instructions){
      const message=scrolling?'Swipe horizontally to view the original city. Tap the Abode sign or cave to enter; keyboard users can scroll or activate Enter Abode.':'The whole original city is visible. Tap the cave or its Abode sign to enter, or use the Enter Abode button with your keyboard.';
      if(instructions.textContent!==message)instructions.textContent=message;
    }
    content.style.width=px(geometry.contentW);content.style.height=px(H);
    for(const [node,r] of [[matte,geometry.matte],[loaded.image,geometry.image],[loaded.cave,geometry.cave],[loaded.plaque,geometry.plaque],[label,geometry.label],[dot,geometry.dot],[entrance,geometry.hit]])place(node,r);
    label.style.fontSize=px(geometry.fontSize);entrance.hidden=geometry.plaque.h<=0;
    if(scrolling){
      const desired=focusSource===null?geometry.initialScroll:Math.max(0,Math.min(geometry.scrollMax,geometry.image.x+focusSource*geometry.scale-W/2));
      host.scrollLeft=desired;
    }else host.scrollLeft=0;
    host.dataset.sceneAssets='ready';syncBreakthrough();
  }
  function enter(source){if(!disposed&&!suspended&&geometry&&!entrance.hidden)host.dispatchEvent(new CustomEvent('abode:enter',{bubbles:true,detail:{source}}))}
  on(entrance,'click',e=>enter(e.detail===0?'keyboard':'pointer'));
  on(host,'keydown',e=>{if(e.target===host&&e.key==='Enter'&&!e.repeat&&!e.altKey&&!e.ctrlKey&&!e.metaKey){e.preventDefault();enter('keyboard')}});
  on(host,'abode:visibility',e=>{
    const hiding=e.detail?.active===false;
    if(hiding&&!suspended&&geometry?.scrollMax>0)focusSource=(host.scrollLeft+w/2-geometry.image.x)/geometry.scale;
    suspended=hiding;syncBreakthrough();if(!suspended)layout();
  });
  const resizeObserver=typeof ResizeObserver==='function'?new ResizeObserver(layout):null;
  if(resizeObserver)resizeObserver.observe(host);else on(window,'resize',layout);
  on(coarse,'change',layout);
  Promise.allSettled(Object.keys(artFiles).map(load)).then(results=>{
    if(disposed)return;
    const missing=[];loaded={};Object.keys(artFiles).forEach((id,i)=>{const r=results[i];if(r.status==='fulfilled')loaded[id]=r.value;else missing.push(id)});
    // Original byte identity is asserted by the release tests, and this
    // dimension guard prevents an accidentally swapped crop from being fit.
    if(loaded.image&&(loaded.image.naturalWidth!==CITY.nativeW||loaded.image.naturalHeight!==CITY.nativeH))missing.push('original');
    if(missing.length){loaded=null;host.dataset.sceneAssets='missing:'+missing.join(',');return}
    loaded.image.className='abode-panorama city-original-art';loaded.cave.className='abode-cave';loaded.plaque.className='abode-plaque';
    paint.append(matte,loaded.image,loaded.cave,loaded.plaque,label,dot);layout();
  }).catch(()=>{if(!disposed)host.dataset.sceneAssets='missing:city'});
  return ()=>{disposed=true;resizeObserver?.disconnect();readyObserver?.disconnect();listeners.splice(0).forEach(fn=>fn());content.remove();status.remove();if(root)delete root.dataset.citySwipe;
    original.tab===null?host.removeAttribute('tabindex'):host.setAttribute('tabindex',original.tab);
    if(original.aria!==null)host.setAttribute('aria-hidden',original.aria);
    original.description===null?host.removeAttribute('aria-describedby'):host.setAttribute('aria-describedby',original.description);
    for(const k of ['renderer','citySource','cityRig','sceneAssets','breakthroughReady'])delete host.dataset[k];
  };
}
