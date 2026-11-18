# Implementation Plan: Squat Counter

## Overview

Build a vanilla-JavaScript single-page web app that uses the device front camera and MediaPipe PoseLandmarker (all on-device) to count bodyweight squats and flag knees-caving-in form errors in real time. The build follows the design's linear phase flow: Loading → Pre-Check → Calibration → Rep-Counting.

Tasks follow the component order defined in the design document. No visual styling, art, or sound is included in this build step.

> **LAN HTTPS test method (used in all hand-test blocks below):** Run `npx vite --host` in the project root (`vite.config.js` already has `@vitejs/plugin-basic-ssl`). Note the HTTPS address in the terminal output (e.g. `https://192.168.x.x:5173`). On the phone (same Wi-Fi), open that address in Safari or Chrome. When the browser shows a "Your connection is not private" / "This Connection Is Not Private" warning, tap **Advanced** (Safari) or **Advanced → Proceed** (Chrome) to continue. The app should open.

---

## Tasks

- [x] 1. Project scaffolding and static assets
  - [x] 1.1 Create the project structure and entry point
    - Create `index.html` with a `<video>` element (muted, autoplay, playsinline), an overlay `<canvas>`, a `#status-bar` div (shows current phase name, rep count, and latest coach message in large text — readable from 2 m without opening DevTools), a `#coach-message` div, a `#rep-count` div, a `#rep-list` div, and a `#debug-panel` div.
    - Create `main.js` as the ES-module entry point that imports all components and starts the pipeline.
    - Create `config.js` exporting the `Config` singleton with all default threshold values from the design (`emaAlpha`, `downThreshold`, `upThreshold`, `minRepDurationMs`, `legLiftDivergence`, `hipDescentThreshold`, `kneeWidthThreshold`, `visibilityMin`).
    - Create `package.json` with `"type": "module"` and dev dependencies: `vite`, `@vitejs/plugin-basic-ssl`, `vitest`, `fast-check`, `@mediapipe/tasks-vision@0.10.14`.
    - Create `vite.config.js` that imports and uses `@vitejs/plugin-basic-ssl` as a plugin so `npx vite --host` serves over HTTPS on the LAN.
    - Download `pose_landmarker_lite.task` (float16) to `models/` or reference the CDN URL in `PoseLandmarkerLoader`; document the chosen approach in a comment.
    - _Requirements: 1.4, 1.7_

  - [x] 1.2 Wire `main.js` startup sequence
    - In `main.js`, import all modules (stubs at this stage are fine) and define the top-level async `init()` function that will be called on `DOMContentLoaded`.
    - `init()` should: instantiate `Config`, `CameraManager`, `PoseLandmarkerLoader`, `EMASmoother`, `PhaseController`, and kick off the `requestAnimationFrame` loop.
    - Before `DisplayLayer` is implemented, `main.js` must write the initial phase (`"loading"`) and any init errors directly to `#status-bar` so the user can see phase and error state from the phone screen.
    - _Requirements: 1.1, 1.4_

  **Hand test:** Using the LAN HTTPS method, open the page on the phone and accept the certificate warning. You should be able to read the phase name ("loading" or similar) in large text from 2 m — no console required. No camera prompt yet — that is task 2.

---

- [x] 2. CameraManager
  - [x] 2.1 Implement `CameraManager`
    - Create `camera-manager.js`.
    - `CameraManager.start()`: call `navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" } })`, attach the stream to the `<video>` element, call `video.play()`, set `state = "granted"`.
    - Handle the pending state before the user responds (`state = "pending"`) and the denied case (`state = "denied"`).
    - Handle other errors (`state = "error"`).
    - `CameraManager.stop()`: stop all tracks and null `srcObject`.
    - Register `visibilitychange`, `beforeunload`, and `pagehide` event listeners that call `stop()`.
    - _Requirements: 1.1, 1.2, 1.3, 7.2, 7.4_

  - [ ]* 2.2 Write unit tests for `CameraManager` state transitions
    - Mock `navigator.mediaDevices.getUserMedia` to test the granted, denied, and error paths.
    - Confirm `state` transitions correctly for each path.
    - _Requirements: 1.1, 1.2, 1.3_

  **Hand test:** Using the LAN HTTPS method, open the app on the phone. The browser should request camera permission. Grant it — the front-camera feed should appear in the `<video>` element. Deny it and reload — the denied coach message should appear in `#status-bar` (once `DisplayLayer` is wired; note that message rendering is a later task).

---

- [x] 3. PoseLandmarkerLoader
  - [x] 3.1 Implement `PoseLandmarkerLoader`
    - Create `pose-landmarker-loader.js`.
    - `PoseLandmarkerLoader.load()`: use `FilesetResolver` and `PoseLandmarker.createFromOptions()` with the exact configuration from the design (`modelAssetPath`, `delegate: "GPU"`, `runningMode: "VIDEO"`, `numPoses: 1`). Return a `Promise<PoseLandmarker>`.
    - `PoseLandmarkerLoader.onProgress(callback)`: accept a callback receiving a fraction (0–1); fire it at key milestones (at minimum: 0.0 at start, 1.0 when ready).
    - On load failure, reject the promise so `main.js` can catch it and display the error coach message.
    - _Requirements: 1.4, 1.5, 1.6_

  **Hand test:** Using the LAN HTTPS method, open the app on the phone. After granting camera access, a "Loading… won't be long." coach message (or equivalent placeholder) should appear in `#status-bar` while the model loads. The console should log "PoseLandmarker ready" (or similar) on success. To test the loading state, open the page on a phone with a slow Wi-Fi connection or mobile data, or throttle in Safari/Chrome DevTools if testing on desktop.

---

- [x] 4. EMASmoother
  - [x] 4.1 Implement `EMASmoother`
    - Create `ema-smoother.js`.
    - `EMASmoother` holds a `Map` from landmark index to `{ x, y, visibility }` for running EMA state.
    - `EMASmoother.smooth(rawLandmarks)`: for each landmark, apply `smoothed = alpha * raw + (1 − alpha) * prev`; initialise state from the first frame's raw values. Return a new array with updated `x`, `y`, `visibility`.
    - Use `Config.emaAlpha` (read at call time so runtime changes take effect immediately).
    - _Requirements: 3.3, 4.1_

  - [ ]* 4.2 Write property test for `EMASmoother` — Property 1: EMA convergence
    - **Property 1: EMA convergence** — for any sequence of raw coordinates, `smoothed = alpha * raw + (1 − alpha) * prev`; the smoother never overshoots; it converges toward a constant input.
    - Use `fast-check` with arbitrary float sequences.
    - Tag: `// Feature: squat-counter, Property 1: EMA convergence`
    - **Validates: Requirements 3.3, 4.1**
    - _Requirements: 3.3, 4.1_

  **Hand test:** Using the LAN HTTPS method, open the app on the phone. No visible change yet. Confirm in the console (add a temporary `console.log`) that smoothed landmark coordinates are numbers and do not oscillate wildly compared with the raw values. Remove the log afterward.

---

- [x] 5. PhaseController and VisibilityGuard
  - [x] 5.1 Implement `VisibilityGuard`
    - Create `visibility-guard.js`.
    - `VisibilityGuard.allVisible(landmarks, threshold)`: return `true` iff landmarks at indices 23, 24, 25, 26 all have `visibility ≥ threshold`. Default `threshold = Config.visibilityMin`.
    - _Requirements: 2.2, 3.5, 5.5_

  - [ ]* 5.2 Write unit tests for `VisibilityGuard`
    - Test boundary cases: all exactly at threshold (pass), one landmark exactly below threshold (fail), all well above threshold (pass).
    - _Requirements: 2.2, 5.5_

  - [x] 5.3 Implement `PhaseController`
    - Create `phase-controller.js`.
    - `PhaseController.currentPhase` starts as `"loading"`.
    - `PhaseController.onFrame(smoothedLandmarks)`: delegates to the handler for the current phase.
    - `PhaseController.advance(nextPhase)`: transitions the phase and notifies `DisplayLayer`.
    - `PhaseController` holds references to all phase handlers (injected via constructor or setter); it stores the `CalibrationBaseline` once calibration completes and passes it to `RepCounter` and `FormChecker`.
    - _Requirements: 2.1, 3.6, 4.2_

  **Hand test:** Using the LAN HTTPS method, open the app on the phone. Add a temporary `console.log(PhaseController.currentPhase)` in the rAF loop. After loading, the phase should read `"loading"` before the model is ready, then transition to `"precheck"` automatically.

---

- [x] 6. PreCheckHandler
  - [x] 6.1 Implement `PreCheckHandler`
    - Create `pre-check-handler.js`.
    - On each frame, call `VisibilityGuard.allVisible()` on the smoothed landmarks.
    - If not all visible: reset `visibleSince` to `null`; pass coach message `"I can't see your knees — step back a little."` to `DisplayLayer`.
    - If all visible: set `visibleSince` to current timestamp on first visible frame; pass coach message `"Step back until your whole body is in the frame."` while waiting.
    - When all four have been high-visibility for ≥ 1 continuous second: call `PhaseController.advance("calibration")`.
    - _Requirements: 2.1, 2.2, 2.3, 2.4_

  **Hand test:** Using the LAN HTTPS method, open the app on the phone. Stand in front of the camera. The "Step back until your whole body is in the frame." message should appear in `#status-bar`. Cover the knees with your hand — the message should change to "I can't see your knees — step back a little." Uncover and stand still for 1 second — the phase should automatically advance (status bar shows `"calibration"`).

---

- [x] 7. CalibrationEngine
  - [x] 7.1 Implement the 5-second countdown
    - Create `calibration-engine.js`.
    - On entering calibration, record `calibrationStartMs`.
    - For each frame during the first 5 seconds, compute seconds remaining and pass it as a large-type coach message to `DisplayLayer` (e.g. `"Get ready… 5"`, `"Get ready… 4"`, etc.).
    - _Requirements: 3.1_

  - [x] 7.2 Implement the 2-second sampling and baseline computation
    - After the 5-second countdown, start a 2-second sample window.
    - Each frame: collect EMA-smoothed landmarks; compute per-frame vertical hip-to-knee distance and knee-width ratio; push to running arrays; track visibility.
    - On sample completion: compute arithmetic means to produce `CalibrationBaseline` (`standingHipKneeDistance`, `standingKneeWidthRatio`, `standingHipY`, `hipToKneeLength`).
    - If any required landmark had visibility < 0.5 for > 50 % of frames: call `PhaseController.advance("precheck")` and emit the restart coach message.
    - Otherwise: store baseline in `PhaseController`, call `PhaseController.advance("counting")`.
    - _Requirements: 3.2, 3.3, 3.4, 3.5, 3.6_

  - [ ]* 7.3 Write property test for `CalibrationEngine` — Property 2: Calibration baseline arithmetic
    - **Property 2: Calibration baseline arithmetic** — for any set of valid landmark frames, `standingHipKneeDistance` equals the arithmetic mean of per-frame distances; a posture identical to calibration produces depth ratio exactly 1.0.
    - Use `fast-check` with arbitrary sets of landmark coordinate frames.
    - Tag: `// Feature: squat-counter, Property 2: Calibration baseline arithmetic`
    - **Validates: Requirements 3.3, 3.4**
    - _Requirements: 3.3, 3.4_

  - [ ]* 7.4 Write property test for `CalibrationEngine` — Property 3: Calibration restart on low visibility
    - **Property 3: Calibration restart on low visibility** — for any sample window where low-visibility frame fraction > 0.5, the system restarts Pre-Check rather than completing calibration.
    - Use `fast-check` with arbitrary visibility sequences.
    - Tag: `// Feature: squat-counter, Property 3: Calibration restart on low visibility`
    - **Validates: Requirements 3.5**
    - _Requirements: 3.5_

  **Hand test:** Using the LAN HTTPS method, open the app on the phone. Trigger calibration by passing the Pre-Check. The countdown `5 → 4 → 3 → 2 → 1` should display in large type in `#status-bar`. Stand still through the sample window — the phase should advance to `"counting"` (status bar updates). Trigger calibration again, then step out of frame during the sample window — the phase should restart Pre-Check with the restart coach message.

---

- [x] 8. Checkpoint — pipeline up to calibration
  - Ensure the full pipeline runs without errors from page load through calibration. All unit and property tests up to this point must pass (`vitest --run`). Ask the user if any questions arise.
  - **LAN HTTPS test:** Run `npx vite --host` in the project root. Note the HTTPS address (e.g. `https://192.168.x.x:5173`). On the phone (same Wi-Fi), open that address in Safari or Chrome, tap **Advanced** (Safari) or **Advanced → Proceed** (Chrome) to accept the certificate warning, and step through the full Loading → Pre-Check → Calibration sequence on the phone screen.

---

- [x] 9. RepCounter
  - [x] 9.1 Implement the depth-ratio and state-machine logic
    - Create `rep-counter.js`.
    - `RepCounter.onFrame(smoothedLandmarks, baseline, timestamp)`: compute `depthRatio = currentHipKneeDistance / baseline.standingHipKneeDistance`. Compute separate left and right depth ratios for the leg-lift guard.
    - Implement the state machine: `Idle → Descending → AtBottom → Ascending → Idle` per the design's state diagram.
    - Track `RepState`: `phase`, `startTimestampMs`, `minDepthRatio`, `maxLegDivergence`, `minHipY`, `kneesCavedIn`.
    - On `Ascending → Idle` transition: evaluate all four validity criteria and call the internal `_validateAndRecord()` helper.
    - On `Descending → Idle` transition (never reached `downThreshold`): discard silently; emit "Go a little lower" coach message.
    - _Requirements: 4.1, 4.2, 4.3_

  - [x] 9.2 Implement validity criteria and rep recording
    - `_validateAndRecord()`: check criteria (a) depth, (b) duration, (c) leg-lift, (d) hip descent.
    - If all pass: increment `repCount`, append `RepResult` to `repList`, call `FormChecker.getRepTag()` for the form field, notify `DisplayLayer`.
    - If only (d) fails: additionally emit "Go a little lower" coach message.
    - If (c) fails: discard silently.
    - _Requirements: 4.4, 4.5, 4.6_

  - [ ]* 9.3 Write property test for `RepCounter` — Property 4: Rep count monotonicity
    - **Property 4: Rep count monotonicity** — rep count is non-decreasing; increments by exactly 1 for each fully valid sequence; unchanged for any sequence failing any criterion.
    - Use `fast-check` with arbitrary depth-ratio time series.
    - Tag: `// Feature: squat-counter, Property 4: Rep count monotonicity`
    - **Validates: Requirements 4.3, 4.4, 4.5, 4.6**
    - _Requirements: 4.3, 4.4, 4.5, 4.6_

  - [x] 9.4 Write property test for `RepCounter` — Property 5: Leg-lift guard exclusion
    - **Property 5: Leg-lift guard exclusion** — any candidate rep with left/right divergence > `legLiftDivergence` at any point must not be counted, regardless of depth and duration.
    - Use `fast-check` with arbitrary rep sequences with generated left/right divergence values.
    - Tag: `// Feature: squat-counter, Property 5: Leg-lift guard exclusion`
    - **Validates: Requirements 4.4**
    - _Requirements: 4.4_

  - [x] 9.5 Write property test for `RepCounter` — Property 6: Hip-descent exclusion with message
    - **Property 6: Hip-descent exclusion with message** — any candidate rep where hip travel < `hipDescentThreshold × hipToKneeLength` must not be counted; exactly one "Go a little lower" message must be queued after the user returns to standing, never during descent.
    - Use `fast-check` with arbitrary rep sequences with generated hip travel values.
    - Tag: `// Feature: squat-counter, Property 6: Hip-descent exclusion with message`
    - **Validates: Requirements 4.4, 5.2**
    - _Requirements: 4.4, 5.2_

  **Hand test:** Using the LAN HTTPS method, open the app on the phone. Perform 3 valid squats — `#status-bar` should show `repCount = 3`. Lift one foot and hold for 2 s — count must not increase. Kneel slowly to the floor and stand back up — count must not increase. Walk in front of the camera for 5 s — count must not increase.

---

- [x] 10. FormChecker
  - [x] 10.1 Implement `FormChecker`
    - Create `form-checker.js`.
    - `FormChecker.onFrame(smoothedLandmarks, baseline, repState)`: during the lowering phase of a candidate rep (`repState.phase === "descending"`), compute `kneeWidthRatio = currentKneeWidth / currentHipWidth`; if it drops below `Config.kneeWidthThreshold * baseline.standingKneeWidthRatio`, set an internal flag `_cavedIn = true` and emit "Knees out!" coach message.
    - `FormChecker.getRepTag()`: return `"Knees caved in"` if `_cavedIn`, else `"Good"`.
    - `FormChecker.reset()`: called by `RepCounter` at the start of each new candidate rep; sets `_cavedIn = false`.
    - _Requirements: 5.1, 5.3, 5.4_

  - [ ]* 10.2 Write property test for `FormChecker` — Property 7: Knees-caving-in detection consistency
    - **Property 7: Knees-caving-in detection consistency** — for any completed valid rep, if knee-width ratio dropped below threshold during the lowering phase at least once, the form tag is "Knees caved in" and "Knees out!" was shown; otherwise the tag is "Good".
    - Use `fast-check` with arbitrary rep sequences with generated knee-width ratios.
    - Tag: `// Feature: squat-counter, Property 7: Knees-caving-in detection consistency`
    - **Validates: Requirements 5.1, 5.3, 5.4**
    - _Requirements: 5.1, 5.3, 5.4_

  **Hand test:** Using the LAN HTTPS method, open the app on the phone. Perform a squat with deliberately caved knees (feet together, let knees fall inward at the bottom). The "Knees out!" message should appear in `#status-bar` during the descent; the rep list entry should show "Knees caved in". Perform a clean squat — entry should show "Good".

---

- [ ] 11. Checkpoint — full counting pipeline
  - Ensure the rep counter and form checker work correctly end-to-end on a live phone. All unit and property tests must pass (`vitest --run`). Ask the user if any questions arise.
  - **LAN HTTPS test:** Run `npx vite --host` in the project root. Note the HTTPS address (e.g. `https://192.168.x.x:5173`). On the phone (same Wi-Fi), open that address in Safari or Chrome, tap **Advanced** (Safari) or **Advanced → Proceed** (Chrome) to accept the certificate warning, and test the full counting pipeline live.

---

- [x] 12. DisplayLayer
  - [x] 12.1 Implement the `DisplayLayer` render function
    - Create `display-layer.js`.
    - Export a single `render(state)` function called once per rAF frame.
    - `state` shape: `{ phase, repCount, coachMessage, repList, debugValues }`.
    - Set `#rep-count` text content; apply `font-size: 15vhp` (or `15vh` as the CSS approximation) so it is legible from 2 m.
    - Set `#coach-message` text content; apply `font-size: 8vh`.
    - Also update `#status-bar` with the current phase, rep count, and latest coach message on every frame.
    - Render the `#rep-list` as a scrollable list; each row shows rep number and form tag.
    - Resize and position the overlay `<canvas>` to match the `<video>` element on each frame; draw dots for landmarks 23–26 (use a different colour per landmark for clarity).
    - _Requirements: 6.1, 6.2, 6.3, 2.5_

  - [x] 12.2 Implement phase-specific UI states
    - During `"loading"`: show loading progress bar mapped from `PoseLandmarkerLoader.onProgress` fraction; show "Loading… won't be long." coach message.
    - During `"precheck"` and `"calibration"`: hide `#rep-count` and `#rep-list`; show coach message only.
    - During `"counting"`: show all UI elements.
    - Apply the camera-denied and model-load-failure coach messages from `CameraManager.state` and `PoseLandmarkerLoader` rejection.
    - _Requirements: 1.2, 1.3, 1.5, 1.6, 2.1, 3.1_

  **Hand test:** Using the LAN HTTPS method, open the app on the phone. Step through the full flow — Loading → Pre-Check → Calibration → Rep-Counting. Each phase should show the correct coach message in large readable text. The rep count at "15 vh" should be clearly legible when you stand 2 m from the phone. The landmark dots on the canvas overlay should track your hips and knees.

---

- [x] 13. DebugPanel
  - [x] 13.1 Implement `DebugPanel`
    - Create `debug-panel.js`.
    - Render live values into `#debug-panel`: depth ratio, knee-width ratio, EMA-smoothed `x`/`y` for landmarks 23–26, FPS (computed as `1000 / frameDeltaMs`).
    - For each configurable threshold in `Config`, render a labelled `<input type="range">` or `<input type="number">` that writes back to `Config` on `input` event immediately (no reload).
    - Position the panel so it does not obscure `#rep-count` or `#coach-message` (e.g. bottom-right corner, semi-transparent, small font).
    - Only display the panel during the `"counting"` phase.
    - _Requirements: 3.7, 6.4, 6.5_

  **Hand test:** Using the LAN HTTPS method, open the app on the phone. Enter the counting phase. The debug panel should show live-updating numbers. Drag the `downThreshold` slider from 0.60 toward 0.80 — shallow squats should now count. Drag it back — they should stop counting. Confirm FPS displays and updates each second.

---

- [x] 14. Visibility pause / resume wiring
  - [x] 14.1 Wire visibility loss handling in the counting phase
    - In `PhaseController`'s counting-phase handler: call `VisibilityGuard.allVisible()` on every frame.
    - If not all visible: set a `_paused` flag; pass "I can't see your knees — step back a little." to `DisplayLayer`; do NOT call `RepCounter.onFrame()` or `FormChecker.onFrame()` while paused.
    - When all landmarks return to high-visibility: clear `_paused`; resume calling `RepCounter.onFrame()` and `FormChecker.onFrame()` from the current state (no reset).
    - Owner decision (2026-11): if not visible for more than `Config.maxPauseMs` (1000 ms) while a rep is in progress, call `RepCounter.abortCandidate()`; the next rep starts only after the user is standing again.
    - _Requirements: 5.5, 5.6, 5.7, 5.8_

  - [ ]* 14.2 Write property test for visibility pause/resume — Property 8
    - **Property 8: Counting pauses and resumes with visibility** — for any frame sequence, if any required landmark is below threshold, rep count must not increment during those frames; when landmarks return, counting resumes from prior state.
    - Use `fast-check` with arbitrary frame sequences with visibility gaps.
    - Tag: `// Feature: squat-counter, Property 8: Counting pauses and resumes with visibility`
    - **Validates: Requirements 5.5, 5.6**
    - _Requirements: 5.5, 5.6_

  **Hand test:** Using the LAN HTTPS method, open the app on the phone. Start counting squats. Mid-set, cover the camera with your hand — the "I can't see your knees" message should appear in `#status-bar` and the count should freeze. Uncover the camera — counting should resume automatically.

---

- [x] 15. Privacy structural check
  - [x] 15.1 Add a build-time check confirming no landmark data is sent off-device — Property 9
    - Write a Vitest test that imports the bundled (or transpiled) source and asserts no `fetch`, `XMLHttpRequest`, `WebSocket`, or `sendBeacon` call references landmark coordinates or video frame data at construction time.
    - As a lightweight alternative: scan source files for patterns (`fetch(`, `xhr.open(`, `new WebSocket(`) and assert they appear only in `pose-landmarker-loader.js` (model CDN fetch) and nowhere else.
    - Tag: `// Feature: squat-counter, Property 9: Privacy invariant`
    - **Validates: Requirements 1.7, 7.1**
    - _Requirements: 1.7, 7.1_

---

- [ ] 16. Final checkpoint — all tests pass
  - Run `vitest --run` from the project root. All tests (unit + all property-based tests) must pass with zero failures before marking this task done. Ask the user if any questions arise.
  - **LAN HTTPS test:** Run `npx vite --host` in the project root. Note the HTTPS address (e.g. `https://192.168.x.x:5173`). On the phone (same Wi-Fi), open that address in Safari or Chrome, tap **Advanced** (Safari) or **Advanced → Proceed** (Chrome) to accept the certificate warning, and do a full end-to-end walkthrough of the app.

---

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP. Optional property tests cover: Properties 1–4 (EMA convergence, calibration baseline, calibration restart, rep count monotonicity), Property 7 (knees-caving-in detection), and Property 8 (visibility pause/resume). The core counting pipeline works without them.
- Properties 5 and 6 (tasks 9.4 and 9.5 — Leg-lift guard exclusion and Hip-descent exclusion with message) are **required**, not optional. These two guards were the main source of false counts in hands-on testing and must be verified by property tests.
- Each task references specific requirements for traceability.
- Checkpoints (tasks 8, 11, 16) ensure incremental validation at natural break points.
- Property tests use `fast-check` with a minimum of 100 iterations each, tagged with `// Feature: squat-counter, Property N`.
- Unit tests use `vitest --run` (single execution, no watch mode).
- Hand-test instructions for each task assume the app is served via `npx vite --host` with `@vitejs/plugin-basic-ssl` over LAN HTTPS. On the phone (same Wi-Fi), open the HTTPS address shown in the terminal, and accept the self-signed certificate warning in Safari or Chrome.

---

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2"] },
    { "id": 2, "tasks": ["2.1", "3.1", "4.1"] },
    { "id": 3, "tasks": ["2.2", "4.2", "5.1", "5.3"] },
    { "id": 4, "tasks": ["5.2", "6.1", "7.1"] },
    { "id": 5, "tasks": ["7.2", "12.1"] },
    { "id": 6, "tasks": ["7.3", "7.4", "9.1", "12.2"] },
    { "id": 7, "tasks": ["9.2", "13.1"] },
    { "id": 8, "tasks": ["9.3", "9.4", "9.5", "10.1"] },
    { "id": 9, "tasks": ["10.2", "14.1"] },
    { "id": 10, "tasks": ["14.2", "15.1"] }
  ]
}
```
