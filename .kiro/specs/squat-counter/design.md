# Design Document: Squat Counter

## Overview

The squat counter is a vanilla-JavaScript, single-page web application that runs entirely in a mobile browser. It uses the device front camera together with **MediaPipe Tasks Vision PoseLandmarker** (all inference on-device) to count bodyweight squats and flag knees-caving-in form errors in real time. No data ever leaves the device.

The page follows a strict linear phase flow:

```
Loading → Pre-Check → Calibration → Rep-Counting
```

Each phase transition is automatic (no tap required from the user, who stands ~2 m away). Large text and a persistent coach message give the user all the feedback they need from that distance.

This build step produces a fully functional pose-detection pipeline and rep-counting engine. It has no visual styling, art, or sound — those come in later steps.

---

## Architecture

### High-Level Component Diagram

```mermaid
flowchart TD
    Camera[Camera / MediaStream]
    Video[&lt;video&gt; element]
    MPL[PoseLandmarker\nMediaPipe Tasks Vision]
    EMA[EMA Smoother]
    Phase[Phase Controller]
    Calib[Calibration Engine]
    Rep[Rep Counter]
    Form[Form Checker]
    Display[Display Layer]
    Debug[Debug Panel]

    Camera --> Video
    Video -->|every frame| MPL
    MPL -->|raw landmarks| EMA
    EMA -->|smoothed landmarks| Phase
    Phase -->|calibration phase| Calib
    Phase -->|rep-counting phase| Rep
    Phase -->|rep-counting phase| Form
    Calib -->|baseline| Rep
    Calib -->|baseline| Form
    Rep --> Display
    Form --> Display
    Phase --> Display
    EMA -->|live values| Debug
    Rep -->|rep list| Debug
```

### Processing Loop

One `requestAnimationFrame` loop drives the entire pipeline:

1. Capture the current video frame timestamp.
2. Call `PoseLandmarker.detectForVideo(videoElement, timestamp)`.
3. Apply EMA to all received landmark coordinates.
4. Pass smoothed landmarks to the active phase handler.
5. Update the display layer.

The loop runs continuously at the browser's native frame rate (target ≥ 30 fps on a mid-range phone). The Debug panel shows the live FPS counter.

---

## Components and Interfaces

### 1. CameraManager

Responsibilities:
- Request `{ facingMode: "user" }` media stream.
- Attach the stream to the `<video>` element and call `play()`.
- Release the stream when the page is hidden or unloaded (`visibilitychange`, `beforeunload`, `pagehide`).

```js
// Public interface
CameraManager.start() → Promise<void>   // requests permission, attaches stream
CameraManager.stop()  → void            // stops all tracks, nulls srcObject
```

Error states exposed as `CameraManager.state`:
- `"pending"` — permission not yet asked
- `"granted"` — stream running
- `"denied"` — user blocked access
- `"error"` — other failure

### 2. PoseLandmarkerLoader

Responsibilities:
- Create and configure the `PoseLandmarker` via `FilesetResolver`.
- Track load progress and expose a `Promise` that resolves to the ready instance.

```js
// Public interface
PoseLandmarkerLoader.load() → Promise<PoseLandmarker>
PoseLandmarkerLoader.onProgress(callback: (fraction: number) => void) → void
```

Configuration used (matches verified working combination):

```js
{
  baseOptions: {
    modelAssetPath: "pose_landmarker_lite.task",  // float16
    delegate: "GPU"
  },
  runningMode: "VIDEO",
  numPoses: 1
}
```

### 3. EMASmoother

Responsibilities:
- Maintain per-landmark running EMA state.
- Expose a `smooth(landmarks)` method that returns a new landmarks array with `x`, `y`, `visibility` updated.

```js
// Public interface
EMASmoother.smooth(rawLandmarks: NormalizedLandmark[]) → NormalizedLandmark[]
```

Configuration: `alpha = 0.35` (configurable via Debug panel at runtime).

### 4. PhaseController

Responsibilities:
- Maintain the current phase (`loading | precheck | calibration | counting`).
- Route each smoothed-landmark frame to the correct handler.
- Drive automatic phase transitions.

```js
// Public interface
PhaseController.currentPhase → string
PhaseController.onFrame(smoothedLandmarks: NormalizedLandmark[]) → void
PhaseController.advance(nextPhase: string) → void  // called internally
```

### 5. VisibilityGuard

A pure utility used by both PreCheck and Rep-Counting phases.

```js
// Public interface
VisibilityGuard.allVisible(landmarks: NormalizedLandmark[], threshold: number) → boolean
// Checks landmarks at indices 23, 24, 25, 26 against threshold (default 0.5)
```

### 6. PreCheckHandler

Responsibilities:
- Confirm all four key landmarks are high-visibility for 1 continuous second.
- Display the appropriate coach message on each frame.
- Signal `PhaseController` to advance to `calibration` when condition is met.

State:
- `visibleSince: number | null` — timestamp when all four first became visible

### 7. CalibrationEngine

Responsibilities:
- Run the 5-second countdown, then sample for 2 seconds.
- Apply EMA to landmarks during the sample window (already smoothed by EMASmoother; this uses the same stream).
- Compute and store the **Calibration baseline**:
  - `standingHipKneeDistance` — mean vertical distance between hip midpoint and knee midpoint
  - `standingKneeWidthRatio` — mean (knee width ÷ hip width)
  - `standingHipY` — mean y-coordinate of the hip midpoint
- Validate that all four landmarks remain high-visibility for > 50 % of the sample window.
- Signal `PhaseController` to advance to `counting` on success, or restart `precheck` on failure.

```js
// Public interface (returned object stored in PhaseController)
CalibrationBaseline {
  standingHipKneeDistance: number  // in normalised coords
  standingKneeWidthRatio: number
  standingHipY: number
  hipToKneeLengthPx: number        // used for hip-descent threshold
}
```

### 8. RepCounter

Responsibilities:
- Compute depth ratio and knee-width ratio on every frame.
- Track candidate-rep state machine (see Data Models → State Machine).
- Validate completed candidate reps against all four validity criteria.
- Append `RepResult` entries and increment the visible count.

```js
// Public interface
RepCounter.onFrame(smoothedLandmarks, baseline, timestamp) → void
RepCounter.repCount → number
RepCounter.repList  → RepResult[]
```

Thresholds (all runtime-configurable via Debug panel):

| Name | Default |
|------|---------|
| `DOWN_THRESHOLD` | 0.60 |
| `UP_THRESHOLD` | 0.88 |
| `MIN_REP_DURATION_MS` | 600 |
| `LEG_LIFT_DIVERGENCE` | 0.15 |
| `HIP_DESCENT_THRESHOLD` | 0.25 |

### 9. FormChecker

Responsibilities:
- Track whether a knees-caving-in event occurred during the current rep's lowering phase.
- Emit coach messages as needed.
- Provide a per-rep form tag (`"Good"` or `"Knees caved in"`) when queried at rep completion.

```js
// Public interface
FormChecker.onFrame(smoothedLandmarks, baseline, repState) → void
FormChecker.getRepTag() → "Good" | "Knees caved in"
FormChecker.reset()    → void   // called at start of each new candidate rep
```

Threshold (runtime-configurable):

| Name | Default |
|------|---------|
| `KNEE_WIDTH_THRESHOLD` | 0.95 |

### 10. DisplayLayer

Responsibilities:
- Render the current phase, rep count, coach message, and rep list to the DOM.
- Keep the `<video>` element and landmark overlay `<canvas>` synchronised.
- Enforce minimum text sizes (rep count ≥ 15 vhp, coach message ≥ 8 vhp).

All DOM writes are batched through a single `render(state)` call per frame to avoid layout thrashing.

### 11. DebugPanel

Responsibilities:
- Display live: depth ratio, knee-width ratio, EMA-smoothed coordinates for landmarks 23–26, FPS, and all configurable threshold values.
- Render `<input type="range">` or `<input type="number">` controls that update each threshold in the shared `Config` object immediately (no page reload required).
- Always visible during Rep-Counting phase without covering the rep count or coach message.

---

## Data Models

### Config (singleton, mutable at runtime)

```js
const Config = {
  // EMA
  emaAlpha: 0.35,

  // Depth thresholds
  downThreshold: 0.60,
  upThreshold:   0.88,

  // Rep validity
  minRepDurationMs:   600,
  legLiftDivergence:  0.15,
  hipDescentThreshold: 0.25,

  // Form
  kneeWidthThreshold: 0.95,

  // Visibility
  visibilityMin: 0.5,

  // Pause: a candidate rep is discarded after this long without visible landmarks
  maxPauseMs: 1000,
};
```

### CalibrationBaseline

```js
{
  standingHipKneeDistance: number,  // normalised coords
  standingKneeWidthRatio:  number,
  standingHipY:            number,
  hipToKneeLength:         number,  // same as standingHipKneeDistance; alias for clarity
}
```

### RepState (internal to RepCounter)

```js
{
  phase: "idle" | "descending" | "atBottom" | "ascending",
  startTimestampMs:  number | null,
  minDepthRatio:     number,
  maxLegDivergence:  number,
  minHipY:           number,          // most downward y seen (largest value = lowest)
  kneesCavedIn:      boolean,
}
```

### RepResult

```js
{
  repNumber:   number,
  timestampMs: number,
  formTag:     "Good" | "Knees caved in",
}
```

### Rep-Counting State Machine

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Descending : depthRatio drops below upThreshold
    Descending --> AtBottom : depthRatio drops below downThreshold
    Descending --> Idle : depthRatio rises above upThreshold\n(shallow rep: show "Go a little lower")
    AtBottom --> Ascending : depthRatio rises above downThreshold
    Ascending --> Idle : depthRatio rises above upThreshold\n→ validate & record rep
```

Validation on the `Ascending → Idle` transition:

| Criterion | Check |
|-----------|-------|
| (a) Depth reached | `minDepthRatio < downThreshold` |
| (b) Minimum duration | `(endTs − startTs) ≥ minRepDurationMs` |
| (c) Leg-lift guard | `maxLegDivergence ≤ legLiftDivergence` |
| (d) Hip descent | `(standingHipY − minHipY) ≥ hipDescentThreshold × hipToKneeLength` |

If only criterion (d) fails, also emit "Go a little lower" coach message.

**`Descending → Idle` transition** (candidate rep that never reached the Down threshold): the rep is discarded silently and "Go a little lower" is also displayed. This covers the case where the user returns to standing before depth ratio ever drops below `downThreshold` (0.60) — distinct from the hip-descent-only failure above, but producing the same coach message per Requirement 5 AC 2.

---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: EMA convergence

*For any* sequence of raw landmark coordinates fed to `EMASmoother`, the smoothed output on each frame must lie strictly between the previous smoothed value and the new raw value (the smoother never overshoots). The smoothed value must converge toward a constant input within a bounded number of frames, and the convergence rate must match the formula `smoothed = alpha × raw + (1 − alpha) × prevSmoothed`.

**Validates: Requirements 3.3, 4.1**

### Property 2: Calibration baseline arithmetic

*For any* set of valid landmark frames collected during the 2-second sampling window, the recorded `standingHipKneeDistance` must equal the arithmetic mean of the per-frame vertical hip-to-knee distances computed from EMA-smoothed coordinates, and `standingKneeWidthRatio` must equal the arithmetic mean of the per-frame knee-width ratios. The depth ratio for a posture identical to calibration must be exactly 1.0.

**Validates: Requirements 3.3, 3.4**

### Property 3: Calibration restart on sustained low visibility

*For any* 2-second calibration sample window where the fraction of frames in which any required landmark has visibility below 0.5 exceeds 0.5, the system must restart Pre-Check rather than completing calibration.

**Validates: Requirements 3.5**

### Property 4: Rep count monotonicity

*For any* stream of depth-ratio readings fed to `RepCounter`, the rep count must be non-decreasing. It must increment by exactly 1 for each sequence that satisfies all four validity criteria simultaneously, and must not change for any sequence that fails any criterion.

**Validates: Requirements 4.3, 4.4, 4.5, 4.6**

### Property 5: Leg-lift guard exclusion

*For any* candidate rep where the left and right depth ratios diverge by more than the configured `legLiftDivergence` threshold at any point during the rep, the rep must not be counted regardless of whether depth and duration criteria are met.

**Validates: Requirements 4.4**

### Property 6: Hip-descent exclusion with message

*For any* candidate rep where the hip midpoint's downward travel is less than `hipDescentThreshold × hipToKneeLength`, the rep must not be counted, and exactly one "Go a little lower" coach message must be queued — but only after the user returns to standing (depth ratio back above `upThreshold`), never during the descent itself.

**Validates: Requirements 4.4, 5.2**

### Property 7: Knees-caving-in detection consistency

*For any* completed valid rep, if the knee-width ratio dropped below `kneeWidthThreshold × standingKneeWidthRatio` at least once during the lowering phase, the rep's form tag must be "Knees caved in" and the "Knees out!" message must have been displayed during that rep. *For any* completed valid rep where the knee-width ratio never fell below that threshold during the lowering phase, the form tag must be "Good".

**Validates: Requirements 5.1, 5.3, 5.4**

### Property 8: Counting pauses and resumes with visibility

*For any* sequence of frames during the Rep-Counting phase, if any required landmark (hips 23/24, knees 25/26) has a visibility score below 0.5, the rep count must not increment during those frames. When all four landmarks return to high-visibility within `maxPauseMs`, counting must resume from the state it was in when visibility was lost. If the gap exceeds `maxPauseMs` while a candidate rep is in progress, that candidate is discarded, and no new candidate starts until the depth ratio is back above `upThreshold`.

**Validates: Requirements 5.5, 5.6, 5.7, 5.8**

### Property 9: Privacy invariant

*For any* execution of the application, no network request must carry video frame data, MediaPipe landmark coordinates, or any user-identifiable information derived from the camera feed. The only permitted outbound request is loading the static model asset (`pose_landmarker_lite.task`) from a CDN at startup, which carries no user data.

**Validates: Requirements 1.7, 7.1**

---

## Error Handling

| Failure condition | Handling |
|-------------------|----------|
| Camera permission denied | Show coach message: "Camera access was blocked. Open your browser settings and allow the camera, then reload the page." Phase stays at `loading`. |
| Camera permission pending | Show coach message: "Tap Allow so the camera can see you." |
| PoseLandmarker model load failure | Show coach message: "Couldn't load the pose model. Check your connection and reload." |
| Landmarks lost during Rep-Counting | Pause counting; show "I can't see your knees — step back a little." Resume automatically when landmarks return. |
| Landmarks lost during Calibration sample | Restart Pre-Check; show "Step back a little — let's try again." |
| Page hidden / unloaded | `CameraManager.stop()` called in `visibilitychange` and `beforeunload` / `pagehide` handlers to release the media stream immediately. |
| PoseLandmarker returns zero poses | Treat as landmark loss — same path as above. |

All coach messages live in one catalogue, `messages.js`. Each entry is `{ text, distance }`: `far` messages are read from about 2 m and render at 8vh; `near` messages are error messages read while holding the phone and render at 4vh (class `coach-near`). `messages.test.js` estimates the wrapped height of every message on a 390×844 viewport and fails if a far message does not fit at 8vh, or a near message does not fit at 4vh. It also fails if any `setCoach()` call uses a string literal instead of a catalogue entry.

All errors are surfaced to the user as plain-language coach messages. Raw error objects are logged to `console.error` for developer debugging only and never shown in the UI.

---

## Testing Strategy

### Unit Tests

Focus on pure functions and state machines that have no DOM or camera dependencies.

Targets:
- `EMASmoother.smooth()` — convergence, no overshoot, correct alpha application.
- `RepCounter` state machine — transition logic driven by synthetic depth-ratio sequences.
- `FormChecker` — knees-caving-in tagging logic driven by synthetic knee-width sequences.
- `VisibilityGuard.allVisible()` — edge cases at exactly the threshold value.
- Calibration baseline computation — arithmetic correctness given known landmark coordinates.

Test framework: **Vitest** (zero-config with native ESM, runs with `vitest --run` for single execution).

### Property-Based Tests

Framework: **fast-check** (TypeScript-compatible, runs in Node/Vitest).

Each property test runs a minimum of 100 iterations. Each test is tagged with a comment:

```
// Feature: squat-counter, Property N: <property text>
```

| Property | Generator strategy |
|----------|--------------------|
| P1 — EMA convergence | Arbitrary float sequences for x/y; check `smoothed = alpha*raw + (1−alpha)*prev`, no overshoot |
| P2 — Calibration baseline arithmetic | Arbitrary sets of valid landmark frames; check computed means match expected arithmetic |
| P3 — Calibration restart on low visibility | Arbitrary visibility sequences; check restart triggered iff low-visibility fraction > 0.5 |
| P4 — Rep count monotonicity | Arbitrary depth-ratio time series; check count never decreases, increments only on fully valid sequences |
| P5 — Leg-lift guard | Arbitrary rep sequences with generated left/right divergence; check excluded when over threshold |
| P6 — Hip-descent exclusion | Arbitrary rep sequences with generated hip travel below threshold; check excluded + message |
| P7 — Knees-caving-in consistency | Arbitrary rep sequences with generated knee-width ratios; check form tag matches knee-width events |
| P8 — Counting pauses with visibility | Arbitrary frame sequences with visibility gaps; check count unchanged during gap, resumes after |
| P9 — Privacy invariant | Static analysis / structural check: scan bundled output for network call patterns |

### Integration / Hand Tests

After each change, the developer performs a live phone test:

1. Open the page over HTTPS (Vercel preview URL or `localhost` with a tunnel).
2. Grant camera access — confirm loading progress bar appears, then disappears.
3. Stand back ~2 m — confirm "Step back until your whole body is in the frame" appears, then transitions automatically.
4. Stand still for calibration countdown — confirm count displays, transitions to rep-counting.
5. Perform 3 squats with good form — confirm count reaches 3, all tagged "Good".
6. Perform 1 squat with deliberate knees-in — confirm "Knees out!" appears, rep tagged "Knees caved in".
7. Perform a half-squat (not deep enough) — confirm "Go a little lower" appears, rep not counted.
8. Cover the camera with your hand mid-set — confirm counting pauses with "I can't see your knees" message.
9. Uncover camera — confirm counting resumes.
10. Check Debug panel: depth ratio, knee-width ratio, FPS all updating; threshold inputs change behaviour immediately.
11. Lift one foot off the ground and hold it up for 2 seconds — confirm the rep count does not increase.
12. Raise both arms above your head and hold for 2 seconds — confirm the rep count does not increase.
13. Kneel down slowly until both knees touch the floor, then stand back up — confirm the rep count does not increase.
14. Walk slowly back and forth in front of the camera for 5 seconds — confirm the rep count does not increase.
