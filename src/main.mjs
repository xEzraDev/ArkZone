import {createSessionEngine} from './engine.mjs';
import './input-lock.css';
import {installInputLock} from './input-lock.mjs';
import {mountUI} from './ui.mjs';
import {preloadArt, REQUIRED_ART} from './asset-loading.mjs';

const $=id=>document.getElementById(id);
const root=$('ark-app'), landscape=$('landscape'), overlay=$('asset-loader'), meter=$('asset-load-progress'), count=$('asset-load-count'), note=$('asset-load-note'), retry=$('asset-load-retry');
const base=new URL(import.meta.env.BASE_URL,document.baseURI);
const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
let loading=false, reloadOnRetry=false;
function progress({done,total}) {
  meter.max=total;
  meter.value=done;
  count.textContent=done+' / '+total;
  meter.setAttribute('aria-valuetext',done+' of '+total+' artworks ready');
}
function waitForCity() {
  return new Promise((resolve,reject)=>{
    const observer=new MutationObserver(check);
    const timer=setTimeout(()=>finish(Error('City did not become ready')),15000);
    function finish(error){observer.disconnect();clearTimeout(timer);error?reject(error):resolve()}
    function check(){
      const state=landscape.dataset.sceneAssets;
      if(state==='ready')finish();
      else if(state?.startsWith('missing:'))finish(Error('City is missing artwork'));
    }
    observer.observe(landscape,{attributes:true,attributeFilter:['data-scene-assets']});
    check();
  });
}
async function start(){
  if(loading || overlay.dataset.state==='ready')return;
  if(reloadOnRetry){location.reload();return}
  const returnFocus=overlay.contains(document.activeElement);
  loading=true; overlay.dataset.state='loading'; retry.hidden=true;
  note.textContent='Preparing the city…';
  let engine, unmount, unlock;
  try{
    await preloadArt(base,{onProgress:progress});
    note.textContent='Opening the city…';
    // Start neither the game clock nor world input while required art is missing.
    engine=createSessionEngine({now:()=>performance.now()});
    unmount=mountUI(engine);
    await waitForCity();
    // The paint renderer lays out the whole city before WebGL takes over.
    // Wait for its first composited frame; do not force a fake splash duration.
    await frame(); await frame();
    unlock=installInputLock(root);
    setInterval(()=>engine.tick(),250);
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)engine.tick()});
    window.addEventListener('pageshow',()=>engine.tick());
    const hadFocus=returnFocus || overlay.contains(document.activeElement);
    root.inert=false; root.setAttribute('aria-busy','false');
    overlay.dataset.state='ready';overlay.hidden=true;
    if(hadFocus)landscape.focus({preventScroll:true});
  }catch(error){
    unlock?.();unmount?.();engine?.dispose();
    // Retrying asset fetches may reuse successfully decoded textures. A rare
    // mount/renderer error needs a fresh document to remove incomplete DOM.
    reloadOnRetry=!error?.assets;
    root.inert=true;root.setAttribute('aria-busy','true');
    overlay.dataset.state='error';
    const n=error?.assets?.length||0;
    note.textContent=n ? (n===1?'One artwork could not load.':n+' artworks could not load.')+' Check your connection and retry.' : 'The city could not open. Reload to try again.';
    retry.textContent=reloadOnRetry?'Reload game':'Retry loading';
    retry.hidden=false;retry.focus({preventScroll:true});
  }finally{loading=false}
}
progress({done:0,total:REQUIRED_ART.length});
retry.addEventListener('click',start);
start();
