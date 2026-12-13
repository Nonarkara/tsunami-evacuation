"""Check the caption with aerial tiles held during a change of place."""

import argparse
import re
from playwright.sync_api import expect, sync_playwright

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("origin")
args = parser.parse_args()
origin = args.origin.rstrip("/")
flags = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"]

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(args=flags)
    for lang, loading, relief, area_name, plan in (
        ("en", "terrain loading", "1× relief", "Select coastal area", "2D replay"),
        ("th", "กำลังโหลดภูมิประเทศ", "ความสูง 1 เท่า", "เลือกพื้นที่ชายฝั่ง", "เล่นซ้ำ 2D"),
    ):
        page = browser.new_page(viewport={"width": 1024, "height": 768}, reduced_motion="reduce")
        held = []
        hold_tiles = False

        def imagery(route):
            if hold_tiles:
                held.append(route)
            else:
                route.continue_()

        page.route("**/World_Imagery/MapServer/tile/**", imagery)
        # Use the normal terrain status branch on every area, including Bang Niang.
        page.route("**/data/buildings-*.json", lambda route: route.abort())
        page.goto(f"{origin}/?lang={lang}#explore", wait_until="domcontentloaded")
        caption = page.locator(".terrain-caption .caption-top > span").first
        area = page.get_by_label(area_name)
        expect(caption).to_contain_text(relief, timeout=40000)
        original = area.input_value()
        hold_tiles = True
        alternative = "0" if original != "0" else "1"
        area.select_option(alternative)
        name = area.locator("option:checked").inner_text().split(" · ", 1)[1]
        expect(caption).to_contain_text(name)
        expect(caption).to_contain_text(loading)
        for _ in range(25):
            if held:
                break
            page.wait_for_timeout(200)
        assert held, f"{lang}: no request was held"
        # Return while the alternate view still has unsettled tile requests.
        area.select_option(original)
        original_name = area.locator("option:checked").inner_text().split(" · ", 1)[1]
        expect(caption).to_contain_text(original_name)
        hold_tiles = False
        for route in held:
            route.continue_()
        expect(caption).to_contain_text(relief, timeout=40000)
        page.get_by_role("button", name="2D map", exact=True).click()
        expect(caption).to_contain_text(plan)
        print(f"{lang}: loading on area change, {len(held)} held requests, ready on return and correct 2D caption", flush=True)
        page.close()
    browser.close()
