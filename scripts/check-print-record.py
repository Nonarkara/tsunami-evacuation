"""The printed drill sheet must carry the drill record — 13 December 2026.

The print stylesheet hides every form control and replaces each one with a
print-value line, so a printed sheet is a record on paper rather than a picture
of an empty form. The plan already did this. The drill record did not: the
observer's participants, counted total, assisted count, elapsed minutes, route
and debrief were hidden by `input, select, textarea { display: none }` and no
print-value replaced them, so the sheet printed the labels with nothing beside
them. The entered observations were silently lost.

This check drives a real browser, fills the drill form with known values, asks
the browser for the print medium, and asserts that the sheet carries each value
in the field's own order, that no form control is on it, and that the drill's
two disclosures are open. The falsifier proves the check bites: with the
print-value line removed, the check must fail.

Usage:
    python3 scripts/check-print-record.py http://127.0.0.1:4199
    python3 scripts/check-print-record.py https://tsunami.nonarkara.org --falsify
"""
import argparse
from release_evidence import open_chromium, chromium_args
import sys

from playwright.sync_api import expect, sync_playwright

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("origin", nargs="?", default="http://127.0.0.1:4199")
parser.add_argument("--falsify", action="store_true",
                    help="prove the check rejects a sheet whose print values are missing")
args = parser.parse_args()
BASE = args.origin.rstrip("/")

CHROMIUM_ARGS = chromium_args(["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])

# The drill form's fields, in the order the sheet must carry them. The roles
# are read from the field's own shape, not from its label, so the check works
# in Thai and English alike.
EXPECTED = [
    ("route", "Beach road to the temple"),
    ("participants", "120"),
    ("reached", "118"),
    ("assisted", "4"),
    ("minutes", "18"),
    ("review", "Gate locked at the bridge"),
    ("owner", "Safety officer"),
    ("retest", "2026-12-20"),
]

READ = r"""
() => {
  const vis = el => { if (!el) return false; const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0; };
  return {
    printValues: [...document.querySelectorAll('.drill-form .print-value')].filter(vis)
      .map(el => el.textContent.trim()),
    controls: [...document.querySelectorAll('.drill-form input, .drill-form textarea')].filter(vis).length,
    debriefOpen: (document.querySelector('.drill-debrief')?.getBoundingClientRect().height ?? 0) > 60,
    historyOpen: (document.querySelector('.drill-history')?.getBoundingClientRect().height ?? 0) > 40,
    buttons: [...document.querySelectorAll('.drill-actions button, .drill-debrief button, .drill-history button')].filter(vis).length,
  };
}
"""

# The falsifier hides the print-value lines in the print medium: exactly the
# fault this check exists to catch, on the sheet the browser would print.
FALSIFIER = """
@media print { .drill-form .print-value { display: none !important; } }
"""

# The form's fields, identified by shape: the route is the first text input,
# the owner the second; the four counters are the number inputs in order; the
# debrief is the textarea; the retest date is the date input.
ROLES = """
() => {
  const els = [...document.querySelectorAll('.drill-form input, .drill-form textarea')];
  const numbers = els.filter(el => el.type === 'number');
  const texts = els.filter(el => el.type === 'text' || !el.type);
  const out = {};
  if (texts[0]) out.route = texts[0];
  if (texts[1]) out.owner = texts[1];
  ['participants', 'reached', 'assisted', 'minutes'].forEach((role, i) => { if (numbers[i]) out[role] = numbers[i]; });
  const area = els.find(el => el.tagName === 'TEXTAREA');
  if (area) out.review = area;
  const date = els.find(el => el.type === 'date');
  if (date) out.retest = date;
  return Object.fromEntries(Object.entries(out).map(([k, el]) => [k, [...els].indexOf(el)]));
}
"""

def check_headcount(page):
    fields = page.locator(".drill-counter-grid input")
    expect(fields).to_have_count(4)
    expect(page.locator(".drill-form .stackbar")).to_have_count(0)
    for field, value in zip(fields.all(), ("1", "1", "0", "18")):
        field.fill(value)
    for total in (1, 9, 10):
        fields.first.fill(str(total))
        fields.nth(1).fill(str(total - 1))
        for media in ("screen", "print"):
            page.emulate_media(media=media)
            stack = page.locator(".drill-form .stackbar")
            expect(stack).to_be_visible()
            expect(stack.locator(".stack-scale-start")).to_have_text("0")
            expect(stack.locator(".stack-scale-end")).to_have_text(str(total))
            expect(stack.locator(".stack-scale i")).to_have_count(5)
            expect(stack.locator(".stack-scale-mid")).to_have_count(int(total >= 10))
            if total == 10:
                expect(stack.locator(".stack-scale-mid")).to_have_text("5")
            expect(stack.locator(".stack-legend dd")).to_have_text([str(total - 1), "1"])
            if media == "print":
                expect(page.locator(".drill-counter-grid .print-value").first).to_have_text(str(total))
            page.emulate_media(media="screen")
    print("  Headcount scale verified on screen and in print for 1, 9 and 10", flush=True)


failures = []
with sync_playwright() as p:
    browser = open_chromium(p.chromium, args=CHROMIUM_ARGS)
    for lang in ("en", "th"):
        page = browser.new_page(viewport={"width": 1024, "height": 768})
        page.goto(f"{BASE}/?lang={lang}#drill", wait_until="load", timeout=60000)
        check_headcount(page)

        # The debrief and the saved records are closed on the screen; open them
        # so their fields can be filled the way an observer would, then close
        # them again. The print medium has to open them by itself, so the
        # check measures the stylesheet and not the script's own click.
        for summary in page.query_selector_all(".drill-form details > summary"):
            summary.click()
        page.wait_for_timeout(200)

        roles = page.evaluate(ROLES)
        for role, value in EXPECTED:
            index = roles.get(role)
            if index is None:
                failures.append(f"{lang}: the drill form has no {role} field")
                continue
            locator = page.locator(".drill-form input, .drill-form textarea").nth(index)
            locator.fill(value)
        page.wait_for_timeout(300)

        for summary in page.query_selector_all(".drill-form details > summary"):
            if summary.evaluate("el => el.parentElement.hasAttribute('open')"):
                summary.click()
        page.wait_for_timeout(200)

        if args.falsify:
            page.add_style_tag(content=FALSIFIER)
        page.emulate_media(media="print")
        page.wait_for_timeout(300)
        sheet = page.evaluate(READ)
        page.emulate_media(media="screen")

        wanted = [value for role, value in EXPECTED if role in roles]
        if sheet["printValues"] != wanted:
            failures.append(f"{lang}: the sheet carries {sheet['printValues']}, not {wanted}")
        if sheet["controls"]:
            failures.append(f"{lang}: {sheet['controls']} form control(s) still print")
        if not sheet["debriefOpen"]:
            failures.append(f"{lang}: the debrief disclosure is closed on the sheet")
        if not sheet["historyOpen"]:
            failures.append(f"{lang}: the saved-records disclosure is closed on the sheet")
        if sheet["buttons"]:
            failures.append(f"{lang}: {sheet['buttons']} app button(s) still print")
        print(f"{lang}: {len(sheet['printValues'])} print values, {sheet['controls']} controls on the sheet, "
              f"debrief {'open' if sheet['debriefOpen'] else 'closed'}, "
              f"records {'open' if sheet['historyOpen'] else 'closed'}", flush=True)
        page.close()
    browser.close()

if args.falsify:
    if not failures:
        failures.append("the falsifier was not rejected: the check accepted a sheet with no print values")
        print("FALSIFIER NOT REJECTED", flush=True)
    else:
        print("falsifier rejected:", failures[0], flush=True)
        failures = []

if failures:
    for line in failures:
        print("FAIL:", line, flush=True)
    sys.exit(1)
print("PRINT_RECORD_PASS")
