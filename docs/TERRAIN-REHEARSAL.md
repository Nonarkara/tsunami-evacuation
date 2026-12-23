# Terrain and crowd rehearsal

Release scope, 27 October 2026: genuine MapLibre GL JS terrain over Esri imagery; separate static terrain-water screening and a deterministic synthetic crowd exercise. This is a planning and research prototype, not emergency routing, an operational flood model or a Unity ABMS port.

## Geographic evidence

The 3D relief uses Mapzen Terrain Tiles on AWS, Terrarium encoding, at 1× vertical scale. The MapLibre worker is bundled explicitly through Vite; module-relative worker discovery failed in the Vite development bundle. Both the worker and its shared imports are built into same-origin assets. WebGL initialization/source errors and an 18-second loading timeout expose the existing Leaflet 2D fallback. Terrain and imagery require network access; no offline basemap is claimed.

The screening grid (`public/data/terrain.json`) covers 98.22–98.31 E, 8.62–8.80 N with 101×201 samples (~100 m spacing), decoded from six z12 Terrarium tiles accessed 2026-10-27. The input raster is not the researchers' terrain or inundation grid. No elevation accuracy sufficient for evacuation safety is claimed.

For a selected static level, a four-neighbor flood fill starts at cells on the western grid edge below that level. Blue polygons represent only those connected low cells. The experiment omits tsunami dynamics, arrival time, run-up, wave/debris force, tide, structures, channels, protective works and DEM uncertainty. It does not affect agents or calculate casualties. Unshaded land is not classified safe.

## Mapped routes

`public/data/rehearsal-routes.json` derives three walking approaches from the public OpenStreetMap API snapshot at `https://api.openstreetmap.org/api/0.6/map.json?bbox=98.235,8.655,98.285,8.68`, accessed 2026-10-27. It retains source OSM node and way IDs. Explicitly private/forbidden foot access, motorways and construction/proposed ways are excluded. Remaining mapped access is not field-verified. The largest connected component and distance-based shortest-path tree give reproducible paths, not optimal emergency routes.

The approaches converge on an inland network endpoint at 8.6726929 N, 98.2839914 E selected for this exercise. Its DEM height is approximately 94 m, which does **not** certify refuge suitability. The three routes are approximately 4.47, 4.52 and 5.02 km. Neither endpoint nor any route is approved for emergency use. They are intentionally independent of the approximate regional place markers.

OSM data © OpenStreetMap contributors, ODbL. The distributed derived route database is available under ODbL; preserve attribution and share-alike requirements. Terrain provenance and attribution links are in the map and `public/data/README.md`.

## Queue model

Each synthetic person has a route and release time. Moving points follow the exact route segment; waiting people are aggregated by status and network node. The three approaches release one person per 0.15 seconds. At each node, arrivals are sorted by arrival time then ID. A link admits people at `1.2 × assumed width` people/second; admitted people traverse at their own pace: walking, running or slower, reduced on climbs when slopes are on (see v2 below). The next node receives that person's exit time. Shared downstream links therefore merge the approach queues. A selected shared link is the experimental pinch point (amber point), not a surveyed obstruction. Other widths default to 6 m; pinch width is 1, 2 or 6 m. Pace is 0.8, 1.4 or 2.4 m/s; running is a sensitivity input, not advice. Crowds are 500, 1,500 or 5,000.

This is an uncalibrated FIFO point-queue model: no collisions, finite link storage, queue spillback, density-dependent speed, panic, overtaking, injury or water interaction. Moving people are white points. Gray release groups and amber queue groups are weighted totals at exact model nodes. No invented offsets, crowd rings or physical queue footprints are drawn. Click a group to read its count below the map; the Queue action selects the experimental pinch point. Counts conserve released/walking/queued/arrived people; elapsed time is exercise time, never a tsunami countdown.

Profile horizontal spacing uses cumulative geodesic road distance; visible start/end/min/max DEM values are approximate. The route-follow camera follows one early synthetic pedestrian, not a person’s live location.

### Slopes and slower walkers (v2, 2026-12-22)

With slopes on, each link keeps a share of the chosen pace from Tobler's hiking function (1993): `exp(-3.5 × |grade + 0.05|) / exp(-0.175)`, capped at 1. Grade comes from bilinear heights at the ends of a window of at least 200 m, because the elevation grid samples about every 100 m. A window runs downstream from its link. Near the end it may slide back, but never past a node where approaches join or start, so approaches that share a link agree on it. A short shared tail therefore gets a shorter window. The grid cannot resolve stairs, kerbs or short ramps. Applying the curve to runners is an assumption. Slower walkers move at 0.8 m/s on the level; their share is an exercise setting, not a survey.

Preset v2: 1,500 people, 25% runners, 10% slower, 2 m pinch, slopes on. Peak at the pinch 398 at 47:23; 90% arrive by 67:27; last arrival 115:21. With slopes only (no slower walkers) the last arrival is 67:48. The v1 level-ground preset keeps its schedule: peak 474, last arrival 62:19. `lesson=bang-niang-v1` links, six-field run codes and saved v1 drill records still open that schedule. v2 runs use `lesson=bang-niang-v2` and eight fields, ending in slower share and slopes (0 or 1).

If the elevation grid fails or takes more than 8 seconds, the exercise turns Slopes off, says so, and continues on level ground. Elevation that arrives before the first Start turns slopes back on. After that, only the learner turns them on.

The crowd history chart uses the same state boundaries as `frame`. The people-per-100 m row counts everyone on the selected path, including people who joined from other approaches, and leaves out those not yet released. Its axis uses the largest number any 100 m can hold during the run, so bars are never cut off.

## Reproduction and validation

`python3 scripts/prepare-rehearsal.py /path/to/saved-osm-map.json` regenerates paths; `python3 scripts/prepare-terrain.py` downloads and decodes the terrain snapshot (Pillow required). No public API is called when running the crowd exercise. Basemap and DEM tile requests go directly to credited providers; no location permission or personal upload is used.

`npm test` covers source-path fidelity, queue ordering/capacity, conservation, completion, walking-speed sensitivity, bottleneck sensitivity and disconnected terrain depressions. Geometry contracts, real viewport captures and independent review dispositions are documented in `TERRAIN-VERIFICATION.md`. The paper's scenario values retain their original denominator and historical scope.

## Required research handover

Actual tsunami inundation playback needs a georeferenced, time-indexed scenario depth/velocity grid with units, datum, tide, resolution, source and uncertainty. Useful evacuation recommendations additionally need surveyed walking connections, gates/crossings, accessible assistance plans and authority-approved refuge locations, capacities and access. The original Unity project/parameter files would support a validated model port. None were supplied with the preprint.

Primary technical references: [MapLibre terrain](https://maplibre.org/maplibre-gl-js/docs/examples/3d-terrain/), [AWS terrain registry](https://registry.opendata.aws/terrain-tiles/), [Mapzen source attribution](https://github.com/tilezen/joerd/blob/master/docs/attribution.md), [OpenStreetMap copyright and ODbL](https://www.openstreetmap.org/copyright). Research: [SSRN 7270357](https://ssrn.com/abstract=7270357).
