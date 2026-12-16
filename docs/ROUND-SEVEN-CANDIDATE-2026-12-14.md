# Soonami mobile playback candidate

The 14 December candidate, app source `640b750`, runs the Bang Niang classroom crowd display at a minimum interval of 100 ms between snapshots on coarse-primary-pointer devices. The crowd positions and readout use the same snapshot. The camera follows the animation clock, with its existing lead limit, and pause, seek, replay and arrival use their exact exercise times. Escape retains its 50 ms reading interval. The candidate also caps the MapLibre drawing buffer at 2× CSS pixels on coarse-primary-pointer devices and clears the people source once when leaving a crowd mode. The map’s CSS area, gestures and controls keep their existing sizes. The release on main is `1cbcd7c`, with app source `c893d5f`. Production pacing is still awaiting a repeat on the Nothing A059P.

## Paired desktop measurements

Chromium ran headed on an Apple M5 Max with ANGLE Metal, using a 411×727 CSS touch viewport at DPR 2.625 and a 3× Chrome main-thread slowdown. Runs alternated build order across three fresh page contexts per scenario. Each sample covered four seconds near exercise second 1200. The throttle model covers the desktop main thread. It leaves the GPU and MapLibre workers on the desktop hardware. Measures below are the median of the three per-run p95 animation callback intervals.

The cap alone reduced the map buffer from 1037×1145 to 790×872, 42% fewer backing pixels, with a 395×436 CSS map in both builds. At 1,500 people and 30× the 3D p95 was 25.0 → 24.9 ms and the 2D p95 was 9.2 → 9.3 ms. [Cap-only comparison](evidence/round-seven-2026-12-14/buffer-comparison.json)

| Scene | Speed | p95 rAF, cap only → cap and cadence | People-source sends per 4 s |
| --- | ---: | ---: | ---: |
| 3D Fly-by, 1,500 | 30× | 25.3 → 24.9 ms | 71 → 39 |
| 2D, 1,500 | 30× | 9.2 → 9.2 ms | 73 → 38 |
| 3D Fly-by, 1,500 | 1× | 17.5 → 17.0 ms | 74 → 38 |
| 2D, 1,500 | 1× | 9.2 → 9.2 ms | 74 → 38 |
| 3D Fly-by, 5,000 | 30× | 41.7 → 33.4 ms | 70 → 39 |
| 2D, 5,000 | 30× | 25.2 → 16.6 ms | 74 → 38 |

The cadence comparison used the first combined build. The final build also caches the pointer media query. The 1,500-person p95 changed little in this desktop setup. The 5,000-person stress run showed a clearer improvement. The model still submitted up to 1,500 or 5,000 features for the respective cases and progressed at the requested playback rate within the sample measurement. [Cadence comparison](evidence/round-seven-2026-12-14/cadence-comparison.json)

One sampled main-thread CPU profile per build and mode compared the release with the final candidate at 1,500 people and 30×. React root commits fell from 149 to 114 in 3D and from 79 to 43 in 2D. In the 3D pair, inclusive time samples covered 107 → 54 ms in crowd frame generation, 666 → 488 ms in React stacks and 255 → 297 ms in camera alignment. Camera pose updates increased from 270 to 290 in that pair. These figures describe overlapping sampled stacks from one pair of desktop runs. They cannot attribute the handset delay to a GPU stage or establish a bound on drawing time. The diagnostics build added hidden source maps and served the same candidate entry JS bytes, SHA-256 `f1ce9bbb24231a5acca633cd232af49a28bba5ab924c9825cef5dfa19c44b140`. [CPU sample receipt](evidence/round-seven-2026-12-14/cpu-comparison.json) · [Source-mapped stacks](evidence/round-seven-2026-12-14/cpu-stack-summary.json)

## Candidate checks

The final local preview served `index-BKRCwZzA.js` and `index-oGgOuspk.css`. TypeScript tests passed 99/99 and the building tests passed 11/11. Build, contrast and the repository slop gate passed. The smoke probe checked the served assets against the local build and rejected deliberately bad camera, cue and stale-byte evidence. The WebKit classroom probe exercised recovery to 2D, practice controls and calculation export. Emulated touch passed the canvas bound, exact seek, pause, peak queue of 474, last arrival of 1,500 and replay. The same regression rejected the uncapped release canvas. [Smoke receipt](evidence/round-seven-2026-12-14/smoke.json) · [WebKit classroom](evidence/round-seven-2026-12-14/classroom.json) · [Touch regression and falsifier](evidence/round-seven-2026-12-14/touch.txt) · [Escape profiler check](evidence/round-seven-2026-12-14/escape-profile-check.json)

An independent headed Chromium review checked enlarged Thai at 390×844, 667×375 and 1440×900 and standard English at 1024×768. The map enters at 42–44 px below a 36 px masthead, followed by caption and controls. There was no document overflow. A reviewer could hit the center of the visible controls and distinguish route chevrons and hollow and solid crowd marks on the phone-sized map. The pause held the camera and clock at the same time. At exactly 1300 seconds the posted crowd represented 1,465 people moving and 35 queued. [Independent review](evidence/round-seven-2026-12-14/independent-review.json)

## Handset release check

The desktop profiler now runs Thai and English controls and records every attempt before it starts the next. The field probe saves each result in the browser and withholds p95 when play pauses, the clock stops advancing or the page goes into the background. The desktop regression retained its first valid 3D result when the 2D trial was interrupted. The field regression used a real Playwright Pause tap and injected the hidden-document and frozen-clock conditions. A successful 3D sample and the three interrupted 2D samples were still available after reload. [Field regression](evidence/round-seven-2026-12-14/field-probe-regression.json) · [Desktop regression](evidence/round-seven-2026-12-14/desktop-probe-interruption.json)

Repeat the Thai 1,500-person run at 30× on the Nothing A059P against the release and candidate, in both 3D Fly-by and 2D. Use three matched runs per mode, comparable tile readiness and thermal state, and the same duration and start window as the previous handset measurement. Each candidate run needs p95 rAF intervals at or below 50 ms. Separately check real-finger Start, Pause, timeline scrubbing and mode switching, and use a trace or recording to examine visible onset and dropped frames. The prior handset measured 111–166 ms in 3D and 54–57 ms in 2D. If either candidate mode misses the target, retain the current release and use per-mode traces to decide whether to investigate camera and imagery work or crowd-source processing next. The Thai and English first-time reader sessions are tracked in the field protocol. [Previous handset measurements](evidence/round-six-2026-12-13/phone-timing.json) · [Field protocol](AREA-REHEARSAL-PILOT.md)
