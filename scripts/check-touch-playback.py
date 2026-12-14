"""Check the touch viewport's canvas budget and exact playback actions."""

import argparse
import json
import re
from playwright.sync_api import expect, sync_playwright

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("origin")
args = parser.parse_args()
origin = args.origin.rstrip("/")


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(args=["--use-gl=angle"], headless=False)
    page = browser.new_page(
        viewport={"width": 411, "height": 727}, device_scale_factor=2.625,
        is_mobile=True, has_touch=True, reduced_motion="reduce",
    )
    page.goto(f"{origin}/?lang=en&lesson=bang-niang-v1#explore", wait_until="domcontentloaded")
    scene = page.locator('.terrain-rehearsal[data-state="ready"]')
    expect(scene).to_be_visible(timeout=60000)
    canvas = scene.locator(".maplibregl-canvas")
    budget = canvas.evaluate("""canvas => ({
      coarse: matchMedia('(pointer: coarse)').matches,
      ratio: devicePixelRatio,
      css: [canvas.clientWidth, canvas.clientHeight],
      render: [canvas.width, canvas.height],
    })""")
    assert budget["coarse"] and budget["ratio"] > 2
    assert all(abs(render - css * 2) <= 1 for render, css in zip(budget["render"], budget["css"])), budget

    play = page.locator(".classroom-start .rehearsal-play")
    slider = page.locator(".classroom-console input[type=range]")
    speed = page.locator(".classroom-console .rehearsal-timeline select")
    speed.select_option("1")
    slider.fill("1200")
    expect(scene).to_have_attribute("data-exercise-seconds", "1200.000")
    play.tap()
    expect(play).to_have_accessible_name("Pause rehearsal")
    page.wait_for_function("""() => Number(document.querySelector('.terrain-rehearsal')
      .dataset.exerciseSeconds) > 1200.2""")
    play.tap()
    expect(play).to_have_accessible_name("Resume rehearsal")
    stopped = scene.get_attribute("data-exercise-seconds")
    page.wait_for_timeout(250)
    expect(scene).to_have_attribute("data-exercise-seconds", stopped)

    page.get_by_role("button", name=re.compile("^Peak at pinch")).tap()
    expect(page.locator(".classroom-queue")).to_contain_text("474")
    page.get_by_role("button", name=re.compile("^Last arrival")).tap()
    expect(page.locator(".classroom-measures")).to_contain_text("1,500 / 1,500")
    expect(play).to_have_accessible_name("Replay rehearsal")
    play.tap()
    expect(play).to_have_accessible_name("Pause rehearsal")
    assert float(scene.get_attribute("data-exercise-seconds")) < 8

    print(json.dumps({"canvas": budget, "pause": stopped, "peakWaiting": 474,
                      "lastArrival": 1500, "replay": "pass"}))
    browser.close()
