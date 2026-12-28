// Public source and Pages packaging share these paths. Nothing here touches the
// DOM until a load is requested, so the manifest can also be used at build time.
export const REQUIRED_ART = Object.freeze([
  // The exact original JPEG replaces the historical cutout/sky/foreground rig.
  'art/abode/city.jpg', 'art/abode/cave-match.webp', 'art/abode/plaque-jade.webp',
  'art/hud/bottom-rail.webp', 'art/hud/circle.webp', 'art/hud/circle-empty.webp', 'art/hud/spirit-stones.webp',
  'art/interior/cave-portrait.jpg', 'art/interior/cave.webp', 'art/interior/meditator.webp',
  'art/interior/back.webp', 'art/interior/qi-frame-thin.webp', 'art/interior/qi-cavity-thin.webp',
  'art/interior/cultivate-button-ink.webp', 'art/interior/breakthrough-button-ink.webp',
]);

// The standing portrait belongs to a separate optional page. It ships with
// the game but must never delay the city startup gate.
export const OPTIONAL_ART=Object.freeze(['art/character/standing.webp']);
// Authored effect assets load only when the Abode opens, never at city startup.
import {UNITY_VFX_ART} from './unity-vfx-registration.mjs';
import {EXPLORE_ART} from './explore/art.mjs';
export const RELEASE_ART=Object.freeze([...REQUIRED_ART,...OPTIONAL_ART,...UNITY_VFX_ART,...EXPLORE_ART]);

// Successful image objects remain available to both the paint and GPU paths.
// Failed requests are not cached here. A retry never restarts the simulation.
const images = new Map();
export const preparedArt = url => images.get(String(url));

export function decodeImage(url, { makeImage=()=>new Image(), timeout=30000 }={}) {
  return new Promise((resolve,reject)=>{
    const img=makeImage();
    img.decoding='async'; img.draggable=false; img.alt='';
    let settled=false;
    const end=(err)=>{
      if(settled)return;
      settled=true; clearTimeout(timer);
      img.onload=null; img.onerror=null;
      if(err)reject(err); else resolve(img);
    };
    const timer=setTimeout(()=>end(Error('Image timed out: '+url)),timeout);
    img.onerror=()=>end(Error('Image unavailable: '+url));
    img.onload=async ()=>{
      try {
        if(typeof img.decode==='function')await img.decode();
        if(!(img.naturalWidth>0 && img.naturalHeight>0))throw Error('Empty image');
        end();
      }catch{end(Error('Image could not be decoded: '+url))}
    };
    img.src=url;
  });
}

export async function preloadArt(baseURL, {
  paths=REQUIRED_ART, cache=images, load=decodeImage, limit=4, onProgress=()=>{}
}={}) {
  const unique=[...new Set(paths)];
  let done=0, cursor=0;
  const missing=[], pending=[];
  for(const path of unique){
    const url=new URL(path,baseURL).href;
    if(cache.has(url))done++;
    else pending.push({path,url});
  }
  const total=unique.length;
  onProgress({done,total});
  async function worker(){
    while(cursor<pending.length){
      const {path,url}=pending[cursor++];
      let img;
      try{img=await load(url)}
      catch{missing.push(path);continue}
      cache.set(url,img);
      onProgress({done:++done,total});
    }
  }
  await Promise.all(Array.from({length:Math.min(Math.max(1,limit|0),pending.length)}, worker));
  if(missing.length){
    const error=new Error('Required artwork unavailable: '+missing.join(', '));
    error.assets=missing;
    throw error;
  }
  return {done,total};
}
