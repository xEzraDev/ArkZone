"""First-open Abode character regression against the real in-memory Vite build.

Run: python tests/interior-first-open-browser.py
No generated deployment files are changed. WebGL, painted fallback, delayed
image decoding/first GL draw, and first-open orientation changes are exercised.
"""
import argparse
import base64
import io
import json
import mimetypes
import os
import subprocess
from pathlib import Path
from urllib.parse import unquote, urlparse

from PIL import Image, ImageChops, ImageStat
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
URL = 'http://arkzone.test/ArkZone/'
ASPECT = 530 / 580

# Capture each rendered frame from the moment the user enters the cave.
# Delay the real decode and first interior GPU draw to exercise cold startup.
MONITOR = """() => {
  window.qaFrames=[];
  const decode=HTMLImageElement.prototype.decode;
  if(window.qaSlow){
    HTMLImageElement.prototype.decode=function(){
      const result=decode.call(this);
      return /meditator[.]webp$/.test(this.src)
        ? result.then(()=>new Promise(resolve=>setTimeout(resolve,350))) : result;
    };
    let delayed=false;
    for(const ctor of [window.WebGLRenderingContext,window.WebGL2RenderingContext]){
      if(!ctor)continue;
      for(const method of ['drawElements','drawArrays']){
        const draw=ctor.prototype[method];
        ctor.prototype[method]=function(...args){
          if(!delayed && this.canvas?.classList?.contains('interior-webgl')){
            delayed=true; const start=performance.now();
            while(performance.now()-start<110){}
          }
          return draw.apply(this,args);
        };
      }
    }
  }
  const rect=e=>{const r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height]};
  function sample(){
    if(document.querySelector('#ark-app')?.dataset.view==='abode'){
      const host=document.querySelector('#interior-landscape'),f=host.querySelector('.interior-meditator');
      if(f){
        const style=getComputedStyle(f),m=style.transform==='none'?new DOMMatrix():new DOMMatrix(style.transform);
        const c=host.querySelector('.interior-webgl');
        const canvas=c&&getComputedStyle(c).visibility==='visible'&&getComputedStyle(c).display!=='none'?
          {box:rect(c),w:c.width,h:c.height,cssW:c.style.width,cssH:c.style.height}:null;
        const bg=host.querySelector('.interior-background');
        window.qaFrames.push({figure:rect(f),transform:[m.a,m.d],source:[f.naturalWidth,f.naturalHeight],
          host:rect(host),renderer:host.dataset.renderer,loaded:host.dataset.sceneAssets,
          paint:getComputedStyle(f).visibility==='visible',canvas,painting:host.dataset.painting,
          shadow:rect(host.querySelector('.interior-shadow')),background:rect(bg),backgroundVisible:getComputedStyle(bg).visibility==='visible'});
      }
    }
    requestAnimationFrame(sample);
  }
  requestAnimationFrame(sample);
}"""

def built_files():
    js = """import {build} from 'vite';
const result=await build({base:'./',logLevel:'silent',build:{write:false}});
const files={};
for(const f of result.output)files[f.fileName]=Buffer.from(f.type==='chunk'?f.code:f.source).toString('base64');
console.log(JSON.stringify(files));"""
    output = subprocess.check_output(['node','--input-type=module','-e',js],cwd=ROOT)
    files = {k: base64.b64decode(v) for k,v in json.loads(output).items()}
    for p in (ROOT/'public').rglob('*'):
        if p.is_file():
            files[p.relative_to(ROOT/'public').as_posix()]=p.read_bytes()
    return files

def enter(page):
    page.locator('#landscape').focus()
    for _ in range(30):
        x,w=page.locator('.abode-plaque').evaluate("e=>{const r=e.getBoundingClientRect();return [r.x+r.width/2,innerWidth]}")
        if w*.1<x<w*.9:
            break
        page.keyboard.press('ArrowRight' if x>=w*.9 else 'ArrowLeft')
        page.wait_for_timeout(120)
    else:
        raise AssertionError('Abode plaque not in view')
    page.keyboard.press('Enter')
    page.wait_for_function("document.querySelector('#ark-app').dataset.view==='abode'")

def pixel_proof(page):
    # Rendered character pixels must agree with the source at its measured
    # natural proportions, not merely have a correct hidden DOM bounding box.
    geo=page.evaluate("""()=>{const r=e=>{const b=e.getBoundingClientRect();return [b.x,b.y,b.width,b.height]};
      const host=document.querySelector('#interior-landscape'),bg=host.querySelector('.interior-background');
      return {host:r(host),bg:r(bg),character:r(host.querySelector('.interior-meditator')),art:host.dataset.painting};}""")
    shot=Image.open(io.BytesIO(page.screenshot(scale='css',timeout=20000))).convert('RGB')
    x,y,w,h=geo['bg'];cx,cy,cw,ch=geo['character'];W,H=shot.size
    raw=Image.open(ROOT/'public/art/interior'/geo['art']).convert('RGB')
    scene=raw.transform((W,H),Image.Transform.AFFINE,
        (raw.width/w,0,-x*raw.width/w,0,raw.height/h,-y*raw.height/h),resample=Image.Resampling.BILINEAR)
    def mae(expected, box):
        return sum(ImageStat.Stat(ImageChops.difference(shot.crop(box),expected.crop(box))).mean)/3
    hx,hy,hw,hh=geo['host']
    clear=(round(hw*.08),round(hy+hh*.17),round(min(cx-8,hw*.26)),round(hy+hh*.30))
    assert clear[2]-clear[0]>=8,clear
    cave_error=mae(scene,clear)
    person=Image.open(ROOT/'public/art/interior/meditator.webp').convert('RGBA')
    left,top,right,bottom=map(round,(cx,cy,cx+cw,cy+ch))
    body=(round(cx+cw*.28),round(cy+ch*.36),round(cx+cw*.72),round(cy+ch*.83))
    absent=mae(scene,body)
    person=person.resize((right-left,bottom-top),Image.Resampling.LANCZOS)
    scene.paste(person,(left,top),person)
    error=mae(scene,body)
    assert cave_error<12,('cave not painted',cave_error)
    assert error<17 and absent>error+5,('character missing or distorted',error,absent)
    return [round(error,2),round(absent,2),round(cave_error,2)]

def play(browser, files, name, w, h, pixel_ratio, paint, slow, rotate):
    page=browser.new_page(viewport={'width':w,'height':h},device_scale_factor=pixel_ratio,
        has_touch=h>w,is_mobile=h>w,reduced_motion='reduce' if paint else 'no-preference')
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.add_init_script("window.qaSlow="+str(slow).lower()+";("+MONITOR+")()")
    def route(request):
        path=unquote(urlparse(request.request.url).path)
        name=path[len('/ArkZone/'):] if path.startswith('/ArkZone/') else path.strip('/')
        name=name or 'index.html'
        if name not in files:
            request.fulfill(status=404,body='')
            return
        mime={'js':'application/javascript','css':'text/css','html':'text/html'}.get(name.split('.')[-1]) or mimetypes.guess_type(name)[0] or 'application/octet-stream'
        request.fulfill(content_type=mime,body=files[name])
    page.route('http://arkzone.test/**',route)
    try:
        page.goto(URL+('?sceneRenderer=paint' if paint else '?gpuQA=1'),wait_until='domcontentloaded')
        page.wait_for_function("document.querySelector('#asset-loader').hidden",timeout=30000)
        enter(page)
        if rotate:
            page.set_viewport_size({'width':h,'height':w})
        renderer='paint' if paint else 'three'
        page.wait_for_function("""r=>{const e=document.querySelector('#interior-landscape');
          return e.dataset.sceneAssets==='ready' && e.dataset.renderer===r}""",arg=renderer,timeout=20000)
        # A software QA host can yield fewer than four RAF samples in a fixed
        # wall-clock window. Require actual monitored frames before asserting
        # their geometry; this still fails if the renderer never presents.
        page.wait_for_function("window.qaFrames.length>=5",timeout=30000)
        frames=page.evaluate('window.qaFrames')
        assert len(frames)>3,('missing sampled frames',name)
        assert any(f['paint'] for f in frames),('first-open painted foreground not observed',name)
        if not paint:
            assert any(f['canvas'] for f in frames),('first-open GPU foreground not observed',name)
        for f in frames:
            _,_,fw,fh=f['figure']
            assert f['source']==[530,580] and abs(fw/fh-ASPECT)<.0006,('stretched source proportions',name,f)
            a,d=f['transform']
            assert abs(a-d)<.00001,('nonuniform respiration stretches character',name,a,d)
            assert f['backgroundVisible'],('cave hidden during handoff',name,f)
            assert f['paint'],('original character must stay visible during VFX startup',name,f)
            if f['canvas']:
                c=f['canvas'];_,_,cw,ch=c['box']
                # A fixed CSS width/height prevents an old GPU bitmap being
                # stretched to a newly sized viewport before its camera updates.
                assert c['cssW'].endswith('px') and c['cssH'].endswith('px'),('canvas can independently stretch',name,c)
                assert abs(cw/float(c['cssW'][:-2])-1)<.005
                assert abs(ch/float(c['cssH'][:-2])-1)<.005
                assert abs((c['w']/c['h'])/(cw/ch)-1)<.025,('framebuffer projection mismatch, bounded integer rounding',name,c)
                x,y,cw,ch=c['box'];hx,hy,hw,hh=f['host']
                assert cw*ch<hw*hh*.5,('transparent foreground unexpectedly uses a full-size framebuffer',name,c,f['host'])
                assert hx-.5<=x and hy-.5<=y and x+cw<=hx+hw+1 and y+ch<=hy+hh+1,('GPU crop outside host',name,c,f['host'])
                fx,fy,fw,fh=f['figure'];core=(fx+fw*.5,fy+fh*(399/580))
                assert x<=core[0]<=x+cw and y<=core[1]<=y+ch,('GPU core canvas lost abdomen registration',name,c,core)
        last=frames[-1]
        if rotate:
            expected='cave.webp' if h>w else 'cave-portrait.jpg'
            assert last['painting']==expected,('wrong cave after orientation change',last)
        if last['canvas']:
            assert last['canvas']['box'][2]*last['canvas']['box'][3]<last['host'][2]*last['host'][3]*.5,('final frame did not retain tight foreground crop',name,last)
        # Ensure the user's compact controls and seated anchor remain in place.
        layout=page.evaluate("""()=>{const r=s=>document.querySelector(s).getBoundingClientRect();
          const c=r('.interior-meditator'),g=r('.qi-gauge'),a=r('[data-action=cultivate]'),d=r('.bottom-rail');
          return [Math.abs(c.x+c.width/2-g.x-g.width/2),g.top-c.bottom,a.bottom<=d.top+.65,a.width,a.height];}""")
        assert layout[0]<=9 and layout[1]>=-.5 and layout[2] and layout[3]<=156.1 and layout[4]>=43.9,('layout changed',name,layout)
        proof=pixel_proof(page)
        assert not errors,errors
        print('PASS',name,'frames',len(frames),'pixel errors (character, absent, cave)',proof,flush=True)
    finally:
        page.close()

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--browser',default=os.environ.get('CHROMIUM_EXECUTABLE'))
    p.add_argument('--case',nargs='*',default=['desktop','phone-delayed','compact-paint','rotate-first-open'])
    args=p.parse_args()
    files=built_files()
    with sync_playwright() as pw:
        b=pw.chromium.launch(headless=True,executable_path=args.browser,
            args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
        try:
            for case in [('desktop',1366,768,1,False,False,False),
                         ('phone-delayed',390,844,2,False,True,False),
                         ('compact-paint',568,320,1,True,False,False),
                         ('rotate-first-open',390,844,1,False,True,True)]:
                if case[0] in args.case:
                    play(b,files,*case)
        finally:
            b.close()
