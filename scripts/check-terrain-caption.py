"""Check the caption with aerial tiles held during a change of place."""

import argparse
import os
import struct
import zlib
from playwright.sync_api import expect, sync_playwright

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("origin")
args = parser.parse_args()
origin = args.origin.rstrip("/")
flags = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"]

def tile(rgb):
    """A deterministic test response for the two source-loading signals."""
    def chunk(key, data):
        return struct.pack(">I", len(data)) + key + data + struct.pack(">I", zlib.crc32(key + data))

    dimensions = struct.pack(">IIBBBBB", 256, 256, 8, 2, 0, 0, 0)
    pixels = (b"\0" + bytes(rgb) * 256) * 256
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", dimensions) + chunk(b"IDAT", zlib.compress(pixels)) + chunk(b"IEND", b"")


aerial_tile = tile((160, 170, 150))
dem_tile = tile((128, 0, 0))

def respond(route, body):
    route.fulfill(content_type="image/png", headers={"access-control-allow-origin": "*"}, body=body)


with sync_playwright() as playwright:
    headed = os.environ.get("SOONAMI_SMOKE_HEADED") == "1"
    for lang, loading, relief, area_name, plan in (
        ("en", "terrain loading", "1× relief", "Select coastal area", "2D replay"),
        ("th", "กำลังโหลดภูมิประเทศ", "ความสูง 1 เท่า", "เลือกพื้นที่ชายฝั่ง", "เล่นซ้ำ 2D"),
    ):
        browser = playwright.chromium.launch(headless=not headed, args=["--use-gl=angle"] if headed else flags)
        page = browser.new_page(viewport={"width": 1024, "height": 768}, reduced_motion="reduce")
        held = []
        hold_tiles = False

        def imagery(route):
            if hold_tiles:
                held.append(route)
            else:
                respond(route, aerial_tile)

        page.route("**/World_Imagery/MapServer/tile/**", imagery)
        page.route("**/terrarium/**", lambda route: respond(route, dem_tile))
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
        for _ in range(25):
            if held:
                break
            page.wait_for_timeout(200)
        assert held, f"{lang}: no request was held"
        print(f"{lang}: {len(held)} requests held during area change", flush=True)
        expect(caption).to_contain_text(loading)
        # Return while the alternate view still has unsettled tile requests.
        area.select_option(original)
        original_name = area.locator("option:checked").inner_text().split(" · ", 1)[1]
        expect(caption).to_contain_text(original_name)
        hold_tiles = False
        for route in held:
            respond(route, aerial_tile)
        expect(caption).to_contain_text(relief, timeout=40000)
        map_mode = page.get_by_role("button", name="2D map", exact=True)
        if not map_mode.is_visible():
            page.locator(".banner-overflow:visible").click()
        map_mode.click()
        expect(caption).to_contain_text(plan)
        print(f"{lang}: loading on area change, {len(held)} held requests, ready on return and correct 2D caption", flush=True)
        page.close()
        browser.close()
