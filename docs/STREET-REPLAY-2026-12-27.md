# Street replay · 27 December 2026

For learners comparing departure times and movement speeds on the 2004 screen.
The scene puts a viewer beside the moving crowd, facing back along its road.
The replay comes first, followed by the clock, controls and outcomes.
English and Thai share a fixed-height layout and the existing atlas typography.
A column grid keeps camera controls next to the scene and off the terrain.

## Using the replay

Open `#wave`. Street view opens a 1.65 m eye-level illustration. Run demo selects a hypothetical 3 m/s free pace and a 30-minute delay after the modelled drawdown. Press Play. Drag or use the arrow keys to turn. The site control changes camera position. Map returns to the same timeline. Street playback runs at 1× and the overview at 60×.

The two openings are selected frames of the existing reconstruction. The walk opens on the street towards site 5 at 9,640 seconds after the earthquake. The run opens towards site 2 at 9,861 seconds. Both start paused. Ordinary camera changes preserve the time once the user has entered playback. The demonstration intentionally changes the settings and cue. It makes no recommendation about when or how to evacuate.

## Data boundaries

Both views use the same 5,000-person simulation and the same water frames. The camera button cycles through network nodes 16, 249, 1380 and 556. The observer stands 1.05 m to one side of the centreline. Road width is assumed. The camera is fixed in place and does not access device location, photographs or a panorama. The scene includes contemporary mapped footprints with explicitly illustrative building heights. Sky, surface grain, stride, clothing and ripples are illustrative. The water vertices follow the reconstruction at its original elevations and grid spacing. Never read individual safety, timing or measured street depth from the illustration.

The street shows moving symbols within 100 m. Each symbol stays on its street. Symbols closer than 55 cm can share a depiction and the renderer caps the local display at 128 figures. All people remain in the totals. The panel separates the final outcome from current counts. The existing exercise and its water rules are unchanged.

## Verification and review

Use the project's tests, build, contrast and Non-Slop checks. With a local preview on port 4198, Playwright Core available and CHROME set to a Chromium executable, run `node scripts/check-street.mjs`. It checks both languages, rejects a deliberately covered button, tests playback and camera switching and measures 14 viewports. A real screenshot is still needed for scene quality.

- A scale bar intercepted the original street control. The stage now reserves a separate intrinsic row and the checker verifies the top hit target.
- The map slider rounded the displayed time back to ten-second steps. Both views now use one-second resolution.
- Independent review found a bisected credit and ambiguous counts. Short screens keep the credit in the camera row with explanation in Sources. Final outcomes and current counts are labelled separately.
- Review also identified terrain crossing the road surface and overlapping figures. The road mesh now samples the ground across its width and nearby symbols share a depiction. The running cue and viewing angle show the approaching water.
- English 667×375 initially had a 2.94 px collision. Short landscape now has smaller inter-row gaps and 28 px panel tabs.

These checks cover the local build. No physical handset, fresh production capture or new field validation is claimed.

## Local result

The build, 123 TypeScript tests, 11 Python tests, contrast check and source scan passed. The street browser check passed 28 combinations, including the negative overlap fixture, key dialog and return from DDPM. The independent reviewer cleared ten bilingual stills including the corrected 667×375 landscape case. The later phone key consolidation was checked in Chrome.

The full opening-screen render remains REVIEW. Phone map coverage rose from 48% to 55% (desktop 71%). Kept the live outcome, controls and pinned warning together instead of pursuing the generic 60% at their expense. The renderer flags 25 of 26 phone targets against 44 px. The project specifies compact controls under a single 36 px header. Physical touch usability remains unverified. The 84.7 em reading traced to the root container via the skip link, not a body paragraph. The duplicate sections were nested hidden DDPM content. Its tab now mounts on first use and preserves state thereafter. The phone legend is inside Key & sources.

## Studio release revision

The street renderer uses the same clock, ground grid and route positions as the map. The feet follow a stance and swing cycle scaled to speed and slope. Bent knees, counter-swinging arms, turning shoulders, varied clothing, contact shadows and surface foam make motion and water depth easier to read. The ground can reuse the map imagery. The scene remains an illustration, with no change to flood calculations, route choices or headcounts.

People, Sites and Key share the camera row. A tall phone can use the space beneath the 36 px banner for larger controls. The camera and warning remain separate. The Sources test now hit-tests the centre and four corners in the actual viewport. Its negative test deliberately covers the control on a Thai landscape phone and checks the dialog after removing the obstruction. Independent review led to revisions to the face, sleeves and straps.

The opening-screen measurements above describe the earlier build. The release audit uses the revised layout and checks bilingual playback, pause, camera turns, timing, dialog focus and viewport fit.

## Production verification on 27 December 2026

Cloudflare version `14b4606a-d1ea-4e50-9610-cb4da272d676` received all traffic for the production domain. The deployed source was `0176c05f1ef087106e6254569b8bd1c909d558fa`. After an initial homepage mismatch, a fresh comparison matched all 21 files byte for byte, including the entry page, JavaScript and CSS bundles, ground, wave, crowd and plan. Both language URLs also matched. The first Explore launch timed out. The full live interaction test passed on rerun.

- Source scan and live render each scored zero. The map occupied 71% on desktop and 60% on the phone. No contrast, keyboard focus or 320 px overflow failures were reported. On the 390 px opening screen, the brand and 1784 controls remain 26 and 36 px wide respectively, both 44 px tall. Narrower phones keep compact controls. Physical phones were outside the test.
- The live street test passed at 14 sizes in each language. Independent visual review cleared 15 local screenshots. Automated checks included 125 TypeScript tests, 11 Python tests and the production build.
- Live verification passed for 40 viewport cases, 60 banner cases, 37 reading pages, 16 Results cases, six data dialogs, 49 orchestration measurements, 36 primary resume cases and 16 manga cases. The classroom journey and print record also passed.
- Results pagination passed 14 English and Thai cases in each of Chromium 148, WebKit 26.4 and Firefox 162.0.1. Each case selects all five packages and checks that the chart and controls stay on one page and the controls stay in place.

On Studio, Firefox on the original Playwright 1.60 installation timed out before the tests. A separate Playwright 1.66.1 environment on Data ran the same script with `--engine firefox`. Use a dedicated browser home on Data containing `Library/Application Support/Firefox/Profiles` and set both `HOME` and `CFFIXED_USER_HOME` for the test process only. Keep that test home separate from personal profiles. macOS can protect the Documents and Downloads directories it creates there from deletion during temporary directory cleanup.

## Street buildings and audit follow-up

The two new openings face along existing road edges towards people moving to sites 5 and 2. The original two camera positions remain in the rotation. The camera changes without resetting time. Selecting Run demo resets the scenario. The rendered figures represent people who are moving. A later frame may show an empty street or a camera below the modeled water level.

The owner allowed illustrative heights in the street replay only. The two building snapshots used here contain no explicit heights. A deterministic one to three storeys at 3.25 m per storey, facades, awnings, trees, curbs, lamps and paint are scenery. The app omits silhouettes that would conflict with roads. Neither the scenery nor the omission changes the wave, route, population or terrain. The separate map retains its existing height policy. The OSM footprints describe contemporary coverage, not buildings known to have existed on 26 December 2004.

Independent review found an underwater camera looking at the underside of the water sheet. The corrected camera samples the interpolated surface triangle at its offset, applies underwater fog and identifies the state in English and Thai. Review passed on fresh captures. The browser regression checks the transition back to air.

The 49 prior audit items comprised 26 language findings (including a Japanese credit), seven list-key findings, three styling findings and 13 oversized archived screenshots. The archive now uses full-resolution lossy WebP at quality 94. Original PNG files are retrievable at Git revision a6daf69. The audit baseline and scanner are unchanged. The merged brand and Explore link measures 48 by 44 px and the 1784 button 44 by 44 px on a standard 390 by 844 phone. Shorter screens retain compact controls. Physical devices remain unverified.

## Walking camera and terrain

Open Street view or Run demo and choose Walk to face along the road and start moving. Drag or press the arrow keys to turn. Pause holds the camera, water and pedestrians together. Exit walk restores the initial viewpoint and pauses the replay. The camera follows up to 96 m of connected road at 1.35 m/s and stops at the end of that segment. The model clock can keep running. The camera path is illustrative and supplies no route recommendation.

The camera uses a 1.65 m eye height and a small gait movement disabled by reduced motion. Its position depends on elapsed model time. The ground reading rounds the interpolated height to a metre. The surrounding terrain extends to the edge of the original 245 × 310 reconstruction grid, retaining each elevation in metres at 1× vertical scale. The 1 arc-second cells span roughly 30 m. They cannot resolve a curb or a staircase. See scripts/khao-lak-2004/merge.py and README.md for the DeltaDTM and Copernicus source selection. The visibility of details also depends on the direction the viewer faces.

Automated tests sample the four tracks against the triangular water mesh and compare every distant ground vertex to the baked elevation field. The two-language walking check exercises motion, pause, view rotation, return and the rounded ground label. Independent review identified a crossing line at a junction, a shirt clipping the shorts and an ambiguous button label. Removed the redundant road-edge lines, adjusted the garment and renamed the action Exit walk.

## Production follow-up on 27 December

Cloudflare served application commit `e79d8cf` on deployment `33baa6d6-0f82-414a-8ec2-bea98cd13646`. All four HTML requests and 16 generated JS and CSS files matched the build. The release verifier also matched 18 served paths and the captured measurements.

The English and Thai street checks covered 14 viewport sizes each. Both walks advanced, paused, displayed the ground reading and returned to the starting position. At 390 × 844 all 25 measured controls met the 44 px target, superseding the earlier two misses at that size. The 44 px result applies to that viewport only. The design scan scored zero points. Its 12 unscored wording suggestions include disclosures about missing data and unapproved routes.

[WebKit classroom results](evidence/street-2026-12-27/classroom.json) cover route following, the 500-person modified exercise, a run download, English and Thai 2D recovery, and both late and failed elevation requests. The browser checks exercise simulated scenarios. They cannot establish the safety of a route or the accuracy of individual building heights.
