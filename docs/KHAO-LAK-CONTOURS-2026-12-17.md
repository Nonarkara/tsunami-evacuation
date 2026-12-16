# Khao Lak 10 m contour candidate

The map uses the existing column layout. The route and its symbols remain the first reading task. The Map key beneath the scene contains the optional contour control, the metre interval and the source. Minor lines recede at overview zoom. Sparse labels on 50 m index lines identify terrain without competing with the path. In Leaflet, the overlay appears on the aerial basemap and the Topo switch restores Esri's own cartography.

## Source and reproducibility

Use file `1d8TJ7aoeU1oMrIXvyvUAvRYUh3hyFo40` from the national 10 m collection. The converter pins the file by SHA-256, reads signed levels from placemark names and attributes, and clips segments to the same extent as the checked-in Khao Lak terrain grid. It preserves route-intersecting source vertices and checks each simplification against those crossings. The other Phang Nga archive with a similar title was rejected by hash and has disjoint geographic coverage. The publisher describes a satellite DEM processed for terrain reading. The exact vertical datum and external redistribution terms for this edition's clipped derivative need confirmation. [Drive source](https://drive.google.com/open?id=1d8TJ7aoeU1oMrIXvyvUAvRYUh3hyFo40) · [Publisher’s terrain methods](https://www.mitrearth.org/8-30-flood-mitigation-data/) · [Published Phang Nga data terms](https://www.mitrearth.org/m35-phangnga/)

The output contains 1,090 clipped line parts from 847 source lines and 27 potential index labels. Source coordinate Z is zero. The label `10 m` means a source contour level, and the converter uses the attribute value. The delivered asset is 1,217,065 bytes and 336,938 bytes with gzip. North and South cross the labelled 10–100 m levels. Central crosses the labelled 20–100 m levels. Ground access and safety decisions require their own evidence. [Source receipt](evidence/contours-2026-12-17/source.json)

Build the fixture locally from the supplied archive. Shapely 2 is required for offline conversion. Playwright with Chromium is required for the browser check.

```sh
python3 scripts/prepare-contours.py /path/to/phangnga-national-10m.kmz
npm run build
npm run preview -- --port 4271
python3 scripts/check-contours.py http://127.0.0.1:4271
```

The generated geometry is ignored by Git. A clean build hides the control until its asset is provisioned. The release script detects an untracked local contour asset and stops before deployment. Once authorized geometry is tracked, the release also checks the served asset against the compiled file by SHA-256. The older Mapzen terrain grid and the mitrearth line levels retain separate source credits.

## Verification

The headed Chromium test exercised MapLibre perspective and plan views in Thai and English, and forced the Leaflet fallback with WebGL disabled. The geometry was fetched on demand, handled HTTP 503 with retry, rejected stale bytes at the same URL, preserved readout and clock at a fixed seek, and cleared when switching to Phuket. Opening the Map key during a run held a paused clock through the contour toggle and dialog close. The fallback canvas drew contour pixels and removed the overlay when the topographic basemap was chosen. [Browser receipt](evidence/contours-2026-12-17/browser.json)

A desktop A/B used the same candidate MapLibre build with the layer disabled and enabled. On an Apple M5 Max with a mobile-sized viewport emulated in Chromium, two four-second Thai playback samples per variant ran at 1,500 people and 30×. The median per-sample p95 was 9.8 → 9.6 ms in 3D and 9.9 → 9.7 ms in plan view. This comparison predates the fallback SVG-to-Canvas fix. The probes ran the MapLibre renderer, where the fallback fix has no execution path. The small p95 differences provide no basis to infer handset performance. [Desktop receipt](evidence/contours-2026-12-17/desktop-profile.json)

Independent review exercised 320×700 enlarged Thai, 390×844 Thai, 667×375 enlarged Thai, 1024×768 English and 1440×900 English. The Map key checkbox had a visible focus indicator and an inline 18 px control. Map key and Start remained reachable at each width. The map starts at 42–44 px below a 36 px masthead. Its paired off/on dimensions matched. Its share of the full viewport spans 36–61% across these existing classroom layouts. The review caught an oversized checkbox, bright minor strokes in landscape and invisible fallback strokes. The final review confirmed all three repairs with rendered captures. The screenshots and geometry receipts are in the local `output/contour-review/` folder.

## Release decision

Hold rollout pending the applicable rights for the clipped asset, matched Nothing A059P recordings, and first-time reader results. Run round six against round seven first, then compare the enabled overlay with the same candidate with contours hidden. The established gate is p95 at or below 50 ms on each valid handset trial. The device was absent from ADB during this round. [Candidate and field protocol](AREA-REHEARSAL-PILOT.md)

After the existing tasks, ask each reader what one visible labelled line tells them about that part of the map. Use the number displayed in the active viewport. The Thai prompt is “เส้นที่มีตัวเลขนี้บอกอะไรเกี่ยวกับบริเวณนี้บนแผนที่” Record whether the reader identifies equal ground elevation in metres and any interpretation of the line as a refuge boundary or a cue to leave.

The last verified production restore target is Cloudflare Worker version `d10222d7-da36-429c-afe0-002f5a17ab50`, app source `c893d5f`. Confirm the active version again at release time before deploying. [Round six release receipt](ROUND-SIX-2026-12-13.md) · [Recovery procedure](DEPLOYMENT.md)
