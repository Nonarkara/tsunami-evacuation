# Contours, rising water and the escaping crowd, 24 December 2026

Owner's request: real contour lines, contours on the 3D ground, a better rising-water simulation and a better escaping crowd.

## Contour lines (`src/heights.ts`)

- Cut in the browser from the same height tiles that shape the 3D ground (`maplibre-contour` 0.2.0, BSD-3). Lines and ground cannot disagree.
- Khao Lak uses the 30 m tiles in `public/data/dem`: DeltaDTM below 10 m, Copernicus GLO-30 above. Other areas use the public terrain tiles.
- Spacing by zoom: 100, 50, 20, 10 m; one extra 5 m line near the shore at Khao Lak only.
- On both MapLibre maps, 2D and 3D. A map button swaps the photograph for shaded ground.
- The unpublished PR 16 data is not used.
- Limits: 30 m cells, not a survey. Above 10 m the lines can follow treetops. The plain fallback map keeps Esri's own topographic layer.

## Rising water in the exercise (`src/rising-water.ts`)

- Was: squares about 100 m wide that switched on in steps. Now: still water on 30 m ground whose edge moves every frame.
- Rule: a cell floods at the lowest level at which water from the open sea can reach it. A hollow behind a ridge stays dry until the ridge is overtopped. Tested.
- Still an illustration at a level the user chooses: no waves, speed or arrival time.
- The 2004 wave file now keeps the model's own 30 m cells instead of 60 m averages.

## The crowd in the 2004 view (`src/escape-crowd.ts`)

- 5,000 people is an assumption, shared by footprint between 1,676 mapped buildings in the DDPM risk area.
- Everyone leaves within 10 minutes and takes the shortest mapped walk to the nearest DDPM site. The walks agree with 16 of the 22 printed DDPM arrows; 6 differ.
- Streets hold 4 people per m² and pass 1.2 people per metre of width per second. Widths are assumed from the road class. Pace falls with density (Weidmann 1993). A full street holds back the one behind it.
- Conserved at every moment: at a site + walking + not yet left + reached = 5,000. Tested, and checked again in the release smoke test.
- Dots stay on street lines. Nothing is scattered.
- With 5,000 people the streets hardly fill, so jams have little effect at this size.
- "Reached" means 10 cm of modelled water. It is not a death count, and arriving is not the same as being safe: sites can flood.
- The classroom exercise keeps its own v1 and v2 schedules unchanged.

## Fault found while publishing

The release gate failed at 390×600 in one run and had passed the same case shortly before. When frames are slow the exercise pauses itself and shows a notice; that notice was taller than the route cue it replaces and cut off the timeline on small phones. The live version before this release (`9398f0a`) fails the same check, so the fault is older than this work. "Resume" being wider than "Pause" did the same on sideways phones in large text. Both are fixed, and `check_timeline` now forces the slow-frame pause at every size instead of meeting it by chance.
