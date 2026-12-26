"""Check actual Abode painting pixels, including a GPU backdrop failure.

Run against a local production build (e.g. dist/). The test does not depend
on an Internet connection or execute the supplied working-art demo.
"""
import argparse
import io
import json
import os
from mimetypes import guess_type
from pathlib import Path
from urllib.parse import urlsplit
from PIL import Image, ImageChops, ImageStat
from playwright.sync_api import sync_playwright

parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--dist',type=Path,required=True)
parser.add_argument('--browser',default=os.environ.get('CHROMIUM_EXECUTABLE'))
parser.add_argument('--out-dir',type=Path,required=True)
parser.add_argument('--motion',choices=['reduce','no-preference'],default='no-preference')
parser.add_argument('--case',nargs='*',default=['desktop-gpu','phone-gpu','desktop-broken-texture','phone-broken-texture','desktop-paint','phone-paint'])
parser.add_argument('--expect-black-backdrop',action='store_true',
    help='Diagnose the previous release by reproducing its dark backdrop (failure-injection cases only).')
args=parser.parse_args()
dist=args.dist.resolve();out=args.out_dir.resolve();out.mkdir(parents=True,exist_ok=True)
url='http://arkzone.test/ArkZone/?scenePhase=.5'
# Some WebGL implementations can render a usable sprite while a backdrop
# upload supplies only black pixels. Simulate the fault on the background
# upload path only, leaving city art, sprite, textures and Qi VFX untouched.
broken_texture=r"""(() => {
  window.__qaBlackUploads=0;
  function substitute(im){
    if(!(im instanceof HTMLImageElement)||!(/\/art\/interior\/(cave\.webp|cave-portrait\.jpg)$/).test(new URL(im.src).pathname))return im;
    const c=document.createElement('canvas');c.width=im.naturalWidth;c.height=im.naturalHeight;
    const ctx=c.getContext('2d');ctx.fillStyle='black';ctx.fillRect(0,0,c.width,c.height);
    window.__qaBlackUploads++;return c;
  }
  for(const proto of [WebGLRenderingContext.prototype,WebGL2RenderingContext.prototype]){
    for(const key of ['texImage2D','texSubImage2D']){
      if(!Object.hasOwn(proto,key))continue;
      const original=proto[key];
      proto[key]=function(...args){return original.apply(this,args.map(substitute))}
    }
  }
})();"""
def mean_error(a,b,rect):
    return sum(ImageStat.Stat(ImageChops.difference(a.crop(rect),b.crop(rect))).mean)/3

def paint_proof(page,label,expect_black=False):
    host=page.locator('#interior-landscape');bg=host.locator('.interior-background');char=host.locator('.interior-meditator')
    shot=Image.open(io.BytesIO(page.screenshot(timeout=18000))).convert('RGB')
    shot.save(out/(label+'.png'))
    x,y,w,h=bg.evaluate('e=>{let r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height]}')
    hx,hy,hw,hh=host.evaluate('e=>{let r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height]}')
    cx,cy,cw,ch=char.evaluate('e=>{let r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height]}')
    name=bg.evaluate('e=>new URL(e.currentSrc).pathname.split("/").pop()')
    expected_name='cave-portrait.jpg' if hw<hh else 'cave.webp'
    assert name==expected_name,(name,expected_name,hw,hh)
    art=Image.open(dist/'art/interior'/name).convert('RGB')
    expected=art.transform(shot.size,Image.Transform.AFFINE,
        (art.width/w,0,-x*art.width/w,0,art.height/h,-y*art.height/h),resample=Image.Resampling.BILINEAR)
    # The cultivation HUD raises the seated figure in the desktop crop.
    # Verify a genuine unoccluded side of the backdrop, not the sprite's paint.
    backdrop=(round(hx+hw*.08),round(hy+hh*.18),round(min(cx-8,hx+hw*.36)),round(hy+hh*.35))
    assert backdrop[2]-backdrop[0]>=8,('no unobstructed backdrop sample',backdrop,cx,hw)
    error=mean_error(shot,expected,backdrop)
    intensity=sum(ImageStat.Stat(shot.crop(backdrop)).mean)/3
    if expect_black:
        assert intensity<10 and error>70,('old failure did not yield a black cave',name,intensity,error)
        return {'art':name,'backgroundMeanRGBError':round(error,2),'backgroundBrightness':round(intensity,2)}
    assert error<12,('cave is missing or visibly inaccurate despite ready reporting',label,name,error,intensity)
    assert bg.evaluate("e=>getComputedStyle(e).visibility==='visible'"),'cave DOM backing is hidden'
    # The seated sprite itself must also be captured, not just an opaque HUD.
    crop=(round(cx+cw*.28),round(cy+ch*.34),round(cx+cw*.72),round(cy+ch*.85))
    absent=mean_error(shot,expected,crop)
    left,top,right,bottom=map(round,(cx,cy,cx+cw,cy+ch))
    person=Image.open(dist/'art/interior/meditator.webp').convert('RGBA').resize((right-left,bottom-top),Image.Resampling.LANCZOS)
    expected.paste(person,(left,top),person)
    figure_error=mean_error(shot,expected,crop)
    assert figure_error<18 and absent>figure_error+5,('missing/incorrect seated sprite',label,figure_error,absent)
    return {'art':name,'backgroundMeanRGBError':round(error,2),'backgroundBrightness':round(intensity,2),
        'spriteMeanRGBError':round(figure_error,2),'absentSpriteMeanRGBError':round(absent,2)}

def play(browser,label,w,h,mode,inject):
    ctx=browser.new_context(viewport={'width':w,'height':h},device_scale_factor=1,
        has_touch=h>w,is_mobile=h>w,reduced_motion=args.motion)
    page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    if inject:page.add_init_script(broken_texture)
    def serve(route):
        rel=urlsplit(route.request.url).path.removeprefix('/ArkZone/').lstrip('/')
        file=dist/(rel or 'index.html')
        if file.is_file():route.fulfill(content_type=('text/javascript' if file.suffix=='.js' else guess_type(str(file))[0] or 'application/octet-stream'),body=file.read_bytes())
        else:route.fulfill(status=404,body='')
    page.route('http://arkzone.test/**',serve)
    def enter():
        world=page.locator('#landscape');world.focus()
        for _ in range(25):
            x,y,width=page.locator('.abode-plaque').evaluate("e=>{let r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2,innerWidth]}")
            if width*.13<x<width*.87:break
            page.keyboard.press('ArrowRight' if x>width/2 else 'ArrowLeft');page.wait_for_timeout(220)
        if h>w:page.touchscreen.tap(x,y)
        else:page.mouse.click(x,y)
        page.wait_for_timeout(450)
        if page.locator('#ark-app').get_attribute('data-view')!='abode':world.focus();page.keyboard.press('Enter')
        page.wait_for_function("document.querySelector('#ark-app').dataset.view==='abode' && document.querySelector('#interior-landscape').dataset.sceneAssets==='ready'",timeout=20000)
        page.wait_for_function("mode=>document.querySelector('#interior-landscape').dataset.renderer===mode",arg=mode,timeout=12000)
    try:
        page.goto(url+('&sceneRenderer=paint' if mode=='paint' else '&gpuQA=1'))
        page.wait_for_function("document.querySelector('#asset-loader').hidden",timeout=25000)
        enter()
        page.wait_for_timeout(400)
        result=paint_proof(page,label,args.expect_black_backdrop)
        result['renderer']=mode
        result['failedCaveUploads']=page.evaluate('window.__qaBlackUploads||0')
        if args.expect_black_backdrop:
            assert result['failedCaveUploads']>0,('fault not exercised',result)
        else:
            assert result['failedCaveUploads']==0,('new renderer still uploads the cave as a texture',result)
            # Exercise the game, not just a standalone renderer. Cultivation
            # must still tick, and the scene must remain visible through it.
            page.get_by_role('button',name='Cultivate',exact=True).click()
            page.wait_for_function("document.querySelector('#qi-progress').value>=1",timeout=8000)
            result['qi']=page.locator('#qi-progress').evaluate('e=>e.value')
            result['cultivating']=paint_proof(page,label+'-cultivating')
            if mode=='three':
                page.locator('.interior-webgl').evaluate("""e=>{const gl=e.getContext('webgl2');
                    const ext=gl.getExtension('WEBGL_lose_context');if(!ext)throw Error('no loss fixture');ext.loseContext()}""")
                page.wait_for_function("document.querySelector('#interior-landscape').dataset.renderer==='paint'",timeout=8000)
                result['contextLoss']=paint_proof(page,label+'-gpu-loss')
            page.get_by_role('button',name='Back to city').click()
            page.wait_for_function("document.querySelector('#ark-app').dataset.view==='city'")
            assert not errors,errors
        print('PASS',label,json.dumps(result),flush=True)
        return result
    finally:ctx.close()

cases=[('desktop-gpu',1919,970,'three',False),('phone-gpu',390,844,'three',False),
 ('desktop-broken-texture',1919,970,'three',True),('phone-broken-texture',390,844,'three',True),
 ('desktop-paint',1366,768,'paint',False),('phone-paint',390,844,'paint',False)]
results={}
with sync_playwright() as pw:
    browser=pw.chromium.launch(headless=True,executable_path=args.browser,
        args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    try:
        for case in cases:
            if case[0] not in args.case:continue
            if args.expect_black_backdrop and not case[-1]:continue
            results[case[0]]=play(browser,*case)
    finally:
        browser.close();(out/'interior-visibility.json').write_text(json.dumps(results,indent=2)+'\n',encoding='utf-8')
