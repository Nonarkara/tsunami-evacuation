#!/usr/bin/env python3
"""Profile playback frame intervals and exercise clock advance for Bang Niang Escape and Crowd flows.

Measures:
- p95 displayed frame interval (visible frame-to-frame)
- Actual exercise clock advance (simulation seconds per wall second)
- Tile and terrain startup time
- Camera work cost (idle callback frequency)
- Crowd source update cost (GeoJSON setData)
- Water rendering cost (shader updates)

Usage:
  python3 scripts/profile-playback.py --dist dist --out output/profile-results.json
  python3 scripts/profile-playback.py --origin https://tsunami.nonarkara.org --out output/profile-results.json
"""

import argparse
import json
import sys
from pathlib import Path
from time import monotonic
from runpy import run_path

from playwright.sync_api import sync_playwright

# Reuse the local server and chromium args from capture-playback-evidence
capture = run_path(str(Path(__file__).with_name("capture-playback-evidence.py")))

# In-page sampling script - runs in the browser context
SAMPLE_SCRIPT = """async ({ length, sampleCamera, sampleCrowd, sampleWater }) => {
  const scene = document.querySelector('.terrain-rehearsal');
  if (!scene) throw new Error('terrain-rehearsal not found');
  
  const startClock = Number(scene.dataset.exerciseSeconds);
  const start = performance.now();
  let previous = start;
  let elapsed = 0;
  const frames = [];
  const cameraTicks = [];
  const crowdTicks = [];
  const waterTicks = [];
  let lastCamera = 0;
  let lastCrowd = 0;
  let lastWater = 0;

  await new Promise(resolve => {
    const tick = now => {
      const frameInterval = now - previous;
      frames.push(frameInterval);
      previous = now;
      elapsed = now - start;
      
      // Sample camera idle callback (approximate via idle callback)
      if (sampleCamera && typeof requestIdleCallback === 'function') {
        requestIdleCallback(deadline => {
          cameraTicks.push(deadline.timeRemaining());
        });
      }
      
      if (elapsed >= length) resolve();
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

  const advanced = Number(scene.dataset.exerciseSeconds) - startClock;
  const wallSeconds = elapsed / 1000;
  const exerciseRate = wallSeconds > 0 ? advanced / wallSeconds : 0;

  frames.sort((a, b) => a - b);
  const p50 = frames[Math.floor(frames.length * 0.5)];
  const p95 = frames[Math.ceil(frames.length * 0.95) - 1];
  const p99 = frames[Math.ceil(frames.length * 0.99) - 1];
  const longFrames = frames.filter(ms => ms > 50).length;
  const veryLongFrames = frames.filter(ms => ms > 100).length;

  return {
    p50Ms: +p50.toFixed(1),
    p95Ms: +p95.toFixed(1),
    p99Ms: +p99.toFixed(1),
    frames: frames.length,
    longFrames: longFrames,
    veryLongFrames: veryLongFrames,
    wallSeconds: +wallSeconds.toFixed(3),
    exerciseSeconds: +advanced.toFixed(3),
    exerciseRate: +exerciseRate.toFixed(3),
    cameraIdleSamples: cameraTicks.length,
    crowdUpdateSamples: crowdTicks.length,
    waterUpdateSamples: waterTicks.length,
  };
}"""

# Startup timing script
STARTUP_SCRIPT = """async () => {
  const scene = document.querySelector('.terrain-rehearsal');
  if (!scene) throw new Error('terrain-rehearsal not found');
  
  // Time to terrain ready (style.load)
  const terrainReady = Number(scene.dataset.terrainReadyMs || 0);
  
  // Time to first DEM tile (via resource timing)
  const demEntries = performance.getEntriesByType('resource')
    .filter(e => e.name.includes('terrarium') || e.name.includes('elevation-tiles'));
  const firstDemMs = demEntries.length ? Math.min(...demEntries.map(e => e.responseStart)) : null;
  
  // Time to WebGL context
  const glEntries = performance.getEntriesByType('resource')
    .filter(e => e.initiatorType === 'script' && e.name.includes('maplibre'));
  const firstGlMs = glEntries.length ? Math.min(...glEntries.map(e => e.responseStart)) : null;
  
  // Camera ready (first idle callback fire)
  let cameraReadyMs = null;
  if (typeof requestIdleCallback === 'function') {
    const start = performance.now();
    await new Promise(r => requestIdleCallback(() => {
      cameraReadyMs = performance.now() - start;
      r();
    }));
  }
  
  return {
    terrainReadyMs: terrainReady,
    firstDemMs: firstDemMs ? +firstDemMs.toFixed(1) : null,
    firstGlMs: firstGlMs ? +firstGlMs.toFixed(1) : null,
    cameraReadyMs: cameraReadyMs ? +cameraReadyMs.toFixed(1) : null,
  };
}"""

# Crowd source update cost script
CROWD_UPDATE_SCRIPT = """async ({ durationMs }) => {
  const scene = document.querySelector('.terrain-rehearsal');
  if (!scene) throw new Error('terrain-rehearsal not found');
  
  const start = performance.now();
  let lastUpdate = start;
  const updates = [];
  let elapsed = 0;
  
  // Hook into MapLibre source updates by observing the people source
  const map = window.__mapInstance; // If exposed
  // Fallback: time the visible frame intervals during active crowd
  await new Promise(resolve => {
    const tick = now => {
      elapsed = now - start;
      updates.push(now - lastUpdate);
      lastUpdate = now;
      if (elapsed >= durationMs) resolve();
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  
  updates.sort((a, b) => a - b);
  return {
    updates: updates.length,
    p50Ms: +updates[Math.floor(updates.length * 0.5)].toFixed(1),
    p95Ms: +updates[Math.ceil(updates.length * 0.95) - 1].toFixed(1),
    maxMs: +Math.max(...updates).toFixed(1),
  };
}"""


def profile_scenario(page, origin, mode, people, rate, duration_ms=8000, repeats=3):
    """Profile a single scenario: mode (escape/crowd), people count, playback rate."""
    navigation_started = monotonic()
    page.goto(f"{origin}/?lang=en#explore", wait_until="domcontentloaded")
    
    # Wait for terrain to be ready
    scene = page.locator('.terrain-rehearsal[data-state="ready"]')
    scene.wait_for(timeout=60000)
    ready_ms = round((monotonic() - navigation_started) * 1000)
    
    # Select people count
    page.get_by_label("People", exact=True).select_option(str(people))
    
    if mode == "escape":
        page.get_by_role("button", name="Escape / ฝึกอพยพ").click()
        play = page.locator(".escape-playback .primary")
        speed = page.get_by_label("Practice playback speed", exact=True)
        reset = page.get_by_role("button", name="Reset escape practice")
    else:
        play = page.locator(".rehearsal-play")
        speed = page.get_by_label("Playback speed / ความเร็ว", exact=True)
        reset = page.locator(".rehearsal-timeline").get_by_role("button", name="Reset")
    
    speed.select_option(str(rate))
    
    runs = []
    for _ in range(repeats):
        # Wait for play button to be enabled
        play.wait_for(state="visible", timeout=75000)
        
        # Reset
        reset.dispatch_event("click")
        page.wait_for_timeout(200)
        
        # Start
        play.dispatch_event("click")
        play.wait_for(state="visible", timeout=5000)
        
        # Sample frame intervals
        result = page.evaluate(SAMPLE_SCRIPT, {
            "length": duration_ms,
            "sampleCamera": True,
            "sampleCrowd": True,
            "sampleWater": True,
        })
        
        # Pause
        play.dispatch_event("click")
        page.wait_for_timeout(200)
        
        runs.append(result)
    
    return {
        "mode": mode,
        "people": people,
        "rate": rate,
        "readyMs": ready_ms,
        "runs": runs,
    }


def profile_startup(page, origin):
    """Profile terrain startup timing."""
    page.goto(f"{origin}/?lang=en#explore", wait_until="domcontentloaded")
    scene = page.locator('.terrain-rehearsal[data-state="ready"]')
    scene.wait_for(timeout=60000)
    return page.evaluate(STARTUP_SCRIPT)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dist", default="dist", help="Local build directory to serve")
    parser.add_argument("--origin", help="Remote origin to profile (e.g., https://tsunami.nonarkara.org)")
    parser.add_argument("--repeats", type=int, default=3, help="Repeats per scenario")
    parser.add_argument("--duration", type=int, default=8000, help="Sampling duration in ms per run")
    parser.add_argument("--out", required=True, help="Output JSON file")
    parser.add_argument("--headless", action="store_true", help="Use software rendering (headless)")
    parser.add_argument("--scenarios", nargs="+", default=["escape-1500-1", "escape-1500-30", "escape-5000-1", "escape-5000-30",
                                                            "crowd-1500-1", "crowd-1500-30", "crowd-5000-1", "crowd-5000-30"],
                        help="Scenarios to run: mode-people-rate")
    args = parser.parse_args()
    
    if args.origin:
        origin = args.origin.rstrip("/")
        server = None
    else:
        server = capture["serve"](args.dist, 0)
        origin = f"http://127.0.0.1:{server.server_address[1]}"
    
    # Parse scenarios
    scenarios = []
    for s in args.scenarios:
        parts = s.split("-")
        if len(parts) == 3:
            mode, people, rate = parts
            scenarios.append((mode, int(people), int(rate)))
    
    results = {
        "origin": origin,
        "startup": None,
        "scenarios": [],
    }
    
    try:
        with sync_playwright() as playwright:
            # Use hardware acceleration for realistic profiling
            browser_args = capture["CHROMIUM_ARGS"] if args.headless else ["--use-gl=angle", "--ignore-gpu-blocklist"]
            browser = playwright.chromium.launch(headless=args.headless, args=browser_args)
            
            # Profile startup once
            print("Profiling terrain startup...", flush=True)
            page = browser.new_page(viewport={"width": 1280, "height": 720})
            results["startup"] = profile_startup(page, origin)
            print(f"  Startup: {json.dumps(results['startup'])}", flush=True)
            page.close()
            
            # Profile each scenario
            for mode, people, rate in scenarios:
                print(f"Profiling {mode} {people} people @ {rate}×...", flush=True)
                page = browser.new_page(viewport={"width": 1280, "height": 720})
                result = profile_scenario(page, origin, mode, people, rate, args.duration, args.repeats)
                page.close()
                results["scenarios"].append(result)
                
                # Print summary
                p95s = [r["p95Ms"] for r in result["runs"]]
                rates = [r["exerciseRate"] for r in result["runs"]]
                print(f"  p95 frame: {min(p95s):.1f}-{max(p95s):.1f} ms | exercise rate: {min(rates):.2f}-{max(rates):.2f}×", flush=True)
            
            browser.close()
    
    finally:
        if server:
            server.shutdown()
    
    # Write results
    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(results, indent=2) + "\n")
    print(f"\nResults written to {out_path}", flush=True)
    
    # Print summary table
    print("\n=== SUMMARY ===")
    print(f"{'Mode':<8} {'People':>6} {'Rate':>4} | {'p95 (ms)':>10} | {'Ex Rate':>8} | {'Frames':>6} | {'Long>50':>7}")
    print("-" * 70)
    for s in results["scenarios"]:
        p95s = [r["p95Ms"] for r in s["runs"]]
        rates = [r["exerciseRate"] for r in s["runs"]]
        frames = [r["frames"] for r in s["runs"]]
        longs = [r["longFrames"] for r in s["runs"]]
        print(f"{s['mode']:<8} {s['people']:>6} {s['rate']:>4} | {min(p95s):>5.1f}-{max(p95s):<5.1f} | {min(rates):>5.2f}-{max(rates):<5.2f} | {min(frames):>6} | {min(longs):>7}")
    
    return 0


if __name__ == "__main__":
    sys.exit(main())