"""Browser pixels of the shared celestial/atmosphere module.
This isolated fixture verifies the exact canvas textures later used by both
city renderers; it neither builds Pages nor claims to be a game screenshot.
Run: python tests/solar-atmosphere-browser.py [--out-dir path]
"""
import argparse
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1]
URL='http://arkzone.test/'
FIXTURE="""<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
html,body{margin:0;overflow:hidden} #sky{position:relative;overflow:hidden;background:#dfd9c3}
canvas{position:absolute;display:block;pointer-events:none} #grade{position:absolute;inset:0;pointer-events:none}
</style></head><body><div id="sky"></div>
<script type="module">
import {skyAt,celestialSize,celestialRect,createCelestialArt,clipCelestialArt,createAtmosphereArt,paintAtmosphere,terrainGrade} from '/src/solar-atmosphere.mjs';
const host=document.querySelector('#sky'),grade=document.createElement('div');
const atm=createAtmosphereArt(),sun=createCelestialArt('sun'),moon=createCelestialArt('moon');
atm.className='atmosphere';sun.className='sun';moon.className='moon';grade.id='grade';host.append(atm,sun,moon,grade);
let view,sky;
function place(n,r){Object.assign(n.style,{left:r.x+'px',top:r.y+'px',width:r.w+'px',height:r.h+'px'})}
function stats(c){
 const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
 let top=0,bottom=0,total=0,a=0;
 for(let i=3,j=0;i<d.length;i+=4,j++){const n=d[i];a+=n;if(n>3){total++;if(Math.floor(j/c.width)<c.height/2)top++;else bottom++}}
 return {top,bottom,total,meanAlpha:a/(c.width*c.height),size:[c.width,c.height]};
}
window.renderPhase=(p,w,h,pan=0,reduced=true,motion=0)=>{
 view={w,h,pan,reach:700};sky=skyAt(p);
 host.style.width=w+'px';host.style.height=h+'px';
 paintAtmosphere(atm,view,sky,motion,reduced);place(atm,{x:0,y:0,w,h});
 const size=celestialSize(view),a=celestialRect(view,sky.sun,size),b=celestialRect(view,sky.moon,size);
 clipCelestialArt(sun,a.clip);clipCelestialArt(moon,b.clip);
 place(sun,a);place(moon,b);sun.style.opacity=sky.sun.opacity;moon.style.opacity=sky.moon.opacity;
 grade.style.background=terrainGrade(sky,view);
 return {sun:a,moon:b,sunPixels:stats(sun),moonPixels:stats(moon),atmosphere:stats(atm),
   sunOpacity:Number(sun.style.opacity),moonOpacity:Number(moon.style.opacity),stars:sky.stars,twilight:sky.twilight};
};
window.reducedCache=()=>{
 const before=atm.toDataURL();const changed=paintAtmosphere(atm,view,sky,1337,true);
 return {changed,same:before===atm.toDataURL()};
};
window.starProof=()=>{
 const stage=createAtmosphereArt(),clear=createAtmosphereArt(),s=skyAt(0);
 paintAtmosphere(stage,view,s,0,true);paintAtmosphere(clear,view,{...s,stars:0},0,true);
 const a=stage.getContext('2d').getImageData(0,0,stage.width,stage.height).data;
 const b=clear.getContext('2d').getImageData(0,0,clear.width,clear.height).data;
 let changed=0,lower=0;
 for(let i=0,j=0;i<a.length;i+=4,j++){
  const d=Math.max(...Array.from({length:4},(_,k)=>Math.abs(a[i+k]-b[i+k])));
  if(d>3){changed++;if(Math.floor(j/stage.width)>stage.height*.42)lower++}
 }
 const animated=createAtmosphereArt();paintAtmosphere(animated,view,s,0,false);const initial=animated.toDataURL();
 const changedTexture=paintAtmosphere(animated,view,s,4,false);
 return {changed,lower,twinkle:changedTexture&&animated.toDataURL()!==initial};
};
</script></body></html>"""

def play(browser,w,h,label,out):
    pg=browser.new_page(viewport={'width':w,'height':h},device_scale_factor=1)
    errors=[];pg.on('pageerror',lambda e:errors.append(str(e)))
    def route(r):
        if r.request.url==URL:r.fulfill(content_type='text/html',body=FIXTURE)
        elif r.request.url==URL+'src/solar-atmosphere.mjs':r.fulfill(content_type='text/javascript',body=(ROOT/'src/solar-atmosphere.mjs').read_bytes())
        else:r.fulfill(status=404,body='')
    pg.route(URL+'**',route)
    try:
        pg.goto(URL);pg.wait_for_function("typeof window.renderPhase==='function'")
        states={}
        for name,p in [('dawn',.25),('noon',.5),('dusk',.75),('midnight',0)]:
            state=pg.evaluate("([p,w,h])=>renderPhase(p,w,h)",[p,w,h]);states[name]=state
            if out:pg.screenshot(path=out/(label+'-'+name+'.png'))
        dawn,noon,dusk,midnight=(states[k] for k in ['dawn','noon','dusk','midnight'])
        assert noon['sunPixels']['top']>4000 and noon['sunPixels']['bottom']>4000 and noon['moonPixels']['total']==0,noon
        assert midnight['moonPixels']['top']>4000 and midnight['moonPixels']['bottom']>4000 and midnight['sunPixels']['total']==0,midnight
        for s in (dawn,dusk):
            assert s['sunPixels']['top']>4000 and s['sunPixels']['bottom']==0 and s['moonPixels']['top']>4000 and s['moonPixels']['bottom']==0,s
            assert 0<s['sunOpacity']<1 and 0<s['moonOpacity']<1,s
        assert noon['atmosphere']['total']==0 and 14<midnight['atmosphere']['meanAlpha']<45,(noon,midnight)
        assert pg.evaluate("reducedCache()")=={'changed':False,'same':True}
        star=pg.evaluate("starProof()")
        assert star['changed']>40 and star['lower']==0 and star['twinkle'],star
        # The disk geometry is view-relative; near and far pan share a tiny
        # parallax displacement rather than stretching or pinning to terrain.
        left=pg.evaluate("([w,h])=>renderPhase(.5,w,h,-700)",[w,h])
        right=pg.evaluate("([w,h])=>renderPhase(.5,w,h,700)",[w,h])
        assert left['sun']['centerX']>right['sun']['centerX'] and left['sun']['centerX']-right['sun']['centerX']<min(w*.071,73)
        assert left['sun']['centerY']==right['sun']['centerY']
        pg.set_viewport_size({'width':h,'height':w})
        rotated=pg.evaluate("([w,h])=>renderPhase(0,w,h)",[h,w])
        assert rotated['moonPixels']['bottom']>4000 and rotated['sunPixels']['total']==0
        assert not errors,errors
        print('PASS',label,'dawn visible sun rows',dawn['sunPixels'],'night stars',star,'noon sky alpha',noon['atmosphere']['meanAlpha'],flush=True)
    finally:pg.close()

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--browser',default=os.environ.get('CHROMIUM_EXECUTABLE'));p.add_argument('--out-dir',type=Path)
    args=p.parse_args()
    if args.out_dir:args.out_dir.mkdir(parents=True,exist_ok=True)
    with sync_playwright() as pw:
        b=pw.chromium.launch(headless=True,executable_path=args.browser,args=['--no-sandbox'])
        try:
            play(b,390,760,'phone',args.out_dir)
            play(b,1366,650,'desktop',args.out_dir)
        finally:b.close()
