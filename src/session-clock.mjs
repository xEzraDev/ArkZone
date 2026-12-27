// Schedule only real whole-second cultivation receipts. Before Cultivate,
// behind a hidden document, or when the balance is saturated, there is no
// timer. The model owns exact absolute time and promotion carry; the timer
// is just a wake-up, never a source of income.
export function mountSessionClock(engine,{
  document:doc=globalThis.document,window:win=globalThis.window,
  setTimer=(f,ms)=>setTimeout(f,ms),clearTimer=id=>clearTimeout(id)
}={}){
  let timer=null,disposed=false,ticking=false;
  function cancel(){if(timer!==null)clearTimer(timer);timer=null;}
  function arm(){
    cancel();if(disposed||doc.hidden)return;
    const delay=engine.nextReceiptDelay();
    if(delay===null)return;
    // Round upward to avoid a tight early-wake loop from sub-millisecond
    // timer precision; the next deadline is always recomputed by the model.
    timer=setTimer(wake,Math.max(1,Math.ceil(delay)));
  }
  function wake(){
    cancel();if(disposed||doc.hidden)return;
    ticking=true;try{engine.tick()}finally{ticking=false;arm()}
  }
  const unsubscribe=engine.subscribe(()=>{if(!ticking)arm()});
  const visibility=()=>{if(doc.hidden)cancel();else wake()};
  doc.addEventListener('visibilitychange',visibility);win.addEventListener('pageshow',wake);
  return ()=>{disposed=true;cancel();unsubscribe();doc.removeEventListener('visibilitychange',visibility);win.removeEventListener('pageshow',wake)};
}
