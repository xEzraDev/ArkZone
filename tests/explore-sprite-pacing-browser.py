#!/usr/bin/env python3
from playwright.sync_api import sync_playwright
import argparse,json,os
parser=argparse.ArgumentParser(description='Run the live Explore entry and then compare production Canvas/GL behavior at deterministic cadences; requires a running Vite dev server')
parser.add_argument('--url',default='http://127.0.0.1:5173/')
parser.add_argument('--gpu',action='store_true')
parser.add_argument('--chromium',default=os.environ.get('CHROMIUM_EXECUTABLE'))
args=parser.parse_args()
BASE=args.url.rstrip('/')+'/'
gpu=args.gpu
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=args.chromium,args=['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
 page=b.new_page(viewport={'width':470,'height':420},device_scale_factor=1)
 page.add_init_script("""Object.defineProperty(navigator,'hardwareConcurrency',{get:()=>6});Object.defineProperty(navigator,'deviceMemory',{get:()=>8});""")
 if not gpu:
  page.add_init_script("const get=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(k,...args){if(k==='webgl'||k==='webgl2'||k==='experimental-webgl')return null;return get.call(this,k,...args)}")
 errors=[];page.on('pageerror',lambda x: errors.append(str(x)))
 page.goto(BASE+('?gpuQA=1' if gpu else ''))
 page.wait_for_function("()=>document.querySelector('#asset-loader')?.hidden",timeout=45000)
 page.locator('#explore-entry').click();page.locator('#explore-start').click();page.wait_for_function("()=>document.querySelector('#explore-scene')?.exploreSnapshot?.gait?.action==='idle'",timeout=45000)
 page.keyboard.down('d');page.wait_for_timeout(500);page.keyboard.up('d');page.wait_for_timeout(140);
 out=page.evaluate("""async gpu=>{
  const seen=[],errors=[];
  const active=document.getElementById('explore-scene').exploreSnapshot;
  const {createExploreRenderer,prepareExploreAssets}=await import('/src/explore/render.mjs');
  const {createExploreModel}=await import('/src/explore/model.mjs');
  const {MAP_1:map}=await import('/src/explore/map.mjs');
  const {EXPLORE_SPRITES:manifest}=await import('/src/explore/sprites.mjs');
  const assets=await prepareExploreAssets(map,manifest,location.origin+'/');
  const overlay=document.createElement('canvas'),canvas=document.createElement('canvas');
  canvas.id='audit-gpu'; overlay.id='audit-fallback';
  const ctx=overlay.getContext('2d'); const original=ctx.drawImage;
  let bodies=0,preat=0,draws=0,curr=0,initial=0,afterLoss=null;
  ctx.drawImage=function(...args){if(args[0].src?.includes('explore-cultivator')) bodies++;if(args[0]===assets.background){seen.push(curr);draws++;}return original.apply(this,args)};
  const r=createExploreRenderer(canvas,overlay,map,assets),m=createExploreModel({map,randomSeed:8});r.resize(320,260);
  const mode=r.kind;
  const stats={};let t=0;
  if(!gpu){
   for(const hz of [60,75,90,120,144]){
    const results=[];bodies=0;seen.length=0;
    for(let i=0;i<hz*2;i++){curr=t+i*1000/hz;m.advance(1/hz);r.render(m.state,[],curr);}
    let deltas=seen.slice(1).map((x,i)=>x-seen[i]).sort((a,b)=>a-b);
    stats[hz]={paints:seen.length,bodies,medianGap:deltas[Math.floor(deltas.length*.5)],maxGap:deltas.at(-1)};
    t+=3000;
   }
  }else{
   r.render(m.state,[],300);const gl=canvas.getContext('webgl'),ext=gl?.getExtension('WEBGL_lose_context'); if(!ext)throw Error('no context loss support');
   await new Promise(res=>{canvas.addEventListener('webglcontextlost',()=>{afterLoss={kind:r.kind,bodies,opacity:canvas.style.opacity};res();},{once:true});ext.loseContext();});
   r.render(m.state,[],320);stats.loss={event:afterLoss,afterNextDraw:bodies,final:r.kind};
  }
  r.dispose();m.dispose();return {live:active.renderer,quality:active.quality.tier,branch:mode,stats};
 }""",gpu)
 assert not errors, errors
 if gpu:
  assert out['live']==out['branch']=='webgl' and out['stats']['loss']['event']['bodies']==1
  assert out['stats']['loss']['event']['kind']=='canvas2d' and out['stats']['loss']['afterNextDraw']>=1
 else:
  assert out['live']==out['branch']=='canvas2d'
  for hz,v in out['stats'].items(): assert v['paints']==120 and v['bodies']==v['paints'],(hz,v)
 print(json.dumps({'probe':out,'errors':errors},indent=2))
 b.close()
