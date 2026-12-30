// Exact optional Retina cels share the base pose/phase/root and do not
// participate in simulation. Only complete, currently resident clips may be
// selected. A missing/cold/rejected high page always falls back to the same
// original paper pose instead of stalling or blanking a character.
export const PAPER_BODY_CAP_BYTES=80*1024**2;
export const PAPER_BASE_TARGET_BYTES=44*1024**2;
export const PAPER_HIGH_TARGET_BYTES=PAPER_BODY_CAP_BYTES-PAPER_BASE_TARGET_BYTES;
const sizeOf=(m)=>m.w*m.h*4;
const dim=(im)=>[im.naturalWidth??im.width,im.naturalHeight??im.height];

// Separate compressed source working set. Never pre-download every distant
// arena, and never keep more retained/reserved bytes than the active cap.
// A Blob being decoded remains leased/accounted until decode settles.
export function createPaperEncodedBaseCache(pages,fetch,{budget=20*1024**2}={}){
  const catalog=new Map(Object.entries(pages??{})),entries=new Map();
  let used=0,reserved=0,downloaded=0,clock=0,preferred=new Set(),peak=0;
  const account=()=>{peak=Math.max(peak,used+reserved);};
  function free(bytes){
    while(used+reserved+bytes>budget){
      const victims=[...entries].filter(([,e])=>e.status==='ready'&&!e.leases)
        .sort((a,b)=>Number(preferred.has(a[0]))-Number(preferred.has(b[0]))||a[1].seen-b[1].seen||a[0].localeCompare(b[0]));
      if(!victims.length)return false;
      const [k,e]=victims[0];entries.delete(k);used-=e.bytes;
    }
    return true;
  }
  async function use(k,consume){
    const meta=catalog.get(k);if(!meta||!Number.isSafeInteger(meta.encoded)||meta.encoded<=0)throw Error('Unknown encoded base page '+k);
    let e=entries.get(k);
    if(!e){
      const bytes=meta.encoded;
      if(bytes>budget||!free(bytes))throw Error('Paper encoded page exceeds available bounded source cache');
      e={status:'loading',bytes,leases:0,seen:++clock};entries.set(k,e);reserved+=bytes;account();
      e.promise=Promise.resolve().then(()=>fetch(k,meta)).then(blob=>{
        if(!blob||blob.size!==bytes)throw Error('Paper encoded page byte mismatch '+k);
        reserved-=bytes;used+=bytes;downloaded+=bytes;e.status='ready';e.blob=blob;account();return blob;
      }).catch(err=>{reserved-=bytes;entries.delete(k);throw err;});
    }
    e.leases++;e.seen=++clock;
    try{const blob=e.status==='ready'?e.blob:await e.promise;return await consume(blob);}
    finally{e.leases--;e.seen=++clock;}
  }
  return {use,prefetch:k=>use(k,()=>undefined),prefer:keys=>{preferred=new Set(keys);},stats:()=>({budget,retainedEncodedBytes:used,reservedEncodedBytes:reserved,totalFetchedEncodedBytes:downloaded,peakEncodedBytes:peak,readyEncodedPages:[...entries].filter(([,e])=>e.status==='ready').map(([k])=>k)})};
}

export function createPaperTierCache(pages,load,{budget=PAPER_HIGH_TARGET_BYTES,maxConcurrent=2,critical=null,evict=()=>{},retryMs=5000,now=()=>performance.now()}={}){
  const catalog=new Map(Object.entries(pages??{}));
  const entries=new Map();let active=0,activeOptional=0,used=0,reserved=0,clock=0,disposed=false;
  // A slow optional high-resolution network request must not occupy both
  // decode lanes when an exact already-retained base Blob is newly required
  // near the edge of the next arena. Keep one lane reserved for base work.
  const protectBase=typeof critical==='function',optionalLimit=protectBase?Math.max(1,maxConcurrent-1):maxConcurrent;
  const isCritical=k=>protectBase&&critical(k);
  let pins=new Set(),previousPins=new Set(),wanted=[];
  const valid=(k)=>catalog.has(k);
  const hold=(k)=>pins.has(k)||previousPins.has(k);
  function remove(k,item){
    if(item.status!=='ready'||hold(k))return false;
    entries.delete(k);used-=item.bytes;
    try{evict(item.image,k);}finally{item.image?.close?.();}
    return true;
  }
  function capacity(bytes,target){
    while(used+reserved+bytes>budget){
      const rank=wanted.indexOf(target);
      const candidates=[...entries.entries()].filter(([k,v])=>v.status==='ready'&&!hold(k)&&(wanted.indexOf(k)<0||wanted.indexOf(k)>rank))
        .sort((a,b)=>a[1].seen-b[1].seen||a[0].localeCompare(b[0]));
      if(!candidates.length)return false;
      if(!remove(...candidates[0]))return false;
    }
    return true;
  }
  function pump(){
    if(disposed)return;
    for(const k of wanted){
      if(active>=maxConcurrent)break;
      const e=entries.get(k),meta=catalog.get(k),base=isCritical(k);
      if(!meta||e?.status==='ready'||e?.status==='loading'||(e?.status==='failed'&&now()<e.retryAt))continue;
      if(!base&&activeOptional>=optionalLimit)continue;
      const bytes=sizeOf(meta);
      if(!Number.isSafeInteger(bytes)||bytes<=0||bytes>budget||!capacity(bytes,k))continue;
      const request={status:'loading',bytes,seen:++clock};
      entries.set(k,request);reserved+=bytes;active++;if(!base)activeOptional++;
      let accounted=false;const releaseReservation=()=>{if(!accounted){accounted=true;reserved-=bytes;active--;if(!base)activeOptional--;}};
      Promise.resolve().then(()=>load(k,meta)).then(image=>{
        const [w,h]=dim(image);
        if(w!==meta.w||h!==meta.h){image?.close?.();throw Error('Retina page dimensions differ: '+k);}
        if(disposed){image?.close?.();return;}
        // Reserved exact bytes become the decoded page; no unbudgeted
        // retained texture is attached to the cache.
        releaseReservation();request.status='ready';request.image=image;request.seen=++clock;used+=bytes;
      }).catch(()=>{
        if(!disposed){request.status='failed';request.retryAt=now()+retryMs;}
      }).finally(()=>{
        releaseReservation();
        if(disposed)return;
        // A turn can finish before its exact high page arrives. Keep that
        // completed original under the same strict budget until a genuine
        // higher-priority need evicts it; otherwise rapid direction changes
        // discard and decode the same costly paper page repeatedly.
        pump();
      });
    }
  }
  function request(required=[],prefetch=[]){
    if(disposed)return;
    previousPins=pins;pins=new Set(required.filter(valid));
    // Pin the preceding presentation until the current frame has completed,
    // so WebGL loss can replay its actual texture without a blank image.
    wanted=[...new Set([...required,...prefetch])].filter(valid);
    for(const k of pins){const e=entries.get(k);if(e?.status==='ready')e.seen=++clock;}
    pump();
  }
  function completePresentation(){previousPins=new Set();pump();}
  function get(k){const e=entries.get(k);if(e?.status!=='ready')return null;e.seen=++clock;return e.image;}
  function complete(keys){return keys.length>0&&keys.every(k=>entries.get(k)?.status==='ready');}
  // Bounded initial warm-up: the first visible idle state should already
  // have its native Retina image when feasible. A slow/failed network does
  // not make the base game inaccessible.
  async function warm(keys,{timeout=4500,pollMs=25}={}){
    if(disposed)return false;
    request(keys,[]);
    const start=now();
    while(!complete(keys)&&now()-start<timeout){
      if(keys.some(k=>entries.get(k)?.status==='failed'))break;
      await new Promise(resolve=>setTimeout(resolve,pollMs));
    }
    return complete(keys);
  }
  function dispose(){
    if(disposed)return;disposed=true;wanted=[];pins.clear();previousPins.clear();
    for(const [k,e] of entries){if(e.status==='ready')remove(k,e);}
    entries.clear();
  }
  return {request,completePresentation,get,complete,warm,dispose,stats:()=>({budget,decodedBytes:used,reservedBytes:reserved,activeRequests:active,readyPages:[...entries.entries()].filter(([,e])=>e.status==='ready').map(([k])=>k),pinnedPages:[...pins],pendingPages:wanted.filter(k=>entries.get(k)?.status!=='ready')})};
}

// Resolve a draw-only tier. The base cel remains authoritative for weapon,
// phase and contact diagnostics; this changes only visual source rect/
// texels per world unit. Whole clip readiness prevents per-frame sharp/
// soft oscillations across multiple pages of the same clip.
export function paperBodyVariant(frame,clip,baseImage,baseScale,cache){
  if(!cache||!frame.retina||!clip.retinaPages?.length||!cache.complete(clip.retinaPages))return {frame,image:baseImage,scale:baseScale,tier:'base'};
  const hi=frame.retina,im=cache.get(hi.image);
  if(!im)return {frame,image:baseImage,scale:baseScale,tier:'base'};
  return {frame:hi,image:im,scale:hi.scale,tier:'retina'};
}
