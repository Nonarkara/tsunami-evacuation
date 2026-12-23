# Round eight: the 2004 wave, the official plan, and a slop pass

23 December 2026.

## The 2004 screen (`#wave`)

It shows the modelled sea at Bang Niang and Khuk Khak on 26 December 2004, over measured ground, with DDPM's evacuation arrows and sites. Twelve walkers follow the shortest mapped walk from each usable DDPM arrow to its site. A walker stops where the modelled water is at least 0.1 m deep.

- **Wave:** five published fault segments, shallow-water equations, nested grids. The files are baked once; the browser only plays them. Method, inputs and assumptions are in `scripts/khao-lak-2004/README.md`.
- **Ground:** DeltaDTM and Copernicus heights, drawn from tiles in `public/data/dem`.
- **Plan:** DDPM sheets PG_6 and PG_7. The PDFs are not redistributed.
- **Fit:** 32 of 44 measured heights, about 25% low. The other 12 had no modelled water nearby and are outside that figure. Timing at the Phuket gauge does not match and is not validated.

At 0.8 m/s, leaving as the sea falls, water reaches 1 of the 12 walkers. Leaving 20 minutes later, 4 of 12. These describe one modelled past event. They are not survival rates or safety margins.

## Slop pass on the other screens

An independent audit returned BLOCK with 20 findings. The main changes:

- The phone Model screen was cut off at the right edge, and 1784 was hidden on phones. Both are fixed, and `release-smoke.py` now fails on either, in both languages at five sizes. The check fails on the previous build. It also caught a 6 px overflow in English at 320 px that the first fix had missed.
- The rehearsal panel leads with when the last person arrives.
- One language per screen. Repeated warnings, eyebrows, number prefixes, nested frames and duplicate links are gone.
- The plan screen shows the four local checks instead of hiding them in a dialog.
- About 200 CSS rules whose classes appear nowhere in the source were removed. `style.css` went from 3,299 to about 2,440 lines.

## Final recheck

Two independent reviewers rechecked Worker `365ac58e-4d2b-48b7-8095-077e770bf688` (source `8028447`). Neither found a blocker.

- Both found that the 2004 panel, which scrolls on small phones, had carried its safety line out of sight. The line now stays at the bottom of the panel, and `release-smoke.py` checks it in both languages at five sizes. The check fails on `8028447`.
- At 320 px wide, the walker reached by water sat on the map edge, so the opening view is slightly wider. The water-colour key now shows on phones too.
- Kept on purpose: the phone Map key stays in two pages. One reviewer asked for a shorter box, but the full text is taller than the screen, and the compact version scrolled by 418 px at 320×700.

## Phone exercise panel, 24 December

First live as Worker `9a31ac3f-4627-4e95-9397-b3d6b6eb3531`, source `a2dd743`.

- **Fault.** On small phones the exercise clock and speed control could be cut off with no way to scroll to them: by 13 px at 320×700, and fully out of view at 360×740. `main` clips its overflow, so nothing looked wrong from the page height.
- **Fix.** The exercise panel now grows to fit its content and the map gives up that height. Other panels keep their fixed row. A first version (`6b2afa7`) applied to every panel and flattened the Escape lesson's map; the pre-publish checks stopped it and it was never live.
- **Follow-up.** That fix (`9aaf440`, briefly live as Worker `d006698c-ce62-4754-bccb-1104a18ef7df`) left the map at 318 px on 320×700 in large Thai text, under the 320 px floor. Spacing in the panel was trimmed; the map is now 328 px.
- **Check.** `release-smoke.py` tests the panel at six sizes, two languages and two text sizes, idle and running. It fails on both earlier live builds.
- `check-classroom.py` no longer passes a string to be evaluated, which the live security policy refuses.

Live results for this version: smoke, evidence, playback and geometry captures, page fill, classroom, print record and `verify:release` pass. The release command itself stopped at its first live smoke, which timed out waiting for the Play button just after publication; the same check passed on the rerun.

Results pagination passed 28 of 28 cases (14 Chromium, 14 WebKit). Firefox did not run.

## Footer and 2004 controls, 24 December

Live: Worker `de1e782a-ceae-4670-8fde-7917fa9de4b2`, source `9398f0a`, assets `index-d51LYXKt.js` and `index-Db__BPif.css`.

An independent review of `a2dd743` returned REVISE, with no blocker.

- **Footer, fixed.** The 32 px research link sat in a wrapping row and pushed the footer 3–4 px below the screen. The row no longer wraps and the link is 22 px high.
- **2004 view, fixed.** On short phones the walking result and choices were hidden behind the safety line. They now fit above it, and the panel can scroll at every size.
- **Chart labels, fixed.** The first two labels no longer touch in large text.
- **Desktop large text, fixed.** The builder's wider check found the 2004 safety line behind the footer at 1440×900.
- **Check.** `release-smoke.py` tests the footer and the 2004 view at eight sizes, two languages and two text sizes. It fails on the `a2dd743` build and passes on this one.

Live results for this version: smoke, evidence, playback and geometry captures, page fill, classroom, print record and `verify:release` pass. Pagination passed 28 of 28 (14 Chromium, 14 WebKit). The release command still exits with an error because Firefox does not start here.

Left open from that review:

- In large text on a phone held sideways, the 2004 walking choices need a scroll. The check skips this case.
- The 2004 map takes 45–46% of the work area on upright phones, under half. A taller map would hide the walking controls again.
- The exercise map is 43% of the work area at 667×375, though 80% of its height.
- Exercise caption lines overlap by 6 px in large text, and the credits are clipped by 2–4 px at 844×390.
- Small links: footer 22 px, sources 24 px, map credits 16–20 px and the scene link 14 px high.

A second independent review, of Worker `de1e782a`, also returned REVISE. The footer was clean on seven routes, seven sizes, both languages and both text sizes, and no page scrolled. It found these in the 2004 view, all left open:

- Upright phones in large text: the result headline and choices show, but the sentence under them (`.wave-count`) is 29% visible at 390×600 and, in Thai, 39% at 320×700. On sideways phones in large text it is not visible. Scrolling the panel reaches it.
- The "Sources and limits" button starts below the safety line on short phones and needs a 56–80 px panel scroll. Nothing but the sliced text shows that the panel scrolls.
- In large text the official sites table shows no whole row at first at 390×600, 667×375 and 844×390. It scrolls.
- Sites 4 and 5 are in the table but outside the opening map view on phones.

`release-smoke.py` checks the headline and the choices, not that sentence, the button or the table.

## Limits

- At 390×600 in large text the exercise map is 262 px of a 540 px work area, slightly under half.
- Firefox does not start under Playwright on this Mac, before any page opens, so it is unchecked this round.
- No real phone, Safari or screen reader has been used on the new screen.
- The Thai wording needs a native reader.
- DDPM has not reviewed the walking lines or this screen.
