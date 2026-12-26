"""Actual live test-rate cultivation ladder, both paid effects, and maximum realm.

The only intercepted application byte is the injected monotonic clock callback.
The production test multiplier, costs, renderer, UI, buttons, and engine remain
unchanged. All progression occurs via real browser controls or explicitly
individual DOM click events in the 80-transition deterministic journey.
"""
import argparse,io,json,math,mimetypes,os
from pathlib import Path
from urllib.parse import unquote,urlparse
from PIL import Image
from playwright.sync_api import sync_playwright
from qi_browser_fixture import realms,compact,NEEDLE
ROOT=Path(__file__).resolve().parents[1];URL='http://arkzone.test/ArkZone/';REALMS=realms();MULT=10000
p=argparse.ArgumentParser(description=__doc__);p.add_argument('--dist',type=Path,required=True);p.add_argument('--out-dir',type=Path,required=True);p.add_argument('--browser',default=os.environ.get('CHROMIUM_EXECUTABLE'));p.add_argument('--case',nargs='*',default=['desktop','phone','compact-dom']);p.add_argument('--local-body-font',type=Path);args=p.parse_args();out=args.out_dir.resolve();out.mkdir(parents=True,exist_ok=True)
files={f.relative_to(args.dist).as_posix():f.read_bytes() for f in args.dist.rglob('*') if f.is_file()};entry,=[n for n in files if n.startswith('assets/index-') and n.endswith('.js')];assert files[entry].count(NEEDLE)==1
files[entry]=files[entry].replace(NEEDLE,b'now:()=>window.__qaCultivationClock')
if args.local_body_font:
 assert args.local_body_font.is_file() and args.local_body_font.name=='ComicNeueSansID.ttf';files['__qa/ComicNeueSansID.ttf']=args.local_body_font.read_bytes()

def state(pg):
 return pg.evaluate("""()=>{const e=id=>document.getElementById(id),q=e('qi-progress'),g=q.parentElement,root=e('ark-app'),realm=e('record-realm'),r=e('qi-rate'),test=e('qi-test-indicator'),label=e('qi-progress-text'),btn=root.querySelector('[data-action=breakthrough]'),fx=g.querySelector('.qi-breakthrough-vfx'),dot=root.querySelector('.abode-breakthrough-dot'),box=n=>{const b=n.getBoundingClientRect();return [b.x,b.y,b.width,b.height]};const rbox=box(realm),pbox=box(realm.parentElement),gbox=box(g),rail=box(root.querySelector('.player-rail')),dock=box(root.querySelector('.bottom-rail')),panel=box(e('cultivation-panel'));
 return {realm:realm.textContent,realmTitle:realm.title,realmFont:getComputedStyle(realm).fontFamily,realmSize:parseFloat(getComputedStyle(realm).fontSize),realmBox:rbox,realmScroll:realm.scrollWidth,realmClient:realm.clientWidth,playerBox:pbox,rail,dock,panel,gauge:gbox,rateBox:box(r),captionBox:box(label),tagBox:box(test),viewport:[innerWidth,innerHeight],doc:[document.documentElement.scrollWidth,document.documentElement.scrollHeight],balance:Number(e('session-qi').dataset.value),currency:[e('hud-spirit-stones').textContent,e('hud-spirit-stones').dataset.value,e('hud-spirit-stones-full').textContent],caption:label.textContent,captionTitle:label.title,rate:r.textContent,rateExact:Number(r.dataset.value),rateTitle:r.title,rateFull:e('qi-rate-full').textContent,tag:test.textContent,tagHidden:test.hidden,testMode:root.dataset.qiTestMode,final:root.dataset.maxRealm,max:q.max,value:q.value,required:q.dataset.requiredQi,aria:q.getAttribute('aria-valuetext'),ariaLabel:q.getAttribute('aria-label'),ready:root.querySelector('#landscape').dataset.breakthroughReady,buttonHidden:btn.hidden,nextKind:btn.dataset.breakthroughKind,cultivateHidden:root.querySelector('[data-action=cultivate]').hidden,description:e('breakthrough-detail').textContent,notice:e('cultivation-notice').textContent,view:root.dataset.view,renderer:g.dataset.qiRenderer,effect:g.dataset.qiEffect,lastKind:g.dataset.qiBreakthroughKind,fill:Number(g.dataset.qiFill),target:Number(g.dataset.qiTarget),feedback:fx?{hidden:fx.hidden,kind:fx.dataset.kind,motion:fx.dataset.motion,color:getComputedStyle(fx).color}:null,badgeHidden:dot?.hidden,mutations:window.__qaStoneChanges?.length??0};}""")

def check_state(pg,index,qi,started=True):
 v=state(pg);realm=REALMS[index];cost=realm['requiredQi'];rate=realm['baseQiGain']*MULT;ready=started and cost is not None and qi>=cost
 assert v['realm']==v['realmTitle']==realm['name'] and v['balance']==qi,(index,qi,v)
 assert v['currency']==['0','0','0 Spirit Stones'] and v['mutations']==0,v
 assert v['testMode']=='true' and not v['tagHidden'] and v['tag']=='TEST ×10,000',v
 assert v['rateExact']==rate and v['rate']==f'+{compact(rate)}/s Qi' and v['rateFull']==v['rateTitle']==f'+{rate:,} Qi per second',v
 assert v['ready']==str(ready).lower() and v['buttonHidden']==(not ready) and v['cultivateHidden']==started,v
 assert v['nextKind']==(realm['nextBreakthroughKind'] or 'none') and v['final']==str(cost is None).lower(),v
 if cost is not None:
  assert v['max']==cost and v['value']==min(cost,qi) and v['required']==str(cost) and v['caption']==f'{compact(qi)} / {compact(cost)}',v
  assert v['aria']==v['captionTitle']==f'{qi:,} of {cost:,} Qi' and v['ariaLabel']=='Cultivation Qi',v
  assert abs(v['target']-min(1,qi/cost))<.000002 and v['fill']<=v['target']+.001,v
 else:
  assert v['max']==v['value']==1 and v['required']=='' and v['caption']==f'{compact(qi)} Qi · MAX REALM',v
  assert v['aria']==v['captionTitle']==f'{qi:,} Qi. Maximum realm attained; cultivation continues.' and v['ariaLabel']=='Maximum cultivation realm attained',v
  assert v['target']==1 and v['buttonHidden'] and not ready,v
 assert v['doc']==v['viewport'] and v['realmFont'].startswith('ComicNeueSansID'),v
 x,y,w,h=v['realmBox'];px,py,pw,ph=v['playerBox'];rx,ry,rw,rh=v['rail']
 assert v['realmScroll']<=v['realmClient']+1 and x>=px-.5 and x+w<=px+pw+.6 and y>=ry-.6 and y+h<=ry+rh+.6,('realm clipped',index,v)
 if v['view']=='abode':
  gx,gy,gw,gh=v['gauge'];cx,cy,cw,ch=v['captionBox'];bx,by,bw,bh=v['rateBox'];tx,ty,tw,th=v['tagBox'];sx,sy,sw,sh=v['panel']
  assert abs(gw/gh-16)<.13 and cy+ch<=gy+.6 and gy+gh<=by+.6 and bx+bw<=tx+.5 and tx+tw<=sx+sw+.5,('ordered HUD or test tag overlap',index,v)
 return v

def enter(pg,mobile):
 world=pg.locator('#landscape');world.focus()
 for _ in range(30):
  r=pg.locator('.abode-plaque').bounding_box();h=world.bounding_box();x=r['x']+r['width']/2;y=r['y']+r['height']/2
  if h['x']+8<x<h['x']+h['width']-8:break
  pg.keyboard.press('ArrowRight' if x>h['x']+h['width']/2 else 'ArrowLeft');pg.wait_for_timeout(130)
 else:raise AssertionError('unreachable original Abode')
 if mobile:pg.touchscreen.tap(x,y)
 else:pg.mouse.click(x,y)
 pg.wait_for_function("document.querySelector('#ark-app').dataset.view==='abode'&&document.querySelector('#interior-landscape').dataset.sceneAssets==='ready'",timeout=30000)

def back(pg):
 pg.get_by_role('button',name='Back to city').click();pg.wait_for_function("document.querySelector('#ark-app').dataset.view==='city'")

def advance(pg,ms):pg.evaluate('ms=>{window.__qaCultivationClock+=ms;window.dispatchEvent(new Event("pageshow"))}',ms)
def badge(pg,visible):
 pg.wait_for_function("v=>{const d=document.querySelector('.abode-breakthrough-dot');return d&&d.hidden===!v}",arg=visible,timeout=10000)
 assert pg.locator('.abode-breakthrough-dot').is_visible()==visible

def feedback(pg,kind,reduce,label):
 # Wait for the REAL animation to paint a handful of frames; a major must
 # differ from a minor while keeping the material below authoritative fill.
 data=pg.evaluate("""async([kind,reduce])=>{const g=document.querySelector('.qi-gauge'),f=g.querySelector('.qi-breakthrough-vfx'),c=g.querySelector('.qi-gain-vfx');const out=[];for(let i=0;i<(reduce?2:13);i++){
 await new Promise(r=>requestAnimationFrame(r));const a=getComputedStyle(f,'::before'),b=getComputedStyle(f,'::after');let pixels=0;try{if(c.style.visibility==='visible'){const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;for(let j=3;j<d.length;j+=4)if(d[j]>5)pixels++}}catch{}out.push({kind:g.dataset.qiBreakthroughKind,motion:f.dataset.motion,opacity:Number(a.opacity),echo:Number(b.opacity),color:getComputedStyle(f).color,sparks:[...f.children].filter(n=>Number(getComputedStyle(n).opacity)>.02&&getComputedStyle(n).display!=='none').length,canvasPixels:pixels,fill:Number(g.dataset.qiFill),target:Number(g.dataset.qiTarget)});}
 return out;}""",[kind,reduce])
 active=[v for v in data if v['kind']==kind];assert active,('no paid effect',kind,data)
 assert all(v['fill']<=v['target']+.001 for v in active),('effect exceeded authoritative fill',active)
 if reduce:
  assert all(v['motion']=='static' and v['sparks']==0 and v['canvasPixels']==0 for v in active),active
 else:
  assert max(v['opacity'] for v in active)>.1 and max(v['sparks'] for v in active)>0,active
  if kind=='major':assert max(v['echo'] for v in active)>.01,active
  else:assert max(v['echo'] for v in active)==0,active
 pg.locator('#cultivation-panel').screenshot(path=str(out/(label+'-'+kind+'.png')),animations='allow',timeout=30000)
 return {'kind':kind,'peakOpacity':max(v['opacity'] for v in active),'peakEcho':max(v['echo'] for v in active),'maxSparks':max(v['sparks'] for v in active),'maxCanvasParticles':max(v['canvasPixels'] for v in active),'color':active[0]['color'],'motion':active[0]['motion']}

def run(browser,label,w,h,renderer,reduce,full):
 mobile=h>w;ctx=browser.new_context(viewport={'width':w,'height':h},device_scale_factor=1,is_mobile=mobile,has_touch=mobile,reduced_motion='reduce' if reduce else 'no-preference');pg=ctx.new_page();errors=[]
 pg.add_init_script('window.__qaCultivationClock=0;window.__qaStoneChanges=[]')
 if renderer=='dom':pg.add_init_script("const g=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(t,...a){if(this.classList.contains('qi-fluid-vfx')||this.classList.contains('qi-gain-vfx')||String(t).includes('webgl'))return null;return g.call(this,t,...a)}")
 pg.on('pageerror',lambda e:errors.append(str(e)))
 def route(r):
  name=unquote(urlparse(r.request.url).path.removeprefix('/ArkZone/')).lstrip('/') or 'index.html';b=files.get(name);r.fulfill(status=200 if b is not None else 404,body=b or b'',content_type='text/javascript' if name.endswith('.js') else mimetypes.guess_type(name)[0] or 'application/octet-stream')
 pg.route(URL+'**',route);result={}
 try:
  pg.goto(URL+'?scenePhase=.5'+('&sceneRenderer=paint' if renderer!='webgl' else '&gpuQA=1'));pg.wait_for_function("document.querySelector('#asset-loader').hidden && document.querySelector('#landscape').dataset.sceneAssets==='ready'",timeout=40000)
  if args.local_body_font:
   pg.evaluate("""async()=>{const face=new FontFace('ComicNeueSansID',"url('/ArkZone/__qa/ComicNeueSansID.ttf')",{style:'normal',weight:'400'});await face.load();document.fonts.add(face);await document.fonts.ready;window.dispatchEvent(new Event('resize'))}""")
   # The original local() face may be absent in this emulated browser. The
   # independently loaded private owner face must actually paint the label.
   cdp=ctx.new_cdp_session(pg);cdp.send('DOM.enable');cdp.send('CSS.enable');root_id=cdp.send('DOM.getDocument')['root']['nodeId'];node=cdp.send('DOM.querySelector',{'nodeId':root_id,'selector':'#record-realm'})['nodeId'];used=cdp.send('CSS.getPlatformFontsForNode',{'nodeId':node})['fonts'];assert any('ComicNeueSansID' in f.get('familyName','')+f.get('postScriptName','') for f in used),used
  pg.evaluate("()=>new MutationObserver(es=>window.__qaStoneChanges.push(...es.map(e=>e.type))).observe(document.querySelector('.spirit-stones-resource'),{subtree:true,attributes:true,childList:true,characterData:true})")
  check_state(pg,0,0,False);badge(pg,False);enter(pg,mobile);pg.wait_for_function('m=>document.querySelector(".qi-gauge").dataset.qiRenderer===m',arg=renderer,timeout=30000)
  check_state(pg,0,0,False);advance(pg,5000);check_state(pg,0,0,False)
  pg.get_by_role('button',name='Cultivate',exact=True).click();advance(pg,999);check_state(pg,0,0);advance(pg,1);check_state(pg,0,10000)
  back(pg);badge(pg,True);enter(pg,mobile);check_state(pg,0,10000);btn=pg.get_by_role('button',name='Breakthrough',exact=True)
  btn.press('Enter');q=9940;v=check_state(pg,1,q);assert v['lastKind']=='major' and v['notice']=='Major breakthrough successful. You reached Qi Gathering Realm I.',v
  result['major']=feedback(pg,'major',reduce,label)
  # A true second click of a double click must never spend or emit again.
  pg.locator('[data-action=breakthrough]').evaluate("e=>e.dispatchEvent(new MouseEvent('click',{bubbles:true,detail:2}))");check_state(pg,1,q)
  pg.wait_for_function("document.querySelector('.qi-gauge').dataset.qiEffect==='idle'",timeout=10000)
  btn.press('Enter');q-=65;v=check_state(pg,2,q);assert v['lastKind']=='minor' and v['notice']=='Minor breakthrough successful. You reached Qi Gathering Realm II.',v
  result['minor']=feedback(pg,'minor',reduce,label);assert result['major']['color']!=result['minor']['color'],result
  back(pg);badge(pg,True);enter(pg,mobile);v=check_state(pg,2,q);assert v['effect']=='idle' and v['feedback']['hidden'],('stale paid VFX on return',v)
  result['afterFirstTwo']=q
  if full:
   transitions=2;major=1;minor=1;gap_tested=False;longest=[]
   # Every iteration explicitly issues exactly ONE actual button click at the
   # controlled game clock, never mutating state, readiness or paid receipts.
   for index in range(2,80):
    r=REALMS[index];cost=r['requiredQi'];rate=r['baseQiGain']*MULT
    if q<cost:
     if not gap_tested:
      back(pg);badge(pg,False);enter(pg,mobile);check_state(pg,index,q);gap_tested=True
     sec=math.ceil((cost-q)/rate);advance(pg,sec*1000);q+=sec*rate
    check_state(pg,index,q);pg.locator('[data-action=breakthrough]').evaluate('e=>e.click()');q-=cost;transitions+=1
    v=check_state(pg,index+1,q);kind=r['nextBreakthroughKind'];assert v['lastKind']==kind and v['notice']==f'{kind.title()} breakthrough successful. You reached {REALMS[index+1]["name"]}.',v
    if kind=='major':major+=1
    else:minor+=1
    if index+1 in [18,68]:
     longest.append({'name':v['realm'],'width':v['realmBox'][2],'fontSize':v['realmSize'],'viewport':v['viewport']});pg.screenshot(path=str(out/(label+'-realm-'+str(index+1)+'.png')))
     # Rotation tests actual long names in the other viewport without losing
     # the original stage or allowing the gauge/tag to overlap the world.
     pg.set_viewport_size({'width':h,'height':w});pg.wait_for_timeout(200);rot=check_state(pg,index+1,q);longest.append({'name':rot['realm'],'width':rot['realmBox'][2],'fontSize':rot['realmSize'],'viewport':rot['viewport']});pg.set_viewport_size({'width':w,'height':h});pg.wait_for_timeout(200);check_state(pg,index+1,q)
   assert transitions==80 and major==8 and minor==72 and gap_tested
   final=check_state(pg,80,q);pg.locator('[data-action=breakthrough]').evaluate('e=>e.click()');check_state(pg,80,q);back(pg);badge(pg,False);enter(pg,mobile);check_state(pg,80,q);advance(pg,1000);q+=REALMS[80]['baseQiGain']*MULT;final=check_state(pg,80,q);assert not pg.get_by_role('button',name='Breakthrough',exact=True).is_visible();pg.screenshot(path=str(out/(label+'-max-realm.png')));result['fullPath']={'transitions':transitions,'major':major,'minor':minor,'longest':longest,'terminal':final['realm'],'finalQi':q,'actualRate':final['rateExact'],'gapTested':gap_tested,'currency':final['currency']}
  assert not errors,errors
  print('PASS',label,json.dumps(result),flush=True);return result
 finally:ctx.close()

results={}
try:
 with sync_playwright() as pw:
  browser=pw.chromium.launch(headless=True,executable_path=args.browser,args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
  try:
   for case in [('desktop',1366,768,'webgl',False,False),('phone',320,568,'canvas2d',False,False),('compact-dom',568,320,'dom',True,True)]:
    if case[0] in args.case:results[case[0]]=run(browser,*case)
  finally:browser.close()
finally:(out/'cultivation-ladder.json').write_text(json.dumps(results,indent=2)+'\n',encoding='utf8')
