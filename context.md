# Khao Lak Tsunami Preparedness

Task: turn the supplied Khao Lak evacuation preprint into a useful public planning and learning tool, at tsunami.nonarkara.org, with a detailed GitHub repository.

Invariant: published outcomes always retain their scenario, denominator and source; affected + reached site + outside affected area = 100% only where all three outcomes are reported. No computed outcome may masquerade as a Unity ABMS result.

Design Read: a coastal field atlas that lets a visitor locate the study and a planner see which combination of measures changes the published outcome.
Reference: the 1972 Vignelli New York subway diagram for geographic orientation and differentiated line roles; Braun ET66 for the single amber action accent.
Dominance: geographic map on Explore, personal plan on Prepare, protocol sequence on Drill, source ledger on Research. Map and side panel use a 2:1 composition. Map line roles: basemap roads, numbered location markers, solid active place outline; no simulated hazard shapes.

Foundation: React 19 + TypeScript + Vite, Leaflet, self-hosted Jost; vendored Axiom Design Core tokens (MIT), source revision recorded in docs/ARCHITECTURE.md. OpenStreetMap tiles and data with neutral rendering. Axiom components were assessed; small semantic native controls avoid a component build dependency. No backend or account is needed for personal plans; save is explicit and on-device. No analytics or personal data upload.

Status: research-informed planning pilot, not an alert service, routing engine or port of the Unity simulation. No verified refuge/hazard GIS or original model supplied. Do not publish the full preprint without redistribution permission. Cite and link SSRN.

Commands: npm install; npm test; npm run build; npm run dev.

Canonical deployment: Cloudflare Worker Static Assets at https://tsunami.nonarkara.org/; see docs/DEPLOYMENT.md. Sites remains the explicitly dated initial public snapshot. Use npm run deploy for canonical releases.

Escape learning view (3November2026): see docs/ESCAPE-AUDIT-2026-11-03.md for the current scientific and visual contract. Illustration-only water never classifies the walker as overtaken/safe; imported replay remains separate. Preserve persistent Pause, sourced warning→action cues and selected-walker finish/own waits. Direct learning entry uses ?lesson=escape, paused1×. The earlier escape-scenario spec’s race, height-gap and2004reference-level assumptions are superseded.

Current geographic contract (4November2026): only explicit OSM height tags extrude. Unknown and floor-derived source estimates remain flat; older3m visual-massing permission is superseded. See STYLE.md and docs/ORCHESTRATION-2026-11-04.md.

Exercise model v2 (23December2026): slopes and a slower-walker share are part of the classroom preset. v1 links, run codes and drill records must keep their level-ground schedule exactly. Elevation loading is bounded at 8 seconds and never removes a running exercise. See docs/ROUND-SEVEN-2026-12-23.md.
The #wave screen (23December2026) replays 26 December 2004 from files baked by scripts/khao-lak-2004; it runs no physics in the browser. It is a reconstruction about 25% low, never a forecast or proof that a site is safe. Site marks and arrows come from DDPM sheets PG_6 and PG_7; white lines are our shortest OSM walks, not DDPM routes. This is the only screen where water stops a walker; the rehearsal's rule that water never affects walkers still holds. See docs/ROUND-EIGHT-2026-12-23.md.
