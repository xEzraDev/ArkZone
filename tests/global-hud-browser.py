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
      q=s=>document.querySelector(s),box=s=>r(q(s)),style=s=>getComputedStyle(q(s)),
      plate=getComputedStyle(q('.player-rail'),'::before'),bounds=box('.player-rail'),
      insets=[plate.left,plate.top,plate.right,plate.bottom].map(parseFloat);
      return {viewport:[innerWidth,innerHeight],rail:box('.player-rail'),dock:box('.bottom-rail'),
      avatar:box('.player-avatar'),title:box('.player-title'),realm:box('.realm-tag'),currency:box('#hud-spirit-stones'),icon:box('.spirit-stones-icon'),
      slots:[...q('.dock-slots').children].map(r),fonts:['.player-title','.realm-tag','#hud-spirit-stones'].map(s=>style(s).fontFamily),
      art:[plate.borderImageSource==='none'?plate.backgroundImage:plate.borderImageSource,style('.player-avatar').backgroundImage,
       style('.avatar-portrait').backgroundImage,getComputedStyle(q('.player-avatar'),'::after').backgroundImage,
       style('.spirit-stones-icon').backgroundImage,getComputedStyle(q('.bottom-rail'),'::before').borderImageSource,
       style('.dock-slots > span').backgroundImage],
      plate:{insets,insetBox:[insets[0],bounds[1]+insets[1],bounds[2]-insets[0]-insets[2],bounds[3]-insets[1]-insets[3]],
        border:parseFloat(plate.borderLeftWidth)||0,mode:plate.borderImageSource==='none'?'whole':'slices',
        bg:style('.player-rail').backgroundImage,background:style('.player-rail').backgroundColor},
      pointer:style('.dock-slots').pointerEvents,interactive:[...q('.bottom-rail').querySelectorAll('button,a,[tabindex]')].map(e=>e.id),
      full:q('#hud-spirit-stones-full').textContent, currencyTitle:q('#hud-spirit-stones').title, cultivation:q('#session-qi').textContent};}""")
    W,H=g['viewport'];top,bottom=g['rail'],g['dock']
    safe_top,safe_bottom=notch or (0,0)
    assert top[0]==bottom[0]==0 and top[2]==bottom[2]==W and abs(sum((bottom[1],bottom[3]))-H)<.65,g
    for key in ['title','realm','currency','icon']:
        x,y,w,h=g[key];assert x>=0 and x+w<=W+.65 and y>=safe_top-.65 and y+h<=top[1]+top[3]+.65,('clipped status',key,g)
    x,y,w,h=g['avatar'];assert abs(w-h)<.1 and w>=54 and x>=-2.1 and y>=safe_top-2.1,g
    assert abs((y+h/2)-(safe_top+(top[3]-safe_top)*.565))<.7,g
    assert y+h>top[1]+top[3],('avatar no longer overlaps panel silhouette',g)
    assert g['title'][0]>=x+w*.87 and g['title'][1]<g['realm'][1]<g['currency'][1],('wrong stacked status order',g)
    assert abs(g['realm'][0]-g['icon'][0])<.65 and g['realm'][0]>g['title'][0],('realm and crystal reference indent lost',g)
    ax,ay,aw,ah=g['plate']['insetBox'];scale=ah/305
    assert abs(ax+96*scale)<.1 and abs(ay+26*scale-safe_top)<.1,g
    assert abs(ay+249*scale-top[3])<.1,g
    if W<=520 and H>W:
        assert g['plate']['mode']=='whole' and abs(aw/ah-1472/305)<.003,g
        assert abs(aw/1472-W/1284)<.0002,('phone plate no longer proportional to reference',g)
        assert abs(g['title'][0]/W-210/1125)<.008,('name shifted away from original avatar edge',g)
        assert abs(g['realm'][0]/W-228/1125)<.008,('realm shifted away from original mockup',g)
        assert abs((x+w/2)/W-110/1125)<.012,g
    else:
        assert g['plate']['mode']=='slices' and abs(g['plate']['border']/ah-400/305)<.005,g
    assert g['plate']['background']=='rgba(0, 0, 0, 0)' and ay+ah>top[3]+4,g
    assert len(g['slots'])==4 and g['interactive']==['explore-entry'] and g['pointer']=='none',g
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
    hidden=page.add_style_tag(content='.player-avatar,.spirit-stones-icon,.dock-slots{visibility:hidden!important}')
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

def exact_phone_plate_pixels(page,g):
    # The source image is registered by its rectangular frame, not stretched
    # to an arbitrary header box. Compare real painted pixels to the exact
    # source projected at the measured scale, including transparent smoke
    # over the existing cave below the plate.
    if g['plate']['mode']!='whole':return None
    W,H=g['viewport'];x,y,w,h=g['plate']['insetBox']
    last=min(H,round(y+h+2));clip={'x':0,'y':0,'width':W,'height':last}
    def shot():return Image.open(io.BytesIO(page.screenshot(clip=clip,scale='css',timeout=20000))).convert('RGBA')
    profile=page.add_style_tag(content='.player-id{visibility:hidden!important}')
    try:
        dressed=shot()
        mask=page.add_style_tag(content='.player-rail::before{visibility:hidden!important}')
        try:bare=shot()
        finally:mask.evaluate('e=>e.remove()')
    finally:profile.evaluate('e=>e.remove()')
    original=Image.open(ROOT/'public/art/hud/bottom-rail.webp').convert('RGBA')
    # Like CSS image painting, rasterize the source at its destination
    # dimensions with antialiasing before clipping at the viewport edges.
    # The DOM retains subpixel registration; snapping the full destination
    # avoids sampling an aliased source at a subpixel phase on 320px phones.
    left,top,right,bottom=map(round,(x,y,x+w,y+h))
    over=Image.new('RGBA',(W,last))
    over.paste(original.resize((right-left,bottom-top),Image.Resampling.LANCZOS),(left,top))
    expected=Image.alpha_composite(bare,over)
    diff=ImageChops.difference(dressed.convert('RGB'),expected.convert('RGB'))
    mae=sum(ImageStat.Stat(diff).mean)/3
    assert mae<8.0,('top art differs from its natural reference projection',mae,g)
    # Real world shows through the overhanging plume's transparent gaps.
    start=round(g['rail'][3])+1
    delta=ImageChops.difference(dressed.convert('RGB'),bare.convert('RGB'))
    alpha=over.getchannel('A')
    fringe=list(zip(alpha.crop((0,start,W,last)).getdata(),delta.crop((0,start,W,last)).getdata()))
    holes=[rgb for a,rgb in fringe if a<=2];ink=[rgb for a,rgb in fringe if a>=150]
    assert len(holes)>50 and sum(max(rgb)<=4 for rgb in holes)/len(holes)>.95,('opaque strip behind smoke',len(holes),g)
    assert len(ink)>20 and sum(max(rgb)>8 for rgb in ink)/len(ink)>.65,('original smoke lost off-world edge',len(ink),g)
    return {'meanRGBError':round(mae,2),'worldThroughHoles':len(holes),'overhangSmoke':len(ink)}

def cave_layout(page):
    v=page.evaluate("""()=>{const b=s=>document.querySelector(s).getBoundingClientRect(),f=b('.interior-meditator'),
      g=b('.qi-gauge'),a=b('[data-action=cultivate]'),d=b('.bottom-rail'),back=b('#back-to-city'),header=b('.player-rail');
      return {center:Math.abs(f.x+f.width/2-g.x-g.width/2),gap:g.top-f.bottom,aspect:f.width/f.height,
      actionBottom:a.bottom,dockTop:d.top,backTop:back.top,headerBottom:header.bottom,actionW:a.width,actionH:a.height};}""")
    assert v['center']<=9 and v['gap']>=-.5 and abs(v['aspect']-530/580)<.001,v
    assert v['actionBottom']<=v['dockTop']+.65 and v['backTop']>=v['headerBottom']-.65 and v['actionW']<=156.1 and v['actionH']>=43.9,v
    return v

def amounts(page):
    # Watch the actual currency subtree: real cultivation and two paid
    # breakthroughs must not even rewrite an unchanged Spirit Stones label.
    page.evaluate("""()=>{window.__qaStoneMutations=[];
      new MutationObserver(es=>window.__qaStoneMutations.push(...es.map(e=>e.type)))
        .observe(document.querySelector('.spirit-stones-resource'),{subtree:true,attributes:true,childList:true,characterData:true});}""")
    page.get_by_role('button',name='Cultivate',exact=True).click()
    def view():
        return page.evaluate("""()=>{const e=id=>document.getElementById(id),n=e('qi-progress'),c=e('hud-spirit-stones'),q=e('session-qi');
          return {currency:[c.textContent,c.dataset.value,c.title,c.parentElement.title,e('hud-spirit-stones-full').textContent],
            qi:[q.dataset.value,q.textContent,e('qi-progress-text').textContent,n.value,n.max,n.getAttribute('aria-valuetext'),
              e('record-realm').textContent,e('qi-rate').textContent],stoneMutations:window.__qaStoneMutations.slice()};}""")
    def advance(ms):
        page.evaluate("""t=>{window.__qaQiClock=t;window.dispatchEvent(new Event('pageshow'))}""",ms)
    def state():
        result=view()
        assert result['currency']==['0','0','0 Spirit Stones','0 Spirit Stones','0 Spirit Stones'],result
        assert not result['stoneMutations'],result
        return result
    advance(999);assert state()['qi']==['0','Cultivation Qi: 0','0 / 60',0,60,'0 of 60 Qi','Mortal Realm','+10K/s Qi']
    advance(1000);assert state()['qi']==['10000','Cultivation Qi: 10,000','10K / 60',60,60,'10,000 of 60 Qi','Mortal Realm','+10K/s Qi']
    advance(2000);assert state()['qi']==['20000','Cultivation Qi: 20,000','20K / 60',60,60,'20,000 of 60 Qi','Mortal Realm','+10K/s Qi']
    page.get_by_role('button',name='Breakthrough',exact=True).press('Enter')
    assert state()['qi']==['19940','Cultivation Qi: 19,940','19.9K / 65',65,65,'19,940 of 65 Qi','Qi Gathering Realm I','+50K/s Qi']
    page.get_by_role('button',name='Breakthrough',exact=True).press('Enter')
    assert state()['qi']==['19875','Cultivation Qi: 19,875','19.8K / 90',90,90,'19,875 of 90 Qi','Qi Gathering Realm II','+60K/s Qi']
    return state()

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
        page.goto(URL+('?sceneRenderer=paint' if paint else '?gpuQA=1'),wait_until='domcontentloaded')
        page.wait_for_function("document.querySelector('#asset-loader').hidden",timeout=30000)
        if notch:
            page.add_style_tag(content=f':root{{--safe-t:{notch[0]}px;--safe-b:{notch[1]}px}}')
        city=hud_geometry(page,notch)
        assert city['full']==city['currencyTitle']=='0 Spirit Stones' and city['cultivation']=='Cultivation Qi: 0'
        enter(page)
        renderer='paint' if paint else 'three'
        page.wait_for_function("r=>document.querySelector('#interior-landscape').dataset.renderer===r",arg=renderer,timeout=30000)
        cave=hud_geometry(page,notch)
        assert cave['full']=='0 Spirit Stones' and cave['currencyTitle']=='0 Spirit Stones'
        assert cave['slots']==city['slots'] and cave['avatar']==city['avatar'],('HUD differs across scenes',name)
        layout=cave_layout(page)
        shot=visibility_pixels(page,cave)
        top_proof=exact_phone_plate_pixels(page,cave)
        if out:shot.save(out/(name+'-abode.png'))
        proof=amounts(page) if name=='desktop' else None
        if out and proof:page.screenshot(path=out/(name+'-qi-compact.png'),scale='css')
        page.get_by_role('button',name='Back to city').click()
        assert page.locator('#ark-app').get_attribute('data-view')=='city'
        if proof:
            page.evaluate("window.__qaQiClock=3000;window.dispatchEvent(new Event('pageshow'))")
            assert page.locator('#session-qi').get_attribute('data-value')=='79875'
            assert page.locator('#hud-spirit-stones').inner_text()=='0'
            assert page.locator('#hud-spirit-stones').get_attribute('title')=='0 Spirit Stones'
            assert not page.evaluate('window.__qaStoneMutations')
        assert not errors,errors
        print('PASS',name,'avatar',cave['avatar'],'slots',cave['slots'][0],'layout',layout,'Qi',proof,'topPlateProof',top_proof,flush=True)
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
