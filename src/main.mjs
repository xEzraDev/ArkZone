import {createEngine} from './engine.mjs';
import {mountUI} from './ui.mjs';
let storage;
try{storage=window.localStorage;}catch{}
const engine=createEngine({storage});
mountUI(engine);
const timer=setInterval(()=>engine.tick(),250);
document.addEventListener('visibilitychange',()=>engine.persist());
window.addEventListener('pagehide',()=>engine.persist());
window.addEventListener('pageshow',()=>engine.tick());
