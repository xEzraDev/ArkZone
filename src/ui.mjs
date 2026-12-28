import {mountLandscape} from './scene.mjs';
import {mountInterior} from './interior-scene.mjs';
import {mountQiBarVfx,QI_CAVITY} from './qi-bar-vfx.mjs';
import {preparedArt} from './asset-loading.mjs';
import {mountCharacterPanel} from './character-panel.mjs';
import {mountExplore} from './explore/view.mjs';

import {formatQi,fullQi,formatAmount,fullAmount} from './number-format.mjs';
const number = fullQi;
const assetUrl = name => new URL('art/'+name,new URL(import.meta.env.BASE_URL,document.baseURI)).href;
const art = name => 'url("' + assetUrl(name) + '")';
const QI_FRAME='interior/qi-frame-thin.webp', QI_MASK='interior/qi-cavity-thin.webp';

export function mountUI(engine) {
  const el=id=>document.getElementById(id), root=el('ark-app'), city=el('city-lobby'), landscape=el('landscape');
  const interior=el('abode-interior'), stage=el('interior-landscape'), back=el('back-to-city');
  const avatar=el('open-character'),characterBack=el('back-from-character'),rail=root.querySelector('.player-rail');
  const character=mountCharacterPanel(el('character-panel'),{base:new URL(import.meta.env.BASE_URL,document.baseURI),backArt:art('interior/back.webp')});
  let characterOpen=false,room=null,atHome=false,wasReady=false,lastPaidSequence=0,exploreView=null;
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
  const syncDockMotion=()=>{const mode=document.hidden||dockMotion.matches||characterOpen||!atHome?'static':'active';if(dock.dataset.vfx!==mode)dock.dataset.vfx=mode};
  syncDockMotion();document.addEventListener('visibilitychange',syncDockMotion);
  dockMotion.addEventListener('change',syncDockMotion);
  const destroyCity=mountLandscape(landscape);
  const exploration=mountExplore({engine,base:new URL(import.meta.env.BASE_URL,document.baseURI),
    canOpen:()=>!atHome&&!characterOpen&&!root.inert&&!exploreView,
    setView:view=>{
      exploreView=view;root.dataset.view=view||'city';
      city.inert=!!view;
      if(view){city.setAttribute('aria-hidden','true');avatar.disabled=true;}
      else{city.removeAttribute('aria-hidden');avatar.disabled=false;}
      landscape.dispatchEvent(new CustomEvent('abode:visibility',{detail:{active:!view}}));
      syncDockMotion();
    }});
  const text=(id,value)=>{const node=el(id); if(node.textContent!==value) node.textContent=value};
  const attr=(node,name,value)=>{if(node.getAttribute(name)!==value)node.setAttribute(name,value)};
  // Keep this single line within the existing ornamental rail even with
  // long Roman-stage names, unusual safe-area widths or the local Comic face.
  const realmLabel=el('record-realm'),playerInfo=realmLabel.parentElement;
  let fitKey='',statsKey='',disposed=false;
  function fitRealm(force=false){
    if(disposed)return;
    const width=playerInfo.clientWidth,key=width+'|'+realmLabel.textContent;
    if(!width||(!force&&key===fitKey))return;fitKey=key;
    realmLabel.style.removeProperty('font-size');
    const style=getComputedStyle(realmLabel),available=Math.max(1,width-(parseFloat(style.marginInlineStart)||0)),base=parseFloat(style.fontSize)||12;
    const natural=realmLabel.scrollWidth;
    if(natural>available)realmLabel.style.fontSize=Math.max(9,base*available/natural-.25)+'px';
  }
  const realmFitObserver=typeof ResizeObserver==='function'?new ResizeObserver(()=>fitRealm()):null;
  realmFitObserver?.observe(playerInfo);document.fonts?.ready.then(()=>fitRealm(true));
  window.addEventListener('resize',fitRealm);
  function render(v) {
    attr(root,'data-activity',v.activity);
    room?.setRealm(v.realm.tierIndex);
    const realmChanged=realmLabel.textContent!==v.realm.name;
    text('record-realm',v.realm.name);attr(realmLabel,'title',v.realm.name);if(realmChanged||!fitKey)fitRealm();text('record-mastery',v.mastery.title);
    const stones=Number.isSafeInteger(v.spiritStones)&&v.spiritStones>=0?v.spiritStones:0;
    const exactStones=fullAmount(stones)+' Spirit Stones', vitality=number(v.hp)+' / '+number(v.maxHp);
    text('hud-spirit-stones',formatAmount(stones));text('hud-spirit-stones-full',exactStones);
    const balance=el('hud-spirit-stones');
    // Do not update a currency label on passive cultivation ticks unless its
    // own balance has actually changed.
    attr(balance,'data-value',String(stones));attr(balance,'title',exactStones);
    attr(balance.parentElement,'title',exactStones);
    text('session-qi','Cultivation Qi: '+number(v.qi));attr(el('session-qi'),'data-value',String(v.qi));
    text('record-hp',vitality);const nextStats=[v.realm.index,v.currentHP,v.maxHP,v.attack,v.defense].join('|');if(nextStats!==statsKey){statsKey=nextStats;character.render(v)}
    attr(playerInfo,'title','Sword mastery: '+v.mastery.title+' · Vitality: '+vitality+' · Cultivation Qi: '+number(v.qi));
    const started=v.hasCultivated===true,final=v.realm.isFinal===true,ready=!final&&v.canBreakthrough===true;
    attr(landscape,'data-breakthrough-ready',String(ready));
    if(cultivate.hidden!==started)cultivate.hidden=started;if(ascend.hidden===ready)ascend.hidden=!ready;
    const target=v.realm.requiredQi,amount=Math.max(0,v.qi||0),kind=v.realm.nextBreakthroughKind;
    attr(root,'data-max-realm',String(final));
    attr(ascend,'data-breakthrough-kind',kind??'none');
    text('breakthrough-detail',final?'Maximum cultivation realm attained.':`${kind==='major'?'Major':'Minor'} breakthrough. Spend ${number(target)} Qi; surplus carries forward.`);
    // A completed realm is a full attainment indicator, not a fictitious
    // threshold. Its native 0..1 sentinel is explained with exact ARIA text.
    const progressMax=final?1:target,progressValue=final?1:Math.min(amount,target);
    if(progress.max!==progressMax)progress.max=progressMax;if(progress.value!==progressValue)progress.value=progressValue;
    attr(progress,'aria-label',final?'Maximum cultivation realm attained':'Cultivation Qi');
    attr(progress,'data-required-qi',final?'':String(target));
    const ratio=Math.min(1,Math.max(0,progress.value/progress.max));
    const clip=ratio<=0?100:ratio>=1?0:100*(1-QI_CAVITY.x-QI_CAVITY.w*ratio);
    if(gauge.style.getPropertyValue('--qi-fill-clip')!==clip+'%')gauge.style.setProperty('--qi-fill-clip',clip+'%');
    const caption=final?formatQi(amount)+' Qi \u00b7 MAX REALM':formatQi(amount)+' / '+formatQi(target);
    text('qi-progress-text',caption);
    const fullCaption=final?number(amount)+' Qi. Maximum realm attained; cultivation continues.':number(amount)+' of '+number(target)+' Qi';
    attr(el('qi-progress-text'),'title',fullCaption);
    attr(progress,'aria-valuetext',fullCaption);
    text('qi-rate','+'+formatQi(v.realm.qiPerSecond)+'/s Qi');
    const exactRate='+'+number(v.realm.qiPerSecond)+' Qi per second';
    attr(el('qi-rate'),'title',exactRate);text('qi-rate-full',exactRate);attr(el('qi-rate'),'data-value',String(v.realm.qiPerSecond));
    const testTag=el('qi-test-indicator'),test=v.isTestMode===true,multiplier=number(v.qiMultiplier??1);
    if(testTag.hidden===test)testTag.hidden=!test;
    if(test){text('qi-test-indicator','TEST \u00d7'+multiplier);attr(testTag,'title','Temporary test mode: Qi gain multiplied by '+multiplier);}
    attr(root,'data-qi-test-mode',String(test));
    if(atHome&&!characterOpen&&ready&&!wasReady)text('cultivation-notice',`${kind==='major'?'Major':'Minor'} breakthrough is ready.`);
    gain.observe(v,atHome&&!characterOpen);
    wasReady=ready;attr(root,'data-cultivated',String(started));
  }
  function enter(event) {
    if(atHome||characterOpen||exploreView)return;
    atHome=true;root.dataset.view='abode';interior.hidden=false;
    if(!room) {
      interior.style.setProperty('--back-art',art('interior/back.webp'));
      interior.style.setProperty('--cultivate-art',art('interior/cultivate-button-ink.webp'));
      interior.style.setProperty('--breakthrough-art',art('interior/breakthrough-button-ink.webp'));
      room=mountInterior(stage,{hud:el('cultivation-panel')});
    }
    room.setRealm(engine.getView().realm.tierIndex);room.setActive(true);gain.observe(engine.getView(),true);
    landscape.dispatchEvent(new CustomEvent('abode:visibility',{detail:{active:false}}));
    (event.detail?.source==='keyboard'?back:interior).focus({preventScroll:true});
    city.inert=true;city.setAttribute('aria-hidden','true');syncDockMotion();
  }
  function leave() {
    if(!atHome||characterOpen)return;atHome=false;gain.reset();
    room?.setActive(false);root.dataset.view='city';
    city.inert=false;city.removeAttribute('aria-hidden');
    landscape.dispatchEvent(new CustomEvent('abode:visibility',{detail:{active:true}}));
    landscape.focus({preventScroll:true});interior.hidden=true;syncDockMotion();
  }
  function openCharacter(){
    if(characterOpen||root.inert||exploreView)return;
    characterOpen=true;
    // Keep the fixed city registered; suspend only the active Abode effects
    // and the hidden world controls while the read-only panel is visible.
    landscape.dispatchEvent(new CustomEvent('abode:visibility',{detail:{active:false,character:true}}));
    if(atHome){gain.reset();room?.setActive(false)}
    root.dataset.view='character';character.render(engine.getView());character.show();
    attr(avatar,'aria-expanded','true');character.focus();
    rail.inert=true;city.inert=true;interior.inert=true;city.setAttribute('aria-hidden','true');interior.setAttribute('aria-hidden','true');
    syncDockMotion();
  }
  function closeCharacter(){
    if(!characterOpen)return;
    characterOpen=false;root.dataset.view=atHome?'abode':'city';
    rail.inert=false;interior.inert=false;interior.removeAttribute('aria-hidden');attr(avatar,'aria-expanded','false');
    if(atHome){room?.setActive(true);gain.observe(engine.getView(),true)}
    else{city.inert=false;city.removeAttribute('aria-hidden');landscape.dispatchEvent(new CustomEvent('abode:visibility',{detail:{active:true}}))}
    // Restore the same real invoking control, not a new scene or navigation
    // history entry. Cultivation receipts never reset.
    character.hide();avatar.focus({preventScroll:true});syncDockMotion();
  }
  function initiate() {
    if(!atHome||characterOpen||engine.getView().hasCultivated)return;
    if(engine.action('cultivate')) {
      text('cultivation-notice','Cultivation has begun. Your Qi is growing.');
      back.focus({preventScroll:true});
    }
  }
  function breakthrough(event) {
    if(!atHome||characterOpen||event.detail>1||!engine.getView().canBreakthrough)return;
    if(engine.action('breakthrough')) {
      const view=engine.getView(),paid=view.lastBreakthrough;
      // Feedback consumes the newly published paid event, never the next
      // realm's predicted type/threshold. No duplicate or speculative surge.
      if(paid&&paid.sequence>lastPaidSequence&&(paid.kind==='minor'||paid.kind==='major')){
        lastPaidSequence=paid.sequence;gain.breakthrough(paid.kind);room?.breakthrough(paid);
        text('cultivation-notice',`${paid.kind==='major'?'Major':'Minor'} breakthrough successful. You reached ${paid.to}.`);
      }
      if(ascend.hidden)back.focus({preventScroll:true});
    }
  }
  function characterKey(event){
    // A tap on nonfocusable paper may move focus to the document body. The
    // modal must still support Escape and Tab, not rely on bubbling from Back.
    if(!characterOpen)return;
    if(event.key==='Escape'){event.preventDefault();event.stopPropagation();closeCharacter()}
    else if(event.key==='Tab'){event.stopPropagation();character.trap(event)}
  }
  function key(event) {
    if(characterOpen)return;
    if(atHome&&event.key==='Escape'){event.preventDefault();leave()}
    if(event.repeat&&event.target===ascend&&['Enter',' '].includes(event.key))event.preventDefault();
  }
  landscape.addEventListener('abode:enter',enter);back.addEventListener('click',leave);cultivate.addEventListener('click',initiate);
  ascend.addEventListener('click',breakthrough);root.addEventListener('keydown',key);
  avatar.addEventListener('click',openCharacter);characterBack.addEventListener('click',closeCharacter);document.addEventListener('keydown',characterKey,true);
  const unsubscribe=engine.subscribe(render);
  return ()=>{
    landscape.removeEventListener('abode:enter',enter);back.removeEventListener('click',leave);
    cultivate.removeEventListener('click',initiate);ascend.removeEventListener('click',breakthrough);root.removeEventListener('keydown',key);
    document.removeEventListener('visibilitychange',syncDockMotion);dockMotion.removeEventListener('change',syncDockMotion);
    delete dock.dataset.vfx;disposed=true;realmFitObserver?.disconnect();window.removeEventListener('resize',fitRealm);
    avatar.removeEventListener('click',openCharacter);characterBack.removeEventListener('click',closeCharacter);document.removeEventListener('keydown',characterKey,true);
    unsubscribe();exploration.dispose();character.dispose();gain.dispose();room?.dispose();destroyCity();
  };
}
