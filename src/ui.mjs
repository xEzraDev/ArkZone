import {mountLandscape} from './scene.mjs';
import {mountInterior} from './interior-scene.mjs';

const n = new Intl.NumberFormat('en', {maximumFractionDigits:0});
const number = value => n.format(Math.max(0,Math.floor(value||0)));
const art = name => 'url("' + new URL('art/'+name, new URL(import.meta.env.BASE_URL,document.baseURI)).href + '")';

export function mountUI(engine) {
  const el=id=>document.getElementById(id), root=el('ark-app'), city=el('city-lobby'), landscape=el('landscape');
  const interior=el('abode-interior'), stage=el('interior-landscape'), back=el('back-to-city');
  const cultivate=interior.querySelector('[data-action=cultivate]'), progress=el('qi-progress'), meter=el('cultivation-meter');
  root.style.setProperty('--hud-brush',art('hud/bar.webp'));
  const destroyCity=mountLandscape(landscape);
  let room=null, atHome=false;
  const text=(id,value)=>{const node=el(id); if(node.textContent!==value) node.textContent=value};
  function render(v) {
    root.dataset.activity=v.activity;
    text('record-realm',v.realm.name);text('record-mastery',v.mastery.title);
    text('hud-qi',number(v.qi));text('record-hp',number(v.hp)+' / '+number(v.maxHp));
    const started=v.hasCultivated===true;
    cultivate.hidden=started;meter.hidden=!started;
    const target=Math.max(1,v.realm.requiredQi||1), amount=Math.max(0,v.qi||0);
    progress.max=target;progress.value=Math.min(amount,target);
    const caption=number(amount)+' / '+number(target);
    text('qi-progress-text',caption);progress.setAttribute('aria-valuetext',caption+' Qi');
    root.dataset.cultivated=String(started);
  }
  function enter(event) {
    if(atHome)return;
    atHome=true;root.dataset.view='abode';interior.hidden=false;
    if(!room) {
      interior.style.setProperty('--panel-art',art('interior/panel.webp'));
      interior.style.setProperty('--back-art',art('interior/back.webp'));
      room=mountInterior(stage);
    }
    room.setActive(true);
    landscape.dispatchEvent(new CustomEvent('abode:visibility',{detail:{active:false}}));
    (event.detail?.source==='keyboard'?back:el('abode-title')).focus({preventScroll:true});city.inert=true;city.setAttribute('aria-hidden','true');
  }
  function leave() {
    if(!atHome)return;atHome=false;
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
  function key(event) {if(atHome&&event.key==='Escape'){event.preventDefault();leave()}}
  landscape.addEventListener('abode:enter',enter);back.addEventListener('click',leave);cultivate.addEventListener('click',initiate);
  root.addEventListener('keydown',key);
  const unsubscribe=engine.subscribe(render);
  return ()=>{
    landscape.removeEventListener('abode:enter',enter);back.removeEventListener('click',leave);
    cultivate.removeEventListener('click',initiate);root.removeEventListener('keydown',key);
    unsubscribe();room?.dispose();destroyCity();
  };
}
