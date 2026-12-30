# More in portrait Explore · 29–30 December 2026

Production source d896bdb. Below 396 CSS pixels, the region name opens More and the native region selector appears inside the dialog. At 396px and wider the two controls are separate. The review identified a focus risk at the breakpoint. Resizing now transfers focus to More or to Close inside the open dialog. The phone test covers both directions.

## Physical Safari 18.6

One iPhone ran the deployed page in English and Thai. At its native 414×714 viewport More measured 44×44 and the map occupied 62.04%. A temporary viewport change on that same device reproduced the 38×44 defect at 390×673. After deployment More measured 82×44 and the map occupied 65.38%. The masthead remained 36px. All four live cases passed corner hit tests and opened and closed via Safari touch actions.

## Browser checks

[Measurements](evidence/more-2026-12-29/measurements.json) separate the physical runs from 22 Chromium cases. At 390×844 the map occupied 61.62%. The rendered audit found zero undersized targets among 29, zero contrast failures among 86 and visible focus at 14 keyboard stops. The separate compact cases at 375, 360 and 320 pixels wide and 390×600 retain smaller secondary targets. See the small arrays for details.

[WebKit classroom recovery](evidence/more-2026-12-29/classroom.json) passed. Pagination passed 14 cases each in WebKit, Firefox and Chromium. The live checks also covered print, walkthrough, street replay and 38 pages.

Six geometry sections completed on December 29. On December 30 the deployment ID and release assets matched. The recovery section ran against that deployment and the final receipt combined its observations with the six saved sections. The served-byte and measurement checks passed. The receipt timestamp records final assembly.
