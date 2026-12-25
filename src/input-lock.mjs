// Capture only browser gestures that compete with play. Never manufacture clicks or
// history entries: single taps, keyboard controls and the actual Back button stay native.
const nativeControl='button, a[href], input, textarea, select, summary, [role="button"], [contenteditable="true"]';
const prevent=e=>{if(e.cancelable)e.preventDefault()};

export function installInputLock(root) {
  if(!root)return ()=>{};
  const doc=root.ownerDocument, win=doc.defaultView, remove=[];
  const on=(target,type,listener,options)=>{
    target.addEventListener(type,listener,options);
    remove.push(()=>target.removeEventListener(type,listener,options));
  };
  const capture={capture:true,passive:false};
  on(root,'touchstart',e=>{
    const touches=e.touches;
    if(touches.length>1){prevent(e);return;}
    // WebKit may only give content a chance to claim an edge swipe at touchstart.
    // Don't cancel the synthetic click that follows a single tap on a real button.
    if(touches.length===1&&!e.target?.closest?.(nativeControl)){
      const x=touches[0].clientX,w=win.innerWidth;
      if(x<20||x>w-20)prevent(e);
    }
  },capture);
  on(root,'touchmove',e=>{if(e.touches.length>1)prevent(e)},capture);
  on(root,'wheel',e=>{if(e.ctrlKey)prevent(e)},capture); // trackpad pinch / Ctrl-wheel
  on(root,'dblclick',prevent,capture);
  on(root,'selectstart',prevent,true);
  on(root,'dragstart',prevent,true);
  on(root,'contextmenu',e=>{
    // Long-press callouts only. Leave physical right-click and keyboard menus alone.
    if(e.pointerType==='touch'||(!e.pointerType&&(e.clientX>0||e.clientY>0)&&e.button!==2))prevent(e);
  },true);
  // Safari may send these nonstandard gesture events to the document itself.
  // Leave unrelated UI alone if this surface is ever embedded in another page.
  for(const name of ['gesturestart','gesturechange','gestureend'])on(doc,name,e=>{
    if(e.target===doc||e.target===doc.documentElement||e.target===doc.body||root.contains(e.target))prevent(e);
  },capture);
  return ()=>remove.splice(0).forEach(off=>off());
}
