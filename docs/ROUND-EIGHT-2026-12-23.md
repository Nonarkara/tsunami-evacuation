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

## Limits

- No real phone, Safari or screen reader has been used on the new screen.
- The Thai wording needs a native reader.
- DDPM has not reviewed the walking lines or this screen.
