#!/usr/bin/env python3
"""Exercise the field probe with real browser controls and interrupted trials."""

import argparse
import json
from pathlib import Path
from runpy import run_path

from playwright.sync_api import expect, sync_playwright

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("origin")
args = parser.parse_args()
scripts = Path(__file__).resolve().parent
probe = (scripts / "field-pilot-probe.js").read_text(encoding="utf-8")
tap_map_control = run_path(str(scripts / "profile-playback.py"))["tap_map_control"]


def arm(page):
    page.evaluate(probe)
    page.evaluate("""() => {
      window.trial = soonamiPilot.next({input: 'Playwright emulated touch'});
    }""")


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(headless=False, args=["--use-gl=angle"])
    context = browser.new_context(viewport={"width": 411, "height": 727}, device_scale_factor=2.625,
                                  is_mobile=True, has_touch=True)
    page = context.new_page()
    base = args.origin.rstrip("/")
    scene = page.locator('.terrain-rehearsal[data-state="ready"]')
    play = page.locator(".classroom-start .rehearsal-play")
    results = []

    for language, mode, action in (("th", "Fly-by", "complete"), ("en", "2D map", "pause"),
                                   ("th", "2D map", "background"), ("en", "2D map", "frozen clock")):
        page.goto(f"{base}/?lang={language}&lesson=bang-niang-v1#explore", wait_until="domcontentloaded")
        expect(scene).to_be_visible(timeout=60000)
        tap_map_control(page, mode)
        expect(scene).to_have_attribute("data-exercise-seconds", "0.000")
        arm(page)
        play.tap()
        page.wait_for_function("""() => Number(document.querySelector('.terrain-rehearsal')
          .dataset.exerciseSeconds) > 0""")
        if action == "pause":
            play.tap()
        if action == "background":
            # Playwright keeps pages visible on some hosts. Deliver the hidden
            # document state and event without interrupting the test runner.
            page.evaluate("""() => {
              Object.defineProperty(document, 'hidden', {value: true});
              document.dispatchEvent(new Event('visibilitychange'));
            }""")
        if action == "frozen clock":
            scene.evaluate("""scene => {
              const frozen = {...scene.dataset};
              Object.defineProperty(scene, 'dataset', {get: () => frozen});
            }""")
        result = page.evaluate("() => window.trial")
        assert result["language"] == language and result["tapToClockMs"] is not None, result
        assert result["mode"] == ("2D" if mode == "2D map" else "3D"), result
        if action == "complete":
            assert result["status"] == "complete", result
            assert result["p95RafIntervalMs"] is not None and result["clockAdvanceDuringSampleSeconds"] > 0, result
        else:
            expected = {"background": "backgrounded", "pause": "playback paused, stalled or finished",
                        "frozen clock": "clock stopped advancing"}[action]
            assert result["status"] == expected and result["p95RafIntervalMs"] is None, result
        assert "storageError" not in result, result
        results.append(result)

    page.reload(wait_until="domcontentloaded")
    page.evaluate(probe)
    assert page.evaluate("soonamiPilot.trials()") == results
    print(json.dumps(results, ensure_ascii=False, indent=2))
    browser.close()
