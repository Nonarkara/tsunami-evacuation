# Astra stability plan for Soonami

## User task and design brief

A lecturer or resident should be able to open one workspace, navigate by keyboard, and recover from a dropped connection without losing work in another workspace. Keep the 36px masthead, map, exercise controls and evidence visible in that order on Explore. Use the existing Thai and English typography, paper, ink and blue. In a failed panel, show the affected task, one line about drafts and one recovery link. No additional dashboard, banner, tracking service or remote storage.

## Migration checkpoint

On 28 December Studio passed the Data UUID guard for both app and .studio. GitHub and the starting Studio main matched at b8983005089608571c51667e8711e2f41369b50f. The original df8aed5 is an ancestor. All five notes, their tar archive and the 103,431,870-byte Git bundle matched the seven handoff SHA-256 entries. The launcher matched its separate recorded digest.

An isolated bare repository on Data unpacked the bundle, resolved all 38 advertised refs as commits and passed strict Git object verification. This includes backup/glm-map-controls-clean at bdce5815 and refs/stash at 135c5e48. The working checkout still contains the old worktree metadata. Preserve it until the source has been compared. A bundle cannot prove that untracked files, uncommitted worktrees or later drafts survived.

**M5L retirement is on hold.** The original machine's project was unavailable and the bundle and archive on Data share a failure domain with the checkout. Run the corrected Check-M5L.py outside the original folder against a read-only copy of that folder including .git. Review any differences, all linked worktrees and any browser-only plans separately. Confirm an independently stored backup by restoring it and matching the same checksums before retiring the source. Keep local material out of the public repository.

## Order of work and acceptance

1. **Protect navigation and drafts.** Keep the URL and focus the active main region on Skip. Isolate each workspace, including failed code downloads. Exercise all six routes in both languages. Block Research while a Plan input has text and confirm the draft survives. A fresh tab fetches a clean application. Unsaved work in a panel that itself crashes cannot be guaranteed.
2. **Bound failed loads.** Give route, terrain and reconstruction requests 45 seconds. Keep usable exercise layers, expose retry for missing required data and cancel stale requests. The three reconstruction inputs must agree before replay starts. Test stalled transfers and verify retry without inventing fallback hazard values.
3. **Keep delivery simple.** Cloudflare serves static assets. Require correct MIME, nosniff, HTML and data revalidation, immutable versioned assets and a real 404 for missing data. Check the public bytes after release. Keep personal plans local. No new API or database.
4. **Keep resource use measurable.** Keep one heavy Studio job at a time, profiles and outputs on Data, and the storage gate mandatory. Before lowering any rendering resolution, measure frame time, GPU buffers and route legibility at device scale factors 1, 2 and 3. Preserve contour detail, high contrast and reduced motion. Investigate the map's terrain and hillshade source warning against a controlled scene before duplicating tile requests.
5. **Release gate.** Check a 390px phone, 1024px tablet and 1440px desktop plus large text and landscape. Require no clipped recovery controls, readable source links, retained keyboard focus and the existing map share at standard portrait sizes. Preserve the short-screen exceptions in PHONE-MAP-2026-12-28.md. Repeat the full production suite and refresh byte-bound receipts on rollout. Keep the previous Cloudflare version available for rollback.

## Local verification and review

The production build passed. The final message localization change passed TypeScript and a Vite bundle rebuild using the same public assets. The single-worker run passed 127 TypeScript and 15 Python tests. Five additional release checks passed. The pre-existing public deployment passed the new read-only edge check. No application deployment was performed for this plan.

The phone test passed 14 standard portrait cases. Contrast checks passed. The rendered Explore audit scored zero points, with 62% phone and 63% desktop map coverage, a 36px masthead, no 320px overflow and the existing 38×44px More control. The final static audit scored zero. A stalled routes download and a stalled reconstruction download each reached the retry path and recovered. The test verifies recovery of required inputs. A failed reconstruction retries the coordinated set.

Astra independently reviewed the recovery states at 390, 1024, 1440 and short landscape widths. No blocking visual issue remained. The reviewer requested a real keyboard activation instead of a trial click. The final browser test opened the link with Enter, verified the Research view and isolated opener in the new tab, then checked the original Plan input after returning. Both languages passed. The checks used Chromium. Repeat WebKit, Firefox, physical-device and production verification at release.

The private Studio checker in the parent folder now treats missing notes and redirected files as review items. The six recorded local file digests matched, the tar contents matched the five notes and every revision in the comparison list was present in the restored bundle. This checks the handoff snapshot only.

## Production follow-up · 28 December 2026

[Deployed source ba37cce](https://github.com/Nonarkara/tsunami-evacuation/commit/ba37cce0c9b5da09e973a7990fef8709dff811c2) was pushed to main and served on [the custom domain](https://tsunami.nonarkara.org/). Cloudflare assigned version `54b02c7d-59ad-4075-8f8c-6a5ba40b6cad` 100% of traffic. The earlier local assessment above records the state before deployment.

[Measurements](evidence/astra-2026-12-28/measurements.json) · [WebKit journey](evidence/astra-2026-12-28/classroom.json) · [Public phone capture](evidence/astra-2026-12-28/phone.png)

Explore and the wave map use display scale clamped to 1–2. On the 390×844 Explore viewport the live WebGL buffer measured 390×520 at 1× and 780×1040 at 2× and 3×. Compared with the old local buffer this cuts the pixel count by 75%, 0% and 55.6% respectively. Astra reviewed route lines, contour labels, arrows and endpoints at all three densities. The 1× image is slightly softer. Camera positions and loading times can differ. The 45 animation-frame intervals per sample show scheduling variability. They cannot establish sustained frame rate, battery life or hardware load.

The measurements include a browser-only trial duplicating the elevation source for hillshade. It recorded 200 local elevation tile requests across three runs versus 183 with the shared source. Timing and tile coverage differed between runs. There was no compelling improvement to justify duplication. MapLibre can still warn about sharing the source. No elevation values or simulation inputs changed.

The guarded Studio build now compares actual output bytes and replaces changed files individually, installing HTML last. A repeat build kept all 127 files (13,831,337 bytes) in place. Vite still generates temporary bundles and the comparison reads files on Data. A failed local build requires a successful rerun before deployment. Keep the previous Cloudflare version available. The build rejects ambiguous path spellings including case-only renames before synchronizing, and checks the output inventory. Tests cover corruption of equal-length files, stale outputs, links, case conflicts and missing bundles.

Local checks passed 127 TypeScript, 15 Python and 19 release, geometry and build tests. After the APFS guard change the sync test and repeat build also passed. The live checks verified the following.

- All 20 release readiness files matched. Both entry bundles, 18 served paths and recorded measurement hashes passed verification.
- WebKit classroom, 42 cross-browser Results cases, bilingual keyboard and draft recovery, both simulated stalled downloads, and 14 standard portrait phone cases passed.
- 40 bounds cases, 60 banner cases, 16 playback layouts, six dialogs, Thai landscape, 49 geometry receipts, 36 primary resume cases and 16 manga cases passed.
- 38 reading pages had no blank, hole or fragment pages. Thirty split a block. Printed record, walkthrough and street replay passed.
- Source and rendered audits scored zero. The live audit measured 62% phone and 63% desktop map coverage, a 36px masthead, zero contrast failures and visible focus on 14 tested controls. More remains 38×44px at 390px. Measurements used browser emulation. Physical-device checks and M5L retirement remain open.
