"""Drive the reading pages and compare them with browser-rendered content rectangles."""

import argparse
import json
from playwright.sync_api import expect, sync_playwright

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("origin")
parser.add_argument("--engine", choices=("chromium", "webkit", "firefox"))
args = parser.parse_args()
origin = args.origin.rstrip("/")

GEOMETRY = """flow => {
  const win = flow.querySelector(':scope > .flow-window').getBoundingClientRect();
  const body = flow.querySelector('.flow-content');
  const base = body.getBoundingClientRect().left;
  const stride = flow.querySelector('.flow-window').clientWidth + parseFloat(getComputedStyle(body).columnGap);
  const range = document.createRange();
  const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
  const rects = [];
  const add = rectangles => {
    for (const box of rectangles) {
      if (box.width > 1 && box.height > 1) rects.push(box);
    }
  };
  for (let node; (node = walker.nextNode());) {
    const parent = node.parentElement;
    if (!node.textContent.trim() || parent.closest('[hidden],.sr-only,svg') ||
        getComputedStyle(parent).visibility === 'hidden') continue;
    range.selectNodeContents(node);
    add(range.getClientRects());
  }
  for (const el of body.querySelectorAll('button,input,select,textarea,canvas,svg,img')) {
    if (!el.closest('[hidden],.sr-only') && getComputedStyle(el).visibility !== 'hidden')
      add(el.getClientRects());
  }
  const groups = [...new Set(rects.map(box => Math.floor((box.left - base + 2) / stride)))].sort((a,b)=>a-b);
  const visible = rects.some(box => box.left < win.right - 1 && box.right > win.left + 1 &&
    box.top < win.bottom - 1 && box.bottom > win.top + 1);
  return { groups, visible, reported: Number(flow.dataset.pages) };
}"""


def walk(page, flow):
    expect(flow).to_be_visible()
    prev = flow.get_by_role("button", name="Previous page / หน้าก่อน")
    nxt = flow.get_by_role("button", name="Next page / หน้าถัดไป")
    counter = flow.locator(":scope > .page-turner [aria-live]")
    page.evaluate("document.fonts.ready")
    flow.evaluate("el => el.getBoundingClientRect()")
    original = flow.evaluate(GEOMETRY)
    assert original["groups"] == list(range(original["reported"])), original
    expect(prev).to_be_disabled()
    for number in range(1, original["reported"] + 1):
        expect(counter).to_have_text(f"{number} / {original['reported']}")
        assert flow.evaluate(GEOMETRY)["visible"], (number, original)
        if number < original["reported"]:
            nxt.click()
    expect(nxt).to_be_disabled()
    for _ in range(original["reported"] - 1):
        prev.click()
    expect(prev).to_be_disabled()
    return original["reported"]


def check_dialog(page, trigger):
    trigger.click()
    dialog = page.locator("dialog[open]")
    pages = walk(page, dialog.locator(".paged-flow"))
    page.keyboard.press("Escape")
    expect(dialog).to_have_count(0)
    expect(trigger).to_be_focused()
    return pages


def resize(page, flow):
    counter = flow.locator(":scope > .page-turner [aria-live]")
    next_page = flow.get_by_role("button", name="Next page / หน้าถัดไป")
    while next_page.is_enabled():
        next_page.click()
    next_page.evaluate("el => el.parentElement.querySelector('button:first-child').focus()")
    page.set_viewport_size({"width": 800, "height": 768})
    page.keyboard.press("Tab")
    page.wait_for_function(
        f"""selector => {{
          const flow = document.querySelector(selector);
          if (!flow) return false;
          const state = ({GEOMETRY})(flow);
          const label = flow.querySelector('.page-turner [aria-live]')?.textContent?.trim();
          return state.visible && state.reported === state.groups.at(-1) + 1 &&
            label?.endsWith('/ ' + state.reported);
        }}""",
        arg=".operations-pages", timeout=12000,
    )
    assert flow.evaluate(GEOMETRY)["visible"]
    for width, height in ((390, 844), (667, 375), (1440, 900), (1024, 768)):
        page.set_viewport_size({"width": width, "height": height})
        assert page.evaluate("document.documentElement.scrollHeight <= innerHeight")
    expect(counter).to_be_visible()
    return counter.inner_text()


with sync_playwright() as playwright:
    engines = [args.engine] if args.engine else ["chromium", "webkit", "firefox"]
    for name in engines:
        engine = getattr(playwright, name)
        flags = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] if name == "chromium" else []
        browser = engine.launch(args=flags, timeout=30000)
        page = browser.new_page(viewport={"width": 1024, "height": 768})
        results = {}
        for lang in ("en", "th"):
            page.set_viewport_size({"width": 1024, "height": 768})
            page.goto(f"{origin}/?lang={lang}&text=large#explore", wait_until="domcontentloaded")
            operations = page.locator(".operations-pages")
            operations.wait_for(timeout=45000)
            results[f"{lang}-operations"] = walk(page, operations)
            results[f"{lang}-ddpm"] = check_dialog(page, page.locator(".ddpm-maps-trigger"))
            if lang == "th":
                results["thai-resize"] = resize(page, operations)
            page.set_viewport_size({"width": 1440, "height": 900})
            page.goto(f"{origin}/?lang={lang}&text=large#research", wait_until="domcontentloaded")
            research = page.locator("#main > .paged-flow:visible")
            page.locator(".research-dossier").wait_for(timeout=30000)
            results[f"{lang}-research"] = walk(page, research)
            results[f"{lang}-technical"] = check_dialog(page, page.locator(".research-dossier .technical-data-trigger"))
        print(json.dumps({"engine": name, "version": browser.version, "journeys": results}, ensure_ascii=False), flush=True)
        browser.close()
