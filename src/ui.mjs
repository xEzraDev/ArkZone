import {mountLandscape} from './scene.mjs';
import {mountInterior} from './interior-scene.mjs';
import {mountQiGainVfx} from './qi-gain-vfx.mjs';

const n = new Intl.NumberFormat('en', {maximumFractionDigits:0});
const number = value => n.format(Math.max(0,Math.floor(value||0)));
const art = name => 'url("' + new URL('art/'+name, new URL(import.meta.env.BASE_URL,document.baseURI)).href + '")';

export function mountUI(engine) {
  const el=id=>document.getElementById(id), root=el('ark-app'), city=el('city-lobby'), landscape=el('landscape');
  const interior=el('abode-interior'), stage=el('interior-landscape'), back=el('back-to-city');
  const cultivate=interior.querySelector('[data-action=cultivate]'), ascend=interior.querySelector('[data-action=breakthrough]'), progress=el('qi-progress');
  const gain=mountQiGainVfx(progress.parentElement,progress);
  root.style.setProperty('--hud-brush',art('hud/bar.webp'));
  root.style.setProperty('--hud-dock',art('hud/bottom-rail.webp'));
  const dock=root.querySelector('.bottom-rail'), dockMotion=matchMedia('(prefers-reduced-motion: reduce)');
  // The ornament is ambient, not a Qi meter: real gains remain in the cave gauge.
  // Pause decorative motion while hidden or reduced-motion; the decoded art stays.
  const syncDockMotion=()=>{dock.dataset.vfx=document.hidden||dockMotion.matches?'static':'active'};
  syncDockMotion();document.addEventListener('visibilitychange',syncDockMotion);
  dockMotion.addEventListener('change',syncDockMotion);
  const destroyCity=mountLandscape(landscape);
  let room=null, atHome=false, wasReady=false;
  const text=(id,value)=>{const node=el(id); if(node.textContent!==value) node.textContent=value};
  function render(v) {
    root.dataset.activity=v.activity;
    text('record-realm',v.realm.name);text('record-mastery',v.mastery.title);
    text('hud-qi',number(v.qi));text('record-hp',number(v.hp)+' / '+number(v.maxHp));
    const started=v.hasCultivated===true, ready=v.canBreakthrough===true;
    cultivate.hidden=started;ascend.hidden=!ready;
    const final=v.realm.isFinal, target=v.realm.requiredQi, amount=Math.max(0,v.qi||0);
    progress.max=final?1:target;progress.value=final?1:Math.min(amount,target);
    const caption=final?number(amount)+' Qi · Peak realm':number(amount)+' / '+number(target);
    text('qi-progress-text',caption);
    progress.setAttribute('aria-valuetext',final?caption:number(amount)+' of '+number(target)+' Qi');
    text('qi-rate','+'+number(v.realm.qiPerSecond)+'/s Qi');
    if(atHome&&ready&&!wasReady)text('cultivation-notice','Your Qi is full. Breakthrough is ready.');
    gain.observe(v,atHome);
    wasReady=ready;root.dataset.cultivated=String(started);
  }
  function enter(event) {
    if(atHome)return;
    atHome=true;root.dataset.view='abode';interior.hidden=false;
    if(!room) {
      interior.style.setProperty('--qi-frame-art',art('interior/qi-frame.webp'));
      interior.style.setProperty('--back-art',art('interior/back.webp'));
      for (const name of ['cultivate','breakthrough']) interior.style.setProperty('--'+name+'-art',art('interior/'+name+'-button.webp'));
      room=mountInterior(stage,{hud:el('cultivation-panel')});
    }
    room.setActive(true);gain.observe(engine.getView(),true);
    landscape.dispatchEvent(new CustomEvent('abode:visibility',{detail:{active:false}}));
    (event.detail?.source==='keyboard'?back:interior).focus({preventScroll:true});
    city.inert=true;city.setAttribute('aria-hidden','true');
  }
  function leave() {
    if(!atHome)return;atHome=false;gain.reset();
    room?.setActive(false);root.dataset.view='city';
    city.inert=false;city.removeAttribute('aria-hidden');
    landscape.dispatchEvent(new CustomEvent('abode:visibility',{detail:{active:true}}));
    landscape.focus({preventScroll:true});interior.hidden=true;
  }
  function initiate() {
    if(!atHome||engine.getView().hasCultivated)return;
    if(engine.action('cultivate')) {
      text('cultivation-notice','Cultivation has begun. Your Qi is growing.');
      back.focus({preventScroll:true});
    }
  }
  function breakthrough(event) {
    if(!atHome||event.detail>1||!engine.getView().canBreakthrough)return;
    if(engine.action('breakthrough')) {
      text('cultivation-notice','Breakthrough successful. You reached '+engine.getView().realm.name+'.');
      if(ascend.hidden)back.focus({preventScroll:true});
    }
  }
  function key(event) {
    if(atHome&&event.key==='Escape'){event.preventDefault();leave()}
    if(event.repeat&&event.target===ascend&&['Enter',' '].includes(event.key))event.preventDefault();
  }
  landscape.addEventListener('abode:enter',enter);back.addEventListener('click',leave);cultivate.addEventListener('click',initiate);
  ascend.addEventListener('click',breakthrough);root.addEventListener('keydown',key);
  const unsubscribe=engine.subscribe(render);
  return ()=>{
    landscape.removeEventListener('abode:enter',enter);back.removeEventListener('click',leave);
    cultivate.removeEventListener('click',initiate);ascend.removeEventListener('click',breakthrough);root.removeEventListener('keydown',key);
    document.removeEventListener('visibilitychange',syncDockMotion);dockMotion.removeEventListener('change',syncDockMotion);
    delete dock.dataset.vfx;
    unsubscribe();gain.dispose();room?.dispose();destroyCity();
  };
}
