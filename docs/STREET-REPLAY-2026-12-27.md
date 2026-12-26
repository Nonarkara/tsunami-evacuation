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

Both views use the same 5,000-person simulation and the same water frames. Source nodes 1380 and 556 are on the existing OpenStreetMap network. The observer stands 1.05 m to one side of the centreline. Road width is assumed. The camera is fixed in place and does not access device location, photographs or a panorama. The scene omits buildings. Sky, surface grain, stride, clothing and ripples are illustrative. The water vertices follow the reconstruction at its original elevations and grid spacing. Never read individual safety, timing or measured street depth from the illustration.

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
