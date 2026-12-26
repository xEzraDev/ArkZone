import {decodeImage,OPTIONAL_ART} from './asset-loading.mjs';
import {formatAmount,fullAmount} from './number-format.mjs';

// Presentation only. Every attribute is read from the same live engine view
// as the existing HUD; no independent progression, clock, or GPU context.
export function mountCharacterPanel(panel,{base,backArt}){
  const get=id=>panel.querySelector('#'+id),realm=get('character-realm'),hp=get('character-hp'),hpText=get('character-hp-display');
  const slot=get('character-portrait-slot'),status=get('character-portrait-status'),retry=get('character-portrait-retry'),back=get('back-from-character');
  const url=new URL(OPTIONAL_ART[0],base).href;
  let pending=null,portrait=null,disposed=false;
  panel.style.setProperty('--back-art',backArt);
  const text=(node,value)=>{if(node.textContent!==value)node.textContent=value};
  const attr=(node,key,value)=>{if(node.getAttribute(key)!==value)node.setAttribute(key,value)};
  function stat(id,value){const short=get(id),exact=fullAmount(value);text(short,formatAmount(value));text(get(id+'-full'),exact);attr(short,'title',exact);attr(short,'data-value',String(value));}
  function render(v){
    if(disposed)return;
    text(realm,v.realm.name);attr(realm,'title',v.realm.name);
    const value=v.currentHP,max=v.maxHP,exact=fullAmount(value)+' / '+fullAmount(max);
    if(hp.max!==max)hp.max=max;if(hp.value!==value)hp.value=value;
    attr(hp,'data-value',String(value));attr(hp,'data-max',String(max));attr(hp,'title',exact+' HP');attr(hp,'aria-valuetext',fullAmount(value)+' of '+fullAmount(max)+' HP');
    text(hpText,formatAmount(value)+' / '+formatAmount(max));attr(hpText,'title',exact+' HP');
    stat('character-attack',v.attack);stat('character-defense',v.defense);
  }
  function loadPortrait(){
    if(disposed||portrait||pending)return;
    slot.dataset.artState='loading';text(status,'Preparing portrait…');status.hidden=false;retry.hidden=true;
    pending=decodeImage(url,{timeout:10_000}).then(img=>{
      if(disposed)return;
      portrait=img;img.id='character-standing';img.className='character-standing';img.alt='Wandering Cultivator standing in ivory robes';img.width=480;img.height=1152;
      slot.prepend(img);slot.dataset.artState='ready';status.hidden=true;retry.hidden=true;
    },()=>{
      if(disposed)return;
      // A missing optional portrait never blocks city entry, live stats or Back.
      slot.dataset.artState='error';text(status,'Portrait unavailable.');status.hidden=false;retry.hidden=false;
    }).finally(()=>{pending=null});
  }
  function retryPortrait(){back.focus({preventScroll:true});loadPortrait()}
  retry.addEventListener('click',retryPortrait);
  return {
    render,
    show(){panel.hidden=false;loadPortrait();},
    hide(){panel.hidden=true;},
    focus(){back.focus({preventScroll:true})},
    // The page is modal; Tab cycles only its real controls (normally Back).
    trap(event){if(event.key!=='Tab')return;const controls=retry.hidden?[back]:[back,retry],index=controls.indexOf(panel.ownerDocument.activeElement);const next=(index+(event.shiftKey?-1:1)+controls.length)%controls.length;event.preventDefault();controls[next].focus({preventScroll:true})},
    dispose(){disposed=true;retry.removeEventListener('click',retryPortrait);portrait?.remove();panel.hidden=true;}
  };
}
