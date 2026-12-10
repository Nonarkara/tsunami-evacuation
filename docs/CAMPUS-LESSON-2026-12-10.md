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
