import { mountLandscape } from './scene.mjs';

const symbol = {retreat:'Retreat',hunt:'Hunt',workshop:'Workshop',satchel:'Satchel'};
const activities = {cultivate:'Cultivating',gather:'Gathering',combat:'Hunting',lobby:'At rest'};
const sceneCopy = {
  cultivate:['The Quiet Reach','A quiet breath gathers qi beneath the mountain pines.'],
  lobby:['The Quiet Reach','A mountain retreat for the first steps of cultivation.'],
  combat:['Clouded Pass','The trail circles back; the same quarry returns.'],
  gather:['Dewleaf Valley','Medicinal leaves take root in the mountain mist.']
};
const format = new Intl.NumberFormat('en',{maximumFractionDigits:0});
const n = x => format.format(Math.max(0,Number.isFinite(x)?Math.floor(x):0));
const human = s => String(s??'').replace(/([a-z])([A-Z])/g,'$1 $2').replace(/[-_]/g,' ').replace(/^./,m=>m.toUpperCase());
const text = (el,value) => {if(el&&el.textContent!==String(value))el.textContent=String(value);};
const enabled = (el,value) => {if(el)el.disabled=!value;};
function bar(label,key,style=''){return '<div class="bar-label"><span>'+label+'</span><strong id="'+key+'-text"></strong></div><progress id="'+key+'" class="'+style+'" aria-label="'+label+'" max="1" value="0"></progress>';}
function block(html){return '<div class="panel-block">'+html+'</div>';}
function btn(label,action,primary=false){return '<button type="button" class="button'+(primary?' primary':'')+'" data-action="'+action+'">'+label+'</button>';}
function row(title,description,button=null){const li=document.createElement('div');li.className='itemrow';const inner=document.createElement('div');const strong=document.createElement('strong');text(strong,title);inner.append(strong);if(description){const desc=document.createElement('p');desc.className='minor';text(desc,description);inner.append(desc);}li.append(inner);if(button)li.append(button);return li;}
function actionButton(verb,action,id,name){const el=document.createElement('button');el.type='button';el.className='button';el.dataset.action=action;el.dataset.arg=id;el.textContent=verb;el.setAttribute('aria-label',verb+' '+name);return el;}

export function mountUI(engine){
  const root=document.getElementById('ark-app');if(!root)throw new Error('Missing ArkZone game container');
  const $=id=>document.getElementById(id);
  const page=$('journal-page');let tab='retreat',structure='',itemsKey='',craftKey='',enemyKey='',pickedEnemy='',lastSuccess='',tabWasActive=false,firstRender=true;
  const disposescene=mountLandscape($('landscape'));
  const setText=(id,val)=>text($(id),val);
  function meter(id,val,max,caption){const p=$(id);if(!p)return;const ceiling=Number.isFinite(max)&&max>0?max:1;p.max=ceiling;p.value=Math.min(ceiling,Math.max(0,Number(val)||0));setText(id+'-text',caption);}
  function base(view){
    const mode=(view.combat?.active?'in':'out'),key=tab+(tab==='hunt'?mode:'');
    if(key===structure)return;
    structure=key;itemsKey=craftKey=enemyKey='';
    for(const b of root.querySelectorAll('[data-tab]')){if(b.dataset.tab===tab)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');}
    setText('section-title',symbol[tab]);
    if(tab==='retreat'){
      page.innerHTML=block('<p class="kicker">Path of cultivation</p><h3 id="realm-name"></h3>'+bar('Stored qi','qi-progress')+'<p class="minor" id="qi-rate"></p><div class="actions">'+btn('Cultivate','cultivate',true)+btn('Break through','breakthrough')+btn('Rest','lobby')+'</div>')+
        block('<p class="kicker">Sword discipline</p><h3 id="mastery-title"></h3>'+bar('Mastery experience','mastery-progress')+'<p class="minor" id="mastery-summary"></p>');
    }else if(tab==='hunt'&&mode==='out'){
      page.innerHTML=block('<p class="kicker">Field expedition</p><h3>Choose your quarry</h3><p class="body-copy">Both fighters attack on their own timers. Win, and another of the same kind appears.</p><label class="select-label" for="quarry">Target</label><select id="quarry"></select><div class="actions">'+btn('Begin hunt','fight',true)+'</div><p class="minor" id="hunt-hint"></p>')+
        block('<p class="kicker">Condition</p>'+bar('Your vitality','hunter-hp','hp-meter')+'<p class="minor" id="combat-stats"></p>');
    }else if(tab==='hunt'){
      page.innerHTML=block('<p class="kicker">Expedition in progress</p><h3 id="quarry-name"></h3><div class="battle-card">'+bar('Your vitality','hunter-hp','hp-meter')+bar('Enemy vitality','enemy-hp','enemy-meter')+'</div><p class="minor" id="combat-stats"></p>')+
        block('<div class="battle-heading"><strong>Field spoils</strong><span class="count" id="hunt-kills"></span></div><p class="minor" id="loot-preview"></p><div class="actions">'+btn('Leave hunt & collect','leave',true)+'</div>');
    }else if(tab==='workshop'){
      page.innerHTML=block('<p class="kicker">Foraging</p><h3>Herb garden</h3><p class="body-copy">Tend the garden to collect herbs for provisions and alchemy.</p><div class="actions">'+btn('Gather herbs','gather',true)+btn('Stop gathering','lobby')+'</div>')+
        block('<p class="kicker">Alchemy & forging</p><h3>Recipe book</h3><div id="recipe-list"></div>');
    }else{
      page.innerHTML=block('<p class="kicker">Inventory</p><h3>Your satchel</h3><p class="body-copy">Banked materials and provisions. Use food or medicine to restore vitality at the retreat.</p>'+bar('Your vitality','bag-hp','hp-meter')+'<div id="bag-list"></div>');
    }
  }
  function render(){
    const v=engine.getView();if(!v)return;const data=v.combat||{}, inventory=v.inventory||{},r=v.realm||{},m=v.mastery||{},stats=v.stats||{};
    if((tabWasActive||firstRender)&&!data.active&&v.hp<=0){tab='retreat';setText('action-note','Defeated. You returned to the retreat with no field spoils. Open the satchel and use a provision to recover.');}
    firstRender=false; base(v);const act=v.activity||'lobby',running=!!data.active,words=sceneCopy[act]||sceneCopy.lobby;setText('location',words[0]);setText('scene-caption',words[1]);
    setText('record-realm',r.name||'Unawakened');setText('record-hp',n(v.hp)+' / '+n(v.maxHp));setText('record-mastery',m.title||'Sword novice');setText('activity-chip',activities[act]||human(act));
    const warning=String(v.warning||'');setText('save-warning',warning);$('save-warning').hidden=!warning;
    const offline=Math.max(0,Number(v.offlineSeconds)||0);$('offline-note').hidden=offline<2;if(offline>=2)setText('offline-note','Last return: '+(offline>=3600?(offline/3600).toFixed(1)+' hours':offline>=60?n(offline/60)+' minutes':n(offline)+' seconds')+' away.');
    if(tab==='retreat'){
      setText('realm-name',r.name);setText('mastery-title',m.title);meter('qi-progress',r.isFinal?1:v.qi,r.isFinal?1:r.requiredQi,r.isFinal?n(v.qi)+' qi':n(v.qi)+' / '+n(r.requiredQi));meter('mastery-progress',m.level>=100?1:m.xp,m.level>=100?1:m.nextXp,m.level>=100?'Mastered':n(m.xp)+' / '+n(m.nextXp));
      setText('qi-rate',r.isFinal?'Highest realm reached.':(Number(r.qiPerSecond)||0).toLocaleString('en',{maximumFractionDigits:2})+' qi per second while cultivating.');setText('mastery-summary','Level '+n(m.level)+' of 100 · Sword bonus '+Math.round((m.bonus||0)*100)+'%');
      enabled(page.querySelector('[data-action="cultivate"]'),!running&&act!=='cultivate');enabled(page.querySelector('[data-action="breakthrough"]'),!running&&!r.isFinal&&v.qi>=r.requiredQi);enabled(page.querySelector('[data-action="lobby"]'),!running&&act!=='lobby');
    }
    if(tab==='hunt'){
      if(!running){const enemies=v.enemies||[],key=JSON.stringify(enemies.map(e=>[e.id,e.name]));if(key!==enemyKey){enemyKey=key;const select=$('quarry');select.replaceChildren(...enemies.map(e=>new Option(e.name,e.id)));if(enemies.some(e=>e.id===pickedEnemy))select.value=pickedEnemy;pickedEnemy=select.value;}enabled(page.querySelector('[data-action="fight"]'),v.hp>0&&!!pickedEnemy);setText('hunt-hint',v.hp<=0?'You are exhausted. Open the satchel and use a provision before setting out.':'Hunting continues while away. Withdraw to bank drops; defeat loses only unbanked loot.');}
      else{setText('quarry-name',(data.phase==='searching'?'Searching for ':'')+(data.enemyName||human(data.enemyId)));meter('enemy-hp',data.enemyHP,data.enemyMaxHP,n(data.enemyHP)+' / '+n(data.enemyMaxHP));setText('hunt-kills',n(data.kills)+' defeated');const found=Object.entries(data.pendingLoot||{}).filter(([,q])=>q>0).map(([id,q])=>n(q)+' × '+(v.itemNames?.[id]||human(id)));setText('loot-preview',found.join(' · ')||'No spoils yet.');}
      meter('hunter-hp',v.hp,v.maxHp,n(v.hp)+' / '+n(v.maxHp));setText('combat-stats','Attack '+n(stats.attack)+' · Defense '+n(stats.defense));
    }
    if(tab==='workshop'){
      enabled(page.querySelector('[data-action="gather"]'),!running&&act!=='gather');enabled(page.querySelector('[data-action="lobby"]'),act==='gather');
      const recipes=v.recipes||[];const key=JSON.stringify(recipes.map(x=>[x.id,x.name,x.description]));if(key!==craftKey){craftKey=key;$('recipe-list').replaceChildren(...recipes.map(recipe=>row(recipe.name,recipe.description,actionButton('Craft','craft',recipe.id,recipe.name))));}
      for(const b of page.querySelectorAll('[data-action="craft"]')){const rec=recipes.find(x=>x.id===b.dataset.arg);enabled(b,!running&&rec?.available!==false&&rec?.canCraft!==false);}
    }
    if(tab==='satchel'){
      meter('bag-hp',v.hp,v.maxHp,n(v.hp)+' / '+n(v.maxHp));
      const consumables=new Map((v.consumables||[]).map(c=>[c.id,c])), owned=Object.entries(inventory).filter(([,count])=>typeof count==='number'&&count>0).sort(([a],[b])=>a.localeCompare(b));
      const key=JSON.stringify([owned,[...consumables],v.itemNames]);if(key!==itemsKey){itemsKey=key;const list=$('bag-list');if(!owned.length)list.textContent='Nothing banked yet.';else list.replaceChildren(...owned.map(([id,qty])=>{const c=consumables.get(id),name=v.itemNames?.[id]||c?.name||human(id);return row(name+' × '+n(qty),c?'Restores '+n(c.heal)+' HP':'',c?actionButton('Use','consume',id,name):null);}));}
      for(const b of page.querySelectorAll('[data-action="consume"]'))enabled(b,!running&&v.hp<v.maxHp);
    }
    if(tab==='hunt'&&tabWasActive&&!running&&!lastSuccess){setText('action-note',v.hp<=0?'Defeated. You are back at the retreat. Use a provision to recover.':'Hunt ended.');}
    tabWasActive=running;
  }
  function click(event){const b=event.target.closest?.('button');if(!b||!root.contains(b)||b.disabled)return;
    if(b.dataset.tab){tab=b.dataset.tab;lastSuccess='';setText('action-note','');render();return;}
    const act=b.dataset.action;if(!act)return;const arg=act==='fight'?$('quarry')?.value:b.dataset.arg;
    const ok=engine.action(act,arg);const messages={cultivate:'Cultivation started.',gather:'Gathering herbs.',breakthrough:'Realm breakthrough achieved.',fight:'The hunt has begun.',leave:'Returned to the retreat. Field spoils banked.',craft:'Crafting complete.',consume:'Provision used.',lobby:'Resting at the retreat.'};
    lastSuccess=ok===false?'':act;setText('action-note',ok===false?'Not available yet. Check your materials and current activity.':messages[act]||'');render();lastSuccess='';
  }
  const select=e=>{if(e.target.id==='quarry')pickedEnemy=e.target.value;};
  root.addEventListener('click',click);root.addEventListener('change',select);const unsubscribe=engine.subscribe(render);render();
  return ()=>{root.removeEventListener('click',click);root.removeEventListener('change',select);unsubscribe?.();disposescene();};
}
