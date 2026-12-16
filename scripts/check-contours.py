#!/usr/bin/env python3
"""Check the contour preview and bind the requested asset to the local build."""

import argparse
import hashlib
import json
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright
from release_evidence import fetch

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("origin")
parser.add_argument("--dist", type=Path, default=Path("dist"))
parser.add_argument("--bytes-only", action="store_true")
args = parser.parse_args()
origin = args.origin.rstrip("/")
pattern = "**/khao-lak-contours-10m-*.geojson"


def open_key(page, language):
    name = "คำอธิบายแผนที่" if language == "th" else "Map key"
    page.get_by_role("button", name=name, exact=True).click()
    return page.get_by_role("dialog", name=name)


def close_key(key):
    key.locator(".reading-close").click()


def verify_asset(path, served):
    local = (args.dist / path.lstrip("/")).read_bytes()
    expected = hashlib.sha256(local).hexdigest()
    assert hashlib.sha256(served).hexdigest() == expected, f"Contour bytes differ at {path}"
    return {"path": path, "sha256": expected, "bytes": len(served)}


if args.bytes_only:
    assets = list(args.dist.glob("assets/khao-lak-contours-10m-*.geojson"))
    if len(assets) != 1:
        parser.error("Expected exactly one compiled contour asset.")
    path = "/" + assets[0].relative_to(args.dist).as_posix()
    print(json.dumps(verify_asset(path, fetch(origin + path)), indent=2))
    raise SystemExit(0)


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(headless=False, args=["--use-gl=angle"])
    result = {}
    for language, viewport in [("th", [390, 844]), ("en", [1024, 768])]:
        page = browser.new_page(viewport=dict(zip(("width", "height"), viewport)))
        page.on("pageerror", lambda error: print(f"Page error: {error}", flush=True))
        contour_requests = []
        page.on("request", lambda request: contour_requests.append(request.url)
                if "/khao-lak-contours-10m-" in request.url else None)
        page.goto(f"{origin}/?lang={language}&lesson=bang-niang-v1#explore", wait_until="domcontentloaded")
        scene = page.locator('.terrain-rehearsal[data-state="ready"]')
        expect(scene).to_be_visible(timeout=60000)
        assert not contour_requests
        key = open_key(page, language)
        check = key.get_by_role("checkbox", name="เส้นชั้นความสูงทุก 10 ม." if language == "th" else "10 m contours")
        page.route(pattern, lambda route: route.fulfill(status=503, body="unavailable"))
        check.check()
        expect(key.get_by_role("status")).to_contain_text("โหลดเส้นชั้นความสูงไม่สำเร็จ" if language == "th" else "Contours unavailable")
        check.uncheck()
        page.unroute(pattern)
        # A valid response with different bytes must fail even at the same URL.
        def stale(route):
            upstream = route.fetch()
            route.fulfill(response=upstream, body=upstream.body() + b" ")
        page.route(pattern, stale)
        with page.expect_response(lambda response: "/khao-lak-contours-10m-" in response.url) as intercepted:
            check.check()
        try:
            verify_asset(urlsplit(intercepted.value.url).path, intercepted.value.body())
        except AssertionError as error:
            assert "Contour bytes differ" in str(error), error
        else:
            raise AssertionError("Stale contour bytes passed at the expected path")
        check.uncheck()
        page.unroute(pattern)
        with page.expect_response(lambda response: "/khao-lak-contours-10m-" in response.url) as served:
            check.check()
        result[language] = verify_asset(urlsplit(served.value.url).path, served.value.body())
        close_key(key)
        expect(page.locator('.terrain-canvas[data-contours="shown"]')).to_be_visible()
        top = page.locator(".terrain-canvas").bounding_box()["y"]
        assert 42 <= top <= 44, top
        assert page.evaluate("document.documentElement.scrollHeight === innerHeight")
        plan = page.get_by_role("button", name="2D map", exact=True)
        if plan.is_visible():
            plan.click()
        else:
            page.locator(".banner-overflow:visible").click()
            plan.click()
            page.locator("dialog[open] .reading-close").click()
        expect(page.locator('.terrain-canvas[data-contours="shown"]')).to_be_visible()
        slider = page.locator(".classroom-console input[type=range]")
        slider.fill("1200")
        expect(scene).to_have_attribute("data-exercise-seconds", "1200.000")
        counts = page.locator(".classroom-measures")
        before_counts = counts.inner_text()
        key = open_key(page, language)
        check.uncheck()
        close_key(key)
        expect(page.locator('.terrain-canvas[data-contours="shown"]')).to_have_count(0)
        expect(scene).to_have_attribute("data-exercise-seconds", "1200.000")
        assert counts.inner_text() == before_counts
        result[language]["mapTopPx"] = top
        result[language]["seekAfterToggle"] = 1200
        if language == "en":
            play = page.locator(".classroom-start .rehearsal-play")
            play.click()
            page.wait_for_function("""() => Number(document.querySelector('.terrain-rehearsal')
              .dataset.exerciseSeconds) > 1200""")
            key = open_key(page, language)
            held_clock = scene.get_attribute("data-exercise-seconds")
            check.check()
            close_key(key)
            expect(page.locator('.terrain-canvas[data-contours="shown"]')).to_be_visible()
            expect(scene).to_have_attribute("data-exercise-seconds", held_clock)
            expect(play).to_have_accessible_name("Resume rehearsal")
            result[language]["mapKeyHeldPlayback"] = True
            page.locator("#region-select").select_option(label="Phuket")
            expect(page.locator('.terrain-canvas[data-contours="shown"]')).to_have_count(0)
            key = open_key(page, language)
            expect(key.get_by_role("checkbox", name="10 m contours")).to_have_count(0)
            result[language]["regionChangeClearedOverlay"] = True
        page.close()

    page = browser.new_page(viewport={"width": 390, "height": 844})
    page.add_init_script("""const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function(kind, ...args) {
        return kind.startsWith('webgl') ? null : getContext.call(this, kind, ...args);
      };""")
    page.goto(f"{origin}/?lang=en&lesson=bang-niang-v1#explore", wait_until="domcontentloaded")
    page.get_by_role("button", name="Open 2D map", exact=True).click()
    key = open_key(page, "en")
    key.get_by_role("checkbox", name="10 m contours").check()
    close_key(key)
    lines = page.locator(".leaflet-study-contours-pane canvas")
    expect(lines).to_be_visible(timeout=15000)
    page.wait_for_function("""() => {
      const canvas = document.querySelector('.leaflet-study-contours-pane canvas');
      if (!canvas?.width || !canvas.height) return false;
      return canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data
        .some((channel, index) => index % 4 === 3 && channel > 0);
    }""")
    page.get_by_role("button", name="Aerial", exact=True).click()
    expect(lines).to_have_count(0)
    page.get_by_role("button", name="Topo", exact=True).click()
    expect(lines).to_be_visible()
    result["leaflet"] = {"drawnContourPixels": True, "topographicDuplicateSuppressed": True}
    print(json.dumps(result, indent=2))
    browser.close()
