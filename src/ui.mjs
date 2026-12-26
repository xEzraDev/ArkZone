import {mountLandscape} from './scene.mjs';
import {mountInterior} from './interior-scene.mjs';
import {mountQiBarVfx,QI_CAVITY} from './qi-bar-vfx.mjs';
import {preparedArt} from './asset-loading.mjs';

import {formatQi,fullQi,formatAmount,fullAmount} from './number-format.mjs';
const number = fullQi;
const assetUrl = name => new URL('art/'+name,new URL(import.meta.env.BASE_URL,document.baseURI)).href;
const art = name => 'url("' + assetUrl(name) + '")';
const QI_FRAME='interior/qi-frame-thin.webp', QI_MASK='interior/qi-cavity-thin.webp';

export function mountUI(engine) {
  const el=id=>document.getElementById(id), root=el('ark-app'), city=el('city-lobby'), landscape=el('landscape');
  const interior=el('abode-interior'), stage=el('interior-landscape'), back=el('back-to-city');
  const cultivate=interior.querySelector('[data-action=cultivate]'), ascend=interior.querySelector('[data-action=breakthrough]'), progress=el('qi-progress');
  const gauge=progress.parentElement;
  // All fallback and native-control geometry uses the exact same long aperture.
  for(const [k,v] of Object.entries(QI_CAVITY))gauge.style.setProperty('--qi-cavity-'+k,100*v+'%');
  interior.style.setProperty('--qi-frame-art',art(QI_FRAME));
  interior.style.setProperty('--qi-mask-art',art(QI_MASK));
  const gain=mountQiBarVfx(gauge,progress,{maskImage:preparedArt(assetUrl(QI_MASK))});
  root.style.setProperty('--hud-dock',art('hud/bottom-rail.webp'));
  root.style.setProperty('--hud-circle',art('hud/circle.webp'));
  root.style.setProperty('--hud-circle-trim',art('hud/circle-empty.webp'));
  root.style.setProperty('--hud-spirit-stones-icon',art('hud/spirit-stones.webp'));
  root.style.setProperty('--hud-avatar',art('interior/meditator.webp'));
  const dock=root.querySelector('.bottom-rail'), dockMotion=matchMedia('(prefers-reduced-motion: reduce)');
  // The ornament is ambient, not a Qi meter: real gains remain in the cave gauge.
  // Pause decorative motion while hidden or reduced-motion; the decoded art stays.
  const syncDockMotion=()=>{dock.dataset.vfx=document.hidden||dockMotion.matches?'static':'active'};
  syncDockMotion();document.addEventListener('visibilitychange',syncDockMotion);
  dockMotion.addEventListener('change',syncDockMotion);
  const destroyCity=mountLandscape(landscape);
  let room=null, atHome=false, wasReady=false;
  const text=(id,value)=>{const node=el(id); if(node.textContent!==value) node.textContent=value};
  const attr=(node,name,value)=>{if(node.getAttribute(name)!==value)node.setAttribute(name,value)};
  function render(v) {
    root.dataset.activity=v.activity;
    text('record-realm',v.realm.name);text('record-mastery',v.mastery.title);
    const stones=Number.isSafeInteger(v.spiritStones)&&v.spiritStones>=0?v.spiritStones:0;
    const exactStones=fullAmount(stones)+' Spirit Stones', vitality=number(v.hp)+' / '+number(v.maxHp);
    text('hud-spirit-stones',formatAmount(stones));text('hud-spirit-stones-full',exactStones);
    const balance=el('hud-spirit-stones');
    // Do not update a currency label on passive cultivation ticks unless its
    // own balance has actually changed.
    attr(balance,'data-value',String(stones));attr(balance,'title',exactStones);
    attr(balance.parentElement,'title',exactStones);
    text('session-qi','Cultivation Qi: '+number(v.qi));attr(el('session-qi'),'data-value',String(v.qi));
    text('record-hp',vitality);
    el('ark-app').querySelector('.player-info').title='Sword mastery: '+v.mastery.title+' · Vitality: '+vitality+' · Cultivation Qi: '+number(v.qi);
    const started=v.hasCultivated===true, ready=v.canBreakthrough===true;
    landscape.dataset.breakthroughReady=String(ready);
    cultivate.hidden=started;ascend.hidden=!ready;
    const final=v.realm.isFinal, target=v.realm.requiredQi, amount=Math.max(0,v.qi||0);
    progress.max=final?1:target;progress.value=final?1:Math.min(amount,target);
    const ratio=Math.min(1,Math.max(0,progress.value/progress.max));
    const clip=ratio<=0?100:ratio>=1?0:100*(1-QI_CAVITY.x-QI_CAVITY.w*ratio);
    gauge.style.setProperty('--qi-fill-clip',clip+'%');
    const caption=final?formatQi(amount)+' Qi · Peak realm':formatQi(amount)+' / '+formatQi(target);
    text('qi-progress-text',caption);
    const fullCaption=final?number(amount)+' Qi · Peak realm':number(amount)+' of '+number(target)+' Qi';
    el('qi-progress-text').title=fullCaption;
    progress.setAttribute('aria-valuetext',fullCaption);
    text('qi-rate','+'+formatQi(v.realm.qiPerSecond)+'/s Qi');
    el('qi-rate').title='+'+number(v.realm.qiPerSecond)+' Qi per second';
    if(atHome&&ready&&!wasReady)text('cultivation-notice','Your Qi is full. Breakthrough is ready.');
    gain.observe(v,atHome);
    wasReady=ready;root.dataset.cultivated=String(started);
  }
  function enter(event) {
    if(atHome)return;
    atHome=true;root.dataset.view='abode';interior.hidden=false;
    if(!room) {
      interior.style.setProperty('--back-art',art('interior/back.webp'));
      interior.style.setProperty('--cultivate-art',art('interior/cultivate-button-ink.webp'));
      interior.style.setProperty('--breakthrough-art',art('interior/breakthrough-button-ink.webp'));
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
      gain.breakthrough();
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
