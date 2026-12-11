# Reading the evacuation exercise by area

[Bang Niang in Thai](https://tsunami.nonarkara.org/?lang=th#explore) · [Bang Niang in English](https://tsunami.nonarkara.org/?lang=en#explore)

The Bang Niang route key comes before Start. Open circles mark the three mapped starting points, chevrons show travel direction, and a square marks the unapproved practice destination. The 3D and 2D maps draw these symbols at the same source coordinates. Start points restores the full route view. Turn cues give metres to a nearby turn and point to the route arrows when the turn is farther than 300 m. The playback rail shows how many people are waiting or have reached the exercise endpoint.

Khuk Khak links to published DDPM sheet PG_7 and Nang Thong links to PG_6, based on the named locations in those source sheets. Both links returned PDF bytes when checked. The area notice identifies where a local rehearsal is unavailable and keeps the map and plan action on the first screen. The app preserves the published DDPM material as references. Local authorities remain the source for current evacuation instructions. [DDPM PG_7](https://tsunami.disaster.go.th/maps/evacuation-maps/phang-nga/PG_7_600.pdf) · [DDPM PG_6](https://tsunami.disaster.go.th/maps/evacuation-maps/phang-nga/PG_6_600.pdf)

## Slow playback

On the previous release, delaying animation callbacks by 330 ms held the clock at +9.990 s while the button continued to show Pause. The updated clock pauses after three consecutive frames that exceed 250 ms. It holds the current exercise time and displays a Switch to 2D action when the 3D map is active. That action returns focus to Resume. The same simulation can continue without dropping participants or changing the route. The camera interpolates between clock updates and limits how far it can lead the displayed clock.

Desktop WebKit sampled three fresh 5,000-person starts and three moving windows per alternative at browser pixel ratio 1. Native pixel resolution returned median p95 intervals of 88 ms at Start and 51 ms while moving. The existing resolution returned 86 and 48 ms in that comparison. A separate camera-cadence trial returned 168 and 70 ms for the limited camera, compared with 157 and 77 ms for the current camera. Both experiments had large swings between short samples. These measurements support retaining the current settings. Physical phone pacing still needs a test on the target device. [Profiling traces](evidence/area-clarity-2026-12-11/)

## Font update

[GitHub PR 15](https://github.com/Nonarkara/tsunami-evacuation/pull/15) updated Jost and Prompt packaging. All 40 CSS and font inputs used by the app matched byte for byte. A clean candidate install passed all 109 unit tests, and all 77 files in the production build matched before the area changes.

The [area-rehearsal pilot protocol](AREA-REHEARSAL-PILOT.md) gives Thai and English prompts for checking whether first-time readers can identify the direction, explain a queue, and find the published maps after changing areas.

## Production checks

Cloudflare deployment `54ed7cc8-1f5d-4d75-85ba-7a76a9a72f51` serves source `5352976`. The previous area release was `2e3fb4d4-38e2-4abe-b001-8a3e52a8e242`.

An independent Codex reviewer checked 24 Thai and English area states at 390 × 844, 667 × 375, 1024 × 768 and 1440 × 900. Bang Niang kept the model key, Start and Calculation within the viewport. Khuk Khak and Nang Thong kept the warning cue, source and Plan visible. Five forced slow-frame trials held the exercise time, switched to 2D and returned focus to Resume. The two-language turn check held a one-line cue at a near turn and a distant turn. The initial geometry review ran on the area layout build, and live checks repeated the changed journey on the final build.

All 109 unit tests, contrast, the non-slop P1 check and GitHub verify passed. Live smoke matched 14 local build files, the Results check passed 28 Chromium and WebKit cases, and page-fill checked 37 pages. The final served-byte, banner, viewport, orchestration, playback, resume and manga gates passed on fresh production receipts.
