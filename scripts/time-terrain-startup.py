"""Alternate builds and time terrain readiness. Usage: python3 scripts/time-terrain-startup.py ORIGIN [ORIGIN...] RUNS"""
import sys, json
from time import monotonic
from playwright.sync_api import sync_playwright
origins=sys.argv[1:-1]; N=int(sys.argv[-1]); res={o:[] for o in origins}
with sync_playwright() as p:
    b=p.chromium.launch(args=["--use-gl=angle","--ignore-gpu-blocklist"])
    for i in range(N):
        for o in origins:
            ctx=b.new_context(viewport={"width":1280,"height":720}); page=ctx.new_page(); t0=monotonic(); dem=[]
            page.on("request",lambda r: "terrarium" in r.url and dem.append(monotonic()-t0))
            page.goto(f"{o}/?lang=en#explore",wait_until="domcontentloaded")
            try: page.locator('.terrain-rehearsal[data-state="ready"]').wait_for(state="attached",timeout=60000); r=round(monotonic()-t0,1)
            except: r=60.0
            res[o].append((r, round(min(dem),1) if dem else None)); ctx.close()
for o,v in res.items():
    rs=sorted(x[0] for x in v); print(o, "ready s:",rs, "median",rs[len(rs)//2], "firstDEM:",[x[1] for x in v])
