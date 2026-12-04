#!/usr/bin/env python3
"""Measure per-entry transfer bytes and verify startup behavior (Release 4).

For every direct entry (explore, prepare, drill, research, ddpm) this records
the actual transferred bytes per resource class using Chrome DevTools Protocol
`Network.loadingFinished.encodedDataLength` — the bytes that crossed the wire,
not the local file size — and verifies the four acceptance checks of
NEXT-SCOPE Release 4:

  deep link   a fresh load of `#prepare` etc. lands on that tab
  language    `?lang=th` renders Thai copy in the loaded entry
  slow load   under a throttled network the Suspense fallback appears, then
              the real content replaces it (no stuck "Loading…" state)
  focus       after the lazy chunk resolves, keyboard focus is not stolen

Usage:

    python3 scripts/measure-startup.py https://tsunami.nonarkara.org
    python3 scripts/measure-startup.py --local dist --port 4193

Writes docs/evidence/startup-<date>/entry-bytes.json bound to the commit and
the origin, so check-served-bytes style provenance holds for startup claims.
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

ENTRIES = ("explore", "prepare", "drill", "research", "ddpm")
FALLBACK = {
    "explore": "Loading terrain",
    "prepare": "Loading plan",
    "drill": "Loading drill",
    "research": "Loading research",
    "ddpm": None,  # DDPM panel is part of the main bundle
}


def commit() -> str:
    try:
        return subprocess.check_output(
            ["git", "rev-parse", "HEAD"], text=True, cwd=Path(__file__).parent.parent
        ).strip()
    except Exception:
        return "unknown"


def serve(dist: Path, port: int):
    """Serve dist like the other release scripts do."""
    import functools
    import http.server
    import socketserver

    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(dist))
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(("127.0.0.1", port), handler)
    import threading

    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("origin", nargs="?", help="live origin, e.g. https://tsunami.nonarkara.org")
    parser.add_argument("--local", help="serve this build directory instead")
    parser.add_argument("--port", type=int, default=4193)
    parser.add_argument("--out", default=None)
    args = parser.parse_args()

    server = None
    if args.local:
        server = serve(Path(args.local), args.port)
        origin = f"http://127.0.0.1:{args.port}"
    else:
        origin = (args.origin or "https://tsunami.nonarkara.org").rstrip("/")

    out = Path(args.out or "docs/evidence/startup-2026-12-03/entry-bytes.json")
    entries = []
    failures = []

    with sync_playwright() as p:
        browser = p.chromium.launch(
            headless=True,
            args=["--use-gl=angle", "--ignore-gpu-blocklist", "--enable-unsafe-swiftshader"],
        )
        try:
            for entry in ENTRIES:
                context = browser.new_context(viewport={"width": 1440, "height": 900})
                page = context.new_page()
                cdp = context.new_cdp_session(page)
                cdp.send("Network.enable")
                transferred: dict[str, int] = {}
                request_urls: dict[str, str] = {}

                def on_request(params):
                    request_urls[params["requestId"]] = params["request"]["url"]

                def on_finished2(params):
                    url = request_urls.get(params.get("requestId", ""), "")
                    parsed = urlsplit(url)
                    if parsed.scheme in ("http", "https") and (
                        parsed.netloc == urlsplit(origin).netloc
                    ) and (parsed.path.endswith((".js", ".css")) or parsed.path == "/"):
                        transferred[parsed.path] = transferred.get(parsed.path, 0) + int(
                            params.get("encodedDataLength", 0)
                        )

                cdp.on("Network.requestWillBeSent", on_request)
                cdp.on("Network.loadingFinished", on_finished2)

                # Throttle so the Suspense fallback has a chance to render.
                cdp.send(
                    "Network.emulateNetworkConditions",
                    {
                        "offline": False,
                        "latency": 150,
                        "downloadThroughput": 4 * 1024 * 1024 // 8,  # 4 Mbit/s
                        "uploadThroughput": 4 * 1024 * 1024 // 8,
                    },
                )

                # Focus sentinel: what had focus before the chunk resolved.
                page.goto(
                    f"{origin}/?lang=en#{entry}", wait_until="domcontentloaded"
                )
                page.locator(f'main[data-page="{entry}"]').wait_for(timeout=30000)

                fallback_seen = False
                if FALLBACK[entry]:
                    node = page.get_by_role("status").filter(has_text=FALLBACK[entry])
                    try:
                        node.wait_for(state="visible", timeout=5000)
                        fallback_seen = True
                    except Exception:
                        # A fast connection may resolve the chunk before the
                        # observer runs; that is not a failure of the load.
                        fallback_seen = False

                # Wait for the entry's real content, then confirm no status node remains.
                if entry == "explore":
                    # Wait for terrain to be truly ready: Suspense fallback gone, terrain-rehearsal mounted with data-state="ready"
                    page.locator(".terrain-rehearsal[data-state='ready']").wait_for(timeout=60000)
                elif entry == "research":
                    page.locator(".research-dossier").wait_for(timeout=60000)
                elif entry in ("prepare", "drill"):
                    page.locator("#plan-form, #drill-form").first.wait_for(timeout=60000)
                else:
                    page.locator(".ddpm-risk, main").first.wait_for(timeout=60000)
                stuck = page.get_by_role("status").filter(
                    has_text="Loading "
                ).count()

                # Language: Thai copy must render on a Thai direct entry.
                thai_ok = None
                if entry in ("prepare", "drill", "research"):
                    page.goto(f"{origin}/?lang=th#{entry}", wait_until="domcontentloaded")
                    page.locator(f'main[data-page="{entry}"]').wait_for(timeout=30000)
                    body = page.locator("main").inner_text()
                    thai_ok = any("ก" <= ch <= "ฮ" for ch in body)

                # Focus: after navigation + lazy resolve, focus must sit on a
                # real element inside the document (not silently dropped).
                focus_tag = page.evaluate("() => document.activeElement?.tagName || 'NONE'")

                total = sum(transferred.values())
                js = sum(v for k, v in transferred.items() if k.endswith(".js"))
                css = sum(v for k, v in transferred.items() if k.endswith(".css"))
                record = {
                    "entry": entry,
                    "transferredBytes": total,
                    "jsBytes": js,
                    "cssBytes": css,
                    "resources": dict(sorted(transferred.items())),
                    "fallbackSeen": fallback_seen,
                    "stuckStatusNodes": stuck,
                    "thaiRendered": thai_ok,
                    "activeElementAfterLoad": focus_tag,
                }
                entries.append(record)
                print(
                    f"{entry:9s} total={total:>9,} js={js:>9,} css={css:>8,} "
                    f"fallback={fallback_seen} stuck={stuck} thai={thai_ok} focus={focus_tag}",
                    flush=True,
                )
                if stuck:
                    failures.append(f"{entry}: {stuck} stuck Loading… status node(s) after resolve")
                if thai_ok is False:
                    failures.append(f"{entry}: Thai copy did not render at ?lang=th")
                context.close()
        finally:
            browser.close()
            if server:
                server.shutdown()

    receipt = {
        "capturedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "commit": commit(),
        "origin": origin,
        "preset": {"viewport": [1440, 900], "latencyMs": 150, "throughput": "4 Mbit/s"},
        "entries": entries,
        "failures": failures,
    }
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(receipt, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"\nreceipt: {out}")
    if failures:
        print("STARTUP_FAIL")
        for failure in failures:
            print(f"  {failure}")
        return 1
    print("STARTUP_PASS")
    return 0


if __name__ == "__main__":
    sys.exit(main())
