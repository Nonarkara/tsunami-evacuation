# Compact Explore controls, 30 December 2026

A learner needs to see the route, read the estimate and start or pause the exercise without scrolling. The map comes first, followed by its sources and controls, the exercise and the timeline. The 36px masthead uses the 8px clear strip above the map for the lower edge of its touch targets.

## Where controls moved

* Below 372px in portrait, the active map symbol and region open one controls dialog. The full region name is in the selector. The narrowest English button abbreviates Satun/Trang.
* Below 860px tall, Moments opens the event list. Choose a time to jump, or press Escape to return to Moments.
* Below 750px tall, Study & credits, the paper and Research are also available inside map controls. At these heights the exercise uses the footer space.
* Below 625px tall, open the map key for the terrain description. Inspecting a point still shows its reading. The route legend marks the practice endpoint as unapproved.

## Evidence

[Production phone measurements](evidence/compact-2026-12-30/phone.json) cover 19 portrait sizes in English and Thai with touch emulation. The start view retained at least 60% map area and a 36px masthead. The checks include linked credits, map buttons, the timeline and the visible footer. No measured target was under 44px on either axis. The measurements apply to the resting view. Open dialogs, expanded events, landscape and other workspaces have their own layouts.

The independent review found a conflicting large-text grid, an ordering and focus problem at 372px, and a tile failure notice behind zoom controls. The revised grid, focus transfer and recovery layout address these. Blocking imagery at 320×568 with large text now tests both recovery targets and switching to 2D. A deliberately covered masthead must fail detection.

[WebKit classroom](evidence/compact-2026-12-30/classroom.json) exercises the actual Moments disclosure before both event jumps. The test still checks pause, resume and completion. The previous physical Safari measurements belong to the December 29 release. This build was verified on Studio.

## Final production checks

Cloudflare served source bfc96c5. Both entry bundles and 18 served paths matched the measurements. The full scan and rendered audit returned zero points. The rendered 390px view passed 87 contrast checks, 29 target sizes and 14 focus stops. At 320×568 the map occupied 60.07%, at 320×700 it occupied 65.46%, and at 390×844 it occupied 65.12%.

All 142 local tests passed. Production checks passed for the classroom, 42 pagination cases in three engines, 38 pages, print, 40 bounds cases, 60 banner cases, 16 results layouts, six dialogs, 49 layout receipts, 36 primary resume cases, 16 manga layouts, walking and street playback in both languages at 14 screen sizes.
