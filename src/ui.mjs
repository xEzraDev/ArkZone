import { mountLandscape } from './scene.mjs';

const TAB = { retreat: 'Cultivation', hunt: 'Hunt', workshop: 'Workshop', satchel: 'Satchel' };
const ACTIVITY = { cultivate: 'Cultivating', gather: 'Gathering', combat: 'Hunting', lobby: 'At rest' };
const LOCATION = { cultivate: 'Quiet Reach', lobby: 'Quiet Reach', combat: 'Clouded Pass', gather: 'Dewleaf Valley' };
const numbers = new Intl.NumberFormat('en', { maximumFractionDigits: 0 });
const n = value => numbers.format(Math.max(0, Number.isFinite(value) ? Math.floor(value) : 0));
const words = value => String(value ?? '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_]/g, ' ').replace(/^./, m => m.toUpperCase());
const nameFor = (v, id) => v.itemNames?.[id] ?? words(id);
const text = (el, val) => { if (el && el.textContent !== String(val)) el.textContent = String(val); };

function bar(label, id, css = '') {
  return '<div class="bar-label"><span>' + label + '</span><strong id="' + id + '-text"></strong></div>' +
    '<progress class="' + css + '" id="' + id + '" aria-label="' + label + '" max="1" value="0"></progress>';
}
function block(markup) { return '<section class="panel-block">' + markup + '</section>'; }
function button(label, action, primary = false) {
  return '<button class="button' + (primary ? ' primary' : '') + '" type="button" data-action="' + action + '">' + label + '</button>';
}
function itemRow(name, detail, command) {
  const row = document.createElement('div'); row.className = 'itemrow';
  const info = document.createElement('div');
  const title = document.createElement('strong'); title.textContent = name; info.append(title);
  if (detail) { const sub = document.createElement('p'); sub.className = 'minor'; sub.textContent = detail; info.append(sub); }
  row.append(info);
  if (command) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'button';
    b.dataset.action = command.action; b.dataset.arg = command.id; b.textContent = command.verb;
    b.setAttribute('aria-label', command.verb + ' ' + name); row.append(b);
  }
  return row;
}
function duration(s) {
  s = Math.max(0, Math.ceil(Number(s) || 0));
  if (s >= 3600) return Math.floor(s / 3600) + 'h ' + Math.floor(s / 60 % 60) + 'm';
  if (s >= 60) return Math.floor(s / 60) + 'm ' + Math.floor(s % 60) + 's';
  return s + 's';
}

export function mountUI(engine) {
  const byId = id => document.getElementById(id);
  const root = byId('ark-app'), page = byId('journal-page');
  if (!root || !page) throw new Error('ArkZone HUD is missing its game container or action panel.');
  // Resolve public art against the built document, including GitHub Pages project bases.
  const hudArt = name => 'url("' + new URL('art/hud/' + name, document.baseURI).href + '")';
  root.style.setProperty('--hud-sheet', hudArt('icons.webp'));
  root.style.setProperty('--hud-brush', hudArt('bar.webp'));
  const scene = mountLandscape(byId('landscape'));
  let tab = 'retreat', structure = '', itemKey = '', recipeKey = '', enemyKey = '', selectedEnemy = '';
  let first = true, previouslyHunting = false;
  const t = (id, val) => text(byId(id), val);
  const enable = (action, enabled) => {
    const trigger = page.querySelector('[data-action="' + action + '"]'); if (trigger) trigger.disabled = !enabled;
  };
  function meter(id, amount, max, caption) {
    const el = byId(id); if (!el) return;
    el.max = Number.isFinite(max) && max > 0 ? max : 1;
    el.value = Math.min(el.max, Math.max(0, Number(amount) || 0));
    el.setAttribute('aria-valuetext', caption);
    t(id + '-text', caption);
  }
  function setCompact(compact) {
    root.dataset.compact = String(compact);
    const toggle = byId('panel-toggle');
    toggle.setAttribute('aria-expanded', String(!compact));
    const verb = compact ? 'Open' : 'Fold';
    toggle.setAttribute('aria-label', verb + ' ' + TAB[tab].toLowerCase() + ' panel');
    text(toggle, verb);
  }
  function makePanel(running) {
    const key = tab + (tab === 'hunt' && running ? '-active' : '');
    if (key === structure) return;
    structure = key; itemKey = recipeKey = enemyKey = '';
    root.dataset.view = tab;
    for (const nav of root.querySelectorAll('[data-tab]')) {
      if (nav.dataset.tab === tab) nav.setAttribute('aria-current', 'page'); else nav.removeAttribute('aria-current');
    }
    t('section-title', TAB[tab]);
    setCompact(root.dataset.compact === 'true');
    if (tab === 'retreat') {
      page.innerHTML = block('<p class="kicker">Current realm</p><h3 id="realm-name"></h3>' + bar('Qi', 'qi-progress') +
        '<p class="minor" id="qi-rate"></p><div class="actions">' + button('Cultivate', 'cultivate', true) + button('Break through', 'breakthrough') + button('Rest', 'lobby') + '</div>') +
        block('<p class="kicker">Sword mastery</p><h3 id="mastery-title"></h3>' + bar('Next level', 'mastery-progress') + '<p class="minor" id="mastery-summary"></p>');
    } else if (tab === 'hunt' && !running) {
      page.innerHTML = block('<p class="kicker">Hunting ground</p><h3>Clouded Pass</h3><label class="select-label" for="quarry">Enemy</label><select id="quarry"></select><div class="actions">' +
        button('Begin hunt', 'fight', true) + '</div><p class="minor" id="hunt-hint"></p>') +
        block('<p class="kicker">Your condition</p>' + bar('Your HP', 'hunter-hp', 'hp-meter') + '<p class="minor" id="combat-stats"></p>');
    } else if (tab === 'hunt') {
      page.innerHTML = block('<p class="kicker" id="hunt-phase">Auto-combat</p><h3 id="quarry-name"></h3><div class="battle-card">' +
        bar('Your HP', 'hunter-hp', 'hp-meter') + bar('Enemy HP', 'enemy-hp', 'enemy-meter') + '</div><p class="minor" id="combat-stats"></p>') +
        block('<div class="battle-heading"><strong>Uncollected loot</strong><span class="count" id="hunt-kills"></span></div>' +
          '<p class="minor" id="loot-preview"></p><div class="actions">' + button('Withdraw & collect', 'leave', true) + '</div><p class="minor">Lost on defeat. Your satchel stays safe.</p>');
    } else if (tab === 'workshop') {
      page.innerHTML = block('<p class="kicker">Gathering</p><h3>Herb garden</h3><p class="minor" id="workshop-stock"></p><div class="actions">' +
        button('Gather herbs', 'gather', true) + button('Stop', 'lobby') + '</div>') +
        block('<p class="kicker">Alchemy & forging</p><h3>Recipes</h3><div id="recipe-list"></div>');
    } else {
      page.innerHTML = block('<p class="kicker">Banked inventory</p><h3>Provisions & materials</h3>' +
        bar('Your HP', 'bag-hp', 'hp-meter') + '<p class="minor" id="bag-hint"></p><div id="bag-list"></div>');
    }
    byId('command-scroll').scrollTop = 0;
  }
  function render(v = engine.getView()) {
    const c = v.combat, r = v.realm, m = v.mastery, stats = v.stats, inv = v.inventory;
    const running = !!c.active, act = v.activity;
    if ((previouslyHunting || first) && !running && v.hp <= 0) {
      tab = 'retreat'; setCompact(false); t('action-note', 'Defeated. Uncollected loot lost. Use food or medicine in your satchel to recover.');
    } else if (first && running) { tab = 'hunt'; setCompact(false); }
    previouslyHunting = running; first = false;
    makePanel(running);
    root.dataset.activity = act;
    t('location', LOCATION[act] ?? LOCATION.lobby);
    const sceneStatus = act === 'combat' ? (c.phase === 'searching' ? 'Searching for ' : 'Facing ') + (c.enemyName || 'an enemy') :
      act === 'gather' ? 'Gathering Dewleaf' : act === 'cultivate' ? 'Meditating · +' + n(r.qiPerSecond) + ' Qi/s' : 'At the retreat';
    t('scene-caption', sceneStatus);
    t('record-realm', r.name); t('record-hp', n(v.hp) + ' / ' + n(v.maxHp)); t('record-mastery', m.title);
    t('hud-qi', n(v.qi)); t('hud-gear', '+' + n(v.gearBonus)); t('activity-chip', ACTIVITY[act] ?? words(act));
    const warning = byId('save-warning'); if (warning) { text(warning, v.warning || ''); warning.hidden = !v.warning; }
    const away = byId('offline-note'); if (away) { away.hidden = v.offlineSeconds < 2; if (!away.hidden) text(away, 'Away time settled: ' + duration(v.offlineSeconds)); }
    if (tab === 'retreat') {
      t('realm-name', r.name); t('mastery-title', m.title);
      meter('qi-progress', r.isFinal ? 1 : v.qi, r.isFinal ? 1 : r.requiredQi, r.isFinal ? n(v.qi) : n(v.qi) + ' / ' + n(r.requiredQi));
      const mastered = m.level >= 100, earned = m.xp - m.levelStartXp, step = m.nextXp - m.levelStartXp;
      meter('mastery-progress', mastered ? 1 : earned, mastered ? 1 : step, mastered ? 'Mastered' : n(earned) + ' / ' + n(step) + ' XP');
      t('qi-rate', r.isFinal ? 'Highest realm attained.' : running ? 'Withdraw from the hunt to cultivate.' :
        v.qi >= r.requiredQi ? 'A breakthrough is ready.' : act === 'cultivate' ?
          '+' + n(r.qiPerSecond) + ' Qi/s · Breakthrough in ' + duration((r.requiredQi - v.qi) / r.qiPerSecond) :
          'Cultivate to gain ' + n(r.qiPerSecond) + ' Qi/s.');
      t('mastery-summary', 'Lv. ' + n(m.level) + ' / 100 · Sword bonus +' + Number((m.bonus * 100).toFixed(1)) + '%');
      enable('cultivate', !running && act !== 'cultivate'); enable('breakthrough', !running && !r.isFinal && v.qi >= r.requiredQi);
      enable('lobby', !running && act !== 'lobby');
    }
    if (tab === 'hunt') {
      if (!running) {
        const key = JSON.stringify(v.enemies);
        if (key !== enemyKey) {
          enemyKey = key; const select = byId('quarry'); select.replaceChildren(...v.enemies.map(e => new Option(e.name, e.id)));
          if (v.enemies.some(e => e.id === selectedEnemy)) select.value = selectedEnemy;
          selectedEnemy = select.value;
        }
        enable('fight', v.hp > 0 && !!selectedEnemy);
        t('hunt-hint', v.hp <= 0 ? 'Recover HP in your satchel before hunting.' :
          'Hunt the same enemy repeatedly, even while away. Withdraw to collect drops. Defeat forfeits them.');
      } else {
        const searching = c.phase === 'searching';
        t('hunt-phase', searching ? 'Tracking the next enemy' : 'Auto-combat');
        t('quarry-name', (searching ? 'Searching: ' : 'You vs. ') + c.enemyName);
        meter('enemy-hp', c.enemyHP, c.enemyMaxHP, searching ? 'Searching…' : n(c.enemyHP) + ' / ' + n(c.enemyMaxHP));
        t('hunt-kills', n(c.kills) + ' defeated');
        const found = Object.entries(c.pendingLoot).filter(([,q]) => q > 0).map(([id,q]) => nameFor(v,id) + ' × ' + n(q));
        t('loot-preview', found.join(' · ') || 'None yet');
      }
      meter('hunter-hp', v.hp, v.maxHp, n(v.hp) + ' / ' + n(v.maxHp));
      t('combat-stats', 'Attack ' + n(stats.attack) + ' · Defense ' + n(stats.defense));
    }
    if (tab === 'workshop') {
      t('workshop-stock', nameFor(v,'herb') + ' × ' + n(inv.herb) + ' · ' + nameFor(v,'ore') + ' × ' + n(inv.ore) +
        (running ? ' · Withdraw to gather or craft.' : ''));
      enable('gather', !running && act !== 'gather'); enable('lobby', act === 'gather');
      const key = JSON.stringify(v.recipes.map(({id,name,description}) => [id,name,description]));
      if (key !== recipeKey) {
        recipeKey = key; byId('recipe-list').replaceChildren(...v.recipes.map(recipe =>
          itemRow(recipe.name, recipe.description, {id:recipe.id,action:'craft',verb:'Craft'})));
      }
      for (const b of page.querySelectorAll('[data-action="craft"]')) b.disabled = running || !v.recipes.find(rec => rec.id === b.dataset.arg)?.available;
    }
    if (tab === 'satchel') {
      meter('bag-hp', v.hp, v.maxHp, n(v.hp) + ' / ' + n(v.maxHp));
      t('bag-hint', running ? 'Withdraw from the hunt before using provisions.' : v.hp === v.maxHp ? 'At full health.' : 'Use a provision to restore HP.');
      const owned = Object.entries(inv).filter(([,q]) => q > 0).sort(([a],[b]) => a.localeCompare(b));
      const key = JSON.stringify([owned,v.consumables,v.itemNames]);
      if (key !== itemKey) {
        itemKey = key; const list=byId('bag-list');
        if (!owned.length) list.textContent = 'Your satchel is empty.';
        else list.replaceChildren(...owned.map(([id,q]) => {
          const c = v.consumables.find(x => x.id === id);
          return itemRow(nameFor(v,id) + ' × ' + n(q), c ? 'Restores ' + n(c.heal) + ' HP' : 'Crafting material',
            c ? {id,action:'consume',verb:'Use'} : null);
        }));
      }
      for (const b of page.querySelectorAll('[data-action="consume"]')) b.disabled = running || v.hp >= v.maxHp;
    }
  }
  function click(event) {
    const b = event.target.closest?.('button'); if (!b || !root.contains(b) || b.disabled) return;
    if (b.id === 'panel-toggle') { setCompact(root.dataset.compact !== 'true'); return; }
    if (Object.hasOwn(TAB,b.dataset.tab)) {
      tab = b.dataset.tab; setCompact(false); t('action-note',''); render(); return;
    }
    const act = b.dataset.action; if (!act) return;
    const before = engine.getView(), arg = act === 'fight' ? byId('quarry')?.value : b.dataset.arg;
    const ok = engine.action(act,arg);
    if (!ok) { t('action-note', 'Action unavailable. Check your resources and activity.'); return; }
    const after = engine.getView();
    const message = {
      cultivate: 'Entered meditation.', lobby: 'At rest.', fight: 'Hunting ' + (after.combat.enemyName || 'monsters') + '.',
      gather: 'Gathering Dewleaf.', breakthrough: 'Breakthrough: ' + after.realm.name + '.',
      leave: 'Withdrew safely. ' + (Object.keys(before.combat.pendingLoot).length ? 'Loot moved to your satchel.' : 'No loot to collect.'),
      craft: 'Crafted ' + nameFor(after,arg) + '.', consume: 'Restored ' + n(after.hp - before.hp) + ' HP.'
    }[act];
    if (act === 'leave') { tab = 'retreat'; render(after); }
    t('action-note', message ?? '');
  }
  const select = event => { if (event.target.id === 'quarry') selectedEnemy = event.target.value; };
  const enterAbode = event => {
    tab = 'retreat'; setCompact(false); t('action-note',''); render();
    if (event.detail?.source === 'keyboard') byId('panel-toggle').focus({preventScroll:true});
  };
  const foldOnEscape = event => {
    if (event.key !== 'Escape' || root.dataset.compact === 'true') return;
    setCompact(true); root.querySelector('[data-tab="' + tab + '"]')?.focus({preventScroll:true});
  };
  root.addEventListener('abode:enter',enterAbode); root.addEventListener('keydown',foldOnEscape);
  root.addEventListener('click',click); root.addEventListener('change',select);
  const unsubscribe = engine.subscribe(render);
  return () => { root.removeEventListener('click',click); root.removeEventListener('change',select); root.removeEventListener('abode:enter',enterAbode); root.removeEventListener('keydown',foldOnEscape); unsubscribe?.(); scene?.(); };
}
