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

Writes output/startup/entry-bytes.json with observed asset hashes and
the origin, so check-served-bytes style provenance holds for startup claims.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path
from time import monotonic
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

ENTRIES = ("explore", "prepare", "drill", "research", "ddpm")
ENTRY_CONTENT = {
    "explore": ".terrain-rehearsal",
    "prepare": "#plan-form",
    "drill": "#drill-form",
    "research": ".research-dossier",
    "ddpm": ".ddpm-panel",
}
LAZY = {
    "explore": ("TerrainRehearsal", "กำลังโหลดภูมิประเทศ…"),
    "prepare": ("Prepare", "กำลังโหลดแผน…"),
    "drill": ("Drill", "กำลังโหลดแบบฝึกซ้อม…"),
    "research": ("ResearchSection", "กำลังโหลดงานวิจัย…"),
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

    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(dist))
    httpd = http.server.ThreadingHTTPServer(("127.0.0.1", port), handler)
    import threading

    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("origin", nargs="?", help="live origin, e.g. https://tsunami.nonarkara.org")
    parser.add_argument("--local", help="serve this build directory instead")
    parser.add_argument("--port", type=int, default=0)
    parser.add_argument("--out", default="output/startup/entry-bytes.json")
    parser.add_argument("--source-commit", help="deployed source identity, if independently known")
    args = parser.parse_args()

    server = None
    if args.local:
        server = serve(Path(args.local), args.port)
        origin = f"http://127.0.0.1:{server.server_address[1]}"
    else:
        origin = (args.origin or "https://tsunami.nonarkara.org").rstrip("/")

    out = Path(args.out)
    entries = []
    failures = []
    assets = {}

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

                def on_finished(params):
                    url = request_urls.get(params.get("requestId", ""), "")
                    parsed = urlsplit(url)
                    if parsed.scheme in ("http", "https") and (
                        parsed.netloc == urlsplit(origin).netloc
                    ) and (parsed.path.endswith((".js", ".css")) or parsed.path == "/"):
                        transferred[parsed.path] = transferred.get(parsed.path, 0) + int(
                            params.get("encodedDataLength", 0)
                        )

                cdp.on("Network.requestWillBeSent", on_request)
                cdp.on("Network.loadingFinished", on_finished)

                # Measure transfer with a repeatable throughput and latency preset.
                cdp.send(
                    "Network.emulateNetworkConditions",
                    {
                        "offline": False,
                        "latency": 150,
                        "downloadThroughput": 4 * 1024 * 1024 // 8,  # 4 Mbit/s
                        "uploadThroughput": 4 * 1024 * 1024 // 8,
                    },
                )

                # Each transfer result describes one English cold load. Thai interaction
                # is tested in a separate context so it cannot inflate this sample.
                start = monotonic()
                page.goto(f"{origin}/?lang=en#{entry}", wait_until="domcontentloaded")
                main = page.locator(f'main[data-page="{entry}"]')
                main.locator(ENTRY_CONTENT[entry]).wait_for(state="visible", timeout=60000)
                content_mount_ms = round((monotonic() - start) * 1000)
                if entry == "explore":
                    readiness = main.locator(".terrain-rehearsal").get_attribute("data-state")
                else:
                    readiness = None
                for path in sorted(transferred):
                    if path == "/" or path.startswith("/assets/"):
                        response = context.request.get(f"{origin}{path}")
                        if not response.ok:
                            raise RuntimeError(f"Cannot verify bytes for {path}: HTTP {response.status}")
                        digest = hashlib.sha256(response.body()).hexdigest()
                        if path in assets and assets[path] != digest:
                            raise RuntimeError(f"Asset changed during the capture: {path}")
                        assets[path] = digest

                total = sum(transferred.values())
                js = sum(v for k, v in transferred.items() if k.endswith(".js"))
                css = sum(v for k, v in transferred.items() if k.endswith(".css"))
                record = {
                    "entry": entry,
                    "transferredBytes": total,
                    "jsBytes": js,
                    "cssBytes": css,
                    "resources": dict(sorted(transferred.items())),
                    "contentMountMs": content_mount_ms,
                    "terrainAtContentMount": readiness,
                }
                context.close()

                context = browser.new_context(viewport={"width": 1440, "height": 900})
                page = context.new_page()
                held = []
                if entry in LAZY:
                    chunk, loading = LAZY[entry]
                    page.route(f"**/assets/{chunk}-*.js", lambda route: held.append(route))
                try:
                    page.goto(f"{origin}/?lang=th#{entry}", wait_until="domcontentloaded")
                    main = page.locator(f'main[data-page="{entry}"]')
                    fallback = None
                    if entry in LAZY:
                        fallback = main.get_by_role("status").filter(has_text=loading)
                        fallback.wait_for(state="visible", timeout=15000)
                        sentinel = page.locator(".manual-trigger")
                        sentinel.focus()
                        page.wait_for_timeout(100)
                        if not held:
                            raise RuntimeError("Expected lazy module request was not held")
                        for route in held:
                            route.continue_()
                    content = main.locator(ENTRY_CONTENT[entry])
                    content.wait_for(state="visible", timeout=45000)
                    if page.locator("html").get_attribute("lang") != "th":
                        raise RuntimeError("Thai language was not applied to the document")
                    if not any("ก" <= ch <= "ฮ" for ch in content.inner_text()):
                        raise RuntimeError("Thai content did not render in the loaded view")
                    if fallback is not None:
                        fallback.wait_for(state="detached", timeout=10000)
                        if not sentinel.evaluate("element => document.activeElement === element"):
                            raise RuntimeError("The lazy view moved focus from the Manual control")
                    record.update(thaiRendered=True, thaiFallbackSeen=fallback is not None,
                                  focusRetained=True if fallback is not None else None)
                except Exception as exc:
                    failures.append(f"{entry}: {exc}")
                finally:
                    context.close()
                entries.append(record)
                print(f"{entry:9s} total={total:>9,} js={js:>9,} css={css:>8,}", flush=True)
        finally:
            browser.close()
            if server:
                server.shutdown()

    receipt = {
        "capturedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "commit": args.source_commit or (commit() if args.local else None),
        "receipts": [{"path": path, "sha256": sha} for path, sha in sorted(assets.items())],
        "origin": origin,
        "preset": {"viewport": [1440, 900], "latencyMs": 150, "throughput": "4 Mbit/s",
                   "transferScope": "Same-origin document, JavaScript and CSS through first content mount"},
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
