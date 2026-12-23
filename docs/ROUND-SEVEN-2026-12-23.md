# Soonami round seven

Slopes, slower walkers and crowd history. Model details and assumptions are in [TERRAIN-REHEARSAL.md](TERRAIN-REHEARSAL.md).

| 1,500 people, 25% runners, 2 m pinch | Peak at pinch | 90% arrive | Last arrival |
| --- | --- | --- | --- |
| v1: level ground, no slower walkers | 474 | 61:16 | 62:19 |
| Slopes only | 478 | 66:45 | 67:48 |
| v2 preset: slopes, 10% slower at 0.8 m/s | 398 | 67:27 | 115:21 |

In v2 the slower walkers set the last arrival, so changing the pinch width does not move it. The width comparison therefore shows when 90% have arrived: 71:50 at 1 m and 67:27 at 2 m.

## Product changes

- Slopes change pace on each link. A share of walkers (0, 10 or 25%) moves at 0.8 m/s.
- The crowd history chart shows waiting, moving, queued and arrived people over the whole run. The route profile shows people per 100 m.
- Dense crowds draw as one pale band with an edge. Slower walkers carry a dark centre.
- The phone settings sheet fits all eight controls at 320 px. The panel at 1024 px uses four pages instead of five.
- Slow or failed elevation never removes the exercise. After 8 seconds, or on failure, it continues on level ground and says so.
- v1 links, six-field run codes and saved v1 drill records keep their schedule.

## Verification

An independent reviewer compared 360 combinations of count, pace, width, delay and runners with the previous source; every leg matched. The first review returned REVISE with five major and four minor findings. A second review confirmed the main fixes and found one regression, water playback restarting from zero, plus a phone notice hidden behind the footer and three minor items. Those are changed too, and were checked by the builder, not by a third review. `check-classroom.py` now covers water resume and the phone notice, and holds, fails and retries the elevation file in a browser.

Desktop WebKit playback at 1024×768, 5-second samples, two repeats: p95 frame interval 23–24 ms for 1,500 and 5,000 people, against 22–30 ms for the previous build. This was measured before the review fixes.

## Limits

- Grades come from an elevation grid with about 100 m spacing. Stairs, kerbs and short ramps are invisible to it.
- The slower share and its pace are exercise settings, not a survey. The slope curve is applied to runners as an assumption.
- The model remains uncalibrated. Its times are not wave-arrival margins or safety advice.
- Real-handset playback was not measured in this round. Reader sessions in Thai and English remain pending.

This round is live. Later versions and their checks are in `ROUND-EIGHT-2026-12-23.md`.
