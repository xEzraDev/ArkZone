"""Actual ArkZone Character Panel: real avatar button, safe-area layout, paid
stats, lazy artwork, renderer suspension, exact static city/session return.
In-memory source production build; only engine clock callback is substituted.
Headless Chromium phone/safe-area emulation is not physical iOS testing.
"""
import argparse,base64,json,mimetypes,os,subprocess
from pathlib import Path
from urllib.parse import unquote,urlparse
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1];URL='http://arkzone.test/ArkZone/'

def files_from_source():
    js="""import {build} from 'vite';const r=await build({base:'./',logLevel:'silent',build:{write:false}});let o={};for(const f of r.output)o[f.fileName]=Buffer.from(f.type==='chunk'?f.code:f.source).toString('base64');console.log(JSON.stringify(o));"""
    files={k:base64.b64decode(v) for k,v in json.loads(subprocess.check_output(['node','--input-type=module','-e',js],cwd=ROOT)).items()}
    entry,=[k for k in files if k.startswith('assets/index-') and k.endswith('.js')];needle=b'now:()=>performance.now()';assert files[entry].count(needle)==1
    files[entry]=files[entry].replace(needle,b'now:()=>window.__characterClock')
    for p in (ROOT/'public').rglob('*'):
        if p.is_file():files[p.relative_to(ROOT/'public').as_posix()]=p.read_bytes()
    return files

STATS=[(100,10,5)]
for i in range(1,81):
    pct=20 if (i-1)%10==0 else 10
    STATS.append(tuple(n+max(1,(n*pct+50)//100) for n in STATS[-1]))
ROMAN=['I','II','III','IV','V','VI','VII','VIII','IX','X']
REALMS=['Mortal Realm']+[name+' Realm '+stage for name in ['Qi Gathering','Foundation Establishment','Golden Core','Soul Formation','Void Amalgamation','Body Integration','Tribulation Transcendent','Mahayana'] for stage in ROMAN]

def compact(n):
    for unit,suffix in [(10**15,'Qa'),(10**12,'T'),(10**9,'B'),(10**6,'M'),(10**3,'K')]:
        if n>=unit:
            d=n%unit//(unit//10);return str(n//unit)+(f'.{d}' if d else '')+suffix
    return str(n)

PROBE="""([safe])=>{Object.defineProperty(navigator,'deviceMemory',{configurable:true,get:()=>2});Object.defineProperty(navigator,'hardwareConcurrency',{configurable:true,get:()=>4});window.__characterClock=0;window.__characterPerf={contexts:0,draws:{},clears:{},raf:0};
addEventListener('DOMContentLoaded',()=>{for(const [k,v] of Object.entries(safe))document.documentElement.style.setProperty('--safe-'+k,v+'px')});
const cls=c=>c.classList.contains('interior-webgl')?'interior':c.classList.contains('qi-fluid-vfx')?'fluid':c.classList.contains('qi-gain-vfx')?'particles':c.classList.contains('abode-webgl')?'city':'other';
const ctx=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(k,...a){if(String(k).includes('webgl'))window.__characterPerf.contexts++;return ctx.call(this,k,...a)};
const raf=requestAnimationFrame.bind(window);window.requestAnimationFrame=f=>raf(t=>{window.__characterPerf.raf++;return f(t)});
for(const C of [WebGLRenderingContext,WebGL2RenderingContext])if(C)for(const m of ['drawElements','drawArrays']){const f=C.prototype[m];if(f)C.prototype[m]=function(...a){const z=cls(this.canvas),p=window.__characterPerf.draws;p[z]=(p[z]||0)+1;return f.apply(this,a)}}
const clear=CanvasRenderingContext2D.prototype.clearRect;CanvasRenderingContext2D.prototype.clearRect=function(...a){const z=cls(this.canvas),p=window.__characterPerf.clears;p[z]=(p[z]||0)+1;return clear.call(this,...a)};
}"""

def state(pg):
    return pg.evaluate("""()=>{const e=id=>document.getElementById(id),p=e('character-panel'),root=e('ark-app'),city=e('city-lobby'),land=e('landscape'),room=e('interior-landscape'),inter=e('abode-interior'),hp=e('character-hp'),img=e('character-standing'),q=e('qi-progress'),g=q.parentElement,avatar=e('open-character'),back=e('back-from-character');
    const box=n=>{if(!n)return null;const r=n.getBoundingClientRect();return [r.x,r.y,r.width,r.height]},txt=id=>e(id).textContent,vis=n=>!!n&&!n.hidden&&n.getClientRects().length>0&&getComputedStyle(n).visibility!=='hidden',canvas=c=>c?c.width*c.height:0,rangeBox=n=>{const r=document.createRange();r.selectNodeContents(n);const b=r.getBoundingClientRect();return [b.x,b.y,b.width,b.height]};
    return {view:root.dataset.view,focus:document.activeElement?.id,expanded:avatar.getAttribute('aria-expanded'),panelHidden:p.hidden,modal:p.getAttribute('aria-modal'),railInert:avatar.closest('header').inert,cityInert:city.inert,abodeInert:inter.inert,abodeHidden:inter.hidden,cityRect:box(land.querySelector('.city-original-art')),cityScroll:Math.max(0,land.getBoundingClientRect().x-land.querySelector('.city-scroll-content').getBoundingClientRect().x),cityReach:Math.max(0,land.querySelector('.city-scroll-content').getBoundingClientRect().width-land.getBoundingClientRect().width),phase:land.dataset.phase??null,cityRenderer:land.dataset.renderer,interiorRenderer:room.dataset.renderer,
      cityPixels:canvas(land.querySelector('.abode-webgl')),interiorPixels:canvas(room.querySelector('.interior-webgl')),fluidPixels:canvas(g.querySelector('.qi-fluid-vfx')),particlesPixels:canvas(g.querySelector('.qi-gain-vfx')),interiorEffect:room.dataset.breakthroughVfx,qiEffect:g.dataset.qiEffect,qMaskBytes:Number(g.dataset.qiMaskBytes||0),
      realm:txt('character-realm'),hudRealm:txt('record-realm'),hudHp:txt('record-hp'),hp:[hp.value,hp.max,Number(hp.dataset.value),Number(hp.dataset.max)],hpExact:hp.getAttribute('aria-valuetext'),hpText:txt('character-hp-display'),attack:txt('character-attack'),attackExact:txt('character-attack-full'),attackVal:Number(e('character-attack').dataset.value),defense:txt('character-defense'),defenseExact:txt('character-defense-full'),defenseVal:Number(e('character-defense').dataset.value),currency:Number(e('hud-spirit-stones').dataset.value),qi:Number(e('session-qi').dataset.value),rate:Number(e('qi-rate').dataset.value),required:Number(q.dataset.requiredQi),test:root.dataset.qiTestMode,
      screen:[innerWidth,innerHeight],document:[document.documentElement.scrollWidth,document.documentElement.scrollHeight],panel:box(p),avatar:box(avatar),back:box(back),title:rangeBox(e('character-name')),realmBox:rangeBox(e('character-realm')),figure:box(p.querySelector('.character-figure')),slot:box(e('character-portrait-slot')),image:box(img),natural:img?[img.naturalWidth,img.naturalHeight]:null,fit:img?getComputedStyle(img).objectFit:null,attrs:box(p.querySelector('.character-attributes')),bar:box(hp),hpNum:box(e('character-hp-display')),atkRow:box(e('character-attack').closest('div')),defRow:box(e('character-defense').closest('div')),art:e('character-portrait-slot').dataset.artState,retry:vis(e('character-portrait-retry')),characterCanvases:p.querySelectorAll('canvas').length,perf:window.__characterPerf};}""")

def stats(s,idx):
    hp,atk,df=STATS[idx];assert s['hudRealm']==s['realm']==REALMS[idx],s
    assert s['hp']==[hp,hp,hp,hp] and s['hpExact']==f'{hp:,} of {hp:,} HP' and s['hpText']==f'{compact(hp)} / {compact(hp)}' and s['hudHp']==f'{hp:,} / {hp:,}',s
    assert (s['attackVal'],s['defenseVal'])==(atk,df) and s['attack']==compact(atk) and s['defense']==compact(df) and s['attackExact']==f'{atk:,}' and s['defenseExact']==f'{df:,}',s
    assert s['currency']==0 and s['test']=='true',s

def inside(rect,limits,tol=1):
    assert rect is not None,rect
    x,y,w,h=rect;lx,ly,lw,lh=limits
    return w>0 and h>0 and x>=lx-tol and y>=ly-tol and x+w<=lx+lw+tol and y+h<=ly+lh+tol

def layout(s,safe,loaded=True):
    w,h=s['screen'];bounds=[safe['l'],safe['t'],w-safe['l']-safe['r'],h-safe['t']-safe['b']]
    assert s['view']=='character' and not s['panelHidden'] and s['modal']=='true' and s['expanded']=='true',s
    assert s['railInert'] and s['cityInert'] and s['abodeInert'] and s['document']==s['screen'],s
    assert s['characterCanvases']==0 and min(s['back'][2:])>=44,s
    for key in ['back','title','realmBox','figure','slot','attrs','bar','hpNum','atkRow','defRow']:assert inside(s[key],bounds),(key,s)
    xx,yy,ww,hh=s['title'];bx,by,bw,bh=s['back'];assert xx>=bx+bw-1 or yy>=by+bh-1 or yy+hh<=by+1 or xx+ww<=bx+1,('back covers name',s)
    if loaded:
        assert s['art']=='ready' and s['natural']==[480,1152] and s['fit']=='contain',s
        assert inside(s['image'],s['slot']) and abs(s['image'][2]/s['image'][3]-480/1152)<.015,('portrait distorted',s)
    if w<h:
        assert s['slot'][1]>=s['realmBox'][1]+s['realmBox'][3]-1 and s['slot'][1]+s['slot'][3]<=s['attrs'][1]+1,('portrait overlap',s)
        ratio=s['slot'][3]/bounds[3];assert .47<=ratio<=.59,('portrait scale',ratio,s)
    else:assert s['slot'][0]+s['slot'][2]<=s['attrs'][0]+1,('landscape figure/stat overlap',s)
    assert s['bar'][3]<=12 and s['hpNum'][1]+s['hpNum'][3]<=s['bar'][1]+1,s

def tap(pg,selector,mobile=False):
    loc=pg.locator(selector);r=loc.bounding_box();assert r is not None,selector
    x=r['x']+r['width']/2;y=r['y']+r['height']/2
    assert loc.evaluate('(e,p)=>e.contains(document.elementFromPoint(...p))',[x,y]),selector
    if mobile:pg.touchscreen.tap(x,y)
    else:pg.mouse.click(x,y)

def open_panel(pg,mobile=False):
    tap(pg,'#open-character',mobile);pg.wait_for_function("document.querySelector('#ark-app').dataset.view==='character'");assert state(pg)['focus']=='back-from-character'

def close_panel(pg,mobile=False,keyboard=False,expected='city'):
    if keyboard:pg.keyboard.press('Escape')
    else:tap(pg,'#back-from-character',mobile)
    pg.wait_for_function("v=>document.querySelector('#ark-app').dataset.view===v",arg=expected)
    s=state(pg);assert s['focus']=='open-character' and s['expanded']=='false' and s['panelHidden'] and not s['railInert'],s;return s

def enter(pg):
    pg.locator('#landscape').focus()
    for _ in range(30):
        x=pg.locator('.abode-plaque').evaluate('e=>{const r=e.getBoundingClientRect();return r.x+r.width/2}');w=pg.evaluate('innerWidth')
        if 8<x<w-8:break
        pg.keyboard.press('ArrowRight' if x>w/2 else 'ArrowLeft');pg.wait_for_timeout(120)
    else:raise AssertionError('Abode not reachable')
    pg.keyboard.press('Enter');pg.wait_for_function("document.querySelector('#ark-app').dataset.view==='abode'&&document.querySelector('#interior-landscape').dataset.sceneAssets==='ready'",timeout=30000)

def advance(pg,seconds):pg.evaluate("s=>{window.__characterClock+=s*1000;window.dispatchEvent(new Event('pageshow'))}",seconds)

def idle_metrics(pg,ms=1000):
    return pg.evaluate("""ms=>new Promise(resolve=>{const a=JSON.parse(JSON.stringify(window.__characterPerf));setTimeout(()=>{const b=window.__characterPerf,d={};for(const k of ['draws','clears']){d[k]={};for(const n of new Set([...Object.keys(a[k]),...Object.keys(b[k])]))d[k][n]=(b[k][n]||0)-(a[k][n]||0)}resolve({...d,raf:b.raf-a.raf,contexts:b.contexts-a.contexts})},ms)})""",ms)

def no_hidden_work(d):
    assert not d['contexts'] and all(d['draws'].get(n,0)==0 for n in ['city','interior','fluid']) and all(d['clears'].get(n,0)==0 for n in ['fluid','particles']),d

def run(browser,label,w,h,gpu,safe,fail_art,full_ladder,files,out):
    mobile=w<h;ctx=browser.new_context(viewport={'width':w,'height':h},device_scale_factor=2 if mobile else 1,is_mobile=mobile,has_touch=mobile,reduced_motion='reduce' if label=='compact' else 'no-preference');pg=ctx.new_page();errors=[];requests=[];held=[];pg.on('pageerror',lambda e:errors.append(str(e)))
    pg.add_init_script('('+PROBE+')('+json.dumps([safe])+')')
    def fulfill(r,n):
        data=files.get(n);r.fulfill(status=200 if data is not None else 404,body=data or b'',headers={'Cache-Control':'no-store'},content_type='text/javascript' if n.endswith('.js') else mimetypes.guess_type(n)[0] or 'application/octet-stream')
    def route(r):
        n=unquote(urlparse(r.request.url).path.removeprefix('/ArkZone/')).lstrip('/') or 'index.html'
        if n=='art/character/standing.webp':
            requests.append(n)
            if len(requests)==1:
                if fail_art:r.fulfill(status=404,body=b'',headers={'Cache-Control':'no-store'});return
                held.append(r);return
        fulfill(r,n)
    pg.route(URL+'**',route)
    try:
        pg.goto(URL+'?scenePhase=.5&sceneCycle=600'+('&gpuQA=1' if gpu else '&sceneRenderer=paint&qiRenderer=canvas2d'));pg.wait_for_function("document.querySelector('#asset-loader').hidden&&document.querySelector('#landscape').dataset.sceneAssets==='ready'",timeout=45000)
        assert not requests,'standing portrait blocked startup';before=state(pg);assert before['cityRenderer']=='static' and before['phase'] is None and before['cityPixels']==0
        if not before['cityReach']:
            pg.locator('#landscape').focus();pg.keyboard.press('ArrowRight');pg.wait_for_timeout(100);assert state(pg)['cityRect']==before['cityRect']
        stats(before,0);assert min(before['avatar'][2:])>=44,before
        open_panel(pg,mobile);pg.wait_for_function("document.querySelector('#character-portrait-slot').dataset.artState==='loading'||document.querySelector('#character-portrait-slot').dataset.artState==='error'")
        loading=state(pg);stats(loading,0);layout(loading,safe,False);assert requests==['art/character/standing.webp'],requests
        if fail_art:
            pg.wait_for_function("document.querySelector('#character-portrait-slot').dataset.artState==='error'");assert state(pg)['retry'];pg.screenshot(path=out/f'{label}-portrait-error.png',scale='css',timeout=90000);tap(pg,'#character-portrait-retry',mobile)
        else:
            assert len(held)==1;fulfill(held.pop(),'art/character/standing.webp')
        pg.wait_for_function("document.querySelector('#character-portrait-slot').dataset.artState==='ready'",timeout=15000)
        first=state(pg);stats(first,0);layout(first,safe);assert first['slot']==loading['slot'] and first['attrs']==loading['attrs'],('portrait layout shifted on decode',loading,first)
        pg.screenshot(path=out/f'{label}-initial.png',scale='css',timeout=90000)
        if label=='phone':
            rotated_safe=dict(t=0,r=44,b=21,l=44);pg.set_viewport_size({'width':844,'height':390});pg.evaluate("s=>{for(const [k,v] of Object.entries(s))document.documentElement.style.setProperty('--safe-'+k,v+'px')}",rotated_safe);pg.wait_for_timeout(180);layout(state(pg),rotated_safe);pg.screenshot(path=out/'phone-rotated.png',scale='css',timeout=90000)
            pg.set_viewport_size({'width':w,'height':h});pg.evaluate("s=>{for(const [k,v] of Object.entries(s))document.documentElement.style.setProperty('--safe-'+k,v+'px')}",safe);pg.wait_for_timeout(180);layout(state(pg),safe)
        if gpu:assert first['cityPixels']<=4 and first['perf']['contexts']==before['perf']['contexts'],first
        idle=idle_metrics(pg);no_hidden_work(idle);pg.keyboard.press('Tab');assert state(pg)['focus']=='back-from-character';pg.keyboard.press('Shift+Tab');assert state(pg)['focus']=='back-from-character'
        returned=close_panel(pg,mobile,keyboard=not mobile);pg.wait_for_timeout(180);after=state(pg)
        assert max(abs(a-b) for a,b in zip(after['cityRect'],before['cityRect']))<1.1 and abs(after['cityScroll']-before['cityScroll'])<=1 and after['phase'] is None,(before,after)
        # Keyboard activation is real; only the original portrait request is used.
        pg.locator('#open-character').focus();pg.keyboard.press('Enter');pg.wait_for_function("document.querySelector('#ark-app').dataset.view==='character'");assert state(pg)['art']=='ready';close_panel(pg,mobile,keyboard=True);assert len(requests)==(2 if fail_art else 1),requests
        enter(pg);pg.wait_for_function("r=>document.querySelector('#interior-landscape').dataset.renderer===r",arg='three' if gpu else 'paint',timeout=30000)
        tap(pg,'[data-action=cultivate]',mobile);advance(pg,1);pg.wait_for_function("Number(document.querySelector('#session-qi').dataset.value)===10000");pg.wait_for_timeout(650);tap(pg,'[data-action=breakthrough]',mobile);pg.wait_for_function("document.querySelector('#record-realm').textContent==='Qi Gathering Realm I'")
        open_panel(pg,mobile);paid=state(pg);stats(paid,1);layout(paid,safe);assert paid['qi']==9940 and paid['interiorEffect']=='idle' and paid['qiEffect']=='idle' and paid['interiorPixels']<=4 and paid['fluidPixels']<=1 and paid['particlesPixels']<=1,paid
        advance(pg,2);growing=state(pg);stats(growing,1);assert growing['qi']==109940,growing
        quiet=idle_metrics(pg,4600 if gpu else 1000);no_hidden_work(quiet);parked=state(pg)
        if gpu:assert parked['interiorPixels']==0 and parked['qMaskBytes']==0,parked
        back=close_panel(pg,mobile,keyboard=False,expected='abode');assert back['qi']==109940 and back['interiorEffect']=='idle' and back['qiEffect']=='idle',back
        pg.wait_for_function("r=>document.querySelector('#interior-landscape').dataset.renderer===r",arg='three' if gpu else 'paint',timeout=30000)
        tap(pg,'[data-action=breakthrough]',mobile);pg.wait_for_function("document.querySelector('#record-realm').textContent==='Qi Gathering Realm II'");open_panel(pg,mobile);minor=state(pg);stats(minor,2);layout(minor,safe);assert minor['qi']==109875,minor
        pg.screenshot(path=out/f'{label}-minor.png',scale='css',timeout=90000);close_panel(pg,mobile,keyboard=True,expected='abode')
        ladder=None
        if full_ladder:
            # Every remaining transition invokes the actual native action
            # button/engine. The independent expected curve lives in this test.
            pay_range="""([start,end])=>{const e=id=>document.getElementById(id),b=document.querySelector('[data-action=breakthrough]'),rows=[];for(let i=start;i<end;i++){let bal=Number(e('session-qi').dataset.value),cost=Number(e('qi-progress').dataset.requiredQi),rate=Number(e('qi-rate').dataset.value);if(bal<cost){window.__characterClock+=Math.ceil((cost-bal)/rate)*1000;window.dispatchEvent(new Event('pageshow'))}if(b.hidden)throw Error('funded breakthrough hidden');b.click();rows.push({realm:e('character-realm').textContent,hp:e('character-hp').value,max:e('character-hp').max,atk:Number(e('character-attack').dataset.value),def:Number(e('character-defense').dataset.value),currency:Number(e('hud-spirit-stones').dataset.value)})}return rows}"""
            rows=pg.evaluate(pay_range,[2,70]);open_panel(pg,mobile);long_name=state(pg);stats(long_name,70);layout(long_name,safe);pg.screenshot(path=out/f'{label}-long-realm.png',scale='css',timeout=90000);close_panel(pg,mobile,expected='abode')
            rows+=pg.evaluate(pay_range,[70,80]);assert len(rows)==78
            for i,r in enumerate(rows,3):assert (r['hp'],r['max'],r['atk'],r['def'],r['realm'],r['currency'])==(STATS[i][0],*STATS[i],REALMS[i],0),(i,r)
            open_panel(pg,mobile);ladder=state(pg);stats(ladder,80);layout(ladder,safe);pg.screenshot(path=out/f'{label}-max-realm.png',scale='css',timeout=90000);close_panel(pg,mobile,expected='abode')
        tap(pg,'#back-to-city',mobile);pg.wait_for_function("document.querySelector('#ark-app').dataset.view==='city'");open_panel(pg,mobile);final=state(pg);stats(final,80 if full_ladder else 2);layout(final,safe);close_panel(pg,mobile);assert len(requests)==(2 if fail_art else 1),requests
        assert not errors,errors
        print('PASS',label,'portrait',first['slot'],'city rectangle',before['cityRect'],after['cityRect'],'major',paid['hp'],paid['attackVal'],paid['defenseVal'],'minor',minor['hp'],minor['attackVal'],minor['defenseVal'],'hidden work',quiet,'terminal',ladder['hp'] if ladder else None,flush=True)
        return {'before':before,'first':first,'idle':idle,'cityReturn':after,'major':paid,'duringPanel':growing,'paused':quiet,'parked':parked,'minor':minor,'terminal':ladder,'final':final,'portraitRequests':len(requests)}
    finally:ctx.close()

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--out-dir',type=Path,required=True);p.add_argument('--case',nargs='*',default=['desktop','phone','small','compact']);p.add_argument('--browser',default=os.environ.get('CHROMIUM_EXECUTABLE'));args=p.parse_args();out=args.out_dir.resolve();out.mkdir(parents=True,exist_ok=True);files=files_from_source();results={}
    zero=dict(t=0,r=0,b=0,l=0)
    try:
        with sync_playwright() as pw:
            b=pw.chromium.launch(headless=True,executable_path=args.browser,args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
            try:
                for case in [('desktop',1366,768,True,zero,False,False),('phone',390,844,False,dict(t=47,r=0,b=34,l=0),False,False),('small',320,568,False,dict(t=20,r=0,b=20,l=0),True,True),('compact',844,390,False,dict(t=0,r=44,b=21,l=44),False,False)]:
                    if case[0] in args.case:results[case[0]]=run(b,*case,files,out)
            finally:b.close()
    finally:(out/'character-panel.json').write_text(json.dumps(results,indent=2)+'\n',encoding='utf8')
