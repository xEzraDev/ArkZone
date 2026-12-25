import {createSessionEngine} from './engine.mjs';
import './input-lock.css';
import {installInputLock} from './input-lock.mjs';
import {mountUI} from './ui.mjs';

// Each document starts in the city. Scene changes share this engine; a reload does not.
const engine=createSessionEngine({now:()=>performance.now()});
installInputLock(document.getElementById('ark-app'));
mountUI(engine);
setInterval(()=>engine.tick(),250);
document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState==='visible')engine.tick();
});
window.addEventListener('pageshow',()=>engine.tick());
