# Bang Niang classroom lesson

The teacher opens `?lang=th&lesson=bang-niang-v1#explore` or changes `th` to `en`. Start releases the exercise group on three mapped approaches. The preset has 1,500 people, 25% running at 3 m/s, the rest walking at 1.4 m/s, a 2 m assumed pinch width and zero preparation delay. The playback rate controls how fast the exercise clock advances.

- **Departure, first queue, peak queue and last arrival** jump to timestamps from the schedule. Counts stay at the actual network nodes. The terrain map and its 2D fallback use the same moving positions and counts.
- **Calculation** opens cumulative arrivals, admission rate, the selected person's time decomposition and two comparisons. Changing width holds the cohort and release slots fixed. Changing a selected person's pace reuses their origin and release slot. The zero-delay comparison now keeps the same runner assignments.
- **Drill** can reference the preset and export a bilingual debrief with observed counts, elapsed minutes, a responsible role and retest date. Records continue to stay on the device.

## Verification

- The classroom release builds on the published Map controls changes. The recovery restored the missing imports on GitHub with a fast-forward push.
- 94 TypeScript and 11 Python tests passed. A synthetic two-approach merge checks the hand-calculated headway. Tests also check matched cohorts, fixed release slots and both published classroom reference width runs.
- The independent browser reviewer reproduced the original wrap and clipping, then found Start and Calculation visible in Thai and English at 390 × 844 and 667 × 375 after separating the controls from the paginated reading area. The scene began at y=42 px. Start measured 72 × 32 px. The peak bookmark showed 375 arrivals and 474 waiting at the assumed pinch. Escape returned focus to Calculation. The follow-up Settings & charts dialog occupies two pages at Thai 390 × 844 and three at English 667 × 375. Its final controls and focus return were independently exercised.
- The separate 2D fallback run exercised both languages at 320 × 700, 390 × 844, 667 × 375, 1024 × 768 and 1440 × 900. It verified one-click playback, direction arrows, the peak count, final count of 1,500, Calculation bounds and focus return. The bilingual drill export retained the preset reference.

Physical campus hardware, native-reader comprehension, approved campus routes and scenario-specific wave frames remain pending. The Bang Niang destination is an exercise endpoint. A campus route and assembly pilot needs a site, a safety-office reviewer and the approved route and destination.

## Production

Cloudflare version `48884321-ef61-4dc9-914a-2972d0c625c0` serves source `23736acbf578015124c055561e648d74dd6067e4`. The production HTML and nine observed JavaScript/CSS files matched the local release build byte for byte. Live WebKit verified the English and Thai 390 × 844 lessons from Start through the last arrival, then downloaded the bilingual drill debrief with its scenario reference. The release smoke, 37-page fill check and independent review ran against the production build before publication.

The previous deployment is `a65ea4c1-a64c-4b93-8eb8-7bbfb225c7f8`. The classroom receipts are in [evidence/campus-lesson-2026-12-10](evidence/campus-lesson-2026-12-10).

A local desktop WebKit sample measured Start-to-clock at 562 ms with 1,500 people and 259 ms with 5,000. The 95th-percentile browser frame intervals were 77 ms and 27 ms over one 2.5-second sample each. These observations vary with rendering and tile load. The 1,500-person sample missed the proposed 50 ms pacing target. Campus hardware needs repeated trials.

The full geometry and served-byte gate passed for the classroom release. That capture includes 60 banner cases, 40 viewport checks, 16 Results cases, six data dialogs, 49 orchestration cases, 36 primary resume cases and 16 manga checks.

The current production version is `c965aff9-c793-456f-89cf-42661062e105` at source `cadcc16fe134dac4795d111dd28dc011649b9c50`. It adds archive normalization to the drill removal lookup. The browser saves, removes and reconciles against parsed archive data in the same order. The final live check removed the selected test record, retained the earlier record, rechecked both classroom languages and downloaded a debrief. Ten production HTML/JS/CSS files matched this build byte for byte. The full geometry receipts above describe the classroom release before this one-line drill fix.
