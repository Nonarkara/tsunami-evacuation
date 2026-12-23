# 26 December 2004 at Khao Lak

Builds the files behind the `#wave` screen. Nothing here runs in the browser or in the release.

## Inputs, in one working folder outside the repository

| File | What | Source |
|---|---|---|
| `A.tif`, `B.tif` | Ocean and shelf depth | NOAA NCEI DEM mosaic image service (ETOPO 2022 here) |
| `cop30.npy` | Surface heights, 1″ | Copernicus GLO-30 |
| `DeltaDTM_v1_1_N08E098.tif` | Bare-ground heights, 1″ | DeltaDTM, 4TU, CC BY 4.0 |
| `osm.json` | Roads and paths | OpenStreetMap API 0.6 map call, bbox 98.233,8.635,98.27,8.713, ODbL |
| `ddpm/PG_6.pdf`, `ddpm/PG_7.pdf` | Evacuation sheets, created 9 May 2025 | DDPM, tsunami.disaster.go.th. Not redistributed; no licence text found |
| `runups.json` | Measured heights | NOAA NCEI tsunami run-up API |

## Steps

Run inside the working folder. `$S` is this folder, `$P` is `public/data`. Needs numpy, numba, scipy, rasterio, shapely, PyMuPDF, pypdf, Pillow.

1. `python3 $S/swe.py` runs the solver's own checks: still water, mass, wave speed, dam break.
2. `python3 $S/merge.py` writes `land.npz`.
3. `python3 $S/hindcast.py published.npz`, then `SLIP=1.33 NOFRAMES=1 python3 $S/hindcast.py strong.npz`. About a minute each on an M5 Max.
4. `python3 $S/compare.py published.npz` compares with the measured heights.
5. `python3 $S/bake_wave.py published.npz $P/khao-lak-2004-wave.bin`
6. `python3 $S/bake_dem.py land.npz published.npz $P/dem`
7. `python3 $S/bake_plan.py $P/khao-lak-plan.json published.npz strong.npz`

## Assumptions

- Five fault segments from Grilli and others (2007), read from Luger and Harris (2010), Table 1. **Unverified:** the start time of each segment. **Assumed:** 25 km depth is taken at the middle of each segment; the table gives it for the upper edge.
- Shallow-water equations without dispersion. Mean sea level throughout; the tide of that day is left out.
- The source also moves the Thai coast vertically. That movement is not applied to the land heights.
- Close to shore the depth data are coarse, so the shape of the breaking front is approximate.
- Ground friction is one value. Buildings, trees and debris are left out.

## How well it matches

Published source: 32 of 44 measured sites, Aida K 1.33, κ 1.37. The model is about 25% low there. **The other 12 sites had no modelled water nearby and are not in that figure**; eight of them, 8.4 to 9.6 m high, lie at the south edge of this map. Slip raised by 33%: 37 sites, K 1.01, κ 1.72. The spread is wider and the set of sites is different. At Khao Lak alone it is still low (15 sites, K 1.17), so it is not an upper limit. The Phuket tide gauge moved first at 116 minutes, downward. The model shows a 10 cm rise there at 66 minutes, so its timing at Phuket is not validated.
