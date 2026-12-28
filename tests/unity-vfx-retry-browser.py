"""A failed optional Unity texture must not block gameplay or permanently degrade the next Abode visit."""
import argparse,mimetypes
from pathlib import Path
from urllib.parse import urlsplit,unquote
from playwright.sync_api import sync_playwright
def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--dist',required=True,type=Path);p.add_argument('--browser',required=True);args=p.parse_args()
    base='http://arkzone.test/ArkZone/';attempt=0
    def serve(route):
        nonlocal attempt
        name=unquote(urlsplit(route.request.url).path.removeprefix('/ArkZone/')) or 'index.html'
        if name=='art/vfx/divine-atlas.png':
            attempt+=1
            if attempt==1:return route.abort()
        f=args.dist/name
        if not f.is_file():return route.fulfill(status=404,body=b'')
        route.fulfill(body=f.read_bytes(),content_type=mimetypes.guess_type(str(f))[0] or 'application/octet-stream')
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=args.browser,args=['--no-sandbox']);page=browser.new_page(viewport={'width':1280,'height':720},reduced_motion='reduce')
        try:
            page.route(base+'**',serve);page.goto(base+'?sceneRenderer=paint');page.wait_for_function("document.querySelector('#asset-loader').hidden")
            def open_room():
                # Standard keyboard activation of the focusable world.
                page.locator('#landscape').focus();page.keyboard.press('Enter');page.wait_for_function("document.querySelector('#ark-app').dataset.view==='abode'")
            open_room();page.wait_for_function("document.querySelector('#interior-landscape').dataset.unityVfxAssets==='fallback'")
            assert page.get_by_role('button',name='Cultivate',exact=True).is_visible()
            page.get_by_role('button',name='Back to city',exact=True).click();open_room()
            page.wait_for_function("document.querySelector('#interior-landscape').dataset.dantianRenderer==='canvas2d'");assert attempt==2
            assert page.locator('#record-realm').inner_text()=='Mortal Realm'
            print('PASS optional texture failure: usable cave and controls, successful re-entry retry, no invented receipt')
        finally:browser.close()
if __name__=='__main__':main()
