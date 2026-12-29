#!/usr/bin/env python3
from playwright.sync_api import sync_playwright
import argparse,json,os
from pathlib import Path
parser=argparse.ArgumentParser(description='Read real production GL sprites on an isolated neutral field and compare to exact source-pixel area integrals. Requires a Vite dev server. A browser-emulated measurement, not physical-device FPS.')
parser.add_argument('--url',default='http://127.0.0.1:5173/')
parser.add_argument('--chromium',default=os.environ.get('CHROMIUM_EXECUTABLE'))
parser.add_argument('--compare-render',type=Path,help='Optional standalone previous render.mjs for a controlled before/after; source imports must be compatible')
args=parser.parse_args()
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=args.chromium,args=['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
 pg=b.new_page();pg.add_init_script("""Object.defineProperty(navigator,'hardwareConcurrency',{get:()=>6}); Object.defineProperty(navigator,'deviceMemory',{get:()=>8})""")
 if args.compare_render:
  old=args.compare_render.read_bytes()
  pg.route('**/src/explore/render-fixture.mjs',lambda r:r.fulfill(status=200,content_type='text/javascript',body=old))
 pg.goto(args.url.rstrip('/')+'/?gpuQA=1')
 data=pg.evaluate("""async mode=>{
 const {MAP_1:map}=await import('/src/explore/map.mjs');const {EXPLORE_SPRITES:m}=await import('/src/explore/sprites.mjs');
 const {prepareExploreAssets,createExploreRenderer}=await import(mode==='baseline'?'/src/explore/render-fixture.mjs':'/src/explore/render.mjs');
 const a=await prepareExploreAssets(map,m,location.origin+'/');let result={};for(const species of ['cultivator','boar','wolf','tiger']){const actor=structuredClone(a.actors[species]);
 for(const action of ['idle','attack'])for(const clip of Object.values(actor.animations[action].directions))for(const f of clip.frames)delete f.shadow;
 const cc=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c;};
 const bg=cc(1,1);bg.getContext('2d').fillStyle='#111111';bg.getContext('2d').fillRect(0,0,1,1);
 const canvas=cc(320,260),o=cc(320,260);const r=createExploreRenderer(canvas,o,map,{...a,background:bg,occluders:[],actors:{...a.actors,cultivator:actor}});
 r.resize(320,260);const gl=canvas.getContext('webgl');if(r.kind!=='webgl')throw Error('GPU not active');
 const player={generation:1,x:10,y:0,hp:100,maxHp:100,moving:false,dead:false,moveX:0,moveY:1,facingX:0,facingY:1,x:104,y:170,distanceTravelled:0,lastAttackAtMs:null,attackUntilMs:0};
 const state={elapsedMs:0,player,enemies:[]};
 let t=0;
 for(const touch of [false,true]){
 r.setCameraInsets({touch,top:0,bottom:0});
 for(const [fx,fy] of [[1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,-1]])for(const attack of [0,1])for(const [dx,dy] of [[0,0],[.333,.17],[.9,.6]]){
 player.facingX=fx;player.facingY=fy;player.lastAttackAtMs=attack?t+300:null;player.attackUntilMs=attack?t+300+250:0;
  t+=300;state.elapsedMs=t;player.x=104+dx;player.y=105+dy;
  r.render(state,[],t); t+=140;state.elapsedMs=t;const camera=r.render(state,[],t),g=r.gait,clip=actor.animations[g.action].directions[g.direction],f=clip.frames[g.frameIndex],im=a.images.get(f.image??clip.image),c=cc(f.w,f.h).getContext('2d');
  c.drawImage(im,f.x,f.y,f.w,f.h,0,0,f.w,f.h);const src=c.getImageData(0,0,f.w,f.h).data;
  const scale=actor.scale*camera.scale,px=(g.visualX-(g.flipX?f.w-f.pivotX:f.pivotX)*actor.scale-camera.x)*camera.scale,py=(g.visualY-f.pivotY*actor.scale-camera.y)*camera.scale;
  if(r.kind!=='webgl')throw Error('lost actual GPU while sampling');const dst=new Uint8Array(320*260*4);gl.readPixels(0,0,320,260,gl.RGBA,gl.UNSIGNED_BYTE,dst);
  const bin=result[species+'-'+(touch?'compact':'desktop')]??={channels:0,abs:0,large:0,max:0,empty:0,draws:0};bin.draws++;
  for(let y=Math.max(0,Math.ceil(py));y<Math.min(260,Math.floor(py+scale*f.h));y++)for(let x=Math.max(0,Math.ceil(px));x<Math.min(320,Math.floor(px+scale*f.w));x++){
   const rgb=[17,17,17],x0=(x-px)/scale,x1=(x+1-px)/scale,y0=(y-py)/scale,y1=(y+1-py)/scale;
   for(let yy=Math.max(0,Math.floor(y0));yy<Math.min(f.h,y1);yy++)for(let xx=Math.max(0,Math.floor(x0));xx<Math.min(f.w,x1);xx++){
    const w=(Math.min(x1,xx+1)-Math.max(x0,xx))*(Math.min(y1,yy+1)-Math.max(y0,yy))*scale*scale,idx=4*(yy*f.w+(g.flipX?f.w-1-xx:xx)),alpha=src[idx+3]/255;for(let k=0;k<3;k++)rgb[k]+=w*(src[idx+k]-17)*alpha;
   }
   const p=4*((259-y)*320+x);if(rgb.every(q=>Math.abs(q-17)<1)&&dst.slice(p,p+3).every(q=>Math.abs(q-17)<1))continue;
   for(let k=0;k<3;k++){
    const err=Math.abs(dst[p+k]-rgb[k]);bin.channels++;bin.abs+=err;bin.max=Math.max(bin.max,err);bin.large+=err>12?1:0;bin.empty+=(Math.abs(rgb[k]-17)<1&&Math.abs(dst[p+k]-17)>=8)?1:0;
   }
  }
 }
 }
 r.dispose();}
 for(const a of Object.values(result)){a.mae=a.abs/a.channels;delete a.abs;}return result;
 }""","baseline" if args.compare_render else "candidate")
 print(json.dumps(data,indent=1));b.close()
