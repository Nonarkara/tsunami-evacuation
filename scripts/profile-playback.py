#!/usr/bin/env python3
"""Compare the Bang Niang playback path on built artifacts.

Reports browser rAF intervals, exercise-clock progress, observed DOM updates,
MapLibre people-source messages, synchronous postMessage time and canvas size.
Use --cpu-profile for raw Chromium main-thread CPU profiles. CPU samples do
not include worker/GPU execution. Each build uses the same browser and options.

  python3 scripts/profile-playback.py --dist dist --reference-dist before/dist \
      --out output/playback.json
  python3 scripts/profile-playback.py --origin https://tsunami.nonarkara.org \
      --out output/playback-live.json
"""

import argparse
import hashlib
import json
import platform
import statistics
import sys
from contextlib import ExitStack
from datetime import datetime, timezone
from pathlib import Path
from runpy import run_path
from urllib.parse import urlencode

from playwright.sync_api import expect, sync_playwright

capture = run_path(str(Path(__file__).with_name("capture-playback-evidence.py")))

# Passive hooks record the source traffic and DOM updates separately from rAF.
# The LD message and source field belong to the pinned MapLibre worker protocol.
OBSERVE = """() => {
    const messages = [];
    const pending = new Map();
    const observedWorkers = new WeakSet();
    const original = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (message, ...options) {
        if (message?.type !== 'LD' || message.data?.source !== 'people') {
            return original.call(this, message, ...options);
        }
        if (!observedWorkers.has(this)) {
            observedWorkers.add(this);
            this.addEventListener('message', ({ data }) => {
                if (data?.type !== '<response>') return;
                const probe = pending.get(data.id);
                if (!probe) return;
                probe.replyMs = performance.now() - probe.at;
                pending.delete(data.id);
            });
        }
        const start = performance.now();
        const result = original.call(this, message, ...options);
        const count = message.data.data?.features?.length ?? null;
        const probe = { at: start, ms: performance.now() - start, count };
        messages.push(probe);
        pending.set(message.id, probe);
        return result;
    };
    window.playbackBenchMessages = messages;
    if (!window.__REACT_DEVTOOLS_GLOBAL_HOOK__) {
        const commits = [];
        window.playbackBenchCommits = commits;
        window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
            supportsFiber: true,
            inject: () => 1,
            onCommitFiberRoot: () => commits.push(performance.now()),
        };
    }
}"""


SAMPLE = """async ({ duration, scene }) => {
    const stage = scene.querySelector('.terrain-canvas');
    const canvas = stage?.querySelector('canvas');
    if (!canvas) throw Error('Expected a MapLibre canvas');
    const gl = canvas.getContext('webgl2');
    const debug = gl?.getExtension('WEBGL_debug_renderer_info');
    const renderer = debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : null;
    const startClock = Number(scene.dataset.exerciseSeconds);
    const start = performance.now();
    let last = start;
    let readingUpdates = 0;
    let cameraUpdates = 0;
    const observer = new MutationObserver(records => {
        for (const entry of records) {
            if (entry.attributeName === 'data-exercise-seconds') readingUpdates++;
            if (entry.attributeName === 'data-follow-seconds') cameraUpdates++;
        }
    });
    observer.observe(scene, { attributes: true, attributeFilter: ['data-exercise-seconds'] });
    observer.observe(stage, { attributes: true, attributeFilter: ['data-follow-seconds'] });

    const frames = [];
    const end = await new Promise(resolve => {
        const tick = now => {
            // rAF's timestamp may precede the observer's initial registration.
            if (now > last) {
                frames.push(now - last);
                last = now;
            }
            if (now - start >= duration) resolve(now);
            else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
    });
    observer.disconnect();

    const round = n => Math.round(n * 1000) / 1000;
    const p95 = values => {
        if (!values.length) return null;
        const ordered = [...values].sort((a, b) => a - b);
        return round(ordered[Math.ceil(ordered.length * .95) - 1]);
    };
    const messages = window.playbackBenchMessages.filter(m => m.at >= start && m.at <= end);
    const wallSeconds = (end - start) / 1000;
    const endClock = Number(scene.dataset.exerciseSeconds);
    return {
        startClock,
        endClock,
        wallSeconds: round(wallSeconds),
        exerciseRate: round((endClock - startClock) / wallSeconds),
        p95RafMs: p95(frames),
        frames: frames.length,
        intervalsOver50Ms: frames.filter(ms => ms > 50).length,
        readingUpdates,
        reactRootCommits: window.playbackBenchCommits?.filter(time => time >= start && time <= end).length ?? null,
        cameraUpdates,
        peopleSourceMessages: messages.length,
        p95PostMessageMs: p95(messages.map(m => m.ms)),
        repliedDuringWindow: messages.filter(m => m.replyMs !== undefined && m.at + m.replyMs <= end).length,
        p95PeopleSourceReplyMs: p95(messages.filter(m => m.replyMs !== undefined && m.at + m.replyMs <= end).map(m => m.replyMs)),
        peakFeatureCount: messages.some(m => m.count !== null)
            ? Math.max(...messages.filter(m => m.count !== null).map(m => m.count))
            : null,
        canvasCssSize: [canvas.clientWidth, canvas.clientHeight],
        canvasBufferSize: [canvas.width, canvas.height],
        renderer,
    };
}"""


def parse_case(value):
    try:
        mode, people, rate = value.split("-")
        people, rate = int(people), int(rate)
        if mode not in {"crowd", "2d", "escape"} or people not in {500, 1500, 5000} or rate not in {1, 5, 30, 120}:
            raise ValueError
        return mode, people, rate
    except ValueError:
        raise argparse.ArgumentTypeError("Use crowd, 2d or escape, followed by people and rate, e.g. 2d-1500-30")


def click_map_control(page, label):
    control = page.get_by_role("button", name=label, exact=True)
    if not control.is_visible():
        page.locator(".banner-overflow:visible").click()
        control.click()
        page.locator("dialog[open] .reading-close").click()
    else:
        control.click()


def profile(page, origin, case, args, profile_path):
    mode, people, rate = case
    params = {"lang": "en", "lesson": "escape" if mode == "escape" else "bang-niang-v1"}
    if mode != "escape":
        params["run"] = f"{people},1.4,0.25,2,0,1"
    page.add_init_script(f"({OBSERVE})()")
    cdp = page.context.new_cdp_session(page)
    if args.cpu_throttle != 1:
        cdp.send("Emulation.setCPUThrottlingRate", {"rate": args.cpu_throttle})
    page.goto(f"{origin}/?{urlencode(params)}#explore", wait_until="domcontentloaded")
    scene = page.locator('.terrain-rehearsal[data-state="ready"]')
    scene.wait_for(timeout=60000)

    if mode == "escape":
        play = page.locator(".escape-playback .primary")
        speed = page.get_by_label("Practice playback speed", exact=True)
        ruler = page.get_by_label("Practice time since exercise warning", exact=True)
        if people != 1500:
            page.get_by_label("People", exact=True).select_option(str(people), force=True)
        expect(play).to_be_enabled(timeout=60000)
    else:
        play = page.locator(".classroom-start .rehearsal-play")
        speed = page.locator(".classroom-console .rehearsal-timeline select")
        ruler = page.locator(".classroom-console input[type=range]")
        click_map_control(page, "2D map" if mode == "2d" else "Fly-by")

    speed.select_option(str(rate))
    if mode == "escape":
        # The Escape time ruler can live on a reading page at this viewport.
        ruler.evaluate("""(el, second) => {
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, second);
            el.dispatchEvent(new Event('input', { bubbles: true }));
        }""", args.start_seconds)
    else:
        ruler.fill(str(args.start_seconds))
    expect(scene).to_have_attribute("data-exercise-seconds", f"{args.start_seconds:.3f}")
    # Discard startup, initial source requests and the first camera reposition.
    page.wait_for_timeout(900)
    play.click()
    expect(play).to_have_accessible_name("Pause escape practice" if mode == "escape" else "Pause rehearsal")
    if profile_path:
        cdp.send("Profiler.enable")
        cdp.send("Profiler.start")
    result = page.evaluate(SAMPLE, {"duration": args.duration, "scene": scene.element_handle()})
    if profile_path:
        cpu_profile = cdp.send("Profiler.stop")["profile"]
        profile_path.write_text(json.dumps(cpu_profile))
        result["cpuProfile"] = profile_path.name
    result["exerciseStillPlaying"] = (play.get_attribute("aria-label") or "").startswith("Pause")
    result["entryAssets"] = page.evaluate("""() => [...document.querySelectorAll(
        'script[type="module"][src], link[rel="stylesheet"][href]')]
        .map(el => new URL(el.src || el.href).pathname)""")
    return result


def serve(stack, path):
    server = capture["serve"](str(path.resolve()), 0)
    stack.callback(server.server_close)
    stack.callback(server.shutdown)
    return f"http://127.0.0.1:{server.server_address[1]}"


def save(path, receipt):
    path.write_text(json.dumps(receipt, indent=2) + "\n", encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dist", type=Path, default=Path("dist"))
    parser.add_argument("--reference-dist", type=Path)
    parser.add_argument("--origin")
    parser.add_argument("--repeats", type=int, default=3)
    parser.add_argument("--duration", type=int, default=8000, help="Sample duration in wall milliseconds")
    parser.add_argument("--start-seconds", type=int, default=1200, help="Start of the moving exercise window")
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--headless", action="store_true", help="Use software rendering on the desktop host")
    parser.add_argument("--cpu-profile", action="store_true", help="Save a raw Chromium CPU profile for each sample")
    parser.add_argument("--cpu-throttle", type=float, default=1, help="Chromium main-thread slowdown multiplier")
    parser.add_argument("--scenarios", nargs="+", type=parse_case,
                        default=[("crowd", 1500, 30), ("2d", 1500, 30), ("crowd", 1500, 1),
                                 ("2d", 1500, 1), ("crowd", 5000, 30), ("2d", 5000, 30)])
    args = parser.parse_args()
    if args.repeats < 1 or args.duration < 500 or args.start_seconds < 0 or args.cpu_throttle < 1:
        parser.error("Use at least one repeat, 500 ms, a nonnegative start, and a CPU multiplier of at least 1.")
    args.out.parent.mkdir(parents=True, exist_ok=True)
    viewport = {"width": 411, "height": 727}
    receipt = {
        "capturedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "host": platform.platform(),
        "viewport": viewport,
        "deviceScaleFactor": 2.625,
        "input": "Playwright desktop browser with mobile viewport and touch settings",
        "softwareRequested": args.headless,
        "cpuThrottle": args.cpu_throttle,
        "sampleDurationMs": args.duration,
        "startSecond": args.start_seconds,
        "complete": False,
        "builds": {},
        "samples": [],
    }
    with ExitStack() as stack, sync_playwright() as playwright:
        variants = {}
        if args.reference_dist:
            variants["reference"] = serve(stack, args.reference_dist)
        variants["test"] = args.origin.rstrip("/") if args.origin else serve(stack, args.dist)
        for name, origin in variants.items():
            raw = capture["fetch"](f"{origin}/")
            receipt["builds"][name] = {"origin": origin, "htmlSha256": hashlib.sha256(raw).hexdigest()}
        flags = (["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
                 if args.headless else ["--use-gl=angle"])
        browser = playwright.chromium.launch(headless=args.headless, args=flags)
        receipt["browser"] = browser.version
        for case in args.scenarios:
            for repeat in range(args.repeats):
                # Alternate order to limit warm-cache or run-order bias.
                order = list(variants.items())
                if repeat % 2:
                    order.reverse()
                for name, origin in order:
                    context = browser.new_context(viewport=viewport, device_scale_factor=2.625, is_mobile=True, has_touch=True)
                    try:
                        page = context.new_page()
                        label = "-".join(map(str, case))
                        destination = args.out.with_name(f"{args.out.stem}-{label}-{name}-{repeat + 1}.cpuprofile") if args.cpu_profile else None
                        print(f"{label} {name} repeat {repeat + 1}", flush=True)
                        result = profile(page, origin, case, args, destination)
                        receipt["samples"].append({"build": name, "scenario": label, "repeat": repeat + 1, **result})
                        save(args.out, receipt)
                        print(json.dumps(result), flush=True)
                    finally:
                        context.close()
        browser.close()
    receipt["complete"] = True
    save(args.out, receipt)
    for scenario in dict.fromkeys(sample["scenario"] for sample in receipt["samples"]):
        for name in variants:
            runs = [sample for sample in receipt["samples"] if sample["scenario"] == scenario and sample["build"] == name]
            print(f"{scenario} {name}: median p95 rAF {statistics.median(row['p95RafMs'] for row in runs):.1f} ms", flush=True)


if __name__ == "__main__":
    sys.exit(main())
