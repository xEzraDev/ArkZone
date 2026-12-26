"""New global HUD acceptance against the actual in-memory production bundle.

Run: python tests/global-hud-browser.py [--out-dir /path/to/qa]
No local generated Pages files or game state are modified.
"""
import argparse
import base64
import io
import json
import mimetypes
import os
import subprocess
from pathlib import Path
from urllib.parse import unquote,urlparse
from PIL import Image,ImageChops,ImageStat
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1]
URL='http://arkzone.test/ArkZone/'
def built_files():
    js="""import {build} from 'vite';const result=await build({base:'./',logLevel:'silent',build:{write:false}});
const files={};for(const f of result.output)files[f.fileName]=Buffer.from(f.type==='chunk'?f.code:f.source).toString('base64');
console.log(JSON.stringify(files));"""
    bundle=json.loads(subprocess.check_output(['node','--input-type=module','-e',js],cwd=ROOT))
    files={k:base64.b64decode(v) for k,v in bundle.items()}
    entry,=[k for k in files if k.startswith('assets/index-') and k.endswith('.js')]
    needle=b'now:()=>performance.now()'
    assert files[entry].count(needle)==1,'update the real engine clock fixture'
    files[entry]=files[entry].replace(needle,b'now:()=>window.__qaQiClock')
    for p in (ROOT/'public').rglob('*'):
        if p.is_file():files[p.relative_to(ROOT/'public').as_posix()]=p.read_bytes()
    return files

def enter(page):
    page.locator('#landscape').focus()
    for _ in range(30):
        x,w=page.locator('.abode-plaque').evaluate("e=>{let r=e.getBoundingClientRect();return [r.x+r.width/2,innerWidth]}")
        if w*.13<x<w*.87:break
        page.keyboard.press('ArrowRight' if x>w/2 else 'ArrowLeft');page.wait_for_timeout(140)
    else:raise AssertionError('Abode was not reached')
    page.keyboard.press('Enter')
    page.wait_for_function("""()=>document.querySelector('#ark-app').dataset.view==='abode'
      && document.querySelector('#interior-landscape').dataset.sceneAssets==='ready'""",timeout=30000)

def hud_geometry(page,notch):
    g=page.evaluate("""()=>{const r=e=>{const b=e.getBoundingClientRect();return [b.x,b.y,b.width,b.height]},
      q=s=>document.querySelector(s),box=s=>r(q(s)),style=s=>getComputedStyle(q(s));
      return {viewport:[innerWidth,innerHeight],rail:box('.player-rail'),dock:box('.bottom-rail'),
      avatar:box('.player-avatar'),title:box('.player-title'),realm:box('.realm-tag'),qi:box('#hud-qi'),icon:box('.qi-icon'),
      slots:[...q('.dock-slots').children].map(r),fonts:['.player-title','.realm-tag','#hud-qi'].map(s=>style(s).fontFamily),
      art:[getComputedStyle(q('.player-rail'),'::before').borderImageSource,style('.player-avatar').backgroundImage,
       style('.avatar-portrait').backgroundImage,getComputedStyle(q('.player-avatar'),'::after').backgroundImage,
       style('.qi-icon').backgroundImage,getComputedStyle(q('.bottom-rail'),'::before').borderImageSource,
       style('.dock-slots > span').backgroundImage],
      pointer:style('.dock-slots').pointerEvents,interactive:q('.bottom-rail').querySelectorAll('button,a,[tabindex]').length,
      full:q('#hud-qi-full').textContent};}""")
    W,H=g['viewport'];top,bottom=g['rail'],g['dock']
    safe_top,safe_bottom=notch or (0,0)
    assert top[0]==bottom[0]==0 and top[2]==bottom[2]==W and abs(sum((bottom[1],bottom[3]))-H)<.65,g
    for key in ['title','realm','qi','icon']:
        x,y,w,h=g[key];assert x>=0 and x+w<=W+.65 and y>=safe_top-.65 and y+h<=top[1]+top[3]+.65,('clipped status',key,g)
    x,y,w,h=g['avatar'];assert abs(w-h)<.1 and w>=54 and x>=0 and y>=safe_top-2.1,g
    assert g['title'][0]>=x+w-1 and g['title'][1]<g['realm'][1]<g['qi'][1],('wrong stacked status order',g)
    assert len(g['slots'])==4 and g['interactive']==0 and g['pointer']=='none',g
    for x,y,w,h in g['slots']:
        assert abs(w-h)<.1 and x>=-.1 and x+w<=W+.1 and y>=bottom[1]-.65 and y+h<=H-safe_bottom+.65,('misplaced/noncircular slot',g)
    center=lambda r:r[0]+r[2]/2
    gaps=[center(b)-center(a) for a,b in zip(g['slots'],g['slots'][1:])]
    assert max(gaps)-min(gaps)<.65 and gaps[0]>=g['slots'][0][2]-.1,('uneven dock slots',g)
    assert all(f.startswith('ComicNeueSansID') for f in g['fonts']),g
    for url,name in zip(g['art'],['bottom-rail.webp','circle.webp','meditator.webp','circle-empty.webp','spirit-stones.webp','bottom-rail.webp','circle.webp']):
        assert name in url,('missing requested HUD artwork',url,name)
    return g

def visibility_pixels(page,g):
    # Inspect actual screenshot pixels of the source ring and icon. Slots
    # are decorative art, not white outlined holes or hidden HTML elements.
    def shot():return Image.open(io.BytesIO(page.screenshot(scale='css',animations='allow',timeout=20000))).convert('RGB')
    image=shot()
    hidden=page.add_style_tag(content='.player-avatar,.qi-icon,.dock-slots{visibility:hidden!important}')
    try:bare=shot()
    finally:hidden.evaluate('e=>e.remove()')
    diff=ImageChops.difference(image,bare)
    for rect in [g['avatar'],g['icon'],*g['slots']]:
        x,y,w,h=rect;box=tuple(round(t) for t in [x,y,x+w,y+h])
        changed=sum(max(v)>10 for v in diff.crop(box).getdata())/(max(1,round(w)*round(h)))
        assert changed>.10,('HUD art is not actually visible',rect,changed)
    for x,y,w,h in g['slots']:
        box=tuple(round(t) for t in [x+w*.40,y+h*.4,x+w*.60,y+h*.6])
        assert sum(ImageStat.Stat(image.crop(box)).mean)/3<90,('empty circle missing charcoal fill',box)
    return image

def cave_layout(page):
    v=page.evaluate("""()=>{const b=s=>document.querySelector(s).getBoundingClientRect(),f=b('.interior-meditator'),
      g=b('.qi-gauge'),a=b('[data-action=cultivate]'),d=b('.bottom-rail'),back=b('#back-to-city'),header=b('.player-rail');
      return {center:Math.abs(f.x+f.width/2-g.x-g.width/2),gap:g.top-f.bottom,aspect:f.width/f.height,
      actionBottom:a.bottom,dockTop:d.top,backTop:back.top,headerBottom:header.bottom,actionW:a.width,actionH:a.height};}""")
    assert v['center']<=9 and v['gap']>=-.5 and abs(v['aspect']-530/580)<.001,v
    assert v['actionBottom']<=v['dockTop']+.65 and v['backTop']>=v['headerBottom']-.65 and v['actionW']<=156.1 and v['actionH']>=43.9,v
    return v

def amounts(page):
    page.get_by_role('button',name='Cultivate',exact=True).click()
    def view():
        return page.evaluate("""()=>{const e=id=>document.getElementById(id),n=e('qi-progress'),q=e('hud-qi');
          return [q.textContent,q.dataset.value,q.title,e('hud-qi-full').textContent,e('qi-progress-text').textContent,
             n.value,n.max,n.getAttribute('aria-valuetext'),e('record-realm').textContent,e('qi-rate').textContent]}""")
    def advance(ms):
        page.evaluate("""t=>{window.__qaQiClock=t;window.dispatchEvent(new Event('pageshow'))}""",ms)
    advance(999000);assert view()[:4]==['999','999','999 Qi','999 Qi'],view()
    advance(1000000);assert view()[:8]==['1K','1000','1,000 Qi','1,000 Qi','1K / 60',60,60,'1,000 of 60 Qi'],view()
    advance(1500000);assert view()[:4]==['1.5K','1500','1,500 Qi','1,500 Qi'],view()
    page.get_by_role('button',name='Breakthrough',exact=True).press('Enter')
    assert view()[8:]==['Breath Gathering','+2/s Qi'],view()
    page.get_by_role('button',name='Breakthrough',exact=True).press('Enter')
    assert view()==['1.1K','1140','1,140 Qi','1,140 Qi','1.1K / 1.2K',1140,1200,'1,140 of 1,200 Qi','Jade Foundation','+4/s Qi'],view()
    return view()

def play(browser,files,name,w,h,paint,notch,out):
    page=browser.new_page(viewport={'width':w,'height':h},device_scale_factor=1,is_mobile=h>w,
        has_touch=h>w,reduced_motion='reduce')
    page.add_init_script('window.__qaQiClock=0')
    errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    def route(r):
        path=unquote(urlparse(r.request.url).path)
        name=path.removeprefix('/ArkZone/').lstrip('/') or 'index.html'
        if name not in files:return r.fulfill(status=404,body='')
        mime={'js':'application/javascript','css':'text/css','html':'text/html'}.get(name.split('.')[-1]) or mimetypes.guess_type(name)[0] or 'application/octet-stream'
        r.fulfill(content_type=mime,body=files[name])
    page.route('http://arkzone.test/**',route)
    try:
        page.goto(URL+('?sceneRenderer=paint' if paint else ''),wait_until='domcontentloaded')
        page.wait_for_function("document.querySelector('#asset-loader').hidden",timeout=30000)
        if notch:
            page.add_style_tag(content=f':root{{--safe-t:{notch[0]}px;--safe-b:{notch[1]}px}}')
        city=hud_geometry(page,notch)
        assert city['full']=='0 Qi'
        enter(page)
        renderer='paint' if paint else 'three'
        page.wait_for_function("r=>document.querySelector('#interior-landscape').dataset.renderer===r",arg=renderer,timeout=30000)
        cave=hud_geometry(page,notch)
        assert cave['slots']==city['slots'] and cave['avatar']==city['avatar'],('HUD differs across scenes',name)
        layout=cave_layout(page)
        shot=visibility_pixels(page,cave)
        if out:shot.save(out/(name+'-abode.png'))
        proof=amounts(page) if name=='desktop' else None
        if out and proof:page.screenshot(path=out/(name+'-qi-compact.png'),scale='css')
        page.get_by_role('button',name='Back to city').click()
        assert page.locator('#ark-app').get_attribute('data-view')=='city'
        assert not errors,errors
        print('PASS',name,'avatar',cave['avatar'],'slots',cave['slots'][0],'layout',layout,'Qi',proof,flush=True)
    finally:page.close()

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--browser',default=os.environ.get('CHROMIUM_EXECUTABLE'))
    p.add_argument('--out-dir',type=Path)
    p.add_argument('--case',nargs='*',default=['desktop','phone','small-phone','notch','compact'])
    args=p.parse_args();out=args.out_dir
    if out:out.mkdir(parents=True,exist_ok=True)
    files=built_files()
    with sync_playwright() as pw:
        b=pw.chromium.launch(headless=True,executable_path=args.browser,
            args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
        try:
            for case in [('desktop',1366,768,False,None),('phone',390,844,False,None),
                         ('small-phone',320,568,True,None),('notch',390,844,True,(47,34)),('compact',568,320,True,None)]:
                if case[0] in args.case:play(b,files,*case,out)
        finally:b.close()
