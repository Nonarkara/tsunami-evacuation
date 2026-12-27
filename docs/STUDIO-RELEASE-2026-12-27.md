# Studio release review, 27 December 2026

Cloudflare version `5bb1f695-6e42-460f-a622-48230c255dc6` serves application `c803d7e` on tsunami.nonarkara.org. The follow-up commit adds browser tooling and measurements. It leaves the deployed application unchanged.

## Wording and interface

All twelve advisory notes now have direct wording. The app explains the offline map limit, local plan privacy, missing approval of exercise paths and endpoint, and the limits of DDPM Height and Risk fields. The rest concern test names and diagnostics. The full 131-file scan returned zero points and zero advisory notes, with no new exceptions. Independent Chrome review confirmed that the manual shows every line of both changed topics at 390, 1024 and 1440 px. Tab, reverse Tab, Escape and trigger focus return passed.

The separate generic Thai Explore render scored **6 points**. Keep the four findings visible.

- Phone map share was 57% against a generic 60% target. Desktop reached 63%. The map starts at 42 px on the phone. The fixed-screen contract also requires room for the exercise controls.
- The renderer marked 34 of 34 mobile controls below 44 px on at least one dimension. This includes the 27 × 24 brand link. STYLE.md specifies a 36 px single banner and compact 28–32 px map controls. Small targets remain a touch limitation. The street replay has a different control set.
- The renderer reported a 41.2 em line. A follow-up DOM inspection found that the line metric spans multiple children of the caption and paged controls. Independent screenshot review found no clipped or oversized paragraph.
- All three text matches compared ancestors with their descendants in geography-pane, terrain-rehearsal and classroom-console. Each comparison counted the same child text twice. The reviewer found no repeated visible prose.

The render found zero contrast failures across 86 samples, visible focus on all 14 controls it tabbed through and no horizontal overflow at 320 px. The generic score remains unchanged.

## Runtime and verification

The external disk is a USB hard drive. The Studio guard confirmed Data for the app, tools and build. A second lock request failed while the build held the work lock. The internal disk reported 173 GiB free before and 172 GiB at the final check, below the 180 GiB target. Those system-wide readings include other applications and swap. No disk speedup or system-wide fix follows from them.

Two Chromium groups stalled at browser shutdown. The retry used a dedicated local Metal browser and isolated contexts on Data. It repeated all 11 breakpoint cases and all 16 recovery cases, retained the five complete groups and checked every asset bundle against production. The combined receipt binds the actual measurement files to the live bytes. The temporary browser closed successfully.

- 127 TypeScript tests, 15 Python tests including browser isolation, and 17 release-readiness and geometry tests passed.
- The production build and six contrast checks passed. Vite warned about the Three.js and buildings chunks. Both and the entry script returned HTTP 200 with Cloudflare cache hits and one-year immutable caching.
- Live checks matched 21 served paths, 40 viewport cases, 60 banner cases, 16 Results layouts, six dialogs and four Thai landscape pages.
- All 37 reading pages passed. Chromium, WebKit and Firefox passed 14 pagination cases each. English and Thai drill print checks passed.
- The [WebKit classroom receipt](evidence/street-2026-12-27/classroom.json) records camera tracking, fallback, recovery, the modified exercise and delayed and failed elevation. Both street walks and all 28 street layout checks passed.
- The [geometry receipt](evidence/geometry-evidence/live-assets.json) covers 49 orchestration checks, 36 resume cases, six task pairs, four expanded dialogs, 11 breakpoint cases and 16 manga cases.
