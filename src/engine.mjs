import {createProgression,tickCultivation,breakthrough,getRealm,getMastery,gainMastery,getStats} from './progression.mjs';
import {createCombat,startCombat,advanceCombat,leaveCombat,ENEMIES} from './combat.mjs';
import {createEconomy,gather,craft,consume,addLoot,RECIPES,CONSUMABLES,ITEM_NAMES,canCraft,INVENTORY_CAP,HARVEST_SECONDS} from './economy.mjs';
import {load,save,OFFLINE_CAP_SECONDS} from './persistence.mjs';
const STEP_MS=250;
const SECOND_MS=1000;
const allowedActivities=new Set(['cultivate','gather','combat','lobby']);
const bounded=(v,min,max)=>Number.isFinite(v)?Math.min(max,Math.max(min,v)):min;
const stock=(v)=>Math.floor(bounded(v,0,INVENTORY_CAP));
export function createInitialState(){
  return {progression:createProgression(),economy:createEconomy(),combat:createCombat(),hp:100,
    activity:'cultivate',carryMs:0,lastOutcome:''};
}
export function normalizeState(s){
  // Structural restore alone cannot ensure consistent fight IDs, HP, or countdowns.
  let changed=false;
  const fix=(o,k,v)=>{if(o[k]!==v){o[k]=v;changed=true;}};
  fix(s.progression,'realmIndex',Math.floor(bounded(s.progression.realmIndex,0,6)));
  fix(s.progression,'qi',bounded(s.progression.qi,0,Number.MAX_SAFE_INTEGER));
  fix(s.progression.mastery,'sword',getMastery(s.progression).xp);
  fix(s.economy,'gearBonus',[0,4,10].includes(s.economy.gearBonus)?s.economy.gearBonus:0);
  fix(s.economy,'gatherCarry',bounded(s.economy.gatherCarry,0,HARVEST_SECONDS-0.000001));
  for(const k of Object.keys(s.economy.inventory))fix(s.economy.inventory,k,stock(s.economy.inventory[k]));
  const stats=getStats(s.progression,s.economy.gearBonus);
  fix(s,'hp',Math.floor(bounded(s.hp,0,stats.maxHp)));
  fix(s,'activity',allowedActivities.has(s.activity)?s.activity:'lobby');
  fix(s,'carryMs',bounded(s.carryMs,0,STEP_MS-0.000001));
  const c=s.combat,e=Object.hasOwn(ENEMIES,c.enemyId)?ENEMIES[c.enemyId]:null;
  const timer=(v,max)=>v===null||(Number.isSafeInteger(v)&&v>0&&v<=max);
  if(c.active){
    const valid=s.activity==='combat'&&e&&c.playerHP===s.hp&&s.hp>0&&Number.isSafeInteger(c.kills)&&
      Number.isFinite(c.fractionalUs)&&c.fractionalUs>=0&&c.fractionalUs<1&&
      ((c.phase==='fighting'&&Number.isSafeInteger(c.enemyHP)&&c.enemyHP>0&&c.enemyHP<=e.maxHp&&c.searchUs===0&&
      timer(c.playerToHitUs,1_200_000)&&timer(c.enemyToHitUs,Math.round(e.attackInterval*1e6)))||
      (c.phase==='searching'&&c.enemyHP===0&&Number.isSafeInteger(c.searchUs)&&c.searchUs>0&&c.searchUs<=1_200_000&&
      c.playerToHitUs===null&&c.enemyToHitUs===null));
    if(!valid){s.combat=createCombat();s.activity='lobby';changed=true;}
    else for(const k of Object.keys(c.pendingLoot))fix(c.pendingLoot,k,stock(c.pendingLoot[k]));
  }else if(s.activity==='combat'||c.enemyId!==null||c.phase!=='idle'||Object.keys(c.pendingLoot).length){
    s.combat=createCombat();s.activity='lobby';changed=true;
  }
  return changed;
}
export function simulate(s,seconds){
  if(!Number.isFinite(seconds)||seconds<=0)return;
  const total=s.carryMs+Math.min(seconds,OFFLINE_CAP_SECONDS)*1000;
  let count=Math.floor(total/STEP_MS);s.carryMs=total-count*STEP_MS;
  if(s.activity==='cultivate'){tickCultivation(s.progression,count*STEP_MS/1000);return;}
  if(s.activity==='gather'){gather(s.economy,count*STEP_MS/1000);return;}
  while(count-- >0&&s.activity==='combat'){
    const result=advanceCombat(s.combat,STEP_MS/1000,getStats(s.progression,s.economy.gearBonus));
    s.hp=result.hp;
    if(result.xp)gainMastery(s.progression,'sword',result.xp);
    if(result.dead){s.activity='lobby';s.lastOutcome='Defeated. Uncollected loot lost. Recover in the lobby.';s.carryMs=0;}
  }
}
function getView(s,warning,offlineSeconds){
  const stats=getStats(s.progression,s.economy.gearBonus);
  const c=s.combat,enemy=ENEMIES[c.enemyId];
  return {hp:s.hp,maxHp:stats.maxHp,qi:s.progression.qi,realm:getRealm(s.progression),mastery:getMastery(s.progression),
    stats,activity:s.activity,inventory:{...s.economy.inventory},itemNames:ITEM_NAMES,gearBonus:s.economy.gearBonus,
    combat:{active:c.active,phase:c.phase,enemyId:c.enemyId,enemyName:enemy?.name??'',enemyHP:c.enemyHP,enemyMaxHP:enemy?.maxHp??0,
      kills:c.kills,pendingLoot:{...c.pendingLoot}},enemies:Object.values(ENEMIES).map(({id,name})=>({id,name})),
    recipes:Object.values(RECIPES).map(r=>({id:r.id,name:r.name,description:Object.entries(r.cost).map(([k,n])=>n+' '+ITEM_NAMES[k]).join(' · '),available:canCraft(s.economy,r.id)})),
    consumables:Object.entries(CONSUMABLES).map(([id,v])=>({id,name:v.name,heal:v.hp})),warning,offlineSeconds,lastOutcome:s.lastOutcome};
}
// Live City preview: one page document owns one cultivation session. New documents
// never read, write, remove or migrate a save. Navigation only changes the scene.
// Tabs suspended while the document survives catch up from this in-memory clock.
export function createSessionEngine({now=()=>Date.now()}={}){
  const progression=createProgression(),listeners=new Set();
  // Future economy currency. The current session does not earn, spend or
  // persist Spirit Stones; they are deliberately separate from cultivation Qi.
  const spiritStones=0;
  let started=false,disposed=false,lastTick=now();
  const ready=realm=>started&&!realm.isFinal&&progression.qi>=realm.requiredQi;
  const snapshot=()=>{
    const realm=getRealm(progression);
    return {
      hasCultivated:started,canBreakthrough:ready(realm),activity:started?'cultivate':'lobby',
      qi:progression.qi,spiritStones,realm,mastery:getMastery(progression),
      hp:100,maxHp:100,offlineSeconds:0,warning:''
    };
  };
  const emit=()=>{const v=snapshot();for(const f of listeners)f(v);};
  function tick(at=now(),notify=true){
    if(disposed||!Number.isFinite(at)||at<lastTick)return;
    if(started){
      // Pay one whole realm-rate packet per second; polling cadence never
      // changes a +2/s realm into two separate +1 gains.
      const seconds=Math.floor((at-lastTick)/SECOND_MS);
      if(seconds){
        tickCultivation(progression,seconds);
        lastTick+=seconds*SECOND_MS; // keep the unfinished second on the clock
        if(notify)emit();
      }
    }else lastTick=at; // idle time is never credit
  }
  function action(kind){
    if(disposed)return false;
    if(kind==='cultivate'&&!started){
      tick(now(),false);
      started=true;emit();return true;
    }
    if(kind!=='breakthrough'||!started)return false;
    const at=now();
    tick(at,false);
    if(!ready(getRealm(progression)))return false;
    // Settle partial time once at the old rate so promotion preserves all
    // earned surplus. The new realm's first full payout is one second later.
    if(Number.isFinite(at)&&at>lastTick){
      tickCultivation(progression,(at-lastTick)/SECOND_MS);
      lastTick=at;
    }
    if(!breakthrough(progression))return false;
    emit();return true;
  }
  return {getView:snapshot,action,tick,
    subscribe(fn){
      if(disposed)return ()=>{};
      listeners.add(fn);fn(snapshot());return ()=>listeners.delete(fn);
    },
    persist:()=>false, // compatibility hook only; no persistence backend exists
    dispose(){disposed=true;listeners.clear();}
  };
}
// Legacy systems stay available for development tests, not the live preview.
export function createEngine(options={}){
  if(options.sessionOnly)return createSessionEngine(options);
  const {storage,now=()=>Date.now()}=options;
  const restored=load(storage,now(),createInitialState);
  const s=restored.state;let warning=restored.warning??'';
  const corrected=normalizeState(s);
  if(corrected)warning='Invalid save values repaired; no away rewards applied.';
  const offlineSeconds=corrected?0:restored.elapsedSeconds;
  simulate(s,offlineSeconds);let lastNow=now(),lastSave=lastNow;
  const listeners=new Set();let stopped=false;
  function persist(at=lastNow){
    if(!save(storage,s,at)){warning=warning||'Local save unavailable. Progress may be lost on reload.';return false;}
    lastSave=at;return true;
  }
  persist(lastNow);
  const emit=()=>{const view=getView(s,warning,offlineSeconds);for(const fn of listeners)fn(view);};
  function tick(at=now(),notify=true){
    if(!Number.isFinite(at)||at<lastNow||stopped)return;
    const elapsed=Math.min(OFFLINE_CAP_SECONDS,(at-lastNow)/1000);lastNow=at;
    simulate(s,elapsed);if(at-lastSave>=5000)persist(at);if(notify)emit();
  }
  function switchActivity(kind){
    if(s.combat.active){
      const loot=leaveCombat(s.combat);addLoot(s.economy,loot);
      s.lastOutcome='Retreated safely. Expedition loot collected.';
    }else s.lastOutcome='';
    s.activity=kind;s.carryMs=0;return true;
  }
  function action(kind,arg){
    tick(now(),false);
    let ok=false;
    switch(kind){
      case 'cultivate':case 'gather':case 'lobby':case 'leave':
        ok=s.activity!==(kind==='leave'?'lobby':kind)&&switchActivity(kind==='leave'?'lobby':kind);break;
      case 'breakthrough':
        if(!s.combat.active&&breakthrough(s.progression)){
          s.lastOutcome='Realm breakthrough successful.';ok=true;
        }break;
      case 'fight':
        if(!s.combat.active&&startCombat(s.combat,arg,s.hp)){
          s.activity='combat';s.carryMs=0;s.lastOutcome='';ok=true;
        }break;
      case 'craft':if(!s.combat.active)ok=craft(s.economy,arg);break;
      case 'consume':
        if(!s.combat.active){const hp=consume(s.economy,arg,s.hp,getStats(s.progression,s.economy.gearBonus).maxHp);
          if(hp!==s.hp){s.hp=hp;ok=true;}}
        break;
    }
    if(ok)persist();emit();return ok;
  }
  return {getView:()=>getView(s,warning,offlineSeconds),subscribe(fn){listeners.add(fn);fn(getView(s,warning,offlineSeconds));return()=>listeners.delete(fn);},
    action,tick,persist(){tick(now(),false);persist();},dispose(){tick(now(),false);persist();stopped=true;listeners.clear();}};
}
