#!/usr/bin/env python3
"""Check the first Escape action and record the production files it exercised."""

import argparse
import json
import os
from pathlib import Path
from runpy import run_path
from urllib.parse import urlsplit
import gzip
import hashlib

from playwright.sync_api import expect, sync_playwright
from release_evidence import open_chromium

capture = run_path(str(Path(__file__).with_name("capture-playback-evidence.py")))

BOUNDS = """element => {
    const rect = element.getBoundingClientRect();
    const hits = document.elementsFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
    return rect.width > 0 && rect.height > 0 && rect.left >= 0 && rect.top >= 0
        && rect.right <= innerWidth + 1 && rect.bottom <= innerHeight + 1
        && (element.contains(hits[0]) || hits.some(hit => hit.contains(element) && hit === hits[0]));
}"""


def require_first_screen(target):
    target.wait_for(state="visible", timeout=45000)
    if not target.evaluate(BOUNDS):
        raise RuntimeError(f"{target} is clipped or covered on the first screen")


def require_walk(scene):
    if scene.get_attribute("data-camera") != "walk":
        raise RuntimeError("Escape opened with the wrong camera")


def verify_bytes(entries):
    for entry in entries:
        local = Path("dist") / (entry["path"].lstrip("/") or "index.html")
        if entry.get("sha256") != hashlib.sha256(local.read_bytes()).hexdigest():
            raise RuntimeError(f"Served bytes differ from dist for {entry['path']}")


def reject_mutation(check, reason):
    try:
        check()
    except RuntimeError as error:
        if reason in str(error):
            return
        raise
    raise RuntimeError(f"Smoke check accepted a deliberate regression: {reason}")


def require_escape_geometry(scene, width, height):
    geometry = scene.evaluate("""el => {
      const stage = el.querySelector('.terrain-stage').getBoundingClientRect();
      const caption = el.querySelector('.terrain-caption');
      const estimate = el.querySelector('.escape-time-to-endpoint').getBoundingClientRect();
      return {mapTop: stage.top, mapHeight: stage.height, captionHeight: caption.getBoundingClientRect().height,
        captionContentHeight: caption.scrollHeight, estimateHeight: estimate.height};
    }""")
    if not 42 <= geometry["mapTop"] <= 44:
        raise RuntimeError(f"Escape map entry out of bounds: {geometry}")
    if width == 1440 and height == 900 and geometry["mapHeight"] < 750:
        raise RuntimeError(f"Escape desktop map leaves usable space empty: {geometry}")
    if width <= 760 and (geometry["captionHeight"] > 60 or geometry["captionContentHeight"] > geometry["captionHeight"] + 2):
        raise RuntimeError(f"Escape caption clips or exceeds 60 pixels: {geometry}")
    if geometry["estimateHeight"] <= 0:
        raise RuntimeError(f"Endpoint readout has no reserved line: {geometry}")
    return geometry


def smoke(page, origin, language, width, height, falsify, large=False):
    page.set_viewport_size({"width": width, "height": height})
    text = "&text=large" if large else ""
    page.goto(f"{origin}/?lang={language}&lesson=escape{text}#explore", wait_until="domcontentloaded")
    start = page.locator(".escape-playback .primary")
    cue = page.locator(".escape-route-cue")
    scene = page.locator('.terrain-rehearsal[data-experiment="escape"]')
    scene.wait_for(timeout=45000)
    require_walk(scene)
    require_first_screen(start)
    require_first_screen(cue)
    if falsify:
        scene.evaluate("el => { el.dataset.camera = 'overview'; }")
        reject_mutation(lambda: require_walk(scene), "wrong camera")
        scene.evaluate("el => { el.dataset.camera = 'walk'; }")
        cue.evaluate("el => { el.style.transform = 'translateY(200vh)'; }")
        reject_mutation(lambda: require_first_screen(cue), "clipped or covered")
        cue.evaluate("el => { el.style.removeProperty('transform'); }")
    page.locator(".terrain-canvas[data-eye-viewport]").wait_for(state="attached", timeout=45000)
    page.evaluate("document.fonts.ready")
    before = require_escape_geometry(scene, width, height)
    caption = scene.locator(".terrain-caption")
    require_first_screen(caption.locator(".terrain-map-key:not(.ddpm-maps-trigger)"))
    credits = caption.locator(".terrain-credits a")
    expect(credits).to_have_count(3)
    for credit in credits.all():
        require_first_screen(credit)
    if falsify and width == 1440:
        stage = scene.locator(".terrain-stage")
        stage.evaluate("element => element.style.maxHeight = '620px'")
        reject_mutation(lambda: require_escape_geometry(scene, width, height), "desktop map")
        stage.evaluate("element => element.style.removeProperty('max-height')")
    if falsify and width == 320 and large:
        caption.evaluate("element => { element.style.minHeight = '78px'; }")
        reject_mutation(lambda: require_escape_geometry(scene, width, height), "exceeds 60 pixels")
        caption.evaluate("element => { element.style.removeProperty('min-height'); }")
        caption.evaluate("""element => {
            element.style.maxHeight = Math.floor(element.getBoundingClientRect().height / 2) + 'px';
            element.style.overflow = 'hidden';
        }""")
        reject_mutation(lambda: require_escape_geometry(scene, width, height), "caption clips")
        caption.evaluate("element => { element.style.removeProperty('max-height'); element.style.removeProperty('overflow'); }")
    start.click()
    expect(start).to_have_accessible_name(
        "หยุดแบบฝึกอพยพชั่วคราว" if language == "th" else "Pause escape practice",
        timeout=15000,
    )
    require_first_screen(start)
    require_first_screen(cue)
    after = require_escape_geometry(scene, width, height)
    if abs(after["estimateHeight"] - before["estimateHeight"]) > 1:
        raise RuntimeError("Starting Escape changes the space needed by its readout")
    if falsify and width == 1440:
        key = page.locator(".terrain-caption .terrain-map-key:not(.ddpm-maps-trigger)")
        key.click()
        expect(start).to_have_accessible_name("Play escape practice")
        stopped = scene.get_attribute("data-exercise-seconds")
        page.keyboard.press("Escape")
        expect(key).to_be_focused()
        page.wait_for_timeout(300)
        if scene.get_attribute("data-exercise-seconds") != stopped:
            raise RuntimeError("Closing Map key resumed background playback")
        require_walk(scene)
        start.click()
        expect(start).to_have_accessible_name("Pause escape practice")
        canvas = scene.locator(".maplibregl-canvas").bounding_box()
        x, y = canvas["x"] + 0.25 * canvas["width"], canvas["y"] + 0.6 * canvas["height"]
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x + 80, y + 20, steps=6)
        page.mouse.up()
        expect(scene).to_have_attribute("data-camera", "overview")
        expect(start).to_have_accessible_name("Play escape practice")
        stopped = scene.get_attribute("data-exercise-seconds")
        page.wait_for_timeout(300)
        if scene.get_attribute("data-exercise-seconds") != stopped:
            raise RuntimeError("Manual map movement failed to retain a paused clock")
    if page.locator("html").get_attribute("lang") != language:
        raise RuntimeError("Escape opened in the wrong language")
    return {"view": "escape", "camera": "walk", "language": language, "viewport": [width, height],
            "textSize": "large" if large else "standard", "beforeStart": before, "afterStart": after}


def check_entry(browser, origin, tab, assets):
    page = browser.new_page(viewport={"width": 667, "height": 375})
    scripts = set()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("requestfailed", lambda request: errors.append(f"{request.url}: {request.failure}")
            if request.url.startswith(origin) else None)

    def record(response):
        if response.url.startswith(f"{origin}/assets/") and response.url.endswith(".js"):
            path = urlsplit(response.url).path
            scripts.add(path)
            assets.add(path)

    page.on("response", record)
    page.goto(f"{origin}/?lang=th&text=large#{tab}", wait_until="domcontentloaded")
    page.locator(f'main[data-page="{tab}"]').wait_for()
    if tab in ("prepare", "drill"):
        form = page.locator("#plan-form" if tab == "prepare" else "#drill-form")
        try:
            form.first.wait_for(state="attached", timeout=30000)
        except Exception as error:
            raise RuntimeError(f"{tab} direct entry did not mount. Browser errors: {errors}") from error
        expect(form).to_have_count(1)
        for other in {"prepare", "drill", "research"} - {tab}:
            target = {"prepare": "#plan-form", "drill": "#drill-form", "research": ".research-dossier"}[other]
            expect(page.locator(target)).to_have_count(0)
        field = form.locator("input").first
        field.fill("Scope smoke test", force=True)
        entry_scripts = scripts.copy()
        page.locator('.masthead-nav button[aria-label^="Research /"]').click()
        page.locator(".research-dossier").wait_for(state="attached", timeout=30000)
        nav = "Plan" if tab == "prepare" else "Drill"
        page.goto(f"{origin}/?lang=th&text=large#{tab}")
        expect(page.locator("main")).to_have_attribute("data-page", tab)
        expect(field).to_have_value("Scope smoke test")
        page.locator('.masthead-nav button[aria-label^="Research /"]').click()
        page.locator(f'.masthead-nav button[aria-label^="{nav} /"]').click()
        expect(form).to_have_count(1)
        expect(field).to_have_value("Scope smoke test")
        scripts = entry_scripts
    if tab == "research":
        panel = page.locator(".research-dossier")
        trigger = panel.locator(".technical-data-trigger")
        trigger.click()
        dialog = page.locator("dialog[open]")
        dialog.wait_for()
        for name in ("เส้นทาง JSON", "GeoJSON", "ดาวน์โหลดผล CSV", "ดาวน์โหลด BibTeX"):
            link = dialog.get_by_text(name, exact=True)
            if not link.evaluate(BOUNDS):
                raise RuntimeError(f"Research file {name} is inaccessible in Thai landscape")
        with page.expect_download() as pending:
            dialog.get_by_text("ดาวน์โหลดผล CSV", exact=True).click()
        if pending.value.suggested_filename != "khao-lak-reported-results.csv":
            raise RuntimeError("Results download returned the wrong file")
        body = pending.value.path().read_text(encoding="utf-8")
        if not all(value in body for value in ("21.8", "22.6", "1.2", "2.9")):
            raise RuntimeError("Results download is missing the model timing pairs")
        page.keyboard.press("Escape")
        expect(trigger).to_be_focused()
    page.close()
    return {
        "view": tab, "language": "th", "viewport": [667, 375],
        "gzipJsBytes": sum(len(gzip.compress((Path("dist") / path[1:]).read_bytes())) for path in scripts),
    }



def check_technical_link(browser, origin, assets, width=390, height=844):
    page = browser.new_page(viewport={"width": width, "height": height})

    def record(response):
        url = urlsplit(response.url)
        if response.url.startswith(f"{origin}/assets/") and url.path.endswith((".js", ".css")):
            assets.add(url.path)

    page.on("response", record)
    page.goto(f"{origin}/?lang=th#tech-replay-water", wait_until="domcontentloaded")
    expect(page.locator("main")).to_have_attribute("data-page", "research", timeout=30000)
    dialog = page.locator("dialog[open]")
    heading = dialog.locator("#tech-replay-water h3")
    expect(heading).to_be_focused(timeout=30000)
    box = dialog.bounding_box()
    if not box or box["y"] < 0 or box["y"] + box["height"] > height:
        raise RuntimeError(f"Technical dialog extends beyond the {width}×{height} viewport: {box}")
    require_first_screen(heading)
    require_first_screen(dialog.locator("#tech-replay-water a[download]"))
    page.keyboard.press("Escape")
    expect(dialog).to_have_count(0)
    expect(page.locator(".research-dossier .technical-data-trigger")).to_be_focused()
    page.evaluate("location.hash = '#tech-practice-inputs'")
    heading = dialog.locator("#tech-practice-inputs h3")
    expect(heading).to_be_focused()
    require_first_screen(heading)
    page.keyboard.press("Escape")
    expect(dialog).to_have_count(0)
    page.close()
    return {"view": "technical-link", "language": "th", "viewport": [width, height]}

BANNER_FAULTS = """() => {
  const masthead = document.querySelector('.soonami-masthead'), frame = masthead.getBoundingClientRect(), faults = [];
  const right = document.querySelector('main').getBoundingClientRect().right;
  if (right > innerWidth + 1) faults.push(`main ends at ${right}`);
  const boxes = [...masthead.querySelectorAll('button, select')].map(e => [e, e.getBoundingClientRect()]).filter(([, b]) => b.width);
  const map = document.querySelector('.terrain-stage,.map-wrap')?.getBoundingClientRect();
  if (frame.height > 36.5) faults.push('masthead taller than 36px');
  for (const [e,b] of boxes) {
    // Only transparent touch padding may extend into the strip before the map.
    const style = getComputedStyle(e);
    const strip = b.bottom > frame.bottom + 1;
    const clear = !strip || (map && b.bottom <= Math.min(map.top,44) + .5 &&
      b.bottom - parseFloat(style.paddingBottom) <= frame.bottom + .5 &&
      (style.backgroundClip === 'content-box' || style.backgroundColor === 'rgba(0, 0, 0, 0)') &&
      e.contains(document.elementFromPoint(b.x + b.width/2,b.bottom - 1)));
    if (!clear || b.left < -1 || b.right > innerWidth + 1 || b.top < frame.top - 1)
      faults.push(`outside the banner: ${e.getAttribute('aria-label') || e.textContent}`);
  }
  if (!boxes.some(([e]) => e.textContent.trim() === '1784')) faults.push('1784 is not visible');
  return faults;
}"""


def check_banner(browser, origin):
    """main and the banner clip their overflow, so a cut-off screen never shows as page scroll."""
    page = browser.new_page()
    for lang in ("th", "en"):
        for width, height in ((320, 700), (390, 844), (768, 1024), (1100, 800), (1440, 900)):
            page.set_viewport_size({"width": width, "height": height})
            page.goto(f"{origin}/?lang={lang}#explore", wait_until="domcontentloaded")
            page.locator(".terrain-rehearsal .rehearsal-play").first.wait_for(timeout=30000)
            faults = page.evaluate(BANNER_FAULTS)
            if faults:
                raise RuntimeError(f"Banner {lang} {width}×{height}: {faults}")
    page.close()


SAFETY_HIDDEN = """() => {
  const panel = document.querySelector('.wave-panel'), frame = panel.getBoundingClientRect();
  const line = [...panel.querySelectorAll('p')].find(p => p.textContent.includes('1784')).getBoundingClientRect();
  return line.top < frame.top || line.bottom > Math.min(frame.bottom, innerHeight) + 1 ? `${line.top}-${line.bottom}, panel ends ${frame.bottom}` : '';
}"""


WAVE_COUNT = """() => {
  const end = document.querySelector('.wave-count').getBoundingClientRect().bottom, safety = document.querySelector('.wave-safety').getBoundingClientRect().top;
  return end > safety + 1 ? `the sentence under the result ends ${end}, safety line starts ${safety}` : '';
}"""
WAVE_SITES = """() => {
  const map = document.querySelector('.wave-map').getBoundingClientRect(), safety = document.querySelector('.wave-safety').getBoundingClientRect().top;
  const row = document.querySelector('.wave-sites tbody tr').getBoundingClientRect();
  const control = document.querySelector('.wave-faces .wave-sources'), source = control?.getBoundingClientRect();
  // In landscape the key is below the map, beside the warning. Test actual
  // occlusion at the centre and inside every corner, including the warning.
  const clear = source?.height && source.width && [[.5,.5],[.1,.1],[.9,.1],[.1,.9],[.9,.9]]
    .every(([x,y]) => control.contains(document.elementFromPoint(source.left+source.width*x, source.top+source.height*y)));
  const out = [...document.querySelectorAll('.wave-site')].filter(e => { const r = e.getBoundingClientRect(); return r.left < map.left || r.right > map.right || r.top < map.top || r.bottom > map.bottom; });
  if (out.length) return `sites ${out.map(e => e.textContent)} are off the map`;
  return row.bottom > safety + 1 ? `first site row ends ${row.bottom}, safety line starts ${safety}` : !clear ? 'the sources button is covered' : '';
}"""
WAVE_COVERED = """() => {
  const end = Math.max(...[...document.querySelectorAll('.wave-walk h2, .wave-choices')].map(e => e.getBoundingClientRect().bottom));
  const safety = document.querySelector('.wave-safety').getBoundingClientRect().top;
  const [a, b] = [...document.querySelectorAll('.wave-marks span')].map(e => e.getBoundingClientRect());
  const panel = document.querySelector('.wave-panel').getBoundingClientRect().right;
  const wide = Math.max(...[...document.querySelectorAll('.wave-choices select')].map(e => e.getBoundingClientRect().right));
  if (wide > panel + 1) return `a choice ends at ${wide}, panel at ${panel}`;
  return end > safety + 1 ? `choices end ${end}, safety line starts ${safety}` : a.right > b.left ? `chart labels meet at ${a.right}` : '';
}"""
FOOTER_CUT = """() => {
  const end = Math.max(...[...document.querySelectorAll('.source-footer-row > *')].map(e => e.getBoundingClientRect().bottom));
  return end > innerHeight + .5 ? `${end} of ${innerHeight}` : '';
}"""


WAVE_CASES = (("th", ""), ("en", ""), ("th", "&text=large"), ("en", "&text=large"))


# Contours must really be drawn, and the crowd's four live counts must always add up to everyone.
WAVE_CROWD = r"""() => {
  const lines = +(document.querySelector('.wave-map').dataset.contours || 0), text = document.querySelector('.wave-count').textContent;
  const people = (text.match(/\d[\d,]*/g) || []).slice(0, 4).reduce((a, v) => a + +v.replace(/,/g, ''), 0);
  return lines < 10 ? `${lines} contour lines` : people !== 5000 ? `${people} people in: ${text}` : '';
}"""


def check_wave_safety(browser, origin, cases=WAVE_CASES, falsify=False):
    """The 2004 panel scrolls on phones; the line saying it is no forecast must not scroll away with it.

    It must not cover the walking result or its two choices either. Large text on a phone held sideways
    is the known exception: there the choices still need a scroll. The sentence under the result also needs one
    in large text at 390×600. The sites tab must show every numbered site on the map.
    """
    page = browser.new_page(reduced_motion="reduce")
    sizes = ((320, 700), (360, 740), (390, 600), (390, 844), (667, 375), (844, 390), (1024, 768), (1440, 900))
    for lang, text in cases:
        for width, height in sizes:
            page.set_viewport_size({"width": width, "height": height})
            page.goto("about:blank")
            page.goto(f"{origin}/?lang={lang}{text}#wave", wait_until="domcontentloaded")
            page.locator(".wave-view[data-ready=true] .wave-play .primary:enabled").wait_for(timeout=30000)
            cut = page.evaluate(FOOTER_CUT) or ("" if text and height < 400 else page.evaluate(WAVE_COVERED))
            if not cut and not (text and height <= 600):
                cut = page.evaluate(WAVE_COUNT)
            if cut:
                raise RuntimeError(f"2004 view or footer cut off {lang}{text} {width}×{height}: {cut}")
            if (width, height) in ((390, 844), (1440, 900)):
                for _ in range(60):
                    cut = page.evaluate(WAVE_CROWD)
                    if not cut:
                        break
                    page.wait_for_timeout(500)
                else:
                    raise RuntimeError(f"2004 view {lang}{text} {width}×{height}: {cut}")
            for face in page.locator(".wave-faces button[aria-pressed]:visible").all() or [None]:
                if face:
                    face.click()
                hidden = page.evaluate(SAFETY_HIDDEN)
                if hidden:
                    raise RuntimeError(f"2004 safety line hidden {lang} {width}×{height}: {hidden}")
            if page.locator(".wave-faces").is_visible():
                for _ in range(20):
                    cut = page.evaluate(WAVE_SITES)
                    if not cut:
                        break
                    page.wait_for_timeout(250)
                else:
                    raise RuntimeError(f"2004 sites tab {lang}{text} {width}×{height}: {cut}")
                if falsify and width == 667 and lang == 'th' and not text:
                    page.evaluate("""() => {
                      const r = document.querySelector('.wave-faces .wave-sources').getBoundingClientRect();
                      const cover = document.createElement('div');
                      cover.id = 'test-occlusion';
                      Object.assign(cover.style, {position:'fixed', zIndex:99999, left:r.x+'px', top:r.y+'px',
                        width:r.width+'px', height:r.height+'px'});
                      document.body.append(cover);
                    }""")
                    if page.evaluate(WAVE_SITES) != 'the sources button is covered':
                        raise RuntimeError("A covered map key escaped the sites check")
                    page.locator('#test-occlusion').evaluate('el => el.remove()')
                    page.locator('.wave-faces .wave-sources').click()
                    page.locator('dialog[open] [data-line=arrow]').wait_for()
                    page.keyboard.press("Escape")
    page.close()


TIMELINE_CUT = """() => {
  const t = document.querySelector('.rehearsal-timeline').getBoundingClientRect(), m = document.querySelector('main').getBoundingClientRect();
  const s = document.querySelector('.terrain-stage').getBoundingClientRect(), page = document.documentElement.scrollHeight;
  return !t.height || t.bottom > m.bottom + 1 || page > innerHeight || s.height < m.height * (innerHeight < 650 ? .48 : .52)
    ? `timeline ${t.top}-${t.bottom}, main ends ${m.bottom}, page ${page}, map ${s.height} of ${m.height}` : '';
}"""


SLOW_FRAMES = """() => new Promise(done => {
  let left = 8;
  const slow = () => { const end = performance.now() + 300; while (performance.now() < end); --left ? requestAnimationFrame(slow) : done(); };
  requestAnimationFrame(slow);
})"""


def check_timeline(browser, origin):
    """main clips its overflow, so a task panel taller than its row silently loses the clock and speed.

    The map floor is half the work area. This browser draws no 3D scene, whose caption takes one more line
    (14 px at 320 x 700), so the limit here is .52. A 600 px screen in large text only reaches .48."""
    for text in ("", "&text=large"):
        for lang in ("th", "en"):
            page = browser.new_page()
            for width, height in ((320, 700), (360, 740), (390, 600), (390, 844), (667, 375), (844, 390)):
                page.set_viewport_size({"width": width, "height": height})
                page.goto("about:blank")
                page.goto(f"{origin}/?lang={lang}{text}#explore", wait_until="domcontentloaded")
                play = page.locator(".terrain-rehearsal .rehearsal-play").first
                play.wait_for(timeout=30000)
                for state in ("idle", "running", "paused after slow frames"):
                    if state == "running":
                        play.click()
                        page.wait_for_timeout(1200)
                    elif state != "idle":
                        # The slow-frame notice takes the place of the route cue. Slow frames used to come only by chance.
                        if not page.locator(".playback-recovery").count():
                            page.evaluate(SLOW_FRAMES)
                        page.locator(".playback-recovery").wait_for(timeout=10000)
                    cut = page.evaluate(TIMELINE_CUT)
                    if cut:
                        raise RuntimeError(f"Timeline cut off {lang}{text} {width}×{height} {state}: {cut}")
            page.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--origin")
    parser.add_argument("--out", default="output/release-smoke.json")
    parser.add_argument("--falsify", action="store_true", help="prove camera, cue and stale byte checks reject deliberately bad evidence")
    args = parser.parse_args()
    server = None if args.origin else capture["serve"]("dist", 0)
    origin = args.origin or f"http://127.0.0.1:{server.server_address[1]}"
    try:
        with sync_playwright() as playwright:
            headed = os.environ.get("SOONAMI_SMOKE_HEADED") == "1"
            browser_args = ["--use-gl=angle"] if headed else [flag for flag in capture["CHROMIUM_ARGS"] if flag != "--single-process"]
            assets = set()

            def record_asset(response):
                url = urlsplit(response.url)
                if response.url.startswith(f"{origin}/assets/") and url.path.endswith((".js", ".css")):
                    assets.add(url.path)

            cases = []
            reading_browser = open_chromium(playwright.chromium, headless=not headed)
            try:
                check_banner(reading_browser, origin)
                check_wave_safety(reading_browser, origin, falsify=args.falsify)
                check_timeline(reading_browser, origin)
                cases.extend(check_entry(reading_browser, origin, tab, assets) for tab in ("prepare", "drill", "research"))
                cases.extend(check_technical_link(reading_browser, origin, assets, *size)
                             for size in ((390, 844), (667, 375)))
            finally:
                reading_browser.close()
            browser = open_chromium(playwright.chromium, headless=not headed, args=browser_args)
            for lang, size, large in (("th", (390, 844), False), ("th", (390, 600), True),
                                      ("th", (320, 700), True), ("en", (1440, 900), False)):
                page = browser.new_page()
                page.on("response", record_asset)
                print(f"Checking Escape {lang} {size[0]}×{size[1]}", flush=True)
                cases.append(smoke(page, origin, lang, *size, args.falsify, large=large))
                page.close()
            browser.close()
        receipt = capture["live_assets"](origin)
        known = {entry["path"] for entry in receipt["receipts"]}
        for path in sorted(assets - known):
            raw = capture["fetch"](f"{origin}{path}")
            receipt["receipts"].append({"path": path, "sha256": hashlib.sha256(raw).hexdigest(), "bytes": len(raw)})
        verify_bytes(receipt["receipts"])
        if args.falsify:
            stale = {**receipt["receipts"][0], "sha256": "0" * 64}
            reject_mutation(lambda: verify_bytes([stale]), "Served bytes differ")
        out = Path(args.out)
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps({**receipt, "cases": cases}, indent=2) + "\n")
        print(f"PASS Escape first cue and Start in Thai on phone and English on desktop · {out}")
    finally:
        if server:
            server.shutdown()


if __name__ == "__main__":
    main()
