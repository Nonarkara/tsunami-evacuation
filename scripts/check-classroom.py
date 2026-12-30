#!/usr/bin/env python3
"""Exercise the classroom camera and degraded-data path in WebKit."""
import argparse
import json
import math
import os
import re
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import parse_qs, urlparse
from playwright.sync_api import TimeoutError as PlaywrightTimeout, expect, sync_playwright
from release_evidence import asset_receipt, finish_assets, observe_assets, source_commit

parser = argparse.ArgumentParser()
parser.add_argument("--origin", default="http://127.0.0.1:5193")
parser.add_argument("--out")
parser.add_argument("--profile", action="store_true")
args = parser.parse_args()
args.origin = args.origin.rstrip("/")
capture_source = source_commit() if os.environ.get("SOONAMI_SOURCE_COMMIT") else None
before = asset_receipt(args.origin) if capture_source else None
observed = set()

def snapshot(page):
    return page.locator(".terrain-rehearsal").evaluate("""scene => {
      const map = scene.querySelector('.terrain-canvas');
      return {seconds: Number(scene.dataset.exerciseSeconds), camera: scene.dataset.camera,
        following: Number(map?.dataset.followSeconds), bearing: Number(map?.dataset.followBearing), center: map?.dataset.cameraCenter?.split(',').map(Number)};
    }""")

def same_route_pose(sample):
    route = json.loads(Path("public/data/rehearsal-routes.json").read_text())["routes"][1]["coordinates"]
    # This participant is released at zero and moves at 1.4 m/s before the first queue on this approach.
    remaining = sample["following"] * 1.4
    for a, b in zip(route, route[1:]):
        lon1, lat1, lon2, lat2 = map(math.radians, (*a, *b))
        dlon, dlat = lon2 - lon1, lat2 - lat1
        span = 12742000 * math.asin(math.sqrt(math.sin(dlat/2)**2 + math.cos(lat1)*math.cos(lat2)*math.sin(dlon/2)**2))
        if remaining > span:
            remaining -= span
            continue
        position = [a[i] + (b[i] - a[i]) * remaining / span for i in range(2)]
        assert math.dist(position, sample["center"]) < 0.000005, (position, sample)
        ahead = position
        # Heading can span upcoming bends. Compare against the point 100 m ahead.
        left = 100 + remaining
        index = route.index(a)
        for c, d in zip(route[index:], route[index+1:]):
            x, y, u, v = map(math.radians, (*c, *d))
            length = 12742000 * math.asin(math.sqrt(math.sin((v-y)/2)**2 + math.cos(y)*math.cos(v)*math.sin((u-x)/2)**2))
            if left <= length:
                ahead = [c[i] + (d[i] - c[i]) * left / length for i in range(2)]
                break
            left -= length
        x, y, u, v = map(math.radians, (*position, *ahead))
        expected = math.degrees(math.atan2(math.sin(u-x)*math.cos(v), math.cos(y)*math.sin(v)-math.sin(y)*math.cos(v)*math.cos(u-x)))
        assert abs((sample["bearing"] - expected + 180) % 360 - 180) < 0.5, (expected, sample)
        return
    raise AssertionError(sample)


def turn_until(dialog, locator):
    page = dialog.page
    page.evaluate("document.fonts.ready")
    next_page = dialog.get_by_role("button", name="Next page / หน้าถัดไป")
    counter = dialog.locator(".page-turner [aria-live]")
    for _ in range(12):
        button = locator.element_handle(timeout=5000)
        try:
            page.wait_for_function("""el => {
              const r = el.getBoundingClientRect();
              const w = el.closest('.flow-window').getBoundingClientRect();
              const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
              return r.width > 0 && r.height > 0 && r.x >= w.x - 1 && r.right <= w.right + 1
                && r.top >= w.top - 1 && r.bottom <= w.bottom + 1 && el.contains(hit);
            }""", arg=button, timeout=1200)
            return
        except PlaywrightTimeout:
            if next_page.is_disabled():
                raise AssertionError("Reading surface never exposed " + str(locator))
            previous = counter.inner_text()
            next_page.click(timeout=4000)
            expect(counter).not_to_have_text(previous)
    raise AssertionError("Reading surface never reached " + str(locator))



def click_visible(locator):
    # Pointer input at the verified target avoids WebKit's automation scroll
    # moving a paged control behind the clipped edge of its reading window.
    x, y = locator.evaluate("""el => {
      const r = el.getBoundingClientRect();
      const x = r.x + r.width / 2, y = r.y + r.height / 2;
      if (!el.contains(document.elementFromPoint(x, y))) throw Error('Off-page control');
      return [x, y];
    }""")
    locator.page.mouse.click(x, y)


# External volumes can stall WebKit process creation before the first
# request. Measure that separately without relaxing live interaction limits.
if os.environ.get("SOONAMI_WEBKIT_EXECUTABLE"):
    import shutil
    node = shutil.which("node")
    if node:
        os.environ.setdefault("PLAYWRIGHT_NODEJS_PATH", node)
started = time.monotonic()
def open_moments(page):
    # On compact screens the event list opens from Moments.
    toggle = page.locator(".classroom-actions .moment-toggle")
    if toggle.is_visible():
        expect(toggle).to_have_attribute("aria-expanded", "false")
        toggle.click()
        expect(toggle).to_have_attribute("aria-expanded", "true")
    expect(page.locator("#exercise-moments")).to_be_visible()


with sync_playwright() as playwright:
    executable = os.environ.get("SOONAMI_WEBKIT_EXECUTABLE")
    browser = playwright.webkit.launch(executable_path=executable)
    print(f"WebKit {browser.version} launched in {time.monotonic()-started:.1f}s", flush=True)
    page = browser.new_page(viewport={"width": 1280, "height": 720}, reduced_motion="no-preference")
    start_page = time.monotonic()
    page.goto("data:text/html,<title>WebKit ready</title>", wait_until="domcontentloaded", timeout=180000)
    print(f"Local page ready in {time.monotonic()-start_page:.1f}s", flush=True)
    observe_assets(page, args.origin, observed)
    url = f"{args.origin}/?lang=en&lesson=bang-niang-v1#explore"
    navigation = time.monotonic()
    page.goto(url, wait_until="domcontentloaded")
    print(f"Live lesson DOM ready in {time.monotonic()-navigation:.1f}s", flush=True)
    page.get_by_role("button", name="Walk-through", exact=True).click(timeout=45000)
    expect(page.locator(".terrain-rehearsal")).to_have_attribute("data-camera", "walk")
    expect(page.locator(".panel-recovery")).to_have_count(0)
    fly = page.get_by_role("button", name="Fly-by", exact=True)
    fly.click()
    play = page.locator(".classroom-start .rehearsal-play")
    page.get_by_label("Playback speed / ความเร็ว", exact=True).select_option("30")
    play.click()
    expect(play).to_have_text("Pause")
    samples = []
    for _ in range(2):
        page.wait_for_timeout(1100)
        samples.append(snapshot(page))
    for sample in samples:
        same_route_pose(sample)
        assert sample["center"] and abs(sample["seconds"] - sample["following"]) < 12, samples
    a, b = samples
    assert b["seconds"] > a["seconds"] and math.dist(a["center"], b["center"]) > 0.00002, samples
    play.click()
    frozen = snapshot(page)
    page.wait_for_timeout(250)
    assert snapshot(page) == frozen
    scrub = page.get_by_role("slider", name="Exercise time", exact=True)
    scrub.fill("100")
    expect(page.locator(".classroom-cue")).to_contain_text("Follow the route arrows")
    scrub.fill("2620")
    hold = snapshot(page)
    scrub.fill("2640")
    assert snapshot(page)["center"] == hold["center"], (hold, snapshot(page))
    scrub.fill("2800")
    assert snapshot(page)["center"] != hold["center"]
    page.close()

    cases = []
    for lang, size in (("th", (390, 844)), ("en", (667, 375))):
        page = browser.new_page(viewport={"width": size[0], "height": size[1]})
        observe_assets(page, args.origin, observed)
        page.route("**/data/terrain.json", lambda route: route.fulfill(status=503, body="unavailable"))
        # Block WebGL at startup to exercise the separate Leaflet renderer.
        page.add_init_script("""(() => {
          const original = HTMLCanvasElement.prototype.getContext;
          HTMLCanvasElement.prototype.getContext = function (kind, ...options) {
            return kind.startsWith('webgl') ? null : original.call(this, kind, ...options);
          };
        })()""")
        page.goto(f"{args.origin}/?lang={lang}&lesson=bang-niang-v1#explore", wait_until="domcontentloaded")
        expect(page.locator(".dataset-status")).to_be_visible()
        play = page.locator(".classroom-start .rehearsal-play")
        play.click()
        leaflet = page.locator(".leaflet-container")
        expect(leaflet).to_be_visible()
        box = leaflet.bounding_box()
        x, y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x + 20, y + 20, steps=3)
        page.mouse.up()
        expect(play).to_have_text("เล่นต่อ" if lang == "th" else "Resume")
        open_moments(page)
        # The key moment buttons now carry their own clock value, so the
        # accessible name is "Last arrival 62:19". Match the name it starts
        # with: the jump button must still be the one that is found and used.
        page.get_by_role("button", name=re.compile("^ถึงคนสุดท้าย") if lang == "th" else re.compile("^Last arrival")).click()
        expect(play).to_have_text("เล่นใหม่" if lang == "th" else "Replay")
        expect(page.locator(".classroom-measures")).to_contain_text("1,500 / 1,500")
        assert page.evaluate("document.documentElement.scrollHeight <= innerHeight")
        cases.append({"language": lang, "viewport": size, "fallback": "pass"})
        page.close()
    page = browser.new_page(viewport={"width": 1024, "height": 768}, accept_downloads=True, reduced_motion="reduce")
    observe_assets(page, args.origin, observed)
    modified = "500,1.4,0.25,6,60,1"
    page.goto(f"{url.replace('#explore','')}&run={modified}#explore", wait_until="domcontentloaded")
    expect(page.locator(".classroom-start")).to_contain_text("500")
    page.locator(".classroom-start .rehearsal-play").click()
    expect(page.locator(".terrain-rehearsal")).to_have_attribute("data-camera", "overview")
    trigger = page.get_by_role("button", name="How evacuation time is calculated")
    trigger.click()
    dialog = page.get_by_role("dialog", name="How evacuation time is calculated")
    expect(dialog).to_be_visible()
    download_file = dialog.get_by_role("button", name="Download run JSON")
    turn_until(dialog, download_file)
    with page.expect_download() as pending_download:
        click_visible(download_file)
    exercise = json.loads(pending_download.value.path().read_text())
    assert exercise["settings"] == {"count": 500, "walk": 1.4, "runShare": .25, "slowShare": 0, "width": 6, "delay": 60, "hills": False, "route": 1}
    assert exercise["results"]["participants"] == 500
    link = dialog.get_by_role("link", name="Record a campus drill")
    turn_until(dialog, link)
    click_visible(link)
    expect(page.locator("#drill-form")).to_be_visible()
    assert parse_qs(urlparse(page.url).query)["run"] == [modified]
    expect(page.get_by_role("link", name="Model reference: modified Bang Niang run")).to_be_visible()
    page.close()

    recovery = []
    for lang, size in (("en", (1440, 900)), ("th", (390, 844))):
        page = browser.new_page(viewport={"width": size[0], "height": size[1]}, reduced_motion="no-preference")
        observe_assets(page, args.origin, observed)
        page.goto(f"{args.origin}/?lang={lang}#explore", wait_until="domcontentloaded")
        scene = page.locator(".terrain-rehearsal")
        expect(scene).to_have_attribute("data-state", "ready", timeout=45000)
        # The map's symbol key sits with the map: in the map's own caption band
        # on wide screens, under the map in the narrow panel. One copy is
        # visible at a time, so the key must be readable wherever it is shown.
        key = page.locator(".classroom-key:visible").first
        expect(key).to_contain_text("○")
        expect(key).to_contain_text("■")
        button = page.locator(".classroom-start .rehearsal-play")
        open_moments(page)
        page.get_by_role("button", name=re.compile("^จุดเริ่ม") if lang == "th" else re.compile("^Start points")).click()
        expect(button).to_have_text("เริ่ม" if lang == "th" else "Start")
        button.click()
        expect(button).to_have_text("หยุด" if lang == "th" else "Pause")
        # Use native frame handles so cancelling playback still cancels the
        # queued callback. Drop frames by delaying each callback settlement.
        page.evaluate("""() => {
            const frame = window.requestAnimationFrame;
            const cancel = window.cancelAnimationFrame;
            window.requestAnimationFrame = callback => window.setTimeout(() => callback(performance.now()), 330);
            window.cancelAnimationFrame = id => { window.clearTimeout(id); cancel.call(window, id); };
            window.restoreSoonamiFrames = () => {
                window.requestAnimationFrame = frame;
                window.cancelAnimationFrame = cancel;
            };
        }""")
        recovery_action = page.get_by_role("button", name="ใช้แผนที่ 2 มิติ" if lang == "th" else "Switch to 2D", exact=True)
        expect(recovery_action).to_be_visible(timeout=15000)
        expect(button).to_have_text("เล่นต่อ" if lang == "th" else "Resume")
        held = scene.get_attribute("data-exercise-seconds")
        page.evaluate("() => window.restoreSoonamiFrames()")
        page.wait_for_timeout(350)
        assert scene.get_attribute("data-exercise-seconds") == held
        recovery_action.click()
        expect(button).to_be_focused()
        assert scene.get_attribute("data-exercise-seconds") == held
        button.click()
        expect(button).to_have_text("หยุด" if lang == "th" else "Pause")
        page.wait_for_timeout(500)
        assert float(scene.get_attribute("data-exercise-seconds")) > float(held)
        if lang == "en":
            page.get_by_label("Select coastal area", exact=True).select_option("3")
            expect(page.get_by_text("Terrain reference · no local rehearsal", exact=True)).to_be_visible()
            expect(page.get_by_role("link", name="Published DDPM map PG_6 ↗")).to_be_visible()
            expect(button).to_have_count(0)
            page.get_by_label("Select coastal area", exact=True).select_option("1")
            expect(page.get_by_role("link", name="Published DDPM map PG_7 ↗")).to_be_visible()
        recovery.append({"language": lang, "viewport": size, "heldSeconds": held,
                         "continuedIn2D": True, "areaSheets": lang == "en"})
        page.close()

    # The v2 exercise needs elevation for slopes. Held, failed and retried elevation must never leave
    # the learner without an exercise, or change a run that has started.
    elevation = []
    for state in ("late", "failed"):
        page = browser.new_page(viewport={"width": 1440, "height": 900}, reduced_motion="reduce")
        observe_assets(page, args.origin, observed)
        held_routes, mode = [], [state]
        def elevation_route(route):
            if mode[0] == "failed": route.fulfill(status=503, body="")
            elif mode[0] == "open": route.continue_()
            else: held_routes.append(route)
        page.route("**/data/terrain.json*", elevation_route)
        page.goto(f"{args.origin}/?lang=en#explore", wait_until="domcontentloaded")
        slopes = page.get_by_label("Slopes change pace", exact=True)
        play = page.locator(".classroom-start .rehearsal-play")
        if state == "late":
            expect(page.get_by_text("Loading elevation for the exercise…")).to_be_visible(timeout=20000)
        expect(play).to_be_visible(timeout=25000)
        expect(page.get_by_text("No elevation data: level-ground times.")).to_be_visible()
        if state == "late":
            for route in held_routes: route.continue_()
            expect(slopes).to_have_value("1", timeout=20000)
            expect(page.locator(".classroom-console")).to_contain_text("115:21")
        else:
            expect(slopes).to_have_value("0")
            play.click()
            page.wait_for_function("() => Number(document.querySelector('.terrain-rehearsal').dataset.exerciseSeconds) > 0")
            play.click()
            before_retry = page.locator(".terrain-rehearsal").get_attribute("data-exercise-seconds")
            mode[0] = "held"
            page.get_by_role("button", name="Retry", exact=True).click()
            expect(play).to_be_visible()
            page.wait_for_timeout(500)
            assert held_routes, "Retry did not request elevation again"
            expect(play).to_be_visible()
            for route in held_routes: route.continue_()
            expect(page.get_by_text("Elevation loaded. This run is level ground.")).to_be_visible(timeout=20000)
            assert page.locator(".terrain-rehearsal").get_attribute("data-exercise-seconds") == before_retry
            page.get_by_role("button", name="Use slopes").click()
            expect(slopes).to_have_value("1")
            expect(page.locator(".classroom-console")).to_contain_text("115:21")
        elevation.append({"elevation": state, "exercise": "pass"})
        page.close()

    # On a phone the notice and Retry must be on screen, above the footer.
    page = browser.new_page(viewport={"width": 320, "height": 700}, reduced_motion="reduce")
    observe_assets(page, args.origin, observed)
    page.route("**/data/terrain.json*", lambda route: route.fulfill(status=503, body=""))
    for lang in ("en", "th"):
        page.goto(f"{args.origin}/?lang={lang}#explore", wait_until="domcontentloaded")
        page.locator(".elevation-notice button").wait_for(timeout=25000)
        assert page.evaluate("""() => [...document.querySelectorAll('.elevation-notice span, .elevation-notice button, .classroom-console .rehearsal-play')].every(el => {
            const b = el.getBoundingClientRect(), hit = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
            return b.right <= innerWidth && el.contains(hit);
        })"""), f"Elevation notice is covered or off screen in {lang}"
    page.close()
    # Without a mapped exercise, water playback resumes where it was scrubbed to.
    page = browser.new_page(viewport={"width": 1440, "height": 900}, reduced_motion="reduce")
    observe_assets(page, args.origin, observed)
    page.goto(f"{args.origin}/?lang=en#explore", wait_until="domcontentloaded")
    page.locator(".classroom-start .rehearsal-play").wait_for(timeout=25000)
    page.get_by_label("Select coastal area", exact=True).select_option("1")
    page.get_by_role("button", name="Sources, assumptions, settings & coverage", exact=True).click()
    page.locator("dialog[open] summary").first.click()
    page.get_by_role("checkbox", name="Animate illustrative water rise").check()
    page.keyboard.press("Escape")
    clock = page.get_by_label("Imported scenario time", exact=True)
    clock.fill("300")
    page.locator(".imported-replay-controls button").first.click()
    page.wait_for_timeout(400)
    resumed = float(page.locator(".terrain-rehearsal").get_attribute("data-exercise-seconds"))
    assert resumed >= 299, f"Water playback restarted at {resumed}"
    page.close()

    profiles = []
    if args.profile:
        for renderer in ("3d", "leaflet"):
            for count in (1500, 5000):
                page = browser.new_page(viewport={"width": 1024, "height": 768}, reduced_motion="no-preference")
                observe_assets(page, args.origin, observed)
                if renderer == "leaflet":
                    page.add_init_script("""const getContext = HTMLCanvasElement.prototype.getContext;
                        HTMLCanvasElement.prototype.getContext = function(kind, ...args) {
                          return kind.startsWith('webgl') ? null : getContext.call(this, kind, ...args);
                        };""")
                page.goto(f"{url.replace('#explore','')}&run={count},1.4,0.25,2,0,1#explore", wait_until="domcontentloaded")
                if renderer == "3d":
                    expect(page.locator(".terrain-rehearsal")).to_have_attribute("data-state", "ready", timeout=45000)
                play = page.locator(".classroom-start .rehearsal-play")
                play.wait_for()
                for i in range(3):
                    page.locator(".classroom-console").get_by_role("button", name="Reset").click()
                    stats = play.evaluate("""async button => {
                      const scene = button.closest('.terrain-rehearsal');
                      const start = performance.now(), frames = [];
                      let last = start, first = null;
                      button.click();
                      return new Promise(resolve => {
                        const tick = now => {
                          frames.push(now - last);
                          last = now;
                          const seconds = Number(scene.dataset.exerciseSeconds);
                          if (seconds > 0 && first === null) first = now - start;
                          if (now - start < 2300) requestAnimationFrame(tick);
                          else {
                            frames.sort((a, b) => a - b);
                            resolve({firstClockMs:first, p95Ms:frames[Math.ceil(frames.length * .95)-1],
                              frames:frames.length, advancedSeconds:seconds, wallMs:now-start});
                          }
                        };
                        requestAnimationFrame(tick);
                      });
                    }""")
                    profiles.append(dict(renderer=renderer, people=count, repeat=i+1, **stats))
                    play.click()
                page.close()
    browser.close()
    result = {"browser": "WebKit", "version": browser.version, "origin": args.origin, "follow": samples, "cases": cases, "modifiedRun": "pass", "recovery": recovery, "elevation": elevation, "profiles": profiles}
    if capture_source:
        result.update(commit=capture_source, capturedAt=datetime.now(timezone.utc).isoformat(timespec="seconds"),
                      receipts=finish_assets(args.origin, before, observed))
    if args.out:
        with open(args.out, "w", encoding="utf-8") as out:
            json.dump(result, out, indent=2)
    print(json.dumps(result, ensure_ascii=False))
