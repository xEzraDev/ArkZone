#!/usr/bin/env python3
"""Actual built-game forced software-WebGL smoke and real context-loss recovery.
This is functional browser QA, not a hardware FPS claim or state mutation.
"""
import argparse,importlib.util,json,math
from pathlib import Path
from playwright.sync_api import sync_playwright
HERE=Path(__file__).resolve().parent
sp=importlib.util.spec_from_file_location('qa',HERE/'explore-browser.py');qa=importlib.util.module_from_spec(sp);sp.loader.exec_module(qa)
def main():
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--url',required=True);ap.add_argument('--out',type=Path,required=True);args=ap.parse_args()
    out=args.out.resolve();out.mkdir(parents=True,exist_ok=True)
    page_errors=[];request_errors=[]
    with sync_playwright() as pw:
        browser=qa.launch(pw,'chromium');ctx=browser.new_context(viewport={'width':1000,'height':720},device_scale_factor=1)
        pg=ctx.new_page();pg.on('pageerror',lambda e:page_errors.append(str(e)));pg.on('requestfailed',lambda e:request_errors.append([e.url,e.failure]))
        qa.boot(pg,args.url.rstrip('/')+'/?gpuQA=1');qa.start(pg)
        qa.wait(pg,"()=>document.querySelector('#explore-scene')?.exploreSnapshot?.gait?.action==='idle'",45000)
        initial=qa.snapshot(pg);assert initial['renderer']=='webgl',initial['renderer']
        renderer=pg.evaluate("""()=>{const c=document.querySelector('#explore-canvas'),gl=c.getContext('webgl'),dbg=gl.getExtension('WEBGL_debug_renderer_info');return {renderer:dbg?gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL):null,maxTexture:gl.getParameter(gl.MAX_TEXTURE_SIZE),canLose:!!gl.getExtension('WEBGL_lose_context')}}""")
        assert renderer['canLose']
        x1=qa.pos(initial);qa.hold(pg,['d'],350);s1=qa.snapshot(pg);assert qa.dist(x1,qa.pos(s1))>20
        capture1=qa.screenshot(pg,out,'forced-webgl-visible')
        pg.evaluate("()=>document.querySelector('#explore-canvas').getContext('webgl').getExtension('WEBGL_lose_context').loseContext()")
        qa.wait(pg,"()=>document.querySelector('#explore-scene')?.exploreSnapshot?.renderer==='canvas2d'",15000)
        s2=qa.snapshot(pg);x2=qa.pos(s2);qa.hold(pg,['d'],350);s3=qa.snapshot(pg)
        moved=qa.dist(x2,qa.pos(s3));assert moved>20,(x2,qa.pos(s3))
        capture2=qa.screenshot(pg,out,'canvas-after-real-gl-loss')
        assert s3['renderer']=='canvas2d' and not page_errors and not request_errors
        ctx.close();browser.close()
    report={'status':'PASS','scope':'Actual private built-game forced WebGL context functional test; software renderer, not physical GPU/FPS certification','gl':renderer,'beforeLossMovementLogicalPx':qa.dist(x1,qa.pos(s1)),'afterLossMovementLogicalPx':moved,'initial':initial['renderer'],'afterLoss':s3['renderer'],'screens':[capture1,capture2],'errors':page_errors,'failedRequests':request_errors}
    (out/'actual-gpu-fallback-report.json').write_text(json.dumps(report,indent=2));print(json.dumps({k:v for k,v in report.items() if k!='screens'},indent=2))
if __name__=='__main__':main()
