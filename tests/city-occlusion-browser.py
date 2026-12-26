"""Actual rendered sun/moon occlusion against registered ArkZone artwork.

Run: python tests/city-occlusion-browser.py --source --out-dir TEMP/ArkZoneOcclusion
Or pass --dist to a private Vite build / exact release. Uses the app's fixed
scenePhase QA parameter, real keyboard camera input, and both renderer paths.
The hidden-body reference intercepts only the 192x192 celestial source-canvas
copy in the browser test fixture; source files, meshes, transforms, atmosphere,
terrain, alpha, lighting, and game code are unchanged. Every pair is the same
fixed phase and pan. Independently decoded terrain alpha determines where a
visible disk ought to be covered, not just whether a mesh exists in the DOM.
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import io
import itertools
import json
import math
import mimetypes
import os
import subprocess
from pathlib import Path
from urllib.parse import unquote,urlparse

import cv2
import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1]
URL='http://arkzone.test/ArkZone/'
ART={'far':'city-sky.webp','distant':'city-distant.webp','panorama':'city-middle.webp','cityNearWest':'city-near-west.webp','cityNearEast':'city-near-east.webp','deck':'city-deck.webp','cave':'cave-match.webp','plaque':'plaque-jade.webp','fore':'fore-match.webp'}
TERRAIN=tuple(k for k in ART if k!='far')
# Approved artwork bytes from c17f74a. This correction must move the sun and
# moon BEHIND the existing masks, not delete/repaint those mountains.
HASHES={
 'far':'8fdbde977950d6e4d0b3c7b10348f6b1080573cf9cdd9dbea51c2a1e83fb0bf1',
 'distant':'3137f7b8a4e70a08e6014cc161d6122c9bbcf4fb327b9d55c45a574cccdf0881',
 'panorama':'bbff98ad8075b72a7a21efbd525327d9a8a050be45f4805d07edb5c6230bab00',
 'cityNearWest':'750bfc9db7e49c967d524a540264b65c004693951f6f5959e443f4634a037436',
 'cityNearEast':'e3a65fe8fae66062b9c03f57f75cc295036a757e2f877dec787a8ef276be9d8e',
 'deck':'7831b635e34a14a3a048e2fd12c9c7d3f3aaf94320a5ef210c2fdd2040bca0e0',
 'cave':'341cb2fe878b3610cd638d0175093d19faaa4a388539d8b11747009bb38d1411',
 'plaque':'888d708b3a898ade0d302f2a39bf522546eb61aaff9fb799662a9b257d6d2e20',
 'fore':'7c6ea391cc5b700329811d8c45a484c8660a7d540ab3f49af4ab435aa7a02cc8',
}
BODY_FIXTURE="""(()=>{
 const requested=new URLSearchParams(location.search).get('qaHideCelestial');
 const original=CanvasRenderingContext2D.prototype.drawImage, sources=new WeakMap();
 let next=0;window.__qaCelestialCopies={sun:0,moon:0};window.__qaHidden=false;
 Object.defineProperty(document,'hidden',{configurable:true,get:()=>window.__qaHidden});
 CanvasRenderingContext2D.prototype.drawImage=function(src,...args){
   if(src instanceof HTMLCanvasElement && src!==this.canvas && src.width===192&&src.height===192&&this.canvas.width===192&&this.canvas.height===192&&args.length===2&&args[0]===0&&args[1]===0){
     if(!sources.has(src)){const kind=['sun','moon'][next++];if(kind)sources.set(src,kind);}
     const kind=sources.get(src);
     if(kind){window.__qaCelestialCopies[kind]++;if(requested===kind)return;}
   }
   return original.call(this,src,...args);
 };
})()"""


def source_files(args):
    if not args.source:
        return {p.relative_to(args.dist).as_posix():p.read_bytes() for p in args.dist.rglob('*') if p.is_file()}
    js="""import {build} from 'vite';const r=await build({base:'./',logLevel:'silent',build:{write:false}});const files={};for(const f of r.output)files[f.fileName]=Buffer.from(f.type==='chunk'?f.code:f.source).toString('base64');console.log(JSON.stringify(files));"""
    output=json.loads(subprocess.check_output(['node','--input-type=module','-e',js],cwd=ROOT));files={k:base64.b64decode(v) for k,v in output.items()}
    for p in (ROOT/'public').rglob('*'):
        if p.is_file():files[p.relative_to(ROOT/'public').as_posix()]=p.read_bytes()
    return files


def decoded_assets(files):
    imgs={}
    for k,n in ART.items():
        data=files['art/abode/'+n];digest=hashlib.sha256(data).hexdigest();assert digest==HASHES[k],('existing art was changed',k,digest,HASHES[k])
        imgs[k]=Image.open(io.BytesIO(data)).convert('RGBA')
    return imgs


def sample_alpha(alpha,rect,x,y):
    """Native alpha sampled through an actual layer rectangle, with bilinear filtering."""
    ah,aw=alpha.shape;w,h=rect['w'],rect['h']
    u=(x-rect['x'])*aw/w-.5;v=(y-rect['y'])*ah/h-.5
    inside=(x>=rect['x'])&(x<rect['x']+w)&(y>=rect['y'])&(y<rect['y']+h)
    u=np.clip(u,0,aw-1);v=np.clip(v,0,ah-1);i=np.floor(u).astype(np.int32);j=np.floor(v).astype(np.int32)
    i1=np.minimum(i+1,aw-1);j1=np.minimum(j+1,ah-1);fx=u-i;fy=v-j
    # Convert before interpolation; uint8 subtraction would wrap.
    a=(alpha[j,i]*(1-fx)+alpha[j,i1]*fx)*(1-fy)+(alpha[j1,i]*(1-fx)+alpha[j1,i1]*fx)*fy
    return np.where(inside,a/255*rect.get('opacity',1),0).astype(np.float32)


def transmittance(alphas,rects,x,y):
    result=np.ones(np.broadcast_shapes(x.shape,y.shape),np.float32)
    for n,alpha in alphas.items():
        if n in rects:result*=1-sample_alpha(alpha,rects[n],x,y)
    return result


def center(r):return r['x']+r['w']/2,r['y']+r['h']/2


def state(pg):
    return pg.evaluate("""ids=>{
      const g=document.querySelector('#landscape'),b=n=>{const r=n.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}},ls={};
      for(const id of ids){const n=g.querySelector('.abode-'+id);if(!n)throw Error('missing '+id);ls[id]={...b(n),opacity:Number(n.style.opacity||1),natural:[n.naturalWidth||n.width,n.naturalHeight||n.height],src:n.currentSrc?.split('/').pop()};}
      const bodies={};for(const id of ['sun','moon']){const c=g.querySelector('.abode-'+id),a=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let count=0,solid=0;for(let i=3;i<a.length;i+=4){if(a[i]>3)count++;if(a[i]>225)solid++}bodies[id]={...ls[id],pixels:count,solid};}
      const rails=['.player-rail','.bottom-rail'].map(s=>document.querySelector(s)).filter(Boolean).map(b);
      return {host:b(g),layers:ls,bodies,rails,pan:Number(g.dataset.pan),min:Number(g.dataset.panMin),max:Number(g.dataset.panMax),phase:Number(g.dataset.phase),renderer:g.dataset.renderer,copies:window.__qaCelestialCopies};
    }""",[*ART,'sun','moon'])


def candidate_geometries(v,images):
    # Runtime projection is used to FIND candidate phases, then actual canvas
    # A/B pixels and actual DOM geometry independently verify the occlusion.
    h=v['host'];w=round(h['w']);height=round(h['h']);aspects={k:im.width/im.height for k,im in images.items()}
    js="""import {sceneGeometry,boundaries} from './src/abode-rig.mjs';import {skyAt,celestialRect,celestialSize} from './src/solar-atmosphere.mjs';
const [w,h,aspects]=JSON.parse(process.argv[1]),b=boundaries(w,h),out={};
for(const [name,pan] of [['left',b.min],['center',0],['right',b.max]]){const g=sceneGeometry(w,h,pan,aspects),samples=[];for(let i=0;i<=200;i++){const phase=.25+i*.0025,s=skyAt(phase),moon=skyAt((phase+.5)%1).moon,r=celestialRect(g,s.sun,celestialSize(g));if(s.sun.opacity>.97&&moon.opacity>.97&&r.clip>.95)samples.push({phase,rect:r});}out[name]={pan:g.pan,layers:g.layers,samples};}console.log(JSON.stringify(out));"""
    return json.loads(subprocess.check_output(['node','--input-type=module','-e',js,json.dumps([w,height,aspects])],cwd=ROOT))


def choose_samples(v,images,alphas):
    geoms=candidate_geometries(v,images);host=v['host'];w=host['w'];h=host['h']
    # A true core must not lie behind the player HUD or partly off the screen.
    top=0;bottom=h
    for rail in v['rails']:
        rel=rail['y']-host['y']
        if rel+rail['h']/2<h/2:top=max(top,rel+rail['h'])
        else:bottom=min(bottom,rel)
    t=np.linspace(-1,1,23,dtype=np.float32);yy,xx=np.meshgrid(t,t,indexing='ij');inside=xx*xx+yy*yy<=1
    xx=xx[inside];yy=yy[inside];choices={c:{} for c in ['clear','partial','opaque']}
    for pan,data in geoms.items():
        boxes={k:{**r,'opacity':.72 if k=='fore' else 1} for k,r in data['layers'].items() if k in TERRAIN}
        for row in data['samples']:
            r=row['rect'];cx,cy=center(r);radius=r['w']*.142
            if not (radius+3<=cx<=w-radius-3 and top+radius+2<=cy<=bottom-radius-2):continue
            tr=transmittance(alphas,boxes,cx+xx*radius,cy+yy*radius)
            clear=float((tr>=.92).mean());closed=float((tr<=.006).mean());avg=float(tr.mean())
            record={'pan':pan,'phase':round(row['phase'],5),'mean_transmission':round(avg,5),'clear_fraction':round(clear,5),'opaque_fraction':round(closed,5),'model_world_x':round((cx-boxes['panorama']['x'])/boxes['panorama']['w'],6),'model_y':cy}
            tests={'clear':(clear>=.65,clear+avg), 'partial':(clear>=.12 and closed>=.12,2*min(clear,closed)+.15*(clear+closed)), 'opaque':(closed>=.90 and avg<=.025,closed-avg)}
            for category,(ok,score) in tests.items():
                if ok and (pan not in choices[category] or score>choices[category][pan]['score']):choices[category][pan]={**record,'score':score}
    # Prefer all three camera positions in the actual pixel comparisons.
    arrangements=[];cats=['clear','partial','opaque']
    for labels in itertools.permutations(['left','center','right']):
        if all(p in choices[c] for c,p in zip(cats,labels)):
            rows=[{**choices[c][p],'category':c} for c,p in zip(cats,labels)];arrangements.append((sum(r['score'] for r in rows),rows))
    if arrangements:return max(arrangements,key=lambda z:z[0])[1]
    # An aspect may have a naturally occluded horizon at an extreme. Do not
    # invent an impossible clear gap; use real best samples and supplement
    # any missing camera position with another valid category when available.
    assert all(choices[c] for c in cats),('no valid real-world occlusion category',choices,host,top,bottom)
    rows=[{**max(choices[c].values(),key=lambda r:r['score']),'category':c} for c in cats]
    for missing in set(['left','center','right'])-{r['pan'] for r in rows}:
        candidates=[{**choices[c][missing],'category':c} for c in cats if missing in choices[c]]
        if candidates:rows.append(max(candidates,key=lambda r:r['score']))
    return rows


def boot(pg,phase,hide,renderer):
    pg.goto(URL+f'?scenePhase={phase:.5f}&gpuQA=1'+(f'&qaHideCelestial={hide}' if hide else ''),wait_until='load',timeout=90000)
    pg.wait_for_function("document.querySelector('#asset-loader').hidden&&document.querySelector('#landscape').dataset.sceneAssets==='ready'",timeout=90000)
    pg.wait_for_function("r=>document.querySelector('#landscape').dataset.renderer===r",arg=renderer,timeout=90000)
    pg.wait_for_function("p=>Math.abs(Number(document.querySelector('#landscape').dataset.phase)-p)<.00002",arg=phase,timeout=30000)
    return state(pg)


def go_pan(pg,label):
    before=state(pg);goal=before['min'] if label=='left' else before['max'] if label=='right' else 0
    pg.locator('#landscape').focus()
    if label=='center':pg.keyboard.press('Home')
    else:
        step=max(45,before['host']['w']*.19);key='ArrowLeft' if label=='left' else 'ArrowRight'
        for _ in range(math.ceil(abs(goal-before['pan'])/step)+2):pg.keyboard.press(key)
    pg.wait_for_function("goal=>Math.abs(Number(document.querySelector('#landscape').dataset.pan)-goal)<.25",arg=goal,timeout=30000)
    return state(pg)


def check_registered(center_state,v):
    delta=v['pan']-center_state['pan']
    for name in [*ART,'sun','moon']:
        a=center_state['layers'][name];b=v['layers'][name]
        assert abs((b['x']-a['x'])+delta)<.4,('source/body slipped relative to world',name,delta,a,b)
        for k in ['y','w','h']:assert abs(a[k]-b[k])<.2,('world artwork stretched or drifted',name,k,a,b)


def capture(pg,v,body,clip=None):
    if clip is None:
        r=v['bodies'][body];h=v['host'];x=max(math.floor(h['x']),math.floor(r['x']));y=max(math.floor(h['y']),math.floor(r['y']));right=min(math.ceil(h['x']+h['w']),math.ceil(r['x']+r['w']));bottom=min(math.ceil(h['y']+h['h']),math.ceil(r['y']+r['h']));clip={'x':x,'y':y,'width':right-x,'height':bottom-y}
    assert clip['width']>=20 and clip['height']>=20,clip
    # Standard visibility pause keeps the last real rendered frame in place
    # while the software GPU/Playwright encode a still. Fixed phase, no drift.
    pg.evaluate("()=>{window.__qaHidden=true;document.dispatchEvent(new Event('visibilitychange'))}")
    png=pg.screenshot(clip=clip,timeout=90000);im=Image.open(io.BytesIO(png)).convert('RGB')
    assert im.size==(clip['width'],clip['height']),(im.size,clip)
    return clip,im


def mask_check(normal,hidden,v,ref,body,category,clip,alphas,label,out):
    assert abs(v['phase']-ref['phase'])<.000001 and abs(v['pan']-ref['pan'])<.05,('A/B fixture phase or pan differs',v['phase'],ref['phase'],v['pan'],ref['pan'])
    for n in [*ART,'sun','moon']:
        for k in ['x','y','w','h','opacity']:assert abs(v['layers'][n][k]-ref['layers'][n][k])<.1,('A/B geometry/opacity differs',n,k)
    assert v['bodies'][body]['pixels']>3000 and v['bodies'][body]['solid']>1000,('normal body not actually populated',v['bodies'])
    assert ref['bodies'][body]['pixels']==0 and ref['copies'][body]>0,('hidden-body source copy fixture ineffective',ref['bodies'],ref['copies'])
    other='moon' if body=='sun' else 'sun';assert v['bodies'][other]['opacity']<.02 and v['bodies'][other]['pixels']==ref['bodies'][other]['pixels'],('reference unexpectedly affected other body',v['bodies'],ref['bodies'])
    yy,xx=np.mgrid[clip['y']:clip['y']+clip['height'],clip['x']:clip['x']+clip['width']];xx=xx.astype(np.float32)+.5;yy=yy.astype(np.float32)+.5
    b=v['bodies'][body];cx,cy=center(b);core=((xx-cx)**2+(yy-cy)**2)<=(b['w']*.137)**2
    tr=transmittance(alphas,{n:v['layers'][n] for n in TERRAIN},xx,yy)
    # Avoid subpixel/mipmap edge ambiguity: 5x5 neighborhood must be fully
    # opaque or clear before classifying that actual screenshot pixel.
    opaque=cv2.erode((tr<=.008).astype(np.uint8),np.ones((5,5),np.uint8)).astype(bool)
    clear=cv2.erode((tr>=.90).astype(np.uint8),np.ones((3,3),np.uint8)).astype(bool)
    delta=np.abs(np.asarray(normal,dtype=np.int16)-np.asarray(hidden,dtype=np.int16)).max(axis=2)
    solid_closed=core&opaque;solid_clear=core&clear
    cf=float(solid_clear.sum()/max(1,core.sum()));of=float(solid_closed.sum()/max(1,core.sum()))
    stats={'core_pixels':int(core.sum()),'clear_core':int(solid_clear.sum()),'opaque_core':int(solid_closed.sum()),'clear_fraction':round(cf,4),'opaque_fraction':round(of,4),'mean_transmission':round(float(tr[core].mean()),5),'opaque_all_pixels':int(opaque.sum()),'opaque_max_rgb_delta':int(delta[opaque].max(initial=0)),'opaque_gt2':int((opaque&(delta>2)).sum()),'clear_mean_rgb_delta':round(float(delta[solid_clear].mean()),3) if solid_clear.any() else 0,'clear_gt3':int((solid_clear&(delta>3)).sum()),'core_mean_rgb_delta':round(float(delta[core].mean()),4),'core_p95_rgb_delta':float(np.percentile(delta[core],95))}
    assert stats['opaque_gt2']==0,('sun/moon shone through actually opaque terrain',label,stats)
    if category in ['clear','partial']:
        assert stats['clear_core']>=15 and stats['clear_gt3']>=max(8,int(stats['clear_core']*.35)) and stats['clear_mean_rgb_delta']>=4,('no visible body signal through open sky',label,stats)
    if category=='partial':assert stats['opaque_core']>=12 and stats['clear_core']>=15,('partial sample must contain actual exposed and blocked disk pixels',label,stats)
    if category=='clear':assert cf>=.50,('selected clear disk is not sufficiently unobstructed',label,stats)
    if category=='opaque':
        assert of>=.75 and stats['mean_transmission']<=.04 and stats['core_p95_rgb_delta']<=2 and stats['core_mean_rgb_delta']<=1.2,('opaque silhouette did not suppress whole disk',label,stats)
    normal.save(out/(label+'-body.png'));hidden.save(out/(label+'-without.png'))
    # QA view of A/B difference magnified, and decoded alpha classes.
    heat=np.uint8(np.clip(delta*8,0,255));Image.fromarray(cv2.applyColorMap(heat,cv2.COLORMAP_INFERNO)[:,:,::-1]).save(out/(label+'-delta.png'))
    debug=np.asarray(normal).copy();debug[solid_closed]=debug[solid_closed]//2+np.array([0,60,110],np.uint8);debug[solid_clear]=debug[solid_clear]//2+np.array([30,110,0],np.uint8);Image.fromarray(debug).save(out/(label+'-mask.png'))
    return stats


def run(browser,label,w,h,renderer,files,images,out):
    mobile=h>w;ctx=browser.new_context(viewport={'width':w,'height':h},device_scale_factor=1,is_mobile=mobile,has_touch=mobile,reduced_motion='reduce');pg=ctx.new_page();errors=[]
    pg.on('pageerror',lambda e:errors.append(str(e)));pg.on('response',lambda r:errors.append(f'{r.status} {r.url}') if r.status>=400 else None)
    pg.add_init_script(BODY_FIXTURE)
    if renderer=='paint':pg.add_init_script("""const g=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(t,...a){return String(t).includes('webgl')?null:g.call(this,t,...a)};""")
    def route(r):
        if not r.request.url.startswith(URL):errors.append('outside game '+r.request.url);r.abort();return
        name=unquote(urlparse(r.request.url).path.removeprefix('/ArkZone/')).lstrip('/') or 'index.html';data=files.get(name)
        r.fulfill(status=200 if data is not None else 404,body=data or b'',content_type='text/javascript' if name.endswith('.js') else mimetypes.guess_type(name)[0] or 'application/octet-stream')
    pg.route('**/*',route)
    alphas={n:np.asarray(images[n].getchannel('A')) for n in TERRAIN};result={'samples':[]}
    try:
        first=boot(pg,.5,None,renderer);samples=choose_samples(first,images,alphas);result['selected']=samples
        print('SELECTED',label,json.dumps(samples),flush=True)
        # Prove actual registered same-body position changes at one exact phase
        # through the real left and right camera controls, not injected pan.
        origin=go_pan(pg,'center');left=go_pan(pg,'left');check_registered(origin,left);right=go_pan(pg,'right');check_registered(origin,right)
        result['fixed_phase_world_translation']={'left':left['pan'],'right':right['pan'],'sun_left_delta':round(left['bodies']['sun']['x']-origin['bodies']['sun']['x'],3),'sun_right_delta':round(right['bodies']['sun']['x']-origin['bodies']['sun']['x'],3)}
        for body in ['sun','moon']:
            for sample in samples:
                phase=(sample['phase']+(.5 if body=='moon' else 0))%1;category=sample['category'];pan=sample['pan'];case=f'{label}-{body}-{category}-{pan}'
                a0=boot(pg,phase,None,renderer);a=go_pan(pg,pan);check_registered(a0,a);clip,im=capture(pg,a,body)
                b0=boot(pg,phase,body,renderer);b=go_pan(pg,pan);check_registered(b0,b);_,hidden=capture(pg,b,body,clip)
                check=mask_check(im,hidden,a,b,body,category,clip,alphas,case,out)
                world_x=(center(a['bodies'][body])[0]-a['layers']['panorama']['x'])/a['layers']['panorama']['w']
                assert abs(world_x-sample['model_world_x'])<.003,('actual body off computed source orbit',case,world_x,sample)
                data={'label':case,'body':body,'phase':phase,'pan':a['pan'],'world_x':round(world_x,6),**check};result['samples'].append(data);print('PASS',case,json.dumps(data),flush=True)
        for body in ['sun','moon']:
            rows=sorted((r for r in result['samples'] if r['body']==body),key=lambda r:(r['phase']-(.25 if body=='sun' else .75))%1)
            assert all(a['world_x']>=b['world_x']-.0001 for a,b in zip(rows,rows[1:])),('body does not travel east-to-west in world',body,rows)
            assert rows[0]['world_x']-rows[-1]['world_x']>.08,('test never exercised meaningful orbital travel',body,rows)
        assert not errors,errors
        return result
    finally:ctx.close()


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--source',action='store_true');p.add_argument('--dist',type=Path,default=ROOT/'dist');p.add_argument('--out-dir',type=Path,required=True);p.add_argument('--browser',default=os.environ.get('CHROMIUM_EXECUTABLE'));p.add_argument('--case',nargs='*',default=['desktop','phone']);args=p.parse_args();out=args.out_dir.resolve();out.mkdir(parents=True,exist_ok=True)
    files=source_files(args);assert 'index.html' in files;images=decoded_assets(files);results={}
    try:
        with sync_playwright() as pw:
            b=pw.chromium.launch(headless=True,executable_path=args.browser,args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
            try:
                for case in [('desktop',1024,640,'three'),('phone',390,844,'paint')]:
                    if case[0] in args.case:results[case[0]]=run(b,*case,files,images,out)
            finally:b.close()
    finally:(out/'city-occlusion.json').write_text(json.dumps(results,indent=2)+'\n',encoding='utf8')
