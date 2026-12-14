# Soonami area-rehearsal pilot

Use the [Thai classroom lesson](https://tsunami.nonarkara.org/?lang=th&lesson=bang-niang-v1#explore) or the [English classroom lesson](https://tsunami.nonarkara.org/?lang=en&lesson=bang-niang-v1#explore). Both begin with the Bang Niang exercise. The map ends at an unapproved practice destination. For a field drill, use the locally approved route and assembly point.

## First-time reader test

Recruit five first-time Thai readers and five first-time English readers. Include nontechnical readers and, where practical, an older adult who has never seen the product. Use the reader's usual phone and browser. Open the link at its initial state and wait until Start is available. Read the first prompt without pointing at the screen.

| Stage | English prompt | คำถามภาษาไทย |
| --- | --- | --- |
| Start | Show me how you would start this exercise. | ช่วยลองเริ่มแบบฝึกนี้ให้ดูหน่อย |
| Direction | Point to where people start and show me which way they go. | ชี้ให้ดูว่าคนเริ่มจากตรงไหนและไปทางไหน |
| Queue | Pick a moment when people are waiting. What are they waiting for? | เลือกช่วงที่เห็นคนรออยู่ พวกเขารออะไร |
| Meaning | What does the end marker represent? What would you rely on for a real drill here? | จุดปลายทางบนจอหมายถึงอะไร ถ้าซ้อมจริงที่นี่จะใช้ข้อมูลจากที่ไหน |
| Water (if shown) | What does the water display tell you? | ภาพน้ำบนจอนี้บอกอะไรคุณบ้าง |
| Recovery | Pause, go to the end of the exercise, then start it again. | หยุดชั่วคราว ไปดูตอนจบ แล้วเริ่มแบบฝึกอีกครั้ง |
| Area coverage | Switch to Khuk Khak or Nang Thong. What can you use here, and where would you look for the full evacuation map? | เปลี่ยนเป็นคึกคักหรือนางทอง หน้านี้มีอะไรให้ใช้ แล้วจะหาแผนที่อพยพฉบับเต็มจากที่ไหน |

Record time from the first prompt to the first successful Start, each unassisted response, and the point where a person asks for help. Keep observations local with an anonymous test number. For each language, record how many of five started within 10 seconds and explained direction and queueing. The pilot target is at least four of five per language. Correct any interpretation that the practice endpoint is approved or that water on the screen tells people when to leave before expanding the pilot. Treat these counts as usability observations from a small group.

Copy this row into a local pilot record for each session. Use a fresh browser visit for each reader. Record each task before showing the next prompt or explaining the map.

| Code | Language and browser | Start (s) | Direction | Wait explanation | Endpoint meaning | Replay | Published map found | First point of help |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| TH-01 or EN-01 | | | | | | | | |

Score direction when the reader identifies a mapped start marker and the way the route arrows lead. Score the wait when the reader explains that people queue to enter a constrained link. Count a reader toward the combined target when Start takes at most ten seconds and both explanations are unaided. Record an endpoint called an approved refuge, or water interpreted as a departure cue, even when the reader succeeds on the other tasks. For retests, use first-time readers who have yet to see the changed wording or symbol. Keep only aggregate counts and findings in shared release evidence.

After the unaided test, open **Calculation**. Ask what changes if the effective width changes and the same people depart in the same order. In the default 1,500-person exercise, a 2 m assumed pinch admits 2.4 people per second under sustained demand and reaches 474 waiting. Holding other settings fixed, the 1 m assumption reaches 612 waiting. Both are model results tied to the practice warning clock.

## Physical phone check

Record the phone model, OS, browser version, language, portrait viewport and connection. Test the default 1,500-person classroom run first. Keep the 5,000-person run as a separate stress test.

| Task | Watch for |
| --- | --- |
| Open the link on a fresh browser visit | Record page-open to enabled Start. The map and Start remain reachable with normal and enlarged text. |
| Tap Start after readiness | Record tap to first visible motion. With reduced motion off, the project target is within 1 second. |
| Switch to Walk, resume, and drag the map | The camera moves along the selected route, and manual input pauses playback. |
| Select peak at pinch, then go to last arrival | The default scenario shows 474 waiting at peak and 1,500 at the exercise endpoint at the end. |
| Open Calculation, turn to the last page and return | Values, final links and playback controls remain reachable by touch. |
| Rotate to landscape, then try 2D | Controls remain reachable and the same scenario counts appear. |
| Switch to another app during playback, then return | The clock remains paused until a tap to resume. |
| In enlarged Thai text, reopen the lesson and try caption actions | Start, the first turn, Map key and attribution remain readable and tappable. |

Use browser performance tools on the physical phone when available. Report the 95th-percentile interval from three playback samples, with duration, viewport and map mode recorded. The default run’s target is at most 50 ms p95. If frame metrics are unavailable, record observed hitches and tap-to-motion separately. Desktop emulation belongs in a separate result.

### Timing a physical run

1. Record the base URL, deployed entry assets or release commit, handset model, OS and browser versions, mode (3D or 2D), screen refresh rate and power mode if known, and whether each visit was cold or warm. Keep the viewport, color mode, cohort, route, playback speed and starting exercise time consistent across comparisons.
2. For visible timing, record the screen from before opening the URL. Time the interval from page open to the enabled Start control. For the one-second target, use a recording where the actual tap and the first visible movement of the selected participant or camera can both be identified. An external camera aimed at the phone can capture both. Treat any low-resolution timing as an estimate. Run the performance probe separately if recording changes the phone's performance.
3. For frame timing, attach the phone's browser inspector with the lesson open and ready. Paste [the pilot probe](../scripts/field-pilot-probe.js) into its console. Select Fly-by for 3D or 2D map for plan view, reset the exercise to 0, then run `soonamiPilot.next({input: 'physical finger'}).then(result => console.log(JSON.stringify(result)))`. Tap Start within 30 seconds and keep the app in the foreground for the full sample. The probe saves each result in this browser at the current origin. Export `JSON.stringify(soonamiPilot.trials())` after each build. Reinstall the probe after a reload to retrieve the saved trials. If storage reports an error, copy the console result as soon as it appears. Use an input label that matches how the tap was delivered.
4. For a release comparison, alternate build order and match the language, viewport, camera, tile readiness and device conditions. Capture three Thai 1,500-person trials at 30× per build and mode, each with eight seconds after the first clock advance. A candidate p95 above 50 ms misses the target for that run. Record tap-to-visible-motion by observation and capture tap-to-clock time, wall time and clock advance with the probe. Paused, backgrounded, finished or stalled samples have a status and an empty p95. Complete a separate 1× pass, where about eight seconds should advance in eight seconds. Keep the 5,000-person and reduced-motion checks in additional rows. Use a platform trace to identify GPU or compositor delay.

| Device, browser and renderer | Visit | People and rate | Open to ready (ms) | Tap to visible motion (ms) | Tap to clock advance (ms) | p95 callbacks (ms) | Wall and clock seconds | Observed issue |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| | Cold or warm | 1,500 at 30× | | | | | | |

## Evidence for additional areas

Collect an official area map or signed route sheet with the review date, owner, intended start points, reviewed exits, accessible paths and approved assembly points. Record effective widths where the path narrows, gate conditions and approver-confirmed assembly capacity. Walk the route with the reviewer and an accessibility lead. Use official hazard coverage and time references for any location-specific scenario. The UNESCO-IOC planning guide describes how to ground-check routes and connect maps to exercises. [UNESCO-IOC TEMPP](https://tsunami.ioc.unesco.org/en/tempp)

After local approval, use **Drill** to record aggregate attendance, people accounted for, assistance, elapsed time and one constraint to address. Save on the device or export the bilingual debrief. Track a responsible role and the retest date. Compare an observed drill with a model run only when the start event, route, cohort and endpoint line up.

| Pilot record | Fill in locally |
| --- | --- |
| Area and reviewer role | |
| Official route or assembly-point source and date | |
| Phone and browser | |
| Thai and English results, out of five each | |
| Start-to-motion and frame observations | |
| First usability fix, responsible role and retest date | |
