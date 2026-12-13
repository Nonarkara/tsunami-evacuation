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
        (parent.closest('details:not([open])') && !parent.closest('summary')) ||
        getComputedStyle(parent).visibility === 'hidden') continue;
    range.selectNodeContents(node);
    add(range.getClientRects());
  }
  const finalText = rects.at(-1);
  for (const el of body.querySelectorAll('button,input,select,textarea,canvas,svg,img')) {
    if (!el.closest('[hidden],.sr-only') && getComputedStyle(el).visibility !== 'hidden')
      add(el.getClientRects());
  }
  const index = box => Math.max(0, Math.floor((box.left - base + 2) / stride));
  const groups = [...new Set(rects.map(index))].sort((a,b)=>a-b);
  const visible = [...new Set(rects.filter(box => {
    const x = (box.left + box.right) / 2, y = (box.top + box.bottom) / 2;
    return x >= win.left && x <= win.right && y >= win.top && y <= win.bottom;
  }).map(index))].sort((a,b)=>a-b);
  const focus = document.activeElement;
  const focusInFlow = flow.contains(focus) && focus.getBoundingClientRect().width > 0;
  const position = Math.round((win.left - base) / stride);
  const terminal = !finalText || (finalText.left >= win.left - 2 && finalText.right <= win.right + 2
    && finalText.top >= win.top - 2 && finalText.bottom <= win.bottom + 2);
  return { groups, visible, position, terminal, focusInFlow, reported: Number(flow.dataset.pages) };
}"""


def walk(page, flow):
    expect(flow).to_be_visible()
    prev = flow.locator(":scope > .page-turner button:first-of-type")
    nxt = flow.locator(":scope > .page-turner button:last-of-type")
    counter = flow.locator(":scope > .page-turner [aria-live]")
    page.evaluate("document.fonts.ready")
    flow.evaluate("el => el.getBoundingClientRect()")
    for _ in range(int(flow.get_attribute("data-pages"))):
        if prev.is_disabled():
            break
        prev.click()
    page.wait_for_function(
        f"""el => {{
          const state = ({GEOMETRY})(el);
          return state.groups.length === state.reported && state.groups.every((n,i) => n === i);
        }}""", arg=flow.element_handle(), timeout=8000, polling=100,
    )
    original = flow.evaluate(GEOMETRY)
    assert original["groups"] == list(range(original["reported"])), original
    expect(prev).to_be_disabled()
    for number in range(1, original["reported"] + 1):
        expect(counter).to_have_text(f"{number} / {original['reported']}")
        page.wait_for_function(
            f"""([el, index]) => {{
              const state = ({GEOMETRY})(el);
              return state.position === index && state.visible.includes(index);
            }}""",
            arg=[flow.element_handle(), number - 1], timeout=5000,
        )
        if number < original["reported"]:
            nxt.click()
    expect(nxt).to_be_disabled()
    final = flow.evaluate(GEOMETRY)
    assert final["terminal"], ("terminal text is clipped", final)
    for number in range(original["reported"] - 1, 0, -1):
        prev.click()
        expect(counter).to_have_text(f"{number} / {original['reported']}")
    assert flow.evaluate(GEOMETRY)["position"] == 0
    expect(prev).to_be_disabled()
    return original["reported"]


def check_dialog(page, trigger):
    trigger.click()
    dialog = page.locator("dialog[open]")
    if dialog.evaluate("el => el.classList.contains('compact-reading')"):
        last_link = dialog.locator(".technical-nav a").last
        last_link.scroll_into_view_if_needed()
        assert last_link.evaluate("""el => {
          const r = el.getBoundingClientRect();
          const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
          return el.contains(hit);
        }""")
        assert page.evaluate("document.documentElement.scrollHeight <= innerHeight")
        pages = "compact"
    else:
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
    prev = flow.locator(":scope > .page-turner button:first-of-type")
    prev.focus()
    before = page.locator(".terrain-rehearsal").get_attribute("data-exercise-seconds")
    page.evaluate("""() => window.addEventListener('resize',
        () => { window.__readingResize = performance.now(); }, {once: true})""")
    page.set_viewport_size({"width": 800, "height": 768})
    page.keyboard.press("Enter")
    page.wait_for_function(
        f"""selector => {{
          const flow = document.querySelector(selector);
          const state = ({GEOMETRY})(flow);
          const [page, total] = flow.querySelector('.page-turner [aria-live]').textContent.split('/').map(Number);
          return state.position === page - 1 && state.visible.includes(page - 1)
            && total === state.groups.at(-1) + 1;
        }}""",
        arg=".operations-pages", timeout=12000,
    )
    elapsed = page.evaluate("Math.round(performance.now() - window.__readingResize)")
    assert flow.evaluate(GEOMETRY)["focusInFlow"]
    landing = counter.inner_text()
    for width, height in ((390, 844), (667, 375), (1440, 900), (1024, 768)):
        page.set_viewport_size({"width": width, "height": height})
        assert page.evaluate("document.documentElement.scrollHeight <= innerHeight")
    expect(counter).to_be_visible()
    expect(page.locator(".terrain-rehearsal")).to_have_attribute("data-exercise-seconds", before)
    return {"settledMs": elapsed, "landing": landing}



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
            research = page.locator("#main .paged-flow:visible").filter(has=page.locator(".research-dossier"))
            page.locator(".research-dossier").wait_for(timeout=30000)
            results[f"{lang}-research"] = walk(page, research)
            results[f"{lang}-technical"] = check_dialog(page, page.locator(".research-dossier .technical-data-trigger"))
        print(json.dumps({"engine": name, "version": browser.version, "journeys": results}, ensure_ascii=False), flush=True)
        browser.close()
