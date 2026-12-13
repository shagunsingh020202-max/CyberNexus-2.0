"""Optional visual smoke test (needs `pip install playwright` and a Chromium build).
Loads every page of a RUNNING stack (npm run dev or preview), fails on console/page errors and checks
that the WebGL canvases of the globe and topology mount.  Usage:  python scripts/browser_smoke.py [base_url]"""
import sys

from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:5173"
ROUTES = ["/", "/live", "/detection", "/topology", "/investigate", "/incidents", "/analytics", "/reports", "/model", "/settings"]
CANVAS = {"/", "/topology"}

with sync_playwright() as p:
    b = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
    page = b.new_page(viewport={"width": 1500, "height": 900})
    errors: list[str] = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    bad = 0
    for r in ROUTES:
        page.goto(BASE + r, wait_until="load")
        if r in CANVAS:
            try:
                page.wait_for_selector("canvas", timeout=60000)
            except Exception:
                print(f"FAIL {r}: no canvas"); bad += 1; continue
        page.wait_for_timeout(1500)
        print("ok  ", r)
    b.close()
if errors:
    print("Console/page errors:", *errors, sep="\n  "); sys.exit(1)
sys.exit(1 if bad else 0)
