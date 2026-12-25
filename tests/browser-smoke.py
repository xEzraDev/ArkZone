"""Production UI smoke test. See docs/QA-PLAN.md for optional dependencies."""
import functools
import http.server
import os
import threading
from pathlib import Path
DIST = Path(__file__).resolve().parents[1] / 'dist'
if not (DIST / 'index.html').is_file():
    raise SystemExit("Run npm ci and npm run build before this test.")
from playwright.sync_api import sync_playwright
class Quiet(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*args): pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=str(DIST)));threading.Thread(target=server.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{server.server_port}/'
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE'),headless=True,args=['--disable-dev-shm-usage','--disable-webgl'])
 for size in [(375,667),(390,844),(1280,720)]:
  ctx=browser.new_context(viewport={'width':size[0],'height':size[1]},has_touch=size[0]<450,is_mobile=size[0]<450,reduced_motion='reduce')
  page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  page.clock.install(time=1730000000000);page.goto(url);page.locator('#realm-name').wait_for()
  assert page.locator('#record-realm').inner_text()=='Mortal'
  for tab in ['hunt','workshop','satchel','retreat']:
   trigger=page.locator(f'[data-tab="{tab}"]');trigger.focus();page.keyboard.press('Enter')
   assert trigger.get_attribute('aria-current')=='page'
   assert page.evaluate('document.documentElement.scrollWidth===window.innerWidth'),(size,tab)
   assert page.locator('[data-tab], [data-action], #quarry').evaluate_all("els=>els.every(e=>e.getAttribute('aria-label')||e.innerText.trim()||e.labels?.length)"),(size,tab)
   assert page.locator('[data-tab], [data-action], #quarry').evaluate_all('els=>els.every(e=>e.getBoundingClientRect().height>=44)'),(size,tab)
  page.clock.fast_forward(60500);page.locator('[data-action="breakthrough"]').click();assert page.locator('#record-realm').inner_text()=='Breath Gathering'
  page.locator('[data-tab="workshop"]').click();page.locator('[data-action="gather"]').click();page.clock.fast_forward(48100)
  page.locator('[data-action="craft"][data-arg="pill"]').click();page.locator('[data-tab="hunt"]').click();page.locator('[data-action="fight"]').click();page.clock.fast_forward(11100)
  assert '3 defeated' in page.locator('#hunt-kills').inner_text();page.locator('[data-action="leave"]').click();page.locator('[data-tab="workshop"]').click();page.locator('[data-action="craft"][data-arg="sword"]').click()
  page.locator('[data-tab="hunt"]').click();page.locator('#quarry').select_option('jade-warden');page.locator('[data-action="fight"]').click();page.clock.fast_forward(120000)
  assert page.locator('#activity-chip').inner_text()=='At rest';assert page.locator('#record-hp').inner_text().startswith('0 /')
  page.locator('[data-tab="satchel"]').click();page.locator('[data-action="consume"][data-arg="pill"]').click();assert page.locator('#record-hp').inner_text().startswith('64 /')
  page.reload();page.locator('#realm-name').wait_for();assert page.locator('#record-hp').inner_text().startswith('64 /');assert page.locator('#record-realm').inner_text()=='Breath Gathering'
  assert not errors,errors;assert page.evaluate("document.querySelector('#landscape').dataset.renderer!=='three'")
  print(size,'full keyboard + engine + durable reload journey PASS, reduced motion / WebGL disabled, labels and 44px controls PASS');ctx.close()
 browser.close();server.shutdown()
