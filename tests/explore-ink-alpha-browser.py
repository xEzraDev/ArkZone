#!/usr/bin/env python3
"""Actual browser source-alpha ink contour compositing gate (QA readback only)."""
from pathlib import Path
import argparse,importlib.util,json,base64
from playwright.sync_api import sync_playwright
HERE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('q',HERE/'explore-browser.py');q=importlib.util.module_from_spec(spec);spec.loader.exec_module(q)
JS='''async()=>{
 const {paintOccludedPlayerInk,screenBodyRect}=await import('/src/explore/readability.mjs');
 const {EXPLORE_SPRITES:m}=await import('/src/explore/sprites.mjs');
 const image=async(path)=>{const im=new Image();im.src='/'+path;await im.decode();return im};
 const make=(w,h)=>{let c=document.createElement('canvas');c.width=w;c.height=h;return c},paint=(c,item,dpr)=>{const ctx=c.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);const r=item.rect,f=item.variant.frame;if(item.flip){ctx.save();ctx.translate(r.x+r.w,r.y);ctx.scale(-1,1);ctx.drawImage(item.variant.image,f.x,f.y,f.w,f.h,0,0,r.w,r.h);ctx.restore();}else ctx.drawImage(item.variant.image,f.x,f.y,f.w,f.h,r.x,r.y,r.w,r.h);};
 const exact=(dpr,player,front,bounds)=>{
   const W=270,H=260,out=make(W*dpr,H*dpr),p=make(W*dpr,H*dpr),f=make(W*dpr,H*dpr),ctx=out.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);const scratch={};
   const candidates=paintOccludedPlayerInk(ctx,player,front,scratch,bounds,dpr);paint(p,player,dpr);for(const x of front){f.getContext('2d').globalCompositeOperation=x.scenery?'destination-out':'source-over';paint(f,x,dpr);}
   const A=p.getContext('2d').getImageData(0,0,p.width,p.height).data,B=f.getContext('2d').getImageData(0,0,f.width,f.height).data,C=ctx.getImageData(0,0,out.width,out.height).data;
   let actual=0,overlap=0,falseOutside=0,deepInside=0;const Wp=out.width;
   for(let i=3;i<C.length;i+=4){if(A[i]&&B[i])overlap++;if(C[i]){actual++;if(!A[i]||!B[i])falseOutside++;if(A[i]===255&&A[i-4]===255&&A[i+4]===255&&A[i-Wp*4]===255&&A[i+Wp*4]===255)deepInside++;}}
   if(falseOutside)throw Error('Contour outside true source+front alpha: '+falseOutside);
   const composite=make(W*dpr,H*dpr),c=composite.getContext('2d');c.fillStyle='#dfd7bd';c.fillRect(0,0,composite.width,composite.height);paint(composite,player,dpr);for(const x of front)paint(composite,x,dpr);c.setTransform(1,0,0,1,0,0);c.drawImage(out,0,0);
   return {candidates,overlap,actualContourPixels:actual,falseOutside,deepInside,scratchPixels:Object.values(scratch).reduce((n,v)=>n+v.canvas.width*v.canvas.height,0),proof:composite.toDataURL('image/png').split(',')[1]};
 };
 const synthetic=make(40,48),z=synthetic.getContext('2d');z.fillStyle='#624d3f';z.fillRect(5,4,30,40);z.clearRect(15,18,8,12);
 const opaque=make(40,48),o=opaque.getContext('2d');o.fillStyle='#92683c';o.fillRect(0,0,23,48);
 const clear=make(40,48),v=c=>({rect:{x:50,y:60,w:40,h:48},variant:{frame:{x:0,y:0,w:40,h:48},image:c},flip:false});
 const syn1=exact(1,v(synthetic),[v(clear)],{x:44,y:54,w:52,h:60});if(syn1.actualContourPixels!==0)throw Error('Transparent front crop produced false silhouette');
 const syn2=exact(1,v(synthetic),[v(opaque)],{x:44,y:54,w:52,h:60});if(syn2.actualContourPixels<=0||syn2.overlap<=0)throw Error('Actual solid overlap did not produce inner ink');
 const scenery={...v(opaque),scenery:true},syn3=exact(1,v(synthetic),[v(opaque),scenery],{x:44,y:54,w:52,h:60});if(syn3.actualContourPixels!==0)throw Error('Later solid scenery must remove the cue');
 const syn4=exact(1,v(synthetic),[scenery,v(opaque)],{x:44,y:54,w:52,h:60});if(syn4.actualContourPixels!==syn2.actualContourPixels)throw Error('Later real beast must retain original depth');
 const frame=(name,state,dir)=>m.actors[name].animations[state].directions[dir].frames[0];
 const hero=frame('cultivator','idle','SE'),tiger=frame('tiger','idle','E'),wolf=frame('wolf','idle','SW');
 const native=async(name,f,flip,dx,dy)=>{const F=f.retina??f,s=F.scale??m.actors[name].scale,variant={frame:F,scale:s,image:await image(F.image)},sprite={drawX:dx,drawY:dy};return {rect:screenBodyRect(sprite,variant,flip,{x:0,y:0,scale:1}),variant,flip};};
 const h=await native('cultivator',hero,false,135,190),t=await native('tiger',tiger,false,145,195),w=await native('wolf',wolf,true,142,198);
 const bounds={x:45,y:45,w:180,h:175};
 const cases=[];for(const [name,dpr,front] of [['real_tiger_dpr1',1,[t]],['real_tiger_dpr2',2,[t]],['real_mirrored_wolf_dpr2',2,[w]]]){
   const r=exact(dpr,h,front,bounds);if(r.overlap<=0||r.actualContourPixels<=0)throw Error('Actual source overlap lacked genuine visible inner edge '+name);cases.push({name,...r});}
 return {transparentFixture:syn1,solidFixture:syn2,sceneryInFrontFixture:syn3,beastInFrontFixture:syn4,cases};
}'''
def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('--url',required=True);p.add_argument('--out',type=Path,required=True);a=p.parse_args();a.out.mkdir(parents=True,exist_ok=True)
 with sync_playwright() as pw:
  b=q.launch_default(pw);c=b.new_context(viewport={'width':640,'height':480},device_scale_factor=1);page=c.new_page();page.goto(a.url,wait_until='domcontentloaded');r=page.evaluate(JS);c.close();b.close()
 for name,v in [('transparentFixture',r['transparentFixture']),('solidFixture',r['solidFixture']),('sceneryInFrontFixture',r['sceneryInFrontFixture']),('beastInFrontFixture',r['beastInFrontFixture'])]+[(x['name'],x) for x in r['cases']]:
  (a.out/(name+'.png')).write_bytes(base64.b64decode(v.pop('proof')))
 r.update(status='PASS',scope='Actual Canvas alpha compositor QA only, exact generated original paper runtime cels; no runtime readback. Gameplay state not altered.')
 (a.out/'ink-alpha-pixel-report.json').write_text(json.dumps(r,indent=2),encoding='utf8');print(json.dumps(r,indent=2))
if __name__=='__main__':main()
