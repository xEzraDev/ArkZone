"""Test the real renderer API in an isolated browser, not the demo UI.

Run: python tests/qi-aspects-browser.py [--browser CHROMIUM_EXECUTABLE]
Tests all three paths using the approved art and real project renderer.
All browser resources are fulfilled from explicitly listed local files.
"""
import argparse
import io
import os
from pathlib import Path
from PIL import Image, ImageChops, ImageStat
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--browser', default=os.environ.get('CHROMIUM_EXECUTABLE'))
args = parser.parse_args()
page_url = 'http://arkzone.test/'
fixture = """<!doctype html><html><head><link rel="stylesheet" href="/src/ui.css">
<style>html,body{background:#101820!important;margin:0}.qi-gauge{width:320px;--qi-mask-art:url('/mask.webp');--qi-frame-art:url('/frame.webp')}.qi-gauge::after{visibility:hidden}</style>
</head><body><div class="qi-gauge"><div class="qi-material-fallback"></div>
<progress id="qi-progress" value="0" max="60"></progress></div>
<script type="module">
import {mountQiBarVfx,QI_CAVITY} from '/src/qi-bar-vfx.mjs';
const gauge=document.querySelector('.qi-gauge'), progress=document.querySelector('#qi-progress');
const maskImage=new Image();maskImage.src='/mask.webp';await maskImage.decode();
const renderer=mountQiBarVfx(gauge,progress,{maskImage,aspect:'jade'});
window.qaRenderer=renderer;
window.qaSetFill=(n)=>{progress.value=n;const ratio=n/progress.max;
gauge.style.setProperty('--qi-fill-clip',(ratio<=0?100:ratio>=1?0:100*(1-QI_CAVITY.x-QI_CAVITY.w*ratio))+'%');
renderer.observe({qi:n,hasCultivated:true,realm:{name:'Mortal',qiPerSecond:1}},true)};
window.qaSetFill(0);
</script></body></html>"""
files = {
    '/src/ui.css': (ROOT/'src/ui.css', 'text/css'),
    '/src/qi-bar-vfx.mjs': (ROOT/'src/qi-bar-vfx.mjs','text/javascript'),
    '/src/qi-aspects.mjs': (ROOT/'src/qi-aspects.mjs','text/javascript'),
    '/src/qi-gain-vfx.mjs': (ROOT/'src/qi-gain-vfx.mjs','text/javascript'),
    '/src/render-quality.mjs': (ROOT/'src/render-quality.mjs','text/javascript'),
    '/mask.webp': (ROOT/'public/art/interior/qi-cavity-thin.webp','image/webp'),
    '/frame.webp': (ROOT/'public/art/interior/qi-frame-thin.webp','image/webp'),
}

def exercise(browser, mode):
    ctx = browser.new_context(viewport={'width': 400,'height': 200}, reduced_motion='reduce')
    page = ctx.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    def route(r):
        name = r.request.url.removeprefix(page_url)
        name = '/' + name.split('?',1)[0]
        if name == '/':
            r.fulfill(content_type='text/html',body=fixture)
        elif name in files:
            file, mime = files[name]
            r.fulfill(content_type=mime,body=file.read_bytes())
        else:
            r.fulfill(status=404,body='')
    page.route('http://arkzone.test/**',route)
    if mode == 'dom':
        page.add_init_script("HTMLCanvasElement.prototype.getContext=function(){return null}")
    if mode == 'canvas2d':
        page.add_init_script("const orig=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(t,...a){return String(t).includes('webgl')?null:orig.call(this,t,...a)}")
    def state():
        return page.locator('.qi-gauge').evaluate("g=>({aspect:g.dataset.qiAspect,renderer:g.dataset.qiRenderer,fill:Number(g.dataset.qiFill),target:Number(g.dataset.qiTarget),effect:g.dataset.qiEffect,value:document.querySelector('progress').value})")
    def shot():
        return Image.open(io.BytesIO(page.locator('.qi-gauge').screenshot())).convert('RGB')
    def color(im):
        w,h=im.size
        # Sample near the beginning of the filled, opaque core, away from meniscus.
        return ImageStat.Stat(im.crop((round(.20*w),round(.39*h),round(.38*w),round(.63*h)))).mean
    try:
        page.goto(page_url+('?gpuQA=1' if mode=='webgl' else ''))
        page.wait_for_function('Boolean(window.qaRenderer)')
        assert state()['renderer']==mode,state()
        initial=shot()
        assert page.evaluate("window.qaRenderer.setAspect('azure')")
        assert ImageChops.difference(initial,shot()).getbbox() is None,'empty gauge changed'
        page.evaluate("window.qaSetFill(30)")
        seen={}
        for key in ['jade','gold','azure','crimson','void']:
            assert page.evaluate('key=>window.qaRenderer.setAspect(key)',key)
            s=state()
            assert s=={'aspect':key,'renderer':mode,'fill':.5,'target':.5,'effect':'idle','value':30},s
            seen[key]=color(shot())
        assert seen['jade'][1]>seen['jade'][0],seen
        assert seen['gold'][0]>seen['gold'][2],seen
        assert seen['azure'][2]>seen['azure'][0],seen
        assert seen['crimson'][0]>seen['crimson'][2],seen
        assert seen['void'][2]>seen['void'][1],seen
        assert len({tuple(round(v) for v in c) for c in seen.values()})==5,seen
        assert page.evaluate("window.qaRenderer.setAspect('amber')") and state()['aspect']=='gold'
        assert not page.evaluate("window.qaRenderer.setAspect('constructor')") and state()['aspect']=='gold'
        if mode=='webgl':
            assert page.evaluate("""()=>{let gl=document.querySelector('.qi-fluid-vfx').getContext('webgl2');
                const ext=gl.getExtension('WEBGL_lose_context');if(!ext)return false;ext.loseContext();return true}""")
            page.wait_for_function("document.querySelector('.qi-gauge').dataset.qiRenderer==='canvas2d'")
            assert state()['aspect']=='gold' and state()['fill']==.5
            c=color(shot())
            assert c[0]>c[2],c
        page.evaluate("window.qaRenderer.reset()")
        assert page.evaluate("window.qaRenderer.setAspect('crimson')")
        page.evaluate("window.qaSetFill(30)")
        assert state()['aspect']=='crimson' and state()['effect']=='idle'
        page.evaluate("window.qaSetFill(0)")
        assert ImageChops.difference(initial,shot()).getbbox() is None
        assert page.evaluate("""()=>{window.qaRenderer.dispose();const g=document.querySelector('.qi-gauge');
            return !window.qaRenderer.setAspect('azure')&&!g.dataset.qiAspect&&!g.style.getPropertyValue('--qi-fallback-material')&&!g.querySelector('canvas')}""")
        assert not errors,errors
        print('PASS',mode,{key:[round(n,1) for n in rgb] for key,rgb in seen.items()},flush=True)
    finally:
        ctx.close()

with sync_playwright() as pw:
    browser=pw.chromium.launch(headless=True,executable_path=args.browser,
        args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    try:
        for mode in ['webgl','canvas2d','dom']:
            exercise(browser, mode)
    finally:
        browser.close()
