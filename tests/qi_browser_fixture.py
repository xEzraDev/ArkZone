"""Test-only constructor seam for the normal-rate visual regressions.

The shipped game always uses the live default test multiplier; this isolated
browser fixture opts into the engine's normal rate to observe genuinely
partial starter fills. Never rewrite balances, thresholds, or renderer state.
The dedicated cultivation-ladder browser test exercises the unmodified live
multiplier, with only its injected clock under test control.
"""
import json,subprocess
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
NEEDLE=b'now:()=>performance.now()'
def normal_rate_bundle(data):
    assert data.count(NEEDLE)==1,'engine constructor fixture changed'
    return data.replace(NEEDLE,NEEDLE+b',qiMultiplier:1')
def normal_rate_route(route):
    response=route.fetch();route.fulfill(response=response,body=normal_rate_bundle(response.body()))
def realms():
    return json.loads(subprocess.check_output(['node','--input-type=module','-e',"import {SESSION_REALMS} from './src/session-progression.mjs';console.log(JSON.stringify(SESSION_REALMS));"],cwd=ROOT))
def compact(n):
    for u,s in [(10**15,'Qa'),(10**12,'T'),(10**9,'B'),(10**6,'M'),(10**3,'K')]:
        if n>=u:
            a,b=divmod(n,u);d=b//(u//10);return str(a)+('.'+str(d) if d else '')+s
    return str(n)
