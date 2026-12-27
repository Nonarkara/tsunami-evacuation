#!/usr/bin/env python3
"""Re-take the Results geometry receipts against a real browser.

The evidence in `docs/evidence/playback-data-2026-11-12/` was produced by a
scratch script that was never kept. The receipt recorded the bundle it was
taken against — `index-DG2lLEsn.js`, commit `c47b077` — and nothing has
re-measured the layout since. The gate `scripts/check-playback-data-evidence.mjs`
kept reporting PASS against it, so it was asserting a layout that no longer
exists: the package inspector card has since moved columns, and the Results
restyle changed the heading scale on top of that.

This is the producer that was missing. It drives a built site in Chromium and
writes the three receipts the gate reads:

    docs/evidence/playback-data-2026-11-12/geometry.json
    docs/evidence/playback-data-2026-11-12/data-dialogs.json
    docs/evidence/playback-data-2026-11-12/thai-landscape-pages.json
    docs/evidence/playback-data-2026-11-12/live-assets.json

Usage:

    python3 scripts/capture-playback-evidence.py --local dist
    python3 scripts/capture-playback-evidence.py --origin https://tsunami.nonarkara.org

`--origin` records the bytes the host actually serves, so the receipt is
evidence for one release and the served-bytes gate can prove it.
"""

from __future__ import annotations

import argparse
import functools
import hashlib
import http.server
import json
import os
import subprocess
import sys
import threading
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

from playwright.sync_api import sync_playwright
from release_evidence import open_chromium, asset_receipt, finish_assets, measurement_receipts, observe_assets, source_commit

ROOT = Path(__file__).resolve().parent.parent
EVIDENCE = ROOT / "docs" / "evidence" / "playback-data-2026-11-12"
CHROMIUM_ARGS = [
    "--single-process",
    "--no-sandbox",
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
]
USER_AGENT = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)

# The eight viewports the geometry receipt covers: the three the owner checks
# by hand (390, 1024, 1440), the two narrow ones that fragment the flow, and
# the three laptop sizes in between.
VIEWPORTS = [
    (1440, 900), (1024, 768), (1280, 720), (1169, 674),
    (390, 844), (390, 600), (320, 700), (667, 375),
]
DIALOG_VIEWPORTS = [(1440, 900), (1024, 768), (390, 844)]

# A screenshot is evidence, so it must not be taken at a size that a loaded
# machine can break. Playwright's default is 30 s; on 20 November 2026 a capture
# on a busy machine timed out on the third case and produced nothing, which
# leaves the previous release's receipt in place — a receipt that describes a
# bundle the site no longer serves. 90 s is long enough for a loaded machine
# and short enough that a genuinely broken page still fails.
SCREENSHOT_TIMEOUT_MS = 90_000
THAI_LANDSCAPE = (667, 375)

# One measurement pass, in the page. Every box is the rendered rectangle, not a
# declared size: a hidden element reports zeroes, which is how the reader can
# tell "not on this surface" from "measured and empty".
MEASURE = """
() => {
  const rect = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return {x: r.left, y: r.top, w: r.width, h: r.height, right: r.right, bottom: r.bottom};
  };
  const pick = (sel) => {
    const el = document.querySelector(sel);
    return el ? rect(el) : null;
  };
  const flow = document.querySelector('.evidence-pane .paged-flow');
  const dialog = document.querySelector('dialog[open]');
  return {
    header: pick('header.soonami-masthead'),
    results: pick('.evidence-pane'),
    window: pick('.evidence-pane .flow-window'),
    outcome: pick('.evidence-pane .outcome-summary'),
    package: pick('.evidence-pane .active-package-card'),
    axis: pick('.evidence-pane .comparison-selector'),
    ladder: pick('.evidence-pane .measure-ladder'),
    button: pick('.evidence-pane .technical-data-trigger'),
    map: pick('.terrain-rehearsal'),
    dialog: dialog ? rect(dialog) : null,
    files: pick('dialog[open] .technical-files'),
    pages: flow ? flow.getAttribute('data-pages') : null,
    document: [document.documentElement.scrollWidth, document.documentElement.scrollHeight],
    viewport: [window.innerWidth, window.innerHeight],
    focus: dialog ? {
      label: (dialog.querySelector('header h2') || {}).textContent || '',
      open: dialog.querySelectorAll('details[open]').length,
    } : null,
    url: location.href,
  };
}
"""


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def serve(directory: str, port: int):
    handler = functools.partial(Quiet, directory=directory)
    server = http.server.ThreadingHTTPServer(("127.0.0.1", port), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server


def git_commit() -> str:
    try:
        out = subprocess.run(
            ["git", "-C", str(ROOT), "rev-parse", "HEAD"],
            capture_output=True, text=True, timeout=30, check=True,
        )
        return out.stdout.strip()
    except Exception:
        return "unknown"


def fetch(url: str) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(request, timeout=120) as response:
        return response.read()


def live_assets(origin: str) -> dict:
    """Record the bytes the host serves, so the receipt names one release."""
    html = fetch(f"{origin}/").decode("utf-8")
    paths = ["/"]
    for token in html.split('"'):
        if token.startswith("/assets/") and token not in paths:
            paths.append(token)
    paths += [
        "/data/rehearsal-routes.json",
        "/data/terrain.json",
        "/data/hazard-replay.schema.json",
        "/data/ddpm-phang-nga-risk-villages-2026-10-28.geojson",
    ]
    receipts = []
    for path in paths:
        try:
            raw = fetch(f"{origin}{path}")
            receipts.append({
                "path": path,
                "status": 200,
                "bytes": len(raw),
                "sha256": hashlib.sha256(raw).hexdigest(),
            })
        except Exception as error:
            receipts.append({"path": path, "status": 0, "error": str(error)})
    return {
        "commit": git_commit(),
        "origin": origin,
        "capturedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "receipts": receipts,
    }


def load(page, url: str) -> bool:
    """Start a fresh document before measuring Results.

    Wait for the application shell so the visitor can select Results before
    external imagery finishes. Starting from a blank document also resets
    state when the new case changes only the hash.
    """
    for attempt in range(3):
        try:
            page.goto("about:blank", wait_until="commit", timeout=30000)
            page.goto(url, wait_until="domcontentloaded", timeout=90000)
            page.wait_for_selector("header.soonami-masthead", timeout=45000)
            return True
        except Exception as error:
            print(f"      retry {attempt + 1}: {error}", flush=True)
            page.wait_for_timeout(2000)
    return False


def open_results(page, base: str, language: str) -> bool:
    """Open the Results pane and wait for it to settle.

    The Results pane is a view inside the explore surface. Below 760px the whole
    banner context — the view select included — is folded into the map-controls
    dialog, so the receipt has to open that dialog the way a visitor does before
    it can choose the view. A receipt taken before the pane has been selected
    would measure the terrain instead.
    """
    if not load(page, f"{base}/?lang={language}#explore"):
        return False
    page.wait_for_timeout(1200)
    # The select is found by the option it carries, not by its label: the label
    # is bilingual and a receipt must not depend on the language.
    select = 'select:has(option[value="evidence"])'
    if page.query_selector(select) is None:
        return False
    opened_dialog = False
    if not page.is_visible(select):
        # A locator, not a handle: the dock re-renders the trigger when the
        # layout settles, and a stale handle never becomes clickable.
        trigger = page.locator(".banner-overflow:visible").first
        if trigger.count() == 0:
            return False
        trigger.click()
        page.wait_for_timeout(600)
        opened_dialog = True
    page.select_option(select, "evidence")
    page.wait_for_timeout(400)
    if opened_dialog:
        page.keyboard.press("Escape")
        page.wait_for_timeout(400)
    try:
        page.wait_for_selector(
            ".evidence-pane .paged-flow[data-pages]", state="attached", timeout=30000
        )
    except Exception:
        return False
    # The flow counts its pages from measured columns; a late chart resize can
    # change the count, so the page is measured after the count has settled.
    page.wait_for_timeout(2500)
    return page.is_visible(".evidence-pane .outcome-summary")


def measure(page, language: str, width: int, height: int) -> dict:
    row = page.evaluate(MEASURE)
    row["expected"] = row["viewport"]
    row["viewport"] = [width, height]
    row["lang"] = language
    return row


def measure_thai_landscape_pages(page, language: str, width: int, height: int, screenshots=None):
    first = measure(page, language, width, height)
    total = int(first["pages"])
    pages = []
    pager = page.locator(".evidence-pane .page-turner")
    next_page = pager.locator("button:last-of-type")
    for number in range(1, total + 1):
        row = first if number == 1 else measure(page, language, width, height)
        if pager.locator("[aria-live=polite]").inner_text() != f"{number} / {total}":
            raise RuntimeError(f"Thai landscape pager did not reach page {number} of {total}")
        pages.append({**row, "lang": "th", "page": number})
        if screenshots:
            page.screenshot(path=str(screenshots / f"results-th-landscape-page-{number}.png"), timeout=SCREENSHOT_TIMEOUT_MS)
        if number < total:
            next_page.click()
            page.wait_for_timeout(700)
    if not next_page.is_disabled():
        raise RuntimeError("Thai landscape capture did not reach the last page")
    return pages


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--origin", help="live origin to measure and record bytes from")
    parser.add_argument("--local", help="built site to serve for the run")
    parser.add_argument("--port", type=int, default=4185)
    parser.add_argument("--out", default=str(EVIDENCE))
    parser.add_argument("--screenshots", action="store_true")
    args = parser.parse_args()

    if not args.origin and not args.local:
        parser.error("give --origin or --local")

    server = None
    base = args.origin
    if args.local:
        server = serve(args.local, args.port)
        base = f"http://127.0.0.1:{args.port}"

    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    geometry, dialogs, pages = [], [], []
    before = asset_receipt(base) if args.origin else None
    observed = set()

    try:
        with sync_playwright() as p:
            headed = os.environ.get("SOONAMI_SMOKE_HEADED") == "1"
            browser = open_chromium(p.chromium, headless=not headed, args=["--use-gl=angle"] if headed else CHROMIUM_ARGS)
            page = browser.new_page()
            observe_assets(page, base, observed)
            cases_done = 0

            def restart_browser() -> None:
                """Start a fresh renderer.

                One renderer that has carried every Results case grows past the
                memory a software rasteriser can hold on a machine that is
                already busy, and the capture stops short of writing its
                receipt. The geometry capture already restarts its browser
                every few cases for the same reason; this is the same bound.
                """
                nonlocal browser, page
                try:
                    page.close()
                except Exception:
                    pass
                browser.close()
                browser = open_chromium(p.chromium, headless=not headed, args=["--use-gl=angle"] if headed else CHROMIUM_ARGS)
                page = browser.new_page()
                observe_assets(page, base, observed)

            def fresh_case() -> None:
                nonlocal cases_done
                if cases_done and cases_done % 4 == 0:
                    restart_browser()
                cases_done += 1

            def attempt(body, label: str) -> None:
                """Run one capture case, and take it again if the renderer dies.

                A software-rasteriser renderer that crashes takes the whole
                single-process browser with it. The case is measured again on a
                fresh browser; if it fails a second time the error is raised, so
                a case that really fails still stops the capture.
                """
                nonlocal browser, page
                for try_number in (1, 2):
                    try:
                        body()
                        return
                    except Exception as error:
                        message = str(error)
                        dead_renderer = "has been closed" in message or (
                            "Timeout" in message and "about:blank" in message
                        )
                        if try_number == 2 or not dead_renderer:
                            raise
                        print(f"      the renderer died on {label}; a fresh browser takes the case again", flush=True)
                        restart_browser()

            for language in ("en", "th"):
                for width, height in VIEWPORTS:
                    fresh_case()
                    taken: list[dict] = []

                    def body(width=width, height=height, language=language, taken=taken) -> None:
                        page.set_viewport_size({"width": width, "height": height})
                        if not open_results(page, base, language):
                            raise RuntimeError(f"could not open the Results pane at {width}x{height} ({language})")
                        row = measure(page, language, width, height)
                        row["case"] = "results-en" if language == "en" else "results-th"
                        if args.screenshots:
                            page.screenshot(path=str(out / f"results-{language}-{width}x{height}.png"), timeout=SCREENSHOT_TIMEOUT_MS)
                        taken.append(row)

                    attempt(body, f"results {language} {width}x{height}")
                    geometry.append(taken[-1])
                    print(f"ok    {language} {width}x{height} pages={taken[-1]['pages']}", flush=True)

                for width, height in DIALOG_VIEWPORTS:
                    fresh_case()
                    taken: list[dict] = []

                    def body(width=width, height=height, language=language, taken=taken) -> None:
                        page.set_viewport_size({"width": width, "height": height})
                        if not open_results(page, base, language):
                            raise RuntimeError(f"could not open the Results pane at {width}x{height} ({language})")
                        page.click(".evidence-pane .technical-data-trigger")
                        page.wait_for_selector("dialog[open]", timeout=15000)
                        page.wait_for_timeout(700)
                        row = measure(page, language, width, height)
                        row["case"] = "data-en" if language == "en" else "data-th"
                        if args.screenshots:
                            page.screenshot(path=str(out / f"data-{language}-{width}x{height}.png"), timeout=SCREENSHOT_TIMEOUT_MS)
                        page.keyboard.press("Escape")
                        page.wait_for_timeout(400)
                        taken.append(row)

                    attempt(body, f"dialog {language} {width}x{height}")
                    dialogs.append(taken[-1])
                    print(f"ok    dialog {language} {width}x{height}", flush=True)

                if language == "th":
                    fresh_case()
                    width, height = THAI_LANDSCAPE
                    taken: list[list] = []

                    def body(width=width, height=height, language=language, taken=taken) -> None:
                        page.set_viewport_size({"width": width, "height": height})
                        if not open_results(page, base, language):
                            raise RuntimeError("could not open the Results pane for the Thai landscape pages")
                        taken.append(measure_thai_landscape_pages(page, language, width, height, out if args.screenshots else None))

                    attempt(body, f"thai landscape {width}x{height}")
                    pages = taken[-1]
                    print(f"ok    thai landscape pages={len(pages)}", flush=True)
            browser.close()
    except Exception as error:
        print(f"FAIL  the capture stopped: {error}", flush=True)
        return 1
    finally:
        if server:
            server.shutdown()

    assets = finish_assets(base, before, observed) if args.origin else None
    (out / "geometry.json").write_text(json.dumps(geometry, indent=2) + "\n", encoding="utf-8")
    (out / "data-dialogs.json").write_text(json.dumps(dialogs, indent=2) + "\n", encoding="utf-8")
    (out / "thai-landscape-pages.json").write_text(json.dumps(pages, indent=2) + "\n", encoding="utf-8")
    if args.origin:
        root = ROOT if out.resolve().is_relative_to(ROOT) else out.resolve()
        receipt = {
            "origin": base, "commit": source_commit(),
            "capturedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "receipts": assets,
            "measurements": measurement_receipts([out.resolve() / name for name in
                ("geometry.json", "data-dialogs.json", "thai-landscape-pages.json")], root),
        }
        (out / "live-assets.json").write_text(json.dumps(receipt, indent=2) + "\n", encoding="utf-8")
        print(f"recorded {len(assets)} served paths from {base}", flush=True)

    print(f"geometry {len(geometry)} · dialogs {len(dialogs)} · thai pages {len(pages)}", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
