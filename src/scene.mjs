// An original paper diorama. It never owns the game clock or any player state.
// If WebGL is unavailable (or the module cannot load), the CSS landscape remains.
export function mountLandscape(host) {
  if (!host) return () => {};
  let closed = false, dispose = () => {};
  import('three').then(THREE => {
    if (closed) return;
    let renderer;
    try { renderer = new THREE.WebGLRenderer({alpha:true, antialias:true, powerPreference:'low-power'}); } catch { return; }
    const scene = new THREE.Scene(), camera = new THREE.OrthographicCamera(-100,100,50,-50,.1,200);
    camera.position.z=60; renderer.setPixelRatio(Math.min(1.5,globalThis.devicePixelRatio||1));
    renderer.setClearColor(0,0); host.appendChild(renderer.domElement);
    renderer.domElement.setAttribute('aria-hidden','true');
    const meshes=[], layers=[];
    function shape(pts,tint,z,group=scene,transparent=1) {
      const s=new THREE.Shape();
      pts.forEach(([x,y],i)=>i?s.lineTo(x,y):s.moveTo(x,y));s.closePath();
      const m=new THREE.Mesh(new THREE.ShapeGeometry(s),new THREE.MeshBasicMaterial({color:tint,depthWrite:transparent===1,transparent:transparent<1,opacity:transparent,side:THREE.DoubleSide}));
      m.position.z=z;meshes.push(m);group.add(m);return m;
    }
    function disc(x,y,r,color,z,opacity=1) {
      const m=new THREE.Mesh(new THREE.CircleGeometry(r,64),new THREE.MeshBasicMaterial({color,transparent:opacity<1,opacity,depthWrite:opacity===1}));m.position.set(x,y,z);scene.add(m);meshes.push(m);return m;
    }
    const halo=disc(24,20,13,'#f7dda0',-8,.24),sun=disc(24,20,9.5,'#f5dfb0',-7);
    const ridge=(x,j)=>[12,3,-7,-17][j]+Math.sin(x*[.051,.06,.04,.069][j]+j)*[6,7,7,5][j]+Math.sin(x*.107+j*.75)*[3,4,3,2][j]+(Math.sin(x*.3+j*1.5)*.5+Math.sin(x*.91)*.22);
    ['#9eafa0','#7f998c','#5e8075','#355e53'].forEach((col,j)=>{
      const g=new THREE.Group();scene.add(g);layers.push(g);
      const top=[];for(let x=-240;x<=240;x+=.8)top.push([x,ridge(x,j)]);
      const z=-4+j*2;shape([[-240,-65],...top,[240,-65]],col,z,g);
      // Faces break the silhouette into overlapping planes, as if cut from paper.
      for(let origin=-190;origin<200;origin+=18+j*3){
        const y=ridge(origin,j), shade=['#bac3af','#a4b2a2','#829e8a','#577d67'][j];
        shape([[origin,y-.2],[origin+2,ridge(origin+2,j)-.45],[origin+5,y-3.5],[origin+4.5,y-6],[origin+9,y-10],[origin+3,y-8]],shade,z+.12,g,.45);
      }
    });
    const ledge=new THREE.Group();scene.add(ledge);layers.push(ledge);
    const bluff=[[13,-26],[24,-14],[34,-10],[47,-6],[51,-6],[54,-3],[60,-3],[63,-5],[72,-6],[85,-1],[112,-4],[240,-6],[240,-60],[11,-60]];
    shape(bluff,'#254b40',6,ledge);
    const pavilion=new THREE.Group();ledge.add(pavilion);pavilion.position.set(56,-2.8,0);
    const dark='#203e35',shade='#4a6250',tile='#304a40';
    shape([[-5.7,-1.1],[5.5,-1.1],[5,.1],[-5,.1]],dark,7,pavilion);
    for(const x of [-3.7,-1.8,1.8,3.7])shape([[x,0],[x+.45,0],[x+.45,3.8],[x,3.8]],dark,7,pavilion);
    shape([[-5.6,4.6],[-5.1,3.9],[-2.7,3.55],[0,3.5],[2.7,3.55],[5.1,3.9],[5.6,4.6],[3.7,4.35],[.4,6.0],[-.4,6.0],[-3.7,4.35]],tile,7.2,pavilion);
    shape([[-1.15,5.8],[-.18,7.0],[0,7.7],[.2,7.0],[1.15,5.8]],shade,7.3,pavilion);
    function pine(x,y,sz){
      const g=new THREE.Group();g.position.set(x,y,0);g.scale.setScalar(sz);ledge.add(g);
      shape([[-.32,0],[-.12,5.5],[.2,5.4],[.35,0]],dark,7.9,g);
      for(let i=0;i<3;i++){const r=2.35-i*.48,o=i*1.08;shape([[-r,o+1],[-r*.55,o+1.55],[-r*.3,o+1.51],[0,o+3.25],[r*.36,o+1.73],[r,o+.92],[r*.46,o+1.03],[0,o+1.2]],dark,8+i*.02,g);}
    }
    pine(46,-6,1.4);pine(49,-6,.74);pine(64,-5,1.1);pine(66,-5,.8);pine(70,-6,.9);
    const pts=[];for(let i=0;i<18;i++){const x=-90+i*11.3,y=3+Math.sin(i*19.3)*18;pts.push(x,y,4);}
    const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(pts,3));
    const motes=new THREE.Points(geo,new THREE.PointsMaterial({color:'#ffe6a4',size:.26,transparent:true,opacity:.56,depthWrite:false}));scene.add(motes);meshes.push(motes);
    let frame=0,visible=true,last=0;const mq=matchMedia('(prefers-reduced-motion: reduce)');
    function draw(t=0){
      frame=0;if(closed||!visible||document.hidden)return;
      const swing=mq.matches?0:Math.sin(t/17000);
      layers.forEach((l,i)=>l.position.x=swing*i*.2);
      motes.position.y=mq.matches?0:Math.sin(t/4800)*.6;
      renderer.render(scene,camera);
    }
    function schedule(t){if(closed||!visible||document.hidden||mq.matches){frame=0;return;}if(t-last>=65){draw(t);last=t;}frame=requestAnimationFrame(schedule);}
    function start(){cancelAnimationFrame(frame);draw(performance.now());if(!closed&&!document.hidden&&visible&&!mq.matches)frame=requestAnimationFrame(schedule);}
    function resize(){const w=Math.round(host.clientWidth),h=Math.round(host.clientHeight);if(!w||!h)return;const span=100*w/h;camera.left=-span/2;camera.right=span/2;camera.updateProjectionMatrix();renderer.setSize(w,h,false);sun.position.x=halo.position.x=span*.215;ledge.position.x=span*.245-56;start();}
    const ro=new ResizeObserver(resize);ro.observe(host);
    const io=typeof IntersectionObserver==='function'?new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;start();}):null;io?.observe(host);
    document.addEventListener('visibilitychange',start);mq.addEventListener?.('change',start);
    function lost(e){e.preventDefault(); cancelAnimationFrame(frame); renderer.domElement.hidden=true;delete host.dataset.renderer;visible=false;}
    renderer.domElement.addEventListener('webglcontextlost',lost);
    host.dataset.renderer='three';resize();
    dispose=()=>{cancelAnimationFrame(frame);ro.disconnect();io?.disconnect();document.removeEventListener('visibilitychange',start);mq.removeEventListener?.('change',start);renderer.domElement.removeEventListener('webglcontextlost',lost);meshes.forEach(o=>{o.geometry.dispose();o.material.dispose()});renderer.dispose();renderer.domElement.remove();delete host.dataset.renderer;};
  }).catch(()=>{ /* Static landscape preserves the same composition. */ });
  return ()=>{closed=true;dispose();};
}
