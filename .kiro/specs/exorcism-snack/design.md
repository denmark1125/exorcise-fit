# Design Document: Exorcism Snack

## Overview

The exorcism snack is build-order step 2: a three-Stop exorcism route the user can play by listening only, plus a boss (the Sitting Demon) that grows with the time since the user last moved with us, counted only inside the user's own work hours. Stop 1 (about 1 minute) is also the tutorial, Stop 2 (about 1.5 minutes) adds the Second move, and Stop 3 (about 2 minutes) is the original three-move snack. Clearing a Stop unlocks the next one at once, so a judge can clear the whole route in one sitting.

The design adds a layer on top of the verified squat counter. It does **not** rewrite it. These existing modules are reused and keep their behaviour: `CameraManager` (one additive getter), `PoseLandmarkerLoader`, `EMASmoother`, `PreCheckHandler`, `CalibrationEngine` (extended, plus the Requirement 2 fix), `RepCounter`, `FormChecker`, `VisibilityGuard`, `status-bus.js`, `messages.js` (extended), `DisplayLayer` (extended), `DebugPanel` (extended) and `Config` (extended). The squat counting rules are not restated here; they are referenced by Squat_Counter_Spec requirement number.

The page is still one vanilla-JavaScript module graph served by Vite, with every `.js` source file flat in `app/` (the privacy scan and the wiring tests read that one directory, so a sub-folder would escape them).

Nothing of this spec exists in code yet. Every module named below except the ones listed as existing in the table of changes is **new and not yet written**.

Key design choices, each explained in its own subsection:

| Question | Decision |
|---|---|
| Route and Stops | `stops.js` holds the Route config as **data only**. One shared `SessionRunner` runs any Stop from its config. `stop-plan.js` (pure) resolves the move ids and computes planned totals. No code path names a Stop. |
| Progress | `route-progress.js` is a pure reducer `(state, event, route) → { state, effects }`. Only a map `{ stopId: firstClearDate }` is persisted; unlocked Stops and the route-cleared flag are derived. |
| Top-level flow | New `SnackApp` screen machine (RouteMap → Starting → PreCheck → Calibration → Session → StopResult → next Stop or RouteMap, plus RouteCleared). `PhaseController` keeps its three pipeline phases; the existing `counting` slot is left to `SessionRunner` instead of `CountingHandler`. |
| Step-1 squat page | Still works, unchanged, at `?mode=squat`. |
| Moves | One `MoveDetector` interface, four implementations. Detectors are pure: no DOM, no audio, no clock reads. |
| Event flow | `SessionRunner.step()` **returns an array of events**. `SnackApp.dispatch()` hands the array to four consumers in a fixed order. No pub/sub bus. |
| Time and demon | Pure functions in `demon-time.js`; every time is a parameter. |
| Storage | `storage.js` is the only file that mentions `localStorage`. Schema version 2. |
| Audio | `voice-policy.js` (pure rules) + `voice.js` (speechSynthesis adapter) + `tone.js` (Web Audio). One pure `audio-director.js` table maps every event to sound. |
| Art | ONE shared placeholder demon drawn in code by `snack-art.js`, parameterised by colour and name; one placeholder stamp. No image files, no per-frame drawing. |

### What this design does not cover

Out of scope as in the requirements: two-device sync, the 15-minute Station sessions, final demon art, web push, other languages, streaks and day counts, Apple Health. The Punch gate is a hands-on test; this design provides the Punch test mode that the test needs, and the numbers it records.

---

## Architecture

### Top-level state machine and app structure

Today `main.js` starts everything on `DOMContentLoaded`: load model, ask for camera, start the loop, advance to `precheck`, and the flow never ends. The snack needs a Route map first, a Stop result screen last, a way to chain Stops without asking for the camera again, and a way back.

```mermaid
stateDiagram-v2
    [*] --> RouteMap : page load, no camera, model preloads
    RouteMap --> RouteMap : I just moved tap, settings, replay picker
    RouteMap --> Starting : primary button or unlocked Stop tap
    RouteMap --> Starting : Punch test tap, debug only
    Starting --> RouteMap : camera denied or model failed
    Starting --> PreCheck : model ready and camera playing
    PreCheck --> Calibration : PreCheckHandler advances
    Calibration --> PreCheck : restart, low visibility or pose lost, Req 2
    Calibration --> Session : phase becomes counting
    Calibration --> PunchTest : phase becomes counting, test mode
    state Session {
        [*] --> Intro
        Intro --> Tutorial : Stop config tutorial flag yes
        Intro --> Segments : tutorial flag no
        Tutorial --> Segments
        Segments --> [*]
    }
    Session --> StopResult : cleared, stopped, auto-ended, error
    Starting --> StopResult : page hidden, stopped with 0 Units
    PreCheck --> StopResult : page hidden, stopped with 0 Units
    Calibration --> StopResult : page hidden, stopped with 0 Units
    Session --> StopResult : page hidden, stopped Session
    PunchTest --> RouteMap : test ended, camera released
    StopResult --> StopResult : 60 s idle, camera released, buttons stay
    StopResult --> PreCheck : Next stop tap or gesture, camera stays on, no new camera request
    StopResult --> Starting : Next stop after idle release or page hide, camera requested again
    StopResult --> RouteMap : Back to the map, camera released
    StopResult --> RouteCleared : first Route clear, after Next stop or Back to the map action
    RouteCleared --> RouteMap : Back to the map, camera released
```

Reading the diagram:

- **Start tap** on the Route map (primary button or an unlocked Stop) goes to `Starting`. The audio unlock runs inside that tap.
- **Next stop** from `StopResult` goes straight to `PreCheck` with the camera stream kept. It skips `Starting` only while `CameraManager.isStreaming` is true. If the camera was released (60 s idle, or the page was hidden), the same tap goes through `Starting` and asks again; the tap handler makes this allowed.
- **Pre-Check and Calibration run again** for every Stop (Requirement 9 criterion 1). With the user already in frame they pass quickly.
- **RouteCleared** is shown after the user takes the action of the primary button on the `StopResult` of the Stop clear that completes the Route clear (Requirement 21 criterion 9). That Stop is the last unlocked one, so no next Stop exists and the primary button is "Back to the map". The unlock order means the last first-clear is always Stop 3, so the path is `StopResult → RouteCleared → RouteMap`.
- **Page hidden** during a Session (any state from `Starting` to the last Segment) ends it as a stopped Session. `CameraManager` has already released the camera on `visibilitychange`. Before the first Unit the Session has 0 Units, so it changes nothing and shows "That's okay. Come back whenever you like." The `StopResult` is shown when the user returns.
- **Calibration → PreCheck** is the restart of Squat_Counter_Spec Req 3.5. Requirement 2 extends it to the case where no pose is detected at all (see "Calibration pose-lost fix").

**Screens and owners.** `SnackApp.screen` is the new top-level value. It is separate from `PhaseController.currentPhase`, which keeps describing only the camera pipeline.

| `SnackApp.screen` | `PhaseController.currentPhase` | Driven by |
|---|---|---|
| `route-map` | `loading` (reset) | `SnackApp` intents (start, I just moved, settings, replay picker) |
| `starting` | `loading` | `SnackApp.startAsync()` waits for model and, when not streaming, camera |
| `precheck` | `precheck` | existing `PreCheckHandler` (unchanged) |
| `calibration` | `calibration` | existing `CalibrationEngine` (extended and fixed) |
| `session` | `counting` | `SessionRunner` (new) in the `counting` slot's place; its own sub-phases are `intro`, `tutorial` and the Segment phases |
| `punch-test` | `counting` | `PunchTestRunner` (new, debug only) |
| `results` | `counting` (frozen) | `SnackApp`; the camera stays on for the Raise-hands gesture until a release rule fires |
| `route-cleared` | `counting` (frozen) | `SnackApp`; no camera use, the camera is already released or is released on leaving |

**How `PhaseController` and `main.js` change.**

`PhaseController` gets two additive members and no behavioural change:

```js
aspect: 1,                    // video width / height, set by main.js each frame; read by CalibrationEngine
reset() { this.currentPhase = 'loading'; this.baseline = null; setCoach(''); }
```

In snack mode `main.js` registers only `precheck` and `calibration` handlers. The `counting` slot stays `null`, so `PhaseController.onFrame()` does nothing in that phase and `SnackApp` routes the frame to `SessionRunner` itself. When `CalibrationEngine._finalize()` calls `PhaseController.advance('counting')`, `SnackApp.tick()` notices the phase change, resolves the Stop's Segments (see "Route, Stop configuration and the shared SessionRunner") and starts the Session. That keeps `CalibrationEngine`'s flow, `CountingHandler` and `PhaseController.advance()` untouched.

`main.js` becomes a thin mode switch plus the shared loop:

```js
const mode = new URLSearchParams(location.search).get('mode') === 'squat' ? 'squat' : 'snack';
document.addEventListener('DOMContentLoaded', () => {
  if (mode === 'squat') initSquatMode();   // the current init(), moved into a function, otherwise identical
  else SnackApp.mount({ debug: params.get('debug') === '1' });
});
```

The shared `loop()` gains two calls, both guarded by `mode === 'snack'`:

```js
function loop() {
  requestAnimationFrame(loop);
  const now = performance.now();
  if (mode === 'snack') SnackApp.tick(now);          // timers run on EVERY rAF, even with no new video frame
  DisplayLayer.render(buildState());                 // buildState() adds `snack: SnackApp.viewModel()` in snack mode
  /* ... unchanged: model/camera ready check, same-video-time skip, detectForVideo, EMA ... */
  PhaseController.aspect = video.videoWidth / video.videoHeight || 1;
  if (mode === 'snack') SnackApp.onPoseFrame(smoothedLandmarks, now);   // routes to PhaseController.onFrame or SessionRunner
  else PhaseController.onFrame(smoothedLandmarks);
}
```

The tick runs before the inference gate because the segment clock, countdown, tutorial steps, stop-request window, the 60-second pause limit and the 60-second result idle timer must advance on frames where the camera delivered nothing new. When the camera is released the `video.readyState` gate stops inference, and `tick` keeps running for the idle timer and the screens.

**Does the step-1 page keep working? Yes.** `index.html?mode=squat` runs the exact current flow: auto-start on load, camera requested on load, `CountingHandler`, `#rep-count`, `#rep-list`, the debug panel. It is the regression page for Step 1 and the place to tune squat thresholds. Default URL is the snack. `?debug=1` additionally shows the Debug panel in snack mode and the Punch test button.

**How the existing tests keep passing.** No existing module changes an exported name or an existing behaviour:

| Existing test file | Why it still passes | Edit needed |
|---|---|---|
| `rep-counter.test.js`, `counting-handler.test.js` | `RepCounter`, `FormChecker`, `CountingHandler`, `status-bus.js` are not modified. `PhaseController` only gains members. | none |
| `display-layer.test.js` | `visibilityForPhase()`, `composeStatusText()`, `mapLandmarkToCanvas()` are not modified. Snack screens use a new pure `visibilityForScreen()`. | none |
| `debug-panel.test.js` | `composeLiveLines()` keeps its 4-argument form. New `Config` keys each get a `THRESHOLD_SPECS` entry, so "covers every Config key" still holds. | none |
| `privacy.test.js` | The same tests run. One rule inside `findViolations()` changes (`localStorage` allowed in `storage.js` only). | see Storage |
| `wiring.test.js` | `main.js` still contains `display-layer.js` import, `DisplayLayer.render(`, `loadProgress`, `lastLandmarks`, `lastMetrics`. | additions only, see Storage |
| `messages.test.js` | Existing entries and their `.text`/`.distance` are unchanged. | two edits, see Fit estimator |

New tests are added next to the new modules; nothing is deleted. There is no `calibration-engine.test.js` yet; the new one covers the additive fields and the Requirement 2 fix.

**Changes to existing files (complete list).**

| File | Change | Behaviour of existing code |
|---|---|---|
| `phase-controller.js` | add `aspect`, `reset()` | unchanged |
| `camera-manager.js` | add a read-only getter `isStreaming` (`_stream !== null`). `state` stays `'granted'` after `stop()`, so it cannot tell whether the stream is alive. | unchanged |
| `calibration-engine.js` | (1) in the same 2-second sample also record `standingTorsoLength` (or `null`) and `standingHipWidth`; (2) the Requirement 2 fix: a frame with no pose counts as "not high-visibility" and `_measureFrame` no longer throws | existing baseline fields and the restart rule unchanged for frames that have a pose |
| `config.js` | add keys `lowStanceThreshold`, `punchExtendThreshold`, `punchRetractThreshold`, `punchRepeatMs`, `stepWidthFactor`, `stepTurnFactor` | existing keys unchanged |
| `debug-panel.js` | add `THRESHOLD_SPECS` rows, optional extra live lines, Punch gate buttons | existing lines/specs unchanged |
| `display-layer.js` | new `render()` branch when `state.snack` is present, new `visibilityForScreen()`, `bindControls()` | legacy branch unchanged |
| `messages.js` | new entries, optional `spoken` and `screen` fields, builders | existing entries keep `text` and `distance` |
| `main.js` | mode switch, `SnackApp` calls | legacy `init()` body moved into `initSquatMode()` |
| `index.html` | new hidden containers, CSS for snack screens | legacy elements and CSS unchanged |
| `privacy.test.js`, `wiring.test.js`, `messages.test.js` | see Storage and Fit estimator | |

### Route, Stop configuration and the shared SessionRunner

**`stops.js` holds data only.** No imports, no functions, no branches: a frozen array. A new Stop, a reordered Route or a retimed Segment is an edit to this file and nothing else (Requirement 4 criterion 4).

```js
// stops.js
export const SITTING_DEMON_COLOUR = '#4b2e83';

/** Stop config:
 *  id, name, colour (demon colour, '#rrggbb'), tutorial (boolean), intro (spoken, <= 10 words),
 *  targetSeconds (design addition, read only by the config validation test),
 *  segments: ordered [{ move: 'squat'|'second'|'lion', seconds, lionOffSeconds? }]
 *  lionOffSeconds (optional): the seconds this Segment gets when lion is disabled (see decision 1). */
export const ROUTE = Object.freeze([
  { id: 'stop-1', name: 'Sitting Demon',      colour: SITTING_DEMON_COLOUR, tutorial: true,
    intro: 'Stop one. The Sitting Demon.', targetSeconds: 60,
    segments: [ { move: 'squat', seconds: 30 }, { move: 'squat', seconds: 30 } ] },
  { id: 'stop-2', name: 'Phone-Scroll Demon', colour: '#2f8f9d', tutorial: false,
    intro: 'Stop two. The Phone-Scroll Demon.', targetSeconds: 90,
    segments: [ { move: 'squat', seconds: 45 }, { move: 'second', seconds: 45 } ] },
  { id: 'stop-3', name: 'Late-Night Boss',    colour: '#b3261e', tutorial: false,
    intro: 'Last stop. The Late-Night Boss.', targetSeconds: 120,
    segments: [ { move: 'squat', seconds: 30, lionOffSeconds: 45 },
                { move: 'second', seconds: 30, lionOffSeconds: 45 },
                { move: 'lion', seconds: 30 } ] },
]);   // each object and each segments array is frozen too
```

`stops.js` also exports `FALLBACK_ROUTE`, a frozen copy of the Stop 1 entry alone, used only when `validateRoute(ROUTE)` fails at load (Requirement 26 criterion 7). Every intro line has 5 words (limit 10, Requirement 4 criterion 8). The Sitting Demon uses a fixed colour and name (Requirement 24 criterion 2); Stop 1 reuses `SITTING_DEMON_COLOUR` and a test asserts the two are equal, because the Sitting Demon is the demon of Stop 1 (Requirement 3 criterion 9).

**`stop-plan.js` (pure)** turns a Stop config into what runs:

```js
resolveSegments(stop, { secondMove, lionEnabled }) -> ResolvedSegment[]
// ResolvedSegment = { moveId: 'squat'|'second'|'lion', detectorId: 'squats'|'punch'|'sumo-hold'|'lion', seconds }
validateRoute(route) -> { ok: boolean, problems: string[] }              // Requirement 4 criterion 8
plannedTotalMs(stop, { lionEnabled }) -> number                           // Requirement 4 criterion 9
STOP_TOLERANCE_MS = 30000; GAP_PLANNED_MS = 8000; TUTORIAL_PLANNED_MS     // from snack-constants.js
```

`resolveSegments` rules, in order: (1) when `lionEnabled` is false, drop every Segment whose move is `'lion'` and replace `seconds` by `lionOffSeconds` where that field exists; (2) map `'squat'` to `'squats'`; (3) map `'second'` to `secondMove`, which is `chooseSecondMove(SECOND_MOVE, baseline)` computed once when Calibration ends (Requirement 4 criterion 6); (4) map `'lion'` to `'lion'`. The result is fixed for the whole Session. With lion disabled Stop 3 has two Segments and the coach lines name no third move (Requirement 4 criterion 5), because every spoken and shown line is built from the resolved list, never from the config.

`validateRoute` fails when: a move id is not one of the three; `seconds` (or `lionOffSeconds`) is not a positive finite number; a Stop has no Segment; a Stop id or demon name is missing or duplicated; a colour is missing or not `#rrggbb`; an intro is missing or has more than 10 words; the planned total, computed for **both** `lionEnabled` values, is outside `targetSeconds ± 30 s`.

`plannedTotalMs(stop, { lionEnabled }) = (stop.tutorial ? TUTORIAL_PLANNED_MS : 0) + Σ resolved seconds × 1000 + GAP_PLANNED_MS × (resolved count − 1)`. The Second move (punches or Sumo hold) has the same seconds either way, so the total does not depend on `secondMove`.

**One shared flow, no per-Stop code.** `SessionRunner` takes `{ stopId, intro, tutorial, plan, baseline }`. `stopId` is only copied into the Session summary; no branch reads it. The only things that differ between Stops are the data fields above. Two guards keep this true: a static scan fails when any source file other than `stops.js` contains a Stop id or demon name literal (tests may), and a test runs all three shipped Stop configs through the same `SessionRunner` with synthetic detectors (Property 18).

**Duration budget per Stop.** Planned totals use the Requirement 4 criterion 9 formula (the tutorial planned length, the sum of Segment seconds, 8 s per gap between two consecutive Segments). The real run adds what the shared flow actually spends: `INTRO_SLOT_MS = 3000` for the spoken intro line, the 6 s lead-in of every Segment (2.5 s announce, 3 × 1 s countdown, 0.5 s go) including the first, and no pause. Requirement 9 criterion 7 limits the real run to the planned total plus 30 s.

| Stop | Tutorial | Segment seconds | Gaps (8 s each) | Planned total | Target ± 30 s | Window | Real run, no pause | Limit (planned + 30 s) |
|---|---|---|---|---|---|---|---|---|
| Stop 1 | 14 s | 30 + 30 = 60 s | 1 × 8 = 8 s | **82 s** | 60 s | 30–90 s | 3 + 14 + 2 × (6 + 30) = 89 s | 112 s |
| Stop 2 | none | 45 + 45 = 90 s | 1 × 8 = 8 s | **98 s** | 90 s | 60–120 s | 3 + 2 × (6 + 45) = 105 s | 128 s |
| Stop 3, lion enabled | none | 30 + 30 + 30 = 90 s | 2 × 8 = 16 s | **106 s** | 120 s | 90–150 s | 3 + 3 × (6 + 30) = 111 s | 136 s |
| Stop 3, lion disabled | none | 45 + 45 = 90 s (via `lionOffSeconds`) | 1 × 8 = 8 s | **98 s** | 120 s | 90–150 s | 3 + 2 × (6 + 45) = 105 s | 128 s |

Margins: Stop 1 planned total is 8 s under its upper bound (90 s); lengthening the tutorial to its 20 s maximum gives 88 s, still inside. **Stop 3 without lion would fail the window as the Requirements literally describe it:** two 30-second Segments plus one gap are 68 s, 22 s below the 90 s lower bound. The design closes this with `lionOffSeconds` (decision 1 in "Design decisions to confirm") so that the shipped data passes the test the requirements demand. A mutation check ignores `lionOffSeconds` and confirms the validation test turns red.

### Progress model (`route-progress.js`)

Pure. No clock, no storage, no DOM.

```js
// Persisted state: the one source of truth. A Stop is cleared iff it has an entry; the entry IS its Stamp.
ProgressState = { cleared: { [stopId: string]: 'YYYY-MM-DD' } }          // local date of the Session start of the FIRST clear

// Derived, never stored:
derive(state, route) -> {
  clearedIds: string[],          // route order
  unlockedIds: string[],         // Stop 1, every Stop whose predecessor is cleared, and every cleared Stop
  stamps: { [stopId]: 'YYYY-MM-DD' },
  routeCleared: boolean,         // every Stop id of the route is cleared
  nextStopId: string | null,     // lowest-numbered Stop that is unlocked and not cleared
}
canStart(state, route, stopId) -> boolean                                 // stopId is unlocked
primaryAction(state, route) -> { kind: 'start'|'continue'|'replay', stopId: string|null, label: string }

reduceProgress(state, event, route) -> { state, effects }
// event   = { type: 'sessionEnded', stopId, outcome: 'cleared' | 'stopped', dateKey }
// effects = { newStamp: boolean, stampAlreadyEarned: boolean, unlockedStopId: string | null, routeJustCleared: boolean }
```

**Rules of `reduceProgress`** (every row is one test case or part of a property):

| Event | Condition | New state | Effects |
|---|---|---|---|
| `cleared` | Stop unlocked and not yet cleared | add `cleared[stopId] = dateKey` | `newStamp`; `unlockedStopId` = next Stop in the route if it was locked, else `null`; `routeJustCleared` = the add completes the set of route ids |
| `cleared` | Stop already cleared (replay) | unchanged, **the stored date never changes** | `stampAlreadyEarned` |
| `stopped` | any | unchanged | all false |
| any | Stop id unknown or Stop locked | unchanged | all false |

- **Unlock rule.** Clearing Stop N makes Stop N + 1 unlocked in `derive` immediately, in the same reducer call (Requirement 5 criterion 1). Unlocking is a derived property of the cleared set, so a cleared Stop can never be locked again and the order of events cannot matter.
- **Replay.** Any unlocked Stop can be replayed any number of times (Requirement 5 criterion 6). A replay that ends in a Stop clear changes no progress state and shows "Stamp already earned." The Sitting Demon still shrinks per Session as Requirement 21 criterion 4 says, because shrinking is a separate step (see below).
- **Stopped Session** (stopped by gesture, tap, auto-end, page hidden or error): `reduceProgress` is a no-op. The rest of `finishSession` still records the Units, updates the Last-moved time and shrinks the demon, and the Stop result screen acknowledges the Units.
- **Route cleared flag.** `derive(...).routeCleared` is true exactly when every id of the route is a key of `cleared`. `routeJustCleared` is true once, for the event that adds the last missing Stop, so the Route-cleared screen appears only at the first Route clear and never for replays (Requirement 22 criterion 3).
- **Stamp is the clear.** Because one map entry is both the clear and the Stamp, a Stamp cannot exist without a clear and a clear cannot exist without a Stamp.

**`finishSession` (in `snack-data.js`) composes the bookkeeping** for one ended Session:

```js
finishSession(data, summary, route, nowMs, dateKey) -> { data, effects }
// summary = { stopId, outcome, plannedSegments, completedSegments, units: number[], formErrors, converted, ... }
```

Steps: (1) `reduceProgress(data.progress, { type:'sessionEnded', stopId, outcome, dateKey })`; (2) when total Units ≥ 1: `shrink(demon, sessionShrinkSteps(completed, planned))`, where `sessionShrinkSteps` returns `FINISHED_SESSION_SHRINK_TOTAL` (3) when `completed === planned`, otherwise `completed × SEGMENT_SHRINK_STEPS`, and set Last-moved to `nowMs`; (3) when total Units is 0: demon and Last-moved unchanged; (4) always append the summary, capped at 30. `planned` is the resolved Segment count, so Stop 3 with lion disabled shrinks by 3 when both Segments complete (decision 15).

**Storage schema version bump.** This revision sets `CURRENT_VERSION = 2`. The `exfit.progress` key is new. The earlier revision of this design described a version 1 that kept a list of daily stamp dates in `exfit.stamps`. **No code that writes version 1 exists: there is no `storage.js` yet, and nothing has shipped.** So no real user data needs migrating. A defensive `MIGRATIONS[1]` still exists (drop `exfit.stamps`, set `exfit.progress` to `{ cleared: {} }`, keep the other keys) with one test on a fabricated version 1 record, so a stray v1 record from a developer's browser cannot break `load()`. The key `exfit.stamps` is listed in `RETIRED_KEYS`; `Storage.remove` accepts only retired keys.

### Segment engine

A Segment is a timed move of the configured number of seconds. All move logic sits behind one interface, so `SessionRunner` is identical for all four moves and all three Stops.

```js
/** Pure per-move logic. No DOM, no audio, no setCoach(), no clock reads. */
MoveDetector = {
  id: 'squats' | 'punch' | 'sumo-hold' | 'lion',
  unitName: { one: 'squat', many: 'squats' },     // for "{count} {unit name}."
  reset(nowMs, baseline, durationMs),              // start of a Segment; durationMs = the Segment's configured seconds
  onFrame(frame) -> MoveEvent[],                   // frame = { lm, baseline, nowMs, aspect, metrics }
  missing(lm) -> null | 'knees' | 'arms' | 'edge', // what the pause logic must wait for
  abort(),                                         // void an in-progress candidate (pause over 1 s)
  view() -> { count, holdSecondsLeft? },           // read-only, for display
};
// MoveEvent = { type:'unit', move, clean, index, atMs } | { type:'formError', move, kind:'knees'|'shallow', atMs }
```

`clean` is a flag on the `unit` event (there is no separate `clean` event): a unit is clean when no form error belongs to it (definitions per move are in Requirement 15 criterion 5).

| Implementation | File | What it does |
|---|---|---|
| `SquatDetector` | `squat-detector.js` | Calls the **unchanged** `RepCounter.onFrame(lm, baseline, nowMs)`. After the call it compares `RepCounter.repCount` (new rep, `clean = formTag === 'Good'`) and watches `getCoach()` for the edges `MSG.GO_LOWER` (→ `formError shallow`) and `MSG.KNEES_OUT` (→ `formError knees`, once per rep). `abort()` calls `RepCounter.abortCandidate()`. `reset()` calls `RepCounter.reset()`. |
| `PunchDetector` | `punch-detector.js` | See "Punch detection, Punch gate and the torso baseline". |
| `SumoDetector` | `sumo-detector.js` | Same section. |
| `LionDetector` | `lion-detector.js` | See "Lion steps". |

`SquatDetector` reads only `status-bus.js` (`getCoach()`), which already exists. Its text-edge detection is safe because `RepCounter` calls `setCoach('')` at the start of every candidate rep, so each repeated message is a new edge. An integration test drives the real `RepCounter` and `FormChecker` with synthetic frames and asserts the detector's `unit` count equals `RepCounter.repCount`. Two Segments of one Stop that use the same move (Stop 1) each call `reset()`, so their counts are separate and the Stop's squat tally adds them (Requirement 11 criterion 6).

**`moves.js`** holds the move registry and `chooseSecondMove(SECOND_MOVE, baseline)`, which returns `'sumo-hold'` when the constant says so **or** when `baseline.standingTorsoLength` is `null` (Requirement 1 criterion 3). `LION_ENABLED` (renamed from the earlier `SEGMENT_3_ENABLED`, because a Segment's number now depends on the Stop) is read only by `resolveSegments`.

**`frame-metrics.js`** is one pure function, `computeFrameMetrics(lm, baseline, aspect)`, run once per frame and shared by all detectors: `depthRatio`, left/right depth ratios, `legDivergence`, `kneeWidthRatio`, `hipMidX`, and (when shoulders and wrists exist) `extL`, `extR`. The depth formula is the same as in `RepCounter`; a property test asserts equality with `RepCounter.lastMetrics.depthRatio`. Distances that mix x and y multiply the x difference by `aspect`, because MediaPipe's normalized x and y use different pixel scales.

**Segment clock** (`segment-clock.js`), pure, time injected:

```js
createClock(durationMs) -> { startedAt, pausedAt, accruedMs, durationMs }      // durationMs = the Segment's seconds × 1000, from the resolved plan
start(c, nowMs) / pause(c, nowMs) / resume(c, nowMs) / elapsedMs(c, nowMs) / remainingMs(c, nowMs)
```

`elapsedMs` adds `nowMs - lastResumeAt` only while running. The clock is paused by **two** things: the Out-of-frame pause and the Stop request. It is never read from `Date.now()`; `SessionRunner` passes the `performance.now()` value that `main.js` read once per rAF. There is no global `SEGMENT_MS` any more: a 45-second Segment and a 30-second Segment use the same code with different `durationMs`.

**Before the first Segment** the Session runs two steps that need no pose and use no clock of the Segment engine:

| Step | Duration | Content |
|---|---|---|
| Intro | `INTRO_SLOT_MS = 3000` | speak the Stop's intro line once (Requirement 4 criterion 7); show the demon name as a near message |
| Tutorial (Stop config flag yes) | `TUTORIAL_PLANNED_MS = 14000` | see "Stop 1 tutorial" |

**Between segments** (`SEGMENT_SCHEDULE`, all named constants, sum ≤ 8 s per Requirement 9 criterion 3):

| Step | Duration | Content |
|---|---|---|
| Announce | 2500 ms | speak previous result line plus next move name in one utterance ("12 squats. Next: …"); show the move name (far) |
| Countdown 3, 2, 1 | 3 × 1000 ms | spoken and shown |
| Go | 500 ms | "Go!", clock starts |
| Total | **6000 ms** | 2000 ms of slack under the 8 s limit |

Segment 1 uses the same schedule, with the spoken "Go at your own pace. Stop any time." added to its announce (spoken only, every Session, Requirement 16 criterion 10). The 8-second planned gap of Requirement 4 criterion 9 is a planning value; the real gap is 6 s.

**Segment state machine** (inside `SessionRunner`):

```mermaid
stateDiagram-v2
    [*] --> Intro
    Intro --> Tutorial : tutorial flag yes
    Intro --> Announce : tutorial flag no
    Tutorial --> Announce : 14 s, no gesture, no Units
    state Active {
        Announce --> Countdown : 2.5 s elapsed, and arms seen 1 s if punches
        Countdown --> Running : go
        Running --> OutOfFrame : required landmarks missing over 1 s
        OutOfFrame --> Resuming : visible for 1 s
        Resuming --> Running : 3 s welcome-back countdown done
        Resuming --> OutOfFrame : visibility lost again
        Running --> StopRequest : Raise-hands gesture
        StopRequest --> Running : 5 s without second gesture
        Running --> SegmentEnd : configured seconds of unpaused time
    }
    SegmentEnd --> Announce : next planned segment
    SegmentEnd --> Finished : last segment done
    StopRequest --> Stopped : second Raise-hands gesture
    OutOfFrame --> Stopped : paused over 60 s
    Active --> Stopped : Stop tap, runtime error, page hidden
    Intro --> Stopped : Stop tap, page hidden
    Tutorial --> Stopped : Stop tap, page hidden
    Stopped --> [*]
    Finished --> [*]
```

Rules inside the states:

- **Announce** for a Segment whose detector is punches also runs the arm check: shoulders and wrists high-visibility for 1 continuous second (Requirement 12 criteria 10, 11). If the check has not succeeded when the 2.5 s are over, the machine stays in Announce, emits `armCheckWait` (cue "Step back. Show your arms.", repeated at most every 8 s by the voice policy) and does not start the countdown or the clock. The 8-second budget applies when the check passes; waiting for the user is not counted against it.
- **Running** feeds frames to the detector only when `detector.missing(lm) === null`. If `missing` is non-null for more than `Config.maxPauseMs` (1000 ms, the existing value), the machine calls `detector.abort()`, pauses the clock and enters OutOfFrame with the cue for that kind (`knees`: "Step back. Show your knees."; `arms`: "Step back. Show your arms."; `edge`: "Smaller steps, stay in view."). The first second of missing landmarks therefore still counts toward the Segment time (at most 1 s per pause).
- **OutOfFrame** ends after 1 s of continuous visibility → Resuming. The clock stays paused through the 3-second welcome-back countdown and restarts at "go". If the pause (OutOfFrame plus Resuming) lasts more than 60 s the Session ends as a stopped Session with the line "No problem. We saved what you did."
- **StopRequest** pauses the clock and freezes the detector (no frames are fed, so no Unit can be counted). A second Raise-hands gesture within 5 s ends the Session. After 5 s the machine returns to Running and the clock resumes, with no message.
- **Silence timer.** Every emitted event updates `lastEventAtMs`. In Running, when `nowMs - lastEventAtMs >= 5000`, the machine emits `encourage` ("Keep going." / "You've got this.", alternating). This is what keeps every silent gap at or below 5 s (Requirement 17 criterion 2).
- **Seconds-left calls** at 20, 10 and 5 s of Segment time left are emitted once each, only for Sumo hold, and only for a mark that is less than the Segment's configured seconds (`[20, 10, 5].filter(n => n < seconds)`, Requirement 13 criterion 15).
- **Stop clear.** The Session ends with outcome `'cleared'` exactly when the last planned Segment reaches `SegmentEnd`; every other end is `'stopped'`.

### Event flow

**Choice: an explicit per-frame event array, no pub/sub bus.**

`SessionRunner.step({ nowMs, lm, newFrame, intents })` returns an array of session and move events for that rAF tick. `SnackApp.dispatch(events)` then calls four consumers, always in this order:

```js
function dispatch(events) {
  tally.apply(events);                                   // 1. session tally (counts, form errors)
  const derived = smallDemons.apply(events);             // 2. demon spawn / convert (adds demonSpawn, demonConvert events)
  const all = events.concat(derived);
  for (const e of all) playCues(AudioDirector.cuesFor(e, ctx));   // 3. tone first, then voice
  cueLine.apply(all);                                    // 4. on-screen cue via setCoach(cueFor(e))
}
```

Why not a bus:

| Concern | Event array | Pub/sub bus |
|---|---|---|
| Order | Fixed and visible in one function. Tone fires before voice, demons update before the cue. | Depends on subscription order. |
| 100 ms budget (Requirements 11.3, 12.8, 17.3) | Dispatch runs synchronously in the same rAF tick that detected the Unit. | Same, but harder to prove. |
| Testing | `step()` and every consumer are pure functions of `(state, events)`. | Needs a fake bus. |
| Re-entrancy | None. Consumers cannot emit into the batch they are reading (derived events are appended once). | A subscriber can publish during delivery. |
| Size of the problem | Four consumers, one process. | Overkill. |

**Single-writer rules stay as they are.** `DisplayLayer` is the only code that writes DOM. Handlers (detectors, `SessionRunner`, consumers) only set state: counters, `SnackApp.viewModel()` data and `setCoach(...)`. Button taps never act directly; the listeners that `DisplayLayer.bindControls()` attaches push an *intent* (`'stop'`, `'primary'`, `'secondary'`, `'startStop:<id>'`, `'justMoved'`, `'settings'`, `'replayPicker'`) into a queue that `SnackApp.tick()` consumes. The exception is the Start tap (see Audio and voice), where the audio unlock must happen inside the browser's click event; those calls are not DOM writes. The result-screen buttons are the same intents: `'primary'` means "Next stop" or "Back to the map" depending on the view model, and the Raise-hands gesture on the result screen pushes the same `'primary'` intent (Requirement 21 criterion 8).

`setCoach()` still receives only `''` or a catalogue entry. The on-screen cue now flows through a pure `cueFor(event)` that returns only catalogue entries; the existing source scan in `messages.test.js` is extended to accept `cueFor(...)` as an argument.

**Event types** (`SESSION_EVENT_TYPES`, one frozen list; the director table and a static test use it):

| Type | Emitted by | Meaning |
|---|---|---|
| `sessionStart`, `calibrationStart`, `calibrationDone`, `calibrationRetry`, `prompt` | `SnackApp` (observes `PhaseController.currentPhase` changes and the `getCoach()` text for Pre-Check prompts) | pipeline state changes |
| `intro`, `tutorialStep{index}`, `tutorialEnd` | `SessionRunner` | Stop intro line and tutorial |
| `segmentAnnounce`, `armCheckWait`, `countdown{n}`, `segmentStart`, `segmentEnd{move,count}` | `SessionRunner` | segment rhythm |
| `unit{move,clean,index}`, `formError{move,kind}` | detectors | moves |
| `demonSpawn{kind}`, `demonConvert{kind}` | `SmallDemons` | derived |
| `secondsLeft{n}`, `encourage` | `SessionRunner` | timing |
| `pause`, `resumeCountdown`, `resume` | `SessionRunner` | out-of-frame |
| `stopRequest`, `stopRequestExpired` | `SessionRunner` | gesture |
| `sessionEnd{reason}`, `results`, `stamp`, `unlocked`, `routeCleared`, `justMoved`, `runtimeError` | `SnackApp` | end of flow and progress |

The pre-check prompts come from the **unchanged** `PreCheckHandler` and `CalibrationEngine`, which call `setCoach(...)` themselves. `SnackApp` watches the text edge (`getCoach()` changed to an entry that has a `spoken` field) and emits `prompt`. The calibration result and the retry are detected from the phase change (`calibration → counting`, `calibration → precheck`), because `PhaseController.advance()` clears the coach text in the same call that sets "Calibration done".

### Processing loop (snack mode)

```mermaid
flowchart TD
    Camera[CameraManager] --> Video[video element]
    Video --> MPL[PoseLandmarker detectForVideo]
    MPL --> EMA[EMASmoother]
    EMA --> App[SnackApp.onPoseFrame]
    Tick[rAF tick: SnackApp.tick] --> Runner
    App -->|precheck, calibration| PC[PhaseController.onFrame]
    PC --> Pre[PreCheckHandler]
    PC --> Cal[CalibrationEngine + torso, hip width, pose-lost fix]
    App -->|session| Runner[SessionRunner: one flow for every Stop]
    Cfg[stops.js + stop-plan.js resolveSegments] --> Runner
    Runner --> Det[MoveDetector x4]
    Det --> Squat[RepCounter + FormChecker unchanged]
    Runner --> Clock[SegmentClock]
    Runner --> Gest[GestureDetector]
    Runner -->|events array| Disp[SnackApp.dispatch]
    Disp --> Tally[SessionTally]
    Disp --> Demons[SmallDemons]
    Disp --> Dir[AudioDirector]
    Dir --> Tone[Tone: Web Audio]
    Dir --> VP[VoicePolicy] --> Voice[Voice: speechSynthesis]
    Disp --> Cue[setCoach via cueFor]
    Disp -->|session end| Fin[finishSession + route-progress]
    Fin --> Store[storage.js]
    App --> VM[SnackApp.viewModel]
    VM --> DL[DisplayLayer.render: only DOM writer]
    Data[demon-time.js + snack-data.js] --> VM
    Fin --> VM
    Store --- Data
```

---

## Components and Interfaces

New modules (all flat in `app/`, each with a `*.test.js` beside it):

| Module | Kind | Role |
|---|---|---|
| `snack-constants.js` | constants | every growth, shrink, timing and switch constant |
| `stops.js` | data | the Route config (Stop configs); nothing else |
| `stop-plan.js` | pure | `resolveSegments`, `validateRoute`, `plannedTotalMs` |
| `route-progress.js` | pure | the progress reducer, `derive`, `canStart`, `primaryAction` |
| `route-view.js` | pure | the Route map view model: Stop rows, primary button, hints, texts |
| `demon-time.js` | pure | work-hours elapsed time, growth, status, formatting |
| `snack-data.js` | pure | defaults, settings validation, `finishSession`, summary cap, results sentence |
| `storage.js` | I/O | the only `localStorage` user |
| `frame-metrics.js` | pure | per-frame measurements |
| `squat-detector.js`, `punch-detector.js`, `sumo-detector.js`, `lion-detector.js`, `moves.js` | pure | moves |
| `gesture-detector.js` | pure | Raise-hands gesture |
| `segment-clock.js` | pure | pausable clock |
| `session-runner.js` | pure | the one shared session state machine (intro, tutorial, Segments) |
| `small-demons.js`, `session-tally.js` | pure | consumers |
| `audio-director.js`, `voice-policy.js` | pure | event → cues; rate limits |
| `voice.js`, `tone.js` | I/O | `speechSynthesis` and Web Audio adapters |
| `punch-gate.js` | pure + runner | gate evaluation and Punch test runner |
| `snack-art.js` | pure | the shared demon shape, the stamp shape, hint shapes |
| `snack-app.js` | composition root | screens, intents, dispatch, view model, the only `Date.now()` |

Two clocks are used and never mixed: `wallMs = Date.now()` (epoch, read only in `snack-app.js`) for demon, stamps and summaries; `monoMs = performance.now()` for everything inside a Session.

### Calibration pose-lost fix (Requirement 2, the Step 1 defect)

**The defect.** `CalibrationEngine._measureFrame(lm)` reads `lm[23].y` without checking that landmarks exist. When the pose is lost during the 2-second sample, `EMASmoother.smooth([])` returns `[]`, the call throws on every frame, and the user stays on "Hold still…". Squat_Counter_Spec Req 3.5 (restart Pre-Check) never runs in that case. The owner wants the fix scheduled as its own task when tasks are written, with its regression tests written first.

**The fix** (small, in `calibration-engine.js`, shared by every Stop through the one calibration code, Requirement 2 criterion 3):

```js
_measureFrame(lm) {
  if (!lm || lm.length < 27) {                 // no pose: indices up to 26 are needed
    return { valid: false, allVisible: false };
  }
  /* ...existing measurements, unchanged... */
  return { valid: true, hipKneeDist, kneeWidthRatio, hipY, allVisible, hipWidth, torsoLength /* or null */ };
}
_finalize() {
  /* frames.length === 0 -> restart (unchanged) */
  const lowVisFraction = frames.filter(f => !f.allVisible).length / frames.length;   // empty frames count as not visible
  if (lowVisFraction > 0.5) { this._restartPreCheck(); return; }                    // unchanged rule
  const valid = frames.filter(f => f.valid);                                         // means use frames that have a pose
  /* sums and the new torso / hip width means run over `valid`; n = valid.length (> 0 here) */
}
```

- An empty or short landmark array adds one frame with `allVisible: false` and no numbers, and never throws (criterion 1).
- More than half of the window not high-visibility, including a window that is entirely empty, restarts Pre-Check with `MSG.CALIBRATION_RETRY` ("Step back a little — let's try again.") (criterion 2). The existing restart code path is reused.
- When a few frames are empty but the window passes, the means are taken over the frames that have a pose, so an empty frame cannot inject `NaN` or zeros into the baseline.
- Frames with a pose behave exactly as before, so the existing baseline values do not change.
- Tests (criterion 4, written first, they fail before the fix): (a) every frame of the window is `[]`: Pre-Check restarts, nothing throws; (b) a property over windows that mix `[]`, low-visibility and good frames: the restart happens exactly when more than half the frames are not high-visibility, and a non-restart baseline contains no `NaN`. The test drives `CalibrationEngine` with `performance.now` stubbed through `vi.spyOn` and the real `PhaseController` and `PreCheckHandler`.

### Time and the Sitting Demon (`demon-time.js`)

All functions are pure. Time and settings are arguments. There is no `Date.now()` anywhere in the file.

```js
// settings = { workStartMin: 540, workEndMin: 1080, daysOff: [0, 6] }   minutes from local midnight; weekday 0 = Sunday
workElapsedMs(fromMs, toMs, settings) -> number     // ms of [from, to] inside work windows on work days
applyGrowth(demon, nowMs, settings) -> demon        // demon = { size, updatedAtMs }
shrink(demon, steps) -> demon                       // clamp to [0, 5]
workStatus(nowMs, settings) -> 'working' | 'outside-hours' | 'day-off'
entryView(data, nowMs) -> { size, scale, kind: 'welcome'|'day-off'|'resting'|'time', hours, minutes }   // the Route map's demon and time line
formatElapsed(ms) -> { hours, minutes }
localDateKey(ms) -> 'YYYY-MM-DD'                    // local calendar date, used for stamps and summaries
```

**Approach: local wall-clock time through `Date`, day by day.** The user's time zone is whatever the browser reports. For each local calendar day from the day of `fromMs` to the day of `toMs`:

1. Skip the day if its weekday is in `daysOff`.
2. Window start = `new Date(y, m, d, 0, workStartMin).getTime()`; window end = `new Date(y, m, d, 0, workEndMin).getTime()`. The `Date` constructor takes local wall-clock fields and normalizes overflow, so `workEndMin = 1440` becomes the next local midnight.
3. Add `max(0, min(toMs, end) - max(fromMs, start))`.
4. Move to the next day with `new Date(y, m, d + 1)`, which is correct across month ends and DST changes.

| Case | Behaviour |
|---|---|
| Period over several days | The loop sums each day's overlap. Capped at `MAX_SCAN_DAYS = 400` days back; the demon is already at its 5-step cap long before that for any setting that allows at least 30 minutes of work per week. |
| Nights and outside hours | The overlap with the window is 0, so nothing is added. Overnight windows are not possible (Requirement 6 criterion 5 forces end > start). |
| Days off | Skipped in step 1. |
| Clock moved backwards | `workElapsedMs` returns 0 when `toMs <= fromMs`. `applyGrowth` returns `{ size, updatedAtMs: nowMs }` unchanged in size when `updatedAtMs > nowMs` (Requirement 6 criterion 9). |
| DST change | Window length is real elapsed time: a 09:00–18:00 window on a DST day still measures 9 h because DST moves at 02:00. A window that contains the change (for example 00:00–06:00) measures 5 h or 7 h of real time. A boundary that falls inside the skipped hour is moved forward by the engine, and one inside the repeated hour uses its first occurrence. This is a documented limit of at most one hour on two days a year. |
| Cap | `applyGrowth` clamps to `[0, DEMON_MAX_STEPS]`. |
| Splitting a period | `workElapsedMs(a, c) = workElapsedMs(a, b) + workElapsedMs(b, c)` for `a ≤ b ≤ c`. This is why growth only needs to be saved when something else changes: reloading and recomputing from the stored `updatedAtMs` gives the same result. |

**Named constants** (`snack-constants.js`, Requirement 6 criterion 11):

```js
export const DEMON_MAX_STEPS = 5;
export const MINUTES_PER_STEP = 60;            // 1 step per 60 work minutes
export const JUST_MOVED_SHRINK_STEPS = 1;
export const SEGMENT_SHRINK_STEPS = 1;         // per Completed segment
export const FINISHED_SESSION_SHRINK_TOTAL = 3; // per cleared Stop, including replays
export const DEMON_SCALE_BASE = 1.0, DEMON_SCALE_PER_STEP = 0.2;
export const DEFAULT_WORK_START_MIN = 540, DEFAULT_WORK_END_MIN = 1080, DEFAULT_DAYS_OFF = [0, 6];
export const SETTINGS_STEP_MIN = 30;
```

`sessionShrinkSteps(completed, planned)` returns `FINISHED_SESSION_SHRINK_TOTAL` when `completed === planned` and `completed * SEGMENT_SHRINK_STEPS` otherwise. Shrink and growth results can be fractional (decimals are allowed by the Glossary). `planned` is the resolved Segment count of the Stop (Requirement 4 criterion 10), so no number of Segments is fixed in code.

**Route-map text selection** (`entryView`), first match wins: no stored record at all → `welcome`; day off → `day-off`; outside work hours → `resting`; otherwise `time` with `formatElapsed(workElapsedMs(lastMovedMs, nowMs, settings))`. When no Last-moved time exists but a record does (the user opened the app before but never trained), the text stays `welcome` and the demon grows from the stored `updatedAtMs` (decision 14).

### Storage module (`storage.js`)

`storage.js` is the only file whose source contains the word `localStorage`. It exports a factory so tests can inject a backend, and one default instance:

```js
export function createStorage(backend /* { getItem, setItem, removeItem } | null */) -> Storage
export const Storage = createStorage(resolveBackend());   // resolveBackend() reads globalThis.localStorage inside try/catch
Storage.load() -> AppData            // never throws; unreadable or unknown data -> defaults, no error shown
Storage.save(key, value) -> { ok: boolean, persistent: boolean, reason?: string }
Storage.remove(key) -> { ok: boolean }     // retired keys only
Storage.isPersistent() -> boolean
```

**Schema (version 2).** One JSON value per key. Only these keys exist (`ALLOWED_KEYS`):

| Key | Value |
|---|---|
| `exfit.version` | `2` |
| `exfit.settings` | `{ workStartMin, workEndMin, daysOff: number[] }` |
| `exfit.demon` | `{ size, updatedAtMs }` |
| `exfit.lastMoved` | `{ atMs }` |
| `exfit.progress` | `{ cleared: { [stopId]: 'YYYY-MM-DD' } }`: the Stops that have a Stop clear and the Stamp date of each (Requirement 7 criterion 2) |
| `exfit.sessions` | `Summary[]`, at most 30 (`SESSION_SUMMARY_CAP`) |

`Summary = { date, stopId, units: number[], formErrors: { knees, shallow }, converted, stopped, second }` (integers, booleans and strings only). `RETIRED_KEYS = ['exfit.stamps']` (the version 1 key, never written by shipped code).

**Rules.**

- **Version and migration.** `load()` reads `exfit.version`. Equal to `CURRENT_VERSION` (2) → read each key. Missing, unreadable or unknown → all defaults of Requirement 6, Demon size 0, Stop 1 unlocked, no Stamps, nothing shown (Requirement 7 criterion 10). Version 1 runs `MIGRATIONS[1]` (see "Storage schema version bump" above). A newer version is treated as unknown; the next save then writes version 2 (accepted, since this is a one-user local app).
- **Sanitize on read and write.** `sanitize(key, raw)` rebuilds each value from known fields only, checks types and ranges (size 0–5, minutes 0–1440 in steps of 30, date format, stop ids matching `^[a-z0-9-]{1,32}$`, array lengths), and returns `null` for a bad value, which becomes that key's default. A corrupt `exfit.demon` does not reset the settings or the progress. Unknown Stop ids in `exfit.progress` are kept as data but ignored by `derive`.
- **Allow-list.** `save()` returns `{ ok: false, reason: 'key' }` for any key not in `ALLOWED_KEYS`.
- **Landmark-like data (Requirement 7 criterion 4).** Before writing, `findForbiddenKey(value)` walks the value to any depth. A key is forbidden when, lower-cased, it **contains** one of `landmarks`, `frame`, `image`, `video`, `pose`. Substring matching also catches `landmarks3d` and `frameData`. A match returns `{ ok: false, reason: 'forbidden-key' }` and nothing is written. A test asserts that none of this schema's own keys contain a forbidden substring, and that `exfit.progress` and its Stop-id keys pass.
- **30-summary cap.** `appendSummary(list, s)` keeps the 30 most recent.
- **In-memory fallback.** If `resolveBackend()` throws or returns `null`, or any `setItem` throws (private mode, quota), the module switches to an in-memory `Map`, `isPersistent()` returns `false`, `save()` still returns `ok: true`, and `SnackApp` shows `MSG.STORAGE_UNAVAILABLE` once. Reads come from the map for the rest of the page visit.

**Exact change to `privacy.test.js`.** Remove `['localStorage', /localStorage/]` from `PERSISTENCE_PATTERNS`, and add this inside `findViolations()` after the existing `scan(...)` calls:

```js
const STORAGE_FILE = 'storage.js';
for (const [file, text] of Object.entries(sources)) {
  if (file !== STORAGE_FILE && /localStorage/.test(text)) {
    v.push(`${file}: forbidden persistence pattern "localStorage"`);
  }
}
```

The violation message is unchanged, so the existing planted-violation test (`bad('main.js', 'localStorage.setItem(1,2)')` contains `"localStorage"`) still passes without edit. `sessionStorage`, `indexedDB`, `toDataURL`, `toBlob`, `captureStream`, `ImageCapture`, `SpeechRecognition`, the network patterns and the microphone patterns stay forbidden in every file, `storage.js` included. New tests in the same file: `storage.js` exists and mentions `localStorage` exactly where expected; a planted `localStorage` in `storage.js` is **not** flagged; a planted one in `snack-app.js` **is** flagged; a planted `sessionStorage` in `storage.js` **is** flagged; route progress and per-Stop Stamps are accepted by the allow-list, and landmark-like keys are rejected (Requirement 7 criterion 8).

**Extensions to `wiring.test.js`** (additions only): (a) every new text-bearing element id is looked up only in `display-layer.js`; the button ids too, because `bindControls()` lives there; (b) the assignment-scan regex lists the new ids and element variable names; (c) `speechSynthesis` appears only in `voice.js`; (d) `AudioContext` and `webkitAudioContext` appear only in `tone.js`; (e) `Date.now(` appears only in `snack-app.js`; (f) `performance.now(` and `Date.now(` do not appear in the pure modules (`stop-plan.js`, `route-progress.js`, `route-view.js`, `demon-time.js`, `snack-data.js`, `frame-metrics.js`, the four detectors, `gesture-detector.js`, `segment-clock.js`, `session-runner.js`, `small-demons.js`, `audio-director.js`, `voice-policy.js`); (g) `main.js` imports `snack-app.js` and calls `SnackApp.tick(` and `SnackApp.onPoseFrame(`; (h) every `type: '...'` string emitted in `session-runner.js`, the detectors and `snack-app.js` is a member of `SESSION_EVENT_TYPES`; (i) `stops.js` has no `import`, no `function` and no `=>` (data only), and no other file than `stops.js` contains a Stop id or demon name literal; (j) `CameraManager.start(` is called only inside `snack-app.js` and only after an `isStreaming` check.

### Audio and voice

**Modules.** `voice-policy.js` (pure rules), `voice.js` (adapter over `speechSynthesis`), `tone.js` (adapter over Web Audio), `audio-director.js` (pure table).

**`AudioDirector.cuesFor(event) → { tone?, voice? }`** is a total function over `SESSION_EVENT_TYPES`. A test asserts that every type returns at least one of `tone` or `voice`.

| Event | Tone | Voice (priority, key) |
|---|---|---|
| `sessionStart` | none | `SESSION_START` (first utterance, spoken inside the tap) |
| `calibrationStart` / `calibrationDone` / `calibrationRetry` | none / good / none | "Stand tall. Get ready." / "Got it. Here we go." / "Step back a little. Let's try again." (normal) |
| `prompt` | none | the entry's `spoken` text (normal, key = entry name) |
| `intro` | none | the Stop's intro line (normal) |
| `tutorialStep` | none | the step's spoken line (normal) |
| `tutorialEnd` | good | none |
| `segmentAnnounce` | none | result line + "Next: " + move name (normal) |
| `armCheckWait` | bad | "I can't see your arms. Step back a little." (critical, key `arms`) |
| `countdown` n=3,2,1 | count | "Three." "Two." "One." (critical) |
| `countdown` n=0 | good | "Go!" (critical) |
| `unit` | count; plus good if clean, bad if not | every 5th: "{index}." (normal, stale after 2.5 s) |
| `formError` | bad | the reminder line (critical, key = kind of reminder) |
| `demonConvert` | converted | "Nice, that one's gone." (normal) |
| `secondsLeft` | none | "Twenty/Ten/Five seconds left." (normal) |
| `encourage` | none | "Keep going." / "You've got this." (normal) |
| `pause` | bad | "Paused. Step back in when you're ready." (critical) |
| `resumeCountdown` | none | "Welcome back. Three, two, one, go." (critical) |
| `stopRequest` | count | "Stop now? Raise both hands again." (critical) |
| `stopRequestExpired` | good | none |
| `segmentEnd` | good | merged into the next `segmentAnnounce` (or the results line) |
| `sessionEnd` | none | stopped-session line (normal, after cancel-all) |
| `results` | none | the Coach sentence (normal) |
| `stamp` | stamp | "Stop stamp earned!" (normal) |
| `unlocked` | none | "Next stop unlocked." (normal) |
| `routeCleared` | stamp | the Route-cleared line (normal, exempt from 10 words) |
| `justMoved` | converted | "Thanks for telling us. The demon shrank." (only if voice is unlocked) |
| `runtimeError` | bad | "Something went wrong. We saved what you did." (critical) |

`demonSpawn` plays no extra tone: the `formError` that caused it already played the bad-form tone, so the user hears one tone within 100 ms, not two.

**`Tone` (Web Audio).** Real APIs only: `new (window.AudioContext || window.webkitAudioContext)()`, `ctx.resume()`, `ctx.state`, `ctx.currentTime`, `createOscillator()`, `createGain()`, `osc.type`, `osc.frequency.setValueAtTime()`, `gain.gain.setValueAtTime()`, `gain.gain.exponentialRampToValueAtTime()`, `osc.start(when)`, `osc.stop(when)`, `ctx.createBuffer(1, 1, 22050)`, `ctx.createBufferSource()`.

```js
Tone.unlock()                 // create context if needed, ctx.resume(), play a 1-sample silent buffer
Tone.play(name)               // 'count' | 'good' | 'bad' | 'converted' | 'stamp'; no-op if not unlocked
```

Each sound is one data row in `TONE_RECIPES` (notes with frequency, start offset, length, waveform) under one master gain `TONE_MASTER_GAIN = 0.25`. The voice utterance volume is `VOICE_VOLUME = 1.0`, so Count sounds are never louder than the Coach (Requirement 17 criterion 7; asserted by a test). `play()` schedules at `ctx.currentTime`, allocates two nodes and returns, so it fits the 100 ms budget. If `ctx.state !== 'running'` it calls `ctx.resume()` once and plays anyway. Every sound is listed in `docs/audio-sources.md` (to be created with the first sound) with the source "generated in code, no external file".

**`VoicePolicy` (pure).** `decide(state, line, nowMs) → { state', action }` where `line = { text, priority: 'critical'|'normal', key?, reminder?: boolean, staleAfterMs? }`.

| Rule | Behaviour |
|---|---|
| Same reminder key | accepted at most once per `REMINDER_SAME_KEY_MS = 8000` |
| Any two reminders | at least `REMINDER_ANY_MS = 4000` apart |
| Rejected reminder | dropped, not queued |
| `critical` while speaking | `action = 'cancel-then-speak'` |
| `normal` while speaking | queued; queue length at most 3, oldest dropped; an item older than `staleAfterMs` (default 4000) is dropped instead of spoken |
| Session end or page leave | `reset()` empties the queue and `Voice.cancel()` is called; the utterances of the Stop result screen are spoken after the cancel |

**`Voice` (adapter).**

```js
Voice.isAvailable()                 // typeof speechSynthesis and SpeechSynthesisUtterance both exist
Voice.unlockAndSpeak(text)          // inside the Start tap: speechSynthesis.cancel(), then speak the first utterance
Voice.speak(line)                   // goes through VoicePolicy, then speechSynthesis.speak()/cancel()
Voice.cancel()                      // speechSynthesis.cancel()
Voice.state                         // 'ready' | 'silent' | 'missing'
```

Every utterance sets `lang = 'en-US'`, `rate = 1`, `volume = VOICE_VOLUME`, and `voice` only when `speechSynthesis.getVoices()` contains one whose `lang === 'en-US'`. Otherwise `voice` stays unset and the browser default voice is used (Requirement 8 criterion 6). Voices are read again on the `voiceschanged` event. `Voice` registers `pagehide` and `beforeunload` listeners that call `speechSynthesis.cancel()`.

**Start-tap sequence (Requirement 8 criteria 1 to 3).** `SnackApp.handleStartTap(stopId)` runs synchronously inside the click event for the primary button, an unlocked Stop, "Next stop" and "Replay" picks, and performs these steps in this order, with no `await` before step 4:

1. `Tone.unlock()`: create the context, `ctx.resume()`, play the silent buffer (a no-op after the first tap in the page visit).
2. `Voice.unlockAndSpeak(SESSION_START.spoken)`: "Let's go. Step back until I can see your knees."
3. Reset session state (`EMASmoother.reset()`, `PreCheckHandler.reset()`, `CalibrationEngine.reset()`, `RepCounter.reset()`, `FormChecker.reset()`, `PhaseController.reset()`) and set `screen = 'starting'`, or `'precheck'` when the camera is already streaming.
4. When `CameraManager.isStreaming` is false: call `CameraManager.start()` (its `getUserMedia` call is issued synchronously) and `PoseLandmarkerLoader.load()` (cached promise). Both promises are handled in `startAsync()`. When the camera is streaming (the "Next stop" case) **no camera call is made** (Requirement 20 criterion 9).

The second tap is ignored while `screen` is not `route-map` or `results`. A Session started by the Raise-hands gesture on the result screen (Requirement 8 criterion 8) calls the same function without a click: it skips steps 1 and 2 because audio is already unlocked from the first tap of the page visit, and speaks the first line through `Voice.speak`.

**Fallbacks.**

| Situation | Behaviour |
|---|---|
| `speechSynthesis` or `SpeechSynthesisUtterance` missing | `Voice.state = 'missing'`; `MSG.VOICE_UNAVAILABLE` (near) is shown once; the Session runs on screen cues and Count sounds (Requirement 8 criterion 5). |
| First utterance never fires `onstart` within `VOICE_START_TIMEOUT_MS = 3000` | Treated like "missing": `Voice.state = 'silent'`, the same near message, voice calls become no-ops (decision 13). |
| Later utterance fails (`onerror` with a code other than `canceled` or `interrupted`, or no `onstart` in 3 s) twice in a row | `Voice.state = 'silent'`, no message (Requirement 8 criterion 7). Any successful `onstart` resets the counter. |
| No English voice installed | default voice, `lang = 'en-US'`. |

The privacy scan keeps `SpeechRecognition` and `audio: true` forbidden everywhere; `voice.js` and `tone.js` contain neither.

### Gestures (`gesture-detector.js`)

```js
createGesture() -> state
step(state, { lm, depthRatio, nowMs }) -> { state, fired: boolean, holding: boolean }
```

A frame is **raised** when all of these hold:

```js
vis(lm[0]) >= Config.visibilityMin && vis(lm[15]) >= Config.visibilityMin && vis(lm[16]) >= Config.visibilityMin
&& lm[15].y < lm[0].y && lm[16].y < lm[0].y          // y grows downward, so smaller y is higher on screen
&& depthRatio > Config.upThreshold                    // the standing rule: strictly above 0.88
```

`Config.visibilityMin` defaults to 0.5, the value the Glossary names. The timer starts on the first raised frame, resets to `null` on any frame that is not raised, and `fired` becomes true once `nowMs - since >= RAISE_HANDS_HOLD_MS` (1000). After firing, the detector is **disarmed** until the pose has been not raised for `GESTURE_RELEASE_MS = 500`. This is what makes the second gesture a new gesture, so keeping hands up cannot take the user from "Stop now?" straight to "stopped".

**How the standing rule stops a high punch.** Punches and Lion steps run in a Low stance (depth ratio below 0.80). The condition `depthRatio > 0.88` is false on every such frame, so `since` stays `null` and `fired` is never true, however long and however high the wrists are. The 0.80–0.88 band is neither Low stance nor standing, and also does not fire. The same function is used in the Stop request window (the second gesture) and on the Stop result screen (the primary-button gesture), so the rule is uniform (Requirement 19 criteria 13, 14). It is **not called** during Pre-Check, Calibration, the Intro, the Tutorial, the countdown or Announce (Requirement 19 criterion 11, Requirement 10 criterion 5).

**Two-step Stop request** (inside `SessionRunner`):

| State | Event | Result |
|---|---|---|
| Running | `fired` | enter StopRequest at `t0`; emit `stopRequest`; cue "Stop now? Raise hands again." plus the hint; clock paused; detector frozen |
| StopRequest | `fired` and `nowMs - t0 <= 5000` | end Session, reason `'gesture'` |
| StopRequest | `nowMs - t0 > 5000` | back to Running, emit `stopRequestExpired`, no message |
| StopRequest | not standing | gesture timer resets; the 5 s window keeps running |

**Required tests (Requirement 19 criterion 15).**

- *Negative (example, written first):* feed 30 fps frames with `depthRatio = 0.70`, both wrists above the nose, visibility 0.9, for 2.5 s into `SessionRunner` in Running. Assert `fired` never true and the state never becomes StopRequest.
- *Positive control (example):* same wrist positions with `depthRatio = 0.95` for 1.0 s. Assert StopRequest is entered at about 1.0 s and not before 0.9 s.
- *Property:* for any frame stream where every `depthRatio <= Config.upThreshold`, `fired` is never true.
- *Boundary:* `depthRatio = 0.88` exactly does not fire; `0.881` does.
- *Mutation check:* removing the `depthRatio` clause turns the negative test red; changing `>` to `>=` turns the boundary test red.

The Raise-hands hint (two raised hands drawn as SVG shapes, plus "Raise both hands, 1 second") is shown by `DisplayLayer` while `viewModel.hint` is true: in the Tutorial's third step, in StopRequest and on the Stop result screen while the camera is on.

### Punch detection, Punch gate and the torso baseline

**Baseline extension (`calibration-engine.js`, additive).** `_measureFrame` additionally records `hipWidth = |x23 - x24|`, and `torsoLength` when landmarks 11, 12, 23 and 24 all have visibility ≥ `Config.visibilityMin`:

```js
torso = hypot((shoulderMid.x - hipMid.x) * aspect, shoulderMid.y - hipMid.y)   // aspect = PhaseController.aspect
```

`_finalize` leaves the existing baseline fields, the `lowVisFraction > 0.5` restart rule and the messages untouched, and adds two fields to the same object: `standingHipWidth` (mean over the valid frames) and `standingTorsoLength` (mean over frames with a valid torso, or `null` when valid torso frames are not more than half of the window, Requirement 1 criterion 2). The extension reads `PhaseController.aspect`, so the module keeps its signature. A missing torso never calls `_restartPreCheck()`.

**Punch detection (`punch-detector.js`).** Per arm (left: wrist 15, shoulder 11; right: wrist 16, shoulder 12):

```js
ext = hypot((wrist.x - shoulder.x) * aspect, wrist.y - shoulder.y) / baseline.standingTorsoLength
```

Each arm has `armed` (initially `false`) and `lastCountedMs`. Per frame, with `low = depthRatio < Config.lowStanceThreshold`:

| Condition | Action |
|---|---|
| `ext < Config.punchRetractThreshold` (0.50) | `armed = true` |
| `armed && ext > Config.punchExtendThreshold` (0.90) and `low` and `nowMs - lastCountedMs >= Config.punchRepeatMs` (300) | emit `unit`; `armed = false`; `lastCountedMs = nowMs` |
| `armed && ext > 0.90` and not `low` | do **not** count; emit `formError shallow` (cue "Stay low, punch out!"); `armed = false` |
| knee-width ratio below `Config.kneeWidthThreshold × baseline.standingKneeWidthRatio` while `low` (rising edge) | emit `formError knees` (cue "Knees out!"), set `kneesSinceLastPunch` |

A punch is **clean** when `kneesSinceLastPunch` is false; the flag is cleared when a punch is counted. The `armed` flag is the hysteresis: a held-out arm counts once, and a jittery arm hovering around 0.90 cannot count again until it has retracted below 0.50.

**Arms visibility.** `missing(lm)` returns `'arms'` when any of landmarks 11, 12, 15, 16 is below `Config.visibilityMin`, and `'knees'` when hips or knees are. The pre-Segment check (Requirement 12 criteria 10, 11) uses the same function for 1 continuous second. It runs only before a Segment whose resolved detector is `'punch'`; Sumo hold never reads landmarks 11, 12, 15 or 16.

**The single constant.** `snack-constants.js` exports `SECOND_MOVE = 'sumo-hold'` (`'punch'` or `'sumo-hold'`). Changing the Punch gate decision is one edit. Default is `'sumo-hold'` until the owner records a passing gate (Requirement 13 criterion 9). `chooseSecondMove()` is the only reader, and every Stop with a `'second'` Segment follows it.

**Sumo hold (`sumo-detector.js`).** `holdMs` accumulates `dt` only on frames where `depthRatio < Config.lowStanceThreshold` and `|leftDepth - rightDepth| <= Config.legLiftDivergence` and hips and knees are visible. `intervalMs` accumulates in parallel and resets to 0 on any frame that fails the condition; each time `intervalMs` reaches 3000 the detector emits `unit` (clean when no `formError` occurred since the previous unit) and subtracts 3000. `view()` returns `holdSecondsLeft = ceil(durationSeconds - holdMs / 1000)` using the Segment's configured seconds (30 s in Stop 3, 45 s in Stop 2). When `depthRatio >= lowStanceThreshold` for more than 1 s, it emits `formError shallow` ("Sink down a little.") and repeats every 8 s while the condition holds. Knees caving in is checked as for punches ("Knees out!"). `secondsLeft` calls at 20, 10, 5 refer to the **Segment** time left (decision 16).

**Punch gate (`punch-gate.js`).**

```js
evaluatePunchGate(runs /* [{ a: number, b: number }, ...] */) -> { decision: 'go'|'no-go'|'incomplete', reasons: string[] }
```

A run passes when `27 <= a <= 33` and `b <= 1`. The decision is `go` only with two runs that both pass, `no-go` when two runs exist and any fails, `incomplete` with fewer than two. The numbers are named constants (`GATE_MIN_A = 27`, `GATE_MAX_A = 33`, `GATE_MAX_B = 1`, `GATE_RUNS = 2`).

**Punch test mode.** Reachable only from the Debug panel: the panel (visible with `?debug=1`) has a "Punch gate" section with buttons *Test A*, *Test B* and *Reset gate*; the Route map in debug mode shows a small *Punch test* button that performs the same unlock-then-camera sequence as Start. After Pre-Check and Calibration, `PunchTestRunner` replaces `SessionRunner` and drives a bare `PunchDetector` with no demons, no voice lines and the count tone only. The Segment screen shows the name "PUNCH TEST", the live count and a timer. Test A ends when the tester stands up and raises both hands (the standing rule makes this safe in a horse stance). Test B ends after 30 s with a short tone. After each test the Debug panel shows a table: `Run 1: A 29, B 0, pass`, the current decision and the numbers to copy by hand into `docs/punch-gate.md` (date, phone model, counts, decision). **Results are not persisted by the app:** the Requirement 7 allow-list has no key for them (decision 7). The test ends by releasing the camera and returning to the Route map.

### Lion steps (`lion-detector.js`)

The detector tracks the sideways movement of the hip midpoint `hipMidX = (x23 + x24) / 2` in normalized x, which needs no aspect correction because the comparison value `baseline.standingHipWidth` is also an x difference.

State: `anchorX` (position at the previous direction change), `dir` (`-1`, `0`, `+1`), `extremeX`.

```
on each frame (hips and knees visible, hip midpoint inside the frame):
  if dir == 0: set dir from the first movement larger than turnEps; anchorX = x; extremeX = x
  extend extremeX in the current direction
  if the position has come back from extremeX by at least turnEps (opposite direction):   // direction change
      displacement = |extremeX - anchorX|
      if displacement >= Config.stepWidthFactor * baseline.standingHipWidth:              // 0.60
          if depthRatio < Config.lowStanceThreshold: emit unit (clean, always)
          else: emit formError shallow ("Stay low, step wide!")                           // step not counted
      anchorX = extremeX; dir = -dir; extremeX = x
turnEps = Config.stepTurnFactor * baseline.standingHipWidth                                // 0.15, tunable
```

Low stance is judged at the moment of the direction change, using the smoothed depth ratio. The extra constant `stepTurnFactor` is a design addition (it keeps jitter below 15 % of a hip width from creating direction changes); it is configurable in the Debug panel as Requirement 1 criterion 7 asks for step thresholds (decision 22).

**Enable/disable.** `LION_ENABLED = true` in `snack-constants.js` (Requirement 14 criterion 1). `resolveSegments()` is the only reader. With `false`, Stop 3 resolves to two Segments (with their `lionOffSeconds`), the coach lines name no third move, and the Stop result screen, shrink rule and tallies work on the resolved count. Stops 1 and 2 are unaffected.

**Out-of-frame.** `missing(lm)` returns `'edge'` when hip landmarks are below `Config.visibilityMin` or `hipMidX` is outside `[LION_EDGE_MARGIN, 1 - LION_EDGE_MARGIN]` (`LION_EDGE_MARGIN = 0.04`). `SessionRunner` then follows the normal Out-of-frame pause with the cue "Smaller steps, stay in view." and the spoken "Stay in the frame. Take smaller steps."

### Stop 1 tutorial

The Tutorial is a `SessionRunner` phase that runs only when the Stop config's `tutorial` flag is yes (today: Stop 1), in every Session of that Stop including replays (Requirement 10 criterion 7). It follows the Intro (the spoken intro line, 3 s) and precedes the first Segment's announce and countdown (Requirement 10 criterion 6). It needs no tap and no pose.

| Step | Shown (far, at most 28 characters) | Spoken (at most 10 words) | Shape drawn | Slot |
|---|---|---|---|---|
| (a) how to stand | "Feet apart. Face the phone." (27) | "Feet shoulder-width apart. Face the phone. Whole body in view." (10) | standing figure facing front, feet apart | 4500 ms |
| (b) how to squat | "Sit back. Knees over toes." (26) | "Sit back like a palanquin chair, then stand up." (9) | figure with a down-and-up arrow next to a chair outline | 4500 ms |
| (c) the stop gesture | "Hands up 1 second to stop." (26) | "Stand tall, raise both hands one second. Again to stop." (10) | the Raise-hands hint shape plus "Raise both hands, 1 second" (near) | 5000 ms |
| Total | | | | **14 000 ms** = `TUTORIAL_PLANNED_MS`, limit 20 000 ms |

`TUTORIAL_STEPS` in `snack-constants.js` is an array of `{ shown, spoken, shape, ms }` and `TUTORIAL_PLANNED_MS` is computed as the sum; a test asserts the sum is at most 20 000 ms, each shown text has at most 28 characters and each spoken text at most 10 words. The three illustrations are simple SVG shapes in `snack-art.js` (no image files). The step texts are catalogue entries tagged `screen: 'segment'`, so the existing fit table covers them.

**The stop gesture is only explained, never evaluated.** During the Tutorial the runner does not call `GestureDetector.step`, does not feed frames to any detector, and counts no Units, so a user who raises both hands during step (c) does nothing (Requirement 10 criterion 5, Requirement 19 criterion 11). The Stop button stays available, and a page hide ends the Session as stopped with 0 Units. The Tutorial does not pause when the user leaves the frame: it speaks and shows the same thing for 14 s regardless of the pose, because nothing in it needs the pose. Stop 1's planned total stays at 82 s (see the budget table).

### Route map screen (390×844)

`1vh = 8.44 px`; inner width = 390 − 2 × 4vw = 358.8 px. The Route map is built by `route-view.js`, a pure function of `(progress, route, data, nowMs)`, and drawn once per change by `DisplayLayer`. Positions are fixed and never change between visits (Requirement 3 criterion 14).

**Contents.** The Sitting Demon with its work-hours text; three Stop rows; one primary button; the "I just moved" button; the settings entry; a notice banner when needed.

**Primary button logic** (`primaryAction`, Requirement 3 criteria 10 to 12):

| Progress | Label | Tap |
|---|---|---|
| No Stop cleared | "Start: Stop 1" | starts Stop 1 |
| At least one Stop unlocked and not cleared | "Continue: Stop N", N = the lowest-numbered Stop that is unlocked and not cleared | starts Stop N |
| Route cleared | "Replay a Stop" | opens the replay picker: three large buttons "Stop 1: Sitting Demon", "Stop 2: Phone-Scroll Demon", "Stop 3: Late-Night Boss" and a "Back" button; one more tap starts the chosen Stop |

Tapping an unlocked Stop row starts that Stop (first play or replay) with the same flow (criterion 12). A locked row is visible, dimmed, not startable and shows the plain hint "Clear Stop N to unlock." with N the previous Stop's number (criterion 13). The first squat needs at most two taps: the primary button and, if the browser shows it, the camera prompt (Requirement 8 criterion 1).

**Each Stop row** shows: the number badge (1, 2, 3) inside the demon box, the demon drawn from the shared shape in the Stop's colour (dimmed when locked), the demon name, the state text ("Locked", "Ready" or "Cleared"), and in the right column either the Stop's Stamp or the text "No stamp yet." (Requirements 3 criterion 8, 5 criterion 5). For Stop 1 the demon is the Sitting Demon, the same drawing, shown in the row at row size; the large Sitting Demon above the rows is drawn at the scale `1.0 + 0.2 × size` (criteria 2, 9). The Sitting Demon's text line is the `entryView` result (criteria 3 to 6): "Time since you last moved with us: H h MM min (work hours only)", "The demon is resting. It only grows during your work hours.", "Day off. The demon is resting." or "Welcome! Your demon starts small."

**Notices** (`STORAGE_UNAVAILABLE`, `VOICE_UNAVAILABLE`, `CAMERA_BLOCKED`, `MODEL_FAILED`, `SETTINGS_END_BEFORE_START`) are near messages shown in a banner that overlays the top 30 vh (the Sitting Demon and its text). The banner hides after 6 s or on tap and never covers a Stop row or a button. The longest, the 78-character voice notice, needs 5 near lines (23 vh), which fits the 30 vh overlay.

**Settings** (Requirement 3 criterion 15) is an optional sheet opened from the settings entry: two steppers for the start and end time in steps of 30 minutes, seven day buttons (work day or Day off) in two rows, the error slot for `SETTINGS_END_BEFORE_START`, and a "Done" button. Nothing in it is needed before the first Session (Requirement 6 criterion 2).

**Vh budget (route map).** Text sizes: the time line is 3vh (25 characters per line, line height 3.45vh); Stop-row text is 2.5vh (16 characters per line in the 194.8 px text column, line height 2.875vh); the primary label is 4.5vh; "I just moved" and settings are 4vh (near). The three sizes below near are decision 3.

| Zone | Content | Worst case | vh range |
|---|---|---|---|
| Top margin | | 1.0 | 0–1 |
| Sitting Demon box | drawn in a 10vh box, scale up to 2.0, origin at the bottom, reserved at the maximum | 20.0 | 1–21 |
| Time line slot | 63–65 characters = 3 lines at 3vh | 10.5 | 21–31.5 |
| Stop rows | 3 rows, each: name ≤ 2 lines and state or lock hint ≤ 2 lines = 4 lines × 2.875 = 11.5, plus 1.0 padding; 0.5 gaps | 38.5 | 31.5–70 |
| Gap | | 1.5 | 70–71.5 |
| Primary button | "Continue: Stop 3" at 4.5vh, 16 characters × 20.9 px = 334 px on one line | 9.0 | 71.5–80.5 |
| Gap | | 1.0 | 80.5–81.5 |
| "I just moved" | near, 12 characters = 223 px | 6.5 | 81.5–88 |
| Gap | | 1.5 | 88–89.5 |
| Settings entry | near | 5.0 | 89.5–94.5 |
| Bottom margin | includes the iPhone home-bar safe area | 5.5 | 94.5–100 |

The sum of the zones is 94.5 vh with 5.5 vh of slack (the bottom margin). The primary button is the largest control: 9.0 vh against 6.5 vh. The stamp column holds a 6vh stamp, or "No stamp yet." in three lines at 2.5vh (8.6 vh), inside the 11.5 vh row.

### Stop result and Route-cleared screens

**Stop result screen** (Requirement 21, Requirement 20). Items: the Coach sentence (near, 4vh, always spoken), the Stop's demon (defeated after a Stop clear, pushed back otherwise), the Sitting Demon at its new size (shrink animation from old to new), the Stamp area with "Stop stamp earned!" or "Stamp already earned.", the "N demons converted." line, "Next stop unlocked." when relevant, the stopped text "This stop isn't cleared yet. Try it again any time." for a stopped Session, the Raise-hands hint while the camera is on, and the buttons. Buttons: a primary "Next stop" when a next Stop is unlocked, otherwise "Back to the map"; and a secondary "Back to the map" (Requirement 21 criterion 7). The Raise-hands gesture does the action of the primary button (criterion 8). When a first Route clear completed in this Session, the primary button is "Back to the map" (no next Stop exists) and taking it shows the Route-cleared screen before the Route map (criterion 9).

| Zone | Content | Worst case | vh range |
|---|---|---|---|
| Top margin | | 1.0 | 0–1 |
| Coach sentence | near 4vh, 19 characters per line, worst "12 reps, 3 with knees caving in — widen your stance next time." = 4 lines × 4.6 | 18.4 | 1–19.4 |
| Demons | Stop demon box (11vh, defeated or pushed back) beside the Sitting Demon box (5.5vh base × scale up to 2.0 = 11vh) | 11.0 | 20.4–31.4 |
| Stamp area | stamp 10vh at left; text at right in a 266 px column, "Stamp already earned." = 2 near lines | 10.0 | 32.4–42.4 |
| Info lines | stopped text (51 characters = 3 near lines = 13.8), or "Next stop unlocked." (1 line) plus "N demons converted." (up to 2 lines) = 13.8 | 13.8 | 43.4–57.2 |
| Hint | Raise-hands hint, "Raise both hands, 1 second" = 2 near lines | 9.2 | 58.2–67.4 |
| Primary button | "Next stop" at 4.5vh | 9.0 | 69–78 |
| Secondary button | "Back to the map" at 4vh, 15 characters = 279 px | 7.0 | 79–86 |
| Bottom margin | | 14.0 | 86–100 |

The sum of the zones is 86 vh with 14 vh of slack. The sentence stays at near size because at 8vh it needs 8 to 9 lines (74–83 vh) and cannot share the screen with the demons and the Stamp (decision 1, Requirement 21 criterion 3).

**Route-cleared screen** (Requirement 22): title "Route cleared! Well done." at far 8vh (9 characters per line = 4 lines, 36.8 vh), the three Stamps in a row (10 vh), one near button "Back to the map" (7 vh); 1 + 36.8 + 1 + 12 + 1 + 7 + margin = about 60 vh. The spoken line "You cleared the whole route. Thank you for moving with us." is spoken when the screen shows (exempt from the 10-word limit). No streak, day count or ranking is shown (criterion 5).

### Segment screen layout (390×844) and the fit estimator

`1vh = 8.44 px`; inner width = 390 − 2 × 4vw = 358.8 px. The estimator in `messages.test.js` uses 0.55 em average glyph width and line height 1.15. Results below come from that same arithmetic. An ALL-CAPS glyph factor of 0.68 is used for move names because capitals are wider.

| Zone | Content | Font | Worst-case height | vh range |
|---|---|---|---|---|
| Top margin | | | 1.0 | 0–1 |
| Move name | "SQUATS", "PUNCHES" (1 line); "SUMO HOLD", "LION STEPS" (2 lines) | 8vh far | 18.4 | 1–19.4 |
| Count row | count (≤ 2 digits, 139 px) beside time left "45s" (111 px); 250 px of 358.8 px, one line | 15vh and 8vh | 15.0 | 19.4–34.4 |
| Cue | `#coach-message`, ≤ 28 chars; worst entries ("Smaller steps, stay in view.", "Stop now? Raise hands again.") wrap to 4 lines at 9 characters per line | 8vh far | 36.8 | 34.4–71.2 |
| Hint / spare | Raise-hands hint (icon + 26 chars at 4vh = 2 lines of 4.6vh), only in StopRequest | 4vh near | 9.2 | 72.0–81.2 |
| Small demons | at most 2 shapes side by side on the left, 9.5vh each | art | 9.5 | 81.5–91.0 |
| Stop button | near-size control, bottom-left | 4vh label | 7.0 | 91.2–98.2 |
| Debug panel | bottom-right, `max-height` 16.5vh (the existing panel's 18vh, trimmed in snack mode) | 1.6vh | 16.5 | 81.5–98.0 |
| Bottom margin | | | 1.8 | 98.2–100 |

The three items total **71.2 vh** in the worst case (1.0 margin + 18.4 for a two-line name + 15.0 + 36.8 for a four-line cue; "LION STEPS" with "Smaller steps, stay in view." is such a pair). The item budget is `SEGMENT_ITEMS_MAX_VH = 72.0`, so 0.8 vh of slack remains, and the estimator compares with a 1e-9 tolerance to avoid float noise. The lower 28 vh holds the hint, demons, Stop button and Debug panel. The Debug panel's top edge (81.5vh) is below the three items (72.0vh at most), so it cannot cover them (Requirement 18 criterion 5). Horizontally the two demons end at 185 px, left of the Debug panel's left edge at 210 px. The Segment screen is the same for every Stop: nothing in it depends on the Stop id.

**Fit estimator extension (`messages.test.js`, Requirement 18 criteria 10, 11).**

1. Catalogue entries get an optional `screen` tag: `'segment'` (cue, move name, Tutorial step text), `'routemap'`, `'results'`, `'cleared'`, `'settings'`, or none (existing behaviour). Existing entries have none, so their checks (81vh non-counting, 61vh counting) are untouched.
2. New pure function `estimateSegmentScreen({ name, cue, countDigits = 2 })` returns `{ lines, heightVh, fits }` using the zone table above: `1 + nameHeight + 15 + cueHeight <= SEGMENT_ITEMS_MAX_VH` (72.0, the budget before the hint and bottom band).
3. The test enumerates **every** move name × **every** `screen: 'segment'` cue entry × `countDigits ∈ {1, 2}` (a finite table, not random) and requires `fits`.
4. A second test requires `text.length <= 28` for every segment cue, every Tutorial step text and the Raise-hands hint text.
5. A third test checks the count row: 2-digit count at 15vh plus a 3-character time label at 8vh fits in 358.8 px on one line.
6. New pure function `estimateRouteMapScreen({ timeLine, rows, primaryLabel })` returns the total of the route-map zone table above. The test enumerates every time-line text (all four kinds, with `H` up to 3 digits), every Stop row built from the shipped Route config and each of its three states (locked with hint, ready, cleared), and every primary label ("Start: Stop 1", "Continue: Stop 2", "Continue: Stop 3", "Replay a Stop"), and requires the total to be at most 100 − 5.5 vh (94.5) with the primary label on one line.
7. New pure function `estimateResultScreen({ sentence, infoLines, hasHint })` returns the total of the result zone table. The test enumerates the four sentence builders with two-digit worst-case numbers, the stopped text, both stamp texts, "Next stop unlocked.", and the converted line, and requires the total at most 100 − 5 vh with the coach sentence at near size (4vh).
8. New pure function `estimateClearedScreen()` checks the Route-cleared screen the same way, and `estimateSettingsSheet()` checks the settings sheet (title 5 vh + two stepper rows 16 vh + two day rows 16 vh + error slot 13.8 vh + button 7 vh + gaps stays under 100 vh; 7 day buttons of 3 characters at 4vh need 56 px each, four per row).
9. The banned-word scan covers Stop names, demon names, intro lines, Tutorial texts, Route map texts and Route-cleared texts, and also fails when any text contains the word "Station" (Requirement 25 criteria 4, 10).

### Visual placeholders (`snack-art.js`)

`snack-art.js` exports pure shape specs, arrays of `{ tag, attrs }` using only `g`, `title`, `text`, `circle`, `ellipse`, `rect`, `path` and `polygon`. `DisplayLayer` turns a spec into SVG nodes once (`document.createElementNS`) and reuses the nodes. No `<image>`, `href`, `url(`, bitmap or external file is allowed; a test asserts that on every spec.

**ONE shared demon.** `demonShape({ colour, name, state = 'normal' })` is the only demon drawing in the project (Requirement 24 criteria 1, 4). It is an original cross-legged blob (not a real deity, spirit or temple figure): a wide ellipse for the folded legs, a round torso circle, two short horn triangles, two white eyes with dark pupils and a wide flat mouth path. `colour` (`#rrggbb`) fills the body; a darker shade of it (computed by a pure `shade(colour, factor)`) fills the legs and horns. `name` is written into a `<title>` child so the label is available without extra drawing. `state` swaps the eyes for crossed lines (`'defeated'`) or leaves the drawing as it is (`'pushedBack'`, drawn smaller and shifted by a CSS class on the wrapper), and the wrapper CSS dims a locked Stop's demon. Replacing this one function and the colour and name data later changes every demon without touching the Session flow.

| Use | Call | Size and notes |
|---|---|---|
| Route demon (Stop row, Stop result) | `demonShape({ colour: stop.colour, name: stop.name })` | colour and name come from the Stop config (Requirement 24 criterion 2) |
| Sitting Demon (Route map top, Stop result) | `demonShape({ colour: SITTING_DEMON_COLOUR, name: 'Sitting Demon' })` | drawn in a 10vh box; scale `1.0 + 0.2 × size` is a CSS `transform` on the wrapper, with a 0.8 s `transition` for the shrink animation |
| Knee Pincher (Small demon) | `demonShape({ colour: '#b5482a', name: 'Knee Pincher' })` | drawn at 9.5vh, fixed colour and name |
| Shallow Imp (Small demon) | `demonShape({ colour: '#6d8a7a', name: 'Shallow Imp' })` | drawn at 9.5vh, fixed colour and name |

**One placeholder stamp.** `stampShape({ colour, count })`: a circle ring, a simple geometric lantern (rounded rectangle, two caps, one tassel line), five dots around the ring, and `count` small dots (1 to 3, the Stop's number) inside the bottom of the ring so the three Stamps can be told apart. It is one design in the Stop's colour; no characters, names or logos, and not a real temple stamp (Requirement 5 criterion 9). The placeholder source ("original, made for this project") is recorded in `docs/placeholder-art.md` (Requirement 24 criterion 5).

**Other shapes.** The Raise-hands hint (two arm lines with round hands above a head circle) and the three Tutorial illustrations (standing figure, squat arrow with a chair outline, the hint again).

Performance: all art is static SVG. Motion uses CSS `transform` and `opacity` only (spawn pop, convert fade, demon shrink, stamp press); the count "pop" uses `Element.animate()` (Web Animations) with a 160 ms scale keyframe, started in the same render call that writes the new count. Nothing draws per frame, so the only per-frame canvas work remains the existing four-landmark overlay, and pose detection stays smooth. `DisplayLayer`'s existing "write only when changed" helpers (`setText`, `setDisplay`) are reused for every new element.

---

## Data Models

### Config additions (mutable, shown in the Debug panel)

| Key | Default | Spec range | Requirement |
|---|---|---|---|
| `lowStanceThreshold` | 0.80 | 0.5–1.0, step 0.01 | Glossary, 12.3, 13.11, 14.5 |
| `punchExtendThreshold` | 0.90 | 0.5–1.5, step 0.01 | 12.3 |
| `punchRetractThreshold` | 0.50 | 0.1–1.0, step 0.01 | 12.3 |
| `punchRepeatMs` | 300 | 0–1000, step 50 | 12.4 |
| `stepWidthFactor` | 0.60 | 0.2–2.0, step 0.05 | 14.4 |
| `stepTurnFactor` | 0.15 | 0.02–0.5, step 0.01 | design addition (Lion steps) |

### Constants (`snack-constants.js`, not tunable at run time)

`SECOND_MOVE`, `LION_ENABLED`, `SEGMENT_SCHEDULE` (announce 2500, countdown step 1000 × 3, go 500), `INTRO_SLOT_MS = 3000`, `TUTORIAL_STEPS` and `TUTORIAL_PLANNED_MS` (= 14000), `GAP_PLANNED_MS = 8000`, `STOP_TOLERANCE_MS = 30000`, `RAISE_HANDS_HOLD_MS = 1000`, `GESTURE_RELEASE_MS = 500`, `STOP_REQUEST_WINDOW_MS = 5000`, `OUT_OF_FRAME_END_MS = 60000`, `RESUME_VISIBLE_MS = 1000`, `RESUME_COUNTDOWN_MS = 3000`, `SILENCE_LIMIT_MS = 5000`, `SUMO_UNIT_MS = 3000`, `REMINDER_SAME_KEY_MS = 8000`, `REMINDER_ANY_MS = 4000`, `VOICE_START_TIMEOUT_MS = 3000`, `VOICE_VOLUME = 1.0`, `TONE_MASTER_GAIN = 0.25`, `RESULTS_IDLE_MS = 60000`, `LION_EDGE_MARGIN = 0.04`, `SESSION_SUMMARY_CAP = 30`, `MAX_SCAN_DAYS = 400`, and the demon constants in "Time and the Sitting Demon". There is no global Segment length and no global Segment count: both come from the Stop config.

### Stop config, Route config and progress

The data shape of a Stop config and the three shipped entries are in "Route, Stop configuration and the shared SessionRunner". The persisted progress is `{ cleared: { [stopId]: 'YYYY-MM-DD' } }`; everything else (`unlockedIds`, `stamps`, `routeCleared`, `nextStopId`) is derived (see "Progress model").

### CalibrationBaseline (extended)

```js
{
  standingHipKneeDistance, standingKneeWidthRatio, standingHipY, hipToKneeLength,   // existing
  standingHipWidth,        // new: mean |x23 - x24| over frames that have a pose
  standingTorsoLength,     // new: mean shoulder-mid to hip-mid distance, or null (Requirement 1.2)
}
```

### Message catalogue entry

```js
{ text, distance: 'far' | 'near', spoken?, screen?, spokenOnly? }   // frozen; existing entries only have text and distance
```

`spoken` is the voice line (at most 10 words unless exempt). `spokenOnly` entries have `text: ''` and are never passed to `setCoach()`. Builders (exported next to `MSG`, each takes integers or enums and falls back to `0` for anything else): `getReady(n)` (existing), `getCountdown(n)`, `getSecondsLeft(n)`, `getSegmentResult(count, move)`, `getEntryTime(h, m)`, `getContinue(n)`, `getLockHint(n)`, `getConverted(n)`, `getResultsSentence(n, k, s, unitWord)`, `getStoppedAck(count, move)`.

**New and changed entries** (on-screen text length is checked against 28 for cue-type entries):

| Name | Tag | On-screen text | Chars | Spoken |
|---|---|---|---|---|
| `STEP_BACK_KNEES` | far, segment | Step back. Show your knees. | 27 | I can't see your knees. Step back a little. |
| `STEP_BACK_ARMS` | far, segment | Step back. Show your arms. | 26 | I can't see your arms. Step back a little. |
| `PAUSED` | far, segment | Paused. Step back in. | 21 | Paused. Step back in when you're ready. |
| `RESUME` | far, segment | Welcome back. 3, 2, 1, go. | 26 | Welcome back. Three, two, one, go. |
| `LION_EDGE` | far, segment | Smaller steps, stay in view. | 28 | Stay in the frame. Take smaller steps. |
| `STOP_REQUEST` | far, segment | Stop now? Raise hands again. | 28 | Stop now? Raise both hands again. |
| `RAISE_HINT` | near, segment | Raise both hands, 1 second | 26 | none |
| `TUT_STAND`, `TUT_SQUAT`, `TUT_STOP` | far, segment | Feet apart. Face the phone. / Sit back. Knees over toes. / Hands up 1 second to stop. | 27 / 26 / 26 | the three Tutorial lines (10, 9, 10 words) |
| `STAY_LOW_PUNCH` | far, segment | Stay low, punch out! | 20 | same |
| `SINK_DOWN` | far, segment | Sink down a little. | 19 | same |
| `STAY_LOW_STEP` | far, segment | Stay low, step wide! | 20 | same |
| `CONVERTED` | far, segment | Nice, that one's gone. | 22 | same |
| `KEEP_GOING`, `YOU_GOT_THIS` | far, segment | Keep going. / You've got this. | 11 / 16 | same |
| `CUE_SQUATS` | far, segment (default cue) | Sink low, stand tall. | 21 | none |
| `CUE_PUNCH` | far, segment (default cue) | Low stance, punch out. | 22 | none |
| `CUE_SUMO` | far, segment (default cue) | Hold it low and steady. | 23 | none |
| `CUE_LION` | far, segment (default cue) | Low, wide steps. | 16 | none |
| `MOVE_SQUATS`, `MOVE_PUNCHES`, `MOVE_SUMO`, `MOVE_LION` | far, segment | SQUATS, PUNCHES, SUMO HOLD, LION STEPS | 6–10 | Palanquin squats. / Song Jiang horse stance and punches. / Sumo squat hold. / Lion dance lateral steps. |
| `SESSION_START` | spoken only | none | | Let's go. Step back until I can see your knees. |
| `SEG1_PACE` | spoken only | none | | Go at your own pace. Stop any time. |
| `INTRO_STOP_1`, `INTRO_STOP_2`, `INTRO_STOP_3` | near, segment (shown during Intro) | the demon name | | the intro lines of the Stop configs (read from `stops.js`, not duplicated) |
| `ROUTE_RESTING`, `ROUTE_DAY_OFF`, `ROUTE_WELCOME` | near, routemap | the Requirement 3 texts | | none |
| `PRIMARY_START`, `PRIMARY_REPLAY`, `NO_STAMP`, `STOP_LOCKED`, `STOP_READY`, `STOP_CLEARED`, `JUST_MOVED_BTN`, `SETTINGS_BTN` | near or list, routemap | "Start: Stop 1", "Replay a Stop", "No stamp yet.", "Locked", "Ready", "Cleared", "I just moved", "Settings" | | none |
| `STORAGE_UNAVAILABLE`, `VOICE_UNAVAILABLE`, `SETTINGS_END_BEFORE_START` | near | the Requirement 7, 8, 6 texts | | none |
| `STOPPED_ZERO`, `AUTO_STOP`, `RUNTIME_ERROR`, `JUST_MOVED`, `STAMP_NEW`, `STAMP_HAVE`, `NEXT_UNLOCKED`, `NOT_CLEARED_YET`, `BTN_NEXT_STOP`, `BTN_BACK_TO_MAP` | near, results | the Requirement 19, 20, 21, 23, 26 texts | | same where the text is ≤ 10 words |
| `ROUTE_CLEARED_TITLE`, `ROUTE_CLEARED_SPOKEN` | far / spoken only, cleared | "Route cleared! Well done." / none | | "You cleared the whole route. Thank you for moving with us." (exempt) |
| existing `GO_LOWER`, `KNEES_OUT`, `STEP_BACK`, `CANT_SEE_KNEES`, `CALIBRATION_RETRY`, `HOLD_STILL`, `LOADING` | unchanged | unchanged | | gain a `spoken` field |
| existing `CAMERA_BLOCKED`, `MODEL_FAILED` | near, unchanged | unchanged | | short spoken variants (8 and 9 words) because the on-screen sentences exceed 10 words |

The Stop result Coach sentence, the Route map time line, the lock hint, the continue label and the stopped acknowledgement are builders. Their spoken forms are exempt from the 10-word limit only for the results sentence, the stopped acknowledgement and the Route-cleared line (Requirement 16 criterion 7). The word "Station" appears in none of these texts (Requirement 25 criterion 10).

### Session, Segment and view-model state

```js
SessionState = {
  stopId, startedWallMs, startedMonoMs,
  plan: ResolvedSegment[],                  // from resolveSegments(); fixed when the Session starts
  tutorial: boolean,
  segmentIndex, phase: 'intro'|'tutorial'|'announce'|'countdown'|'running'|'outOfFrame'|'resuming'|'stopRequest',
  clock, lastEventAtMs, outOfFrameSinceMs, missingKind, stopRequestSinceMs, armsSeenSinceMs, tutorialStepIndex, phaseStartedMs,
  tally: [{ move, units, formErrors:{knees, shallow}, kneesTagged, completed }], converted,
  endReason: null | 'finished' | 'tap' | 'gesture' | 'auto' | 'error' | 'hidden',
  outcome: null | 'cleared' | 'stopped',    // 'cleared' only when every planned Segment completed
}
SmallDemonState = [{ kind: 'knee'|'shallow', move }]            // length <= 2, at most one per kind
ViewModel = {
  screen, notice,                                                // notice = catalogue entry or null
  routeMap: { size, scale, kind, hours, minutes,
              stops: [{ id, number, name, colour, state: 'locked'|'ready'|'cleared', hint, stampDate }],
              primary: { kind: 'start'|'continue'|'replay', stopId, label }, replayPicker, settings },
  segment: { moveName, count, holdSecondsLeft, timeLeftS, cue, hint, demons, showStop },
  tutorial: { stepIndex, shown, shape, hint },
  results: { sentence, stopDemonState, size, scale, stampState: 'new'|'have'|'none', converted,
             nextUnlocked, notCleared, primary: 'next-stop'|'back', cameraOn },
  routeCleared: { stamps },
  debug: { extraLines },
}
```

---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

**Property reflection.** The prework found many testable criteria. These were merged: Requirement 6 criteria 6, 7 and 8 into one additivity-and-containment property; Requirement 7 criteria 4 and 8 into one forbidden-key property; Requirement 12 criteria 2 to 5 and 9 into one punch property; Requirement 19 criteria 12, 13 and 14 into one standing-rule property (the same function serves all three screens); Requirement 15 criteria 3, 4, 6, 7 and 8 into one Small-demon invariant property; Requirement 5 criteria 1 and 6 into one unlock-monotonicity property; and Requirement 21 criterion 4 with Requirement 6 criterion 10 into one demon-size bounds property. The route rules are split into one property each (unlock, stamp, route cleared, bookkeeping) because they fail for different reasons and each has its own mutation check. PBT is **not** used for the DOM, the browser audio and speech engines, camera permission, layout on a real phone, or the Punch gate itself; those are example tests, static scans, finite exhaustive tables, or hand tests. Each property below states its test type (**fast-check** is the property-based type; **example** is an example-based test). Generators for time-based properties use `fast-check` integers for timestamps; the test process runs in the `America/New_York` time zone.

### Property 1: Work-hours elapsed time is contained and additive

*For any* valid settings, any `fromMs <= midMs <= toMs`, `workElapsedMs(from, to)` is between 0 and `to - from`, equals `workElapsedMs(from, mid) + workElapsedMs(mid, to)`, and is 0 whenever `[from, to]` lies entirely outside the work window or entirely on days off. The Demon size added by `applyGrowth` equals `workElapsedMs / 60 minutes` before the cap.

**Validates: Requirements 6.6, 6.7, 6.8**

Test type: fast-check. Example tests add the DST days 2026-03-08 and 2026-11-01 (a 00:00–06:00 window measures 5 h and 7 h), a window ending at 24:00, and a gap longer than `MAX_SCAN_DAYS`.

### Property 2: Demon size stays within 0 to 5 under every update

*For any* starting size in [0, 5] and any sequence of growth, "I just moved" shrinks and Session shrinks, the size is always within [0, 5]. `sessionShrinkSteps(completed, planned)` is `FINISHED_SESSION_SHRINK_TOTAL` when `completed == planned`, otherwise `completed × SEGMENT_SHRINK_STEPS`, and never negative, for any planned count of 1 or more.

**Validates: Requirements 6.10, 6.11, 21.4, 23.2**

Test type: fast-check.

### Property 3: A clock that moves backwards adds no growth

*For any* demon with `updatedAtMs > nowMs`, `applyGrowth` returns the same size and `updatedAtMs = nowMs`. *For any* `toMs <= fromMs`, `workElapsedMs` is 0.

**Validates: Requirements 6.9**

Test type: fast-check.

### Property 4: Route-map time text selection and demon scale

*For any* size in [0, 5], the scale is `1.0 + 0.2 × size`. *For any* data record, settings and `nowMs`, `entryView` returns exactly one kind, chosen in the order welcome (no record), day-off, resting (outside work hours), time; and `formatElapsed` returns minutes in [0, 59] with `hours × 60 + minutes` equal to the elapsed minutes rounded down.

**Validates: Requirements 3.2, 3.3, 3.4, 3.5, 3.6**

Test type: fast-check.

### Property 5: Settings validation keeps the previous values on bad input

*For any* proposed start and end minutes, the settings are accepted only when both are multiples of 30 inside [0, 1440] and `end > start`; otherwise the stored settings are unchanged and the near message `SETTINGS_END_BEFORE_START` is requested.

**Validates: Requirements 6.3, 6.5**

Test type: fast-check.

### Property 6: Storage never accepts landmark-like data or unknown keys

*For any* value tree that contains, at any depth, an object key whose lower-cased text contains `landmarks`, `frame`, `image`, `video` or `pose`, and *for any* key outside `ALLOWED_KEYS`, `Storage.save` returns `ok: false` and the backend receives no write. Every key of this spec's own schema, including `exfit.progress` with arbitrary Stop ids that match the id pattern, passes the same check.

**Validates: Requirements 7.2, 7.3, 7.4, 7.8**

Test type: fast-check with a recording fake backend.

### Property 7: Storage load is total, saved data round-trips, summaries are capped and version 1 migrates

*For any* string stored under any allowed key (including invalid JSON, wrong types, a missing or unknown version), `load()` does not throw and returns the defaults for the bad parts. *For any* valid data, `load(save(x))` equals the sanitized `x`, including the progress map. *For any* sequence of summary appends, the stored list has at most 30 entries and holds the most recent ones in order. *For any* fabricated version 1 record, `load()` returns version 2 data with empty progress and the other keys kept.

**Validates: Requirements 7.2, 7.5, 7.10**

Test type: fast-check.

### Property 8: In-memory fallback when localStorage fails

*For any* backend that throws on read, on write or on access, the module keeps working for the page visit, `isPersistent()` is false, saved values read back, and the near message `STORAGE_UNAVAILABLE` is requested once.

**Validates: Requirements 7.9**

Test type: example (three backend variants: access throws, `setItem` throws, `getItem` throws).

### Property 9: Source privacy scan

*For all* source files, `localStorage` appears only in `storage.js`; `sessionStorage`, `indexedDB`, `toDataURL`, `toBlob`, `captureStream`, `ImageCapture`, `SpeechRecognition`, network calls and microphone capture appear nowhere; `speechSynthesis` appears only in `voice.js` and Web Audio only in `tone.js`; no audio file reference exists; the camera is still opened only in `camera-manager.js` with `audio: false`.

**Validates: Requirements 1.5, 7.1, 7.6, 7.7, 16.1, 16.2, 17.4**

Test type: static scan (extension of the existing privacy test), with planted-violation tests.

### Property 10: Route config validation accepts exactly the valid configs

*For any* generated Route config, `validateRoute` reports a problem when, and only when, at least one of these holds: a move id is not `squat`, `second` or `lion`; a Segment's `seconds` or `lionOffSeconds` is not a positive finite number; a Stop has no Segment; a Stop id or demon name is missing or duplicated; a colour is missing or not `#rrggbb`; an intro is missing or longer than 10 words; the planned total for either value of `lionEnabled` is outside `targetSeconds ± 30 s`. The shipped `ROUTE` passes, and a test mutates one field of each kind in the shipped data and expects the matching problem.

**Validates: Requirements 4.1, 4.2, 4.8, 4.9**

Test type: fast-check for the validator; example for the shipped `ROUTE`.

### Property 11: Planned total, duration windows and real run time

*For any* valid Stop config and `lionEnabled` value, `plannedTotalMs` equals the tutorial planned length (when the flag is yes) plus the sum of the resolved Segment seconds plus 8000 ms times the resolved count minus 1. For the shipped Route, the planned totals are 82 s, 98 s, 106 s (lion enabled) and 98 s (Stop 3, lion disabled), each within its target ± 30 s, and the real run time (intro slot + tutorial + 6 s lead-in per Segment + Segment seconds) is at most the planned total plus 30 s.

**Validates: Requirements 4.2, 4.9, 9.7**

Test type: fast-check for the formula; example (arithmetic on the shipped constants) for the four shipped totals and the real run time, plus one scripted full Session per Stop with arms visible.

### Property 12: Move ids resolve at run time from the constants

*For any* Stop config, `secondMove` in `{ 'punch', 'sumo-hold' }` and `lionEnabled` boolean, `resolveSegments` keeps the order of the config, maps `squat` to `squats` and `second` to `secondMove`, contains no `lion` Segment when `lionEnabled` is false and uses `lionOffSeconds` for the Segments that have it, contains every `lion` Segment when it is true, and never changes a Segment's seconds otherwise. `chooseSecondMove` returns `punch` only when the constant says `punch` and `standingTorsoLength` is not `null`.

**Validates: Requirements 4.5, 4.6, 4.10, 14.1, 14.2**

Test type: fast-check. Example: with lion disabled no resolved list for any shipped Stop contains a lion Segment and the spoken Stop result text names no third move.

### Property 13: Unlocking is monotonic and immediate

*For any* sequence of `sessionEnded` events (any Stop ids, outcomes and dates) applied with `reduceProgress`, a Stop that is unlocked never becomes locked, a Stop that is cleared never becomes uncleared, the number of cleared Stops never decreases, Stop 1 is always unlocked, and after a `cleared` event for an unlocked Stop N the Stop N + 1 (when it exists) is unlocked in the state returned by that same call.

**Validates: Requirements 5.1, 5.6**

Test type: fast-check (command sequences).

### Property 14: A Stamp is granted at most once per Stop and only on a clear

*For any* sequence of `sessionEnded` events, `newStamp` is true at most once for each Stop id, only for an event whose outcome is `cleared` on an unlocked Stop that was not yet cleared; the stored date of a Stop never changes after it is set; a `stopped` event leaves the state equal to the previous state and all effects false; a `cleared` event on an already cleared Stop leaves the state equal and sets `stampAlreadyEarned`; the set of Stamps always equals the set of cleared Stops.

**Validates: Requirements 5.2, 5.3, 5.4, 5.10**

Test type: fast-check (command sequences against a simple reference model).

### Property 15: Locked Stops cannot start, and the primary button follows the progress

*For any* progress state and any Stop id, `canStart` is true exactly when the Stop is unlocked, and a `cleared` event for a locked or unknown Stop leaves the state unchanged. `primaryAction` returns "Start: Stop 1" when no Stop is cleared, "Continue: Stop N" with N the lowest-numbered Stop that is unlocked and not cleared when some but not all Stops are cleared, and "Replay a Stop" when all Stops are cleared; the hint of a locked Stop is "Clear Stop N to unlock." with N the previous Stop's number.

**Validates: Requirements 3.10, 3.11, 3.13, 5.10**

Test type: fast-check.

### Property 16: The Route is cleared exactly when all Stops have a first clear

*For any* progress state, `derive(...).routeCleared` is true if and only if every Stop id of the route is cleared. *For any* event sequence, `routeJustCleared` is true for at most one event, for the event that adds the last missing Stop, never for a replay, and never for a `stopped` event; so the Route-cleared screen is requested at most once per progress history.

**Validates: Requirements 22.1, 22.3, 22.4**

Test type: fast-check (command sequences, routes of 1 to 5 Stops).

### Property 17: Session bookkeeping for stopped and cleared Sessions

*For any* previous data and any ended Session, `finishSession` appends the summary (capped at 30); a stopped Session never changes the cleared set, the Stamps or the unlocked Stops; a Session with at least one Unit (stopped or cleared) sets Last-moved to the end time and shrinks the Sitting Demon by `sessionShrinkSteps(completed, planned)`; a Session with no Unit changes neither the Demon size nor Last-moved; a cleared Session shrinks by `FINISHED_SESSION_SHRINK_TOTAL` for a first clear and for a replay alike; a replay adds no Stamp; `justMoved` shrinks by 1, sets Last-moved and never changes the progress.

**Validates: Requirements 5.4, 20.1, 20.3, 20.4, 21.4, 21.5, 23.2, 23.5**

Test type: fast-check.

### Property 18: One shared flow runs every Stop

*For any* valid generated Stop config (1 to 4 Segments of 5 to 60 s, tutorial flag either value) and the same `SessionRunner`, driven by synthetic detectors that emit a Unit every second, the Session emits one `segmentStart` per resolved Segment in order, ends each Segment after exactly its configured seconds of unpaused time, finishes with outcome `cleared`, and the runner source contains no reference to a Stop id. The three shipped Stop configs run through the same runner with the same expectations. A static scan fails when a Stop id or demon name literal appears in any source file other than `stops.js`.

**Validates: Requirements 4.3, 4.4, 4.10**

Test type: fast-check over generated configs; example for the three shipped Stops; static scan.

### Property 19: The camera hand-over between Stops and screens

*For all* paths from the Stop result screen: taking "Next stop" (tap or gesture) while `CameraManager.isStreaming` is true makes no call to `CameraManager.start` and no `getUserMedia` call; taking "Back to the map", leaving the page, or waiting `RESULTS_IDLE_MS` (60 s) calls `CameraManager.stop`; after the idle release the result screen stays visible, the buttons work, the gesture is no longer evaluated, and "Next stop" asks for the camera again.

**Validates: Requirements 20.8, 20.9, 20.10**

Test type: example (fake `CameraManager` and injected clock; five cases).

### Property 20: The segment clock never advances while paused

*For any* sequence of `start`, `pause`, `resume` and time steps with non-decreasing time and any `durationMs`, `elapsedMs` is non-decreasing, is unchanged across any interval in which the clock is paused, equals the sum of the running intervals, and a Segment ends exactly when the accumulated running time reaches its configured seconds. This holds when the pause comes from the Out-of-frame pause and when it comes from the Stop request.

**Validates: Requirements 9.4, 19.2, 19.3, 19.5**

Test type: fast-check (clock alone, then `SessionRunner` with scripted frames).

### Property 21: Shared frame metrics and the squat wrapper agree with the existing counter

*For any* valid landmark frame and baseline, `computeFrameMetrics(...).depthRatio` equals `RepCounter.lastMetrics.depthRatio`. *For any* depth-ratio sequence fed to both, the number of `unit` events from `SquatDetector` equals `RepCounter.repCount`, and each unit's `clean` equals `formTag === 'Good'`.

**Validates: Requirements 1.1, 11.1**

Test type: fast-check, using the real `RepCounter` and `FormChecker` (no mocks), with the same frame builder as `rep-counter.test.js`.

### Property 22: Calibration records the torso and hip width without changing the squat baseline

*For any* sample window of frames that have a pose, the existing baseline fields equal what they were before the extension; `standingHipWidth` is the mean of `|x23 - x24|`; `standingTorsoLength` is the mean torso length over valid frames when more than half the frames are valid and `null` otherwise; a `null` torso never restarts Pre-Check.

**Validates: Requirements 1.1, 1.2**

Test type: fast-check.

### Property 23: Calibration restarts Pre-Check when the pose is lost

*For any* 2-second sample window whose frames are an arbitrary mix of empty landmark arrays, low-visibility frames and good frames, `CalibrationEngine` never throws; Pre-Check restarts with the Squat_Counter_Spec Req 3.5 message exactly when more than half of the frames are not high-visibility (an empty array counts as not high-visibility); and when it does not restart, every baseline field is a finite number (no `NaN`) computed from the frames that have a pose.

**Validates: Requirements 2.1, 2.2, 2.3, 2.4**

Test type: fast-check, plus the two named regression examples of Requirement 2 criterion 4 (all frames empty; part of the frames empty). Both examples fail before the fix.

### Property 24: The Second move follows the single constant and the torso baseline

*For any* constant value and baseline, `chooseSecondMove` returns `'punch'` only when the constant is `'punch'` and `standingTorsoLength` is not `null`; otherwise `'sumo-hold'`. The Sumo hold path never reads landmarks 11, 12, 15 or 16, and the arm check is not run when the resolved Second move is Sumo hold.

**Validates: Requirements 1.3, 4.6, 12.12, 13.6, 13.7, 13.8**

Test type: fast-check for the function; example (spy on the landmark array) for the second sentence.

### Property 25: Punch counting rules

*For any* extension-ratio and depth series for both arms, a punch is counted on an arm only after that arm was below `punchRetractThreshold`, the ratio rose above `punchExtendThreshold` and the depth ratio was below `lowStanceThreshold`; two counted punches on one arm are at least `punchRepeatMs` apart; a rise above the extend threshold at or above the Low stance threshold is never counted and produces a `formError shallow`; the total equals the number of `unit` events; scaling wrist-to-shoulder distance and torso length by the same factor does not change the result.

**Validates: Requirements 12.2, 12.3, 12.4, 12.5, 12.9**

Test type: fast-check.

### Property 26: Punch gate evaluation

*For any* list of runs, `evaluatePunchGate` returns `go` exactly when there are two runs and every run has `27 <= a <= 33` and `b <= 1`; `no-go` when there are two runs and any fails; `incomplete` otherwise.

**Validates: Requirements 13.4, 13.5**

Test type: fast-check. The gate itself is a hands-on test (see Testing Strategy).

### Property 27: Sumo hold accounting

*For any* frame series and Segment duration, accumulated hold time grows only on frames with depth below `lowStanceThreshold` and left-right divergence at most `legLiftDivergence`; the number of `unit` events equals `floor(longest uninterrupted run / 3000)` summed over runs; `holdSecondsLeft = ceil(duration - holdMs / 1000)`; a depth at or above the Low stance threshold for more than 1 s yields one `formError shallow`, repeated at most every 8 s; the `secondsLeft` calls fire once each at 20, 10 and 5 s of Segment time left and only for marks below the Segment's configured seconds.

**Validates: Requirements 13.11, 13.12, 13.13, 13.15**

Test type: fast-check.

### Property 28: Lion step counting

*For any* hip-position series and depth series, a step is counted only at a direction change that follows a displacement of at least `stepWidthFactor × standingHipWidth` while the depth ratio is below `lowStanceThreshold`; a qualifying displacement at or above the Low stance threshold is not counted and yields `formError shallow`; movement reversals smaller than `stepTurnFactor × standingHipWidth` never create a direction change.

**Validates: Requirements 14.4, 14.5, 14.6**

Test type: fast-check.

### Property 29: Small-demon invariants

*For any* sequence of `formError`, `unit` and `segmentEnd` events, at most one Small demon of each kind is on screen and at most two in total; a `unit` with `clean = false` never converts a demon; a clean `unit` of move M converts exactly the demons whose move is M; no demon remains after `segmentEnd`; the converted count equals the number of conversions; a demon leaves the screen only by conversion or `segmentEnd`; `segmentEnd` produces no blame event.

**Validates: Requirements 15.1, 15.3, 15.4, 15.6, 15.7, 15.8**

Test type: fast-check (command-sequence model against a simple reference list).

### Property 30: The clean flag follows each move's definition

*For any* event series per move, a squat `unit` is clean iff its form tag is "Good"; a punch is clean iff no knees-caving-in event occurred since the previous counted punch; a lion step is always clean; a Sumo interval is clean iff no `formError` occurred inside it. A `formError` for shallow depth never makes a punch unclean.

**Validates: Requirements 11.3, 11.4, 15.5**

Test type: fast-check.

### Property 31: The Raise-hands gesture never fires at or below the Up threshold

*For any* frame stream in which every depth ratio is at most `Config.upThreshold`, with any wrist, nose and visibility values and any duration, the gesture never fires, `SessionRunner` never enters the Stop request, and the Stop result screen never takes its primary action by gesture. The same function is used in all three places. Required examples: depth 0.70 with both wrists above the nose for 2.5 s fires nothing (negative test); depth 0.95 with the same arms for 1.0 s enters the Stop request (positive control); depth exactly 0.88 does not fire and 0.881 does.

**Validates: Requirements 19.12, 19.13, 19.14, 19.15**

Test type: fast-check plus the three named example tests.

### Property 32: The gesture needs 1 s, visibility and a release between firings

*For any* stream in which the wrist or nose visibility is below `Config.visibilityMin` on any frame, the 1-second timer restarts; the gesture fires only after 1000 ms of continuous raised frames; after a firing, no second firing happens until the pose has been not raised for `GESTURE_RELEASE_MS`.

**Validates: Requirements 19.5, 19.6**

Test type: fast-check.

### Property 33: The Tutorial neither counts nor evaluates the gesture, and fits its budget

*For any* frame stream during the Tutorial (any landmarks, including both wrists above the nose at any depth ratio, and any duration up to 14 s), `SessionRunner` emits no `unit`, no `formError` and no `stopRequest`, and the Tutorial ends after `TUTORIAL_PLANNED_MS`. Exhaustively over `TUTORIAL_STEPS`: the steps are the three in the order stand, squat, stop gesture; each shown text has at most 28 characters; each spoken text has at most 10 words; the sum of the step slots is at most 20 000 ms; the Tutorial runs in every Session of a Stop with the flag yes (first play and replay) and in no Session of a Stop with the flag no.

**Validates: Requirements 10.1, 10.2, 10.3, 10.5, 10.7, 19.11**

Test type: fast-check for the frame streams; exhaustive table for the step data.

### Property 34: The Stop request window

*For any* offset `d` from entering the Stop request to a second gesture, the Session ends iff `d <= 5000`; if no second gesture arrives, the machine is back in Running after 5000 ms with the clock resumed and no message event; during the window the detector receives no frames, so no Unit is counted; a not-standing frame resets the gesture timer but not the 5 s window.

**Validates: Requirements 19.5, 19.6, 19.7, 19.13**

Test type: fast-check with scripted frames; boundary examples at 4999, 5000 and 5001 ms.

### Property 35: Out-of-frame pause, resume and automatic end

*For any* scripted visibility series, the pause starts only after more than `Config.maxPauseMs` of missing landmarks and calls `detector.abort()` once; the matching cue is chosen from the detector's `missing()` kind; the clock does not advance until the 3-second welcome-back countdown ends; a pause longer than 60 s ends the Session as stopped; shorter pauses never do.

**Validates: Requirements 1.8, 12.7, 14.7, 19.2, 19.3, 19.4**

Test type: fast-check with scripted frames.

### Property 36: Voice policy rate limits and priorities

*For any* time-ordered sequence of reminder requests, the accepted ones are at least 8000 ms apart per key and at least 4000 ms apart overall; a critical line while another is playing yields `cancel-then-speak`; a normal line while another is playing is queued (queue length at most 3, stale items dropped); after `reset()` the queue is empty.

**Validates: Requirements 16.5, 16.6, 16.8**

Test type: fast-check (pure policy, injected time).

### Property 37: Spoken lines are short and plain

*For any* catalogue `spoken` entry, Stop intro line and builder output, the word count is at most 10, except `getResultsSentence`, `getStoppedAck` and the Route-cleared line; no text contains `glute`, `adductor` or `valgus`.

**Validates: Requirements 4.8, 16.7, 16.9**

Test type: exhaustive over the catalogue and the Route config; fast-check over builder arguments.

### Property 38: Listening-only completeness

*For any* event of each type in `SESSION_EVENT_TYPES` with arbitrary payload, `AudioDirector.cuesFor` returns at least one of a tone or a voice line, and a static scan shows that every `type` emitted in the source is in the list and in the director table. The table includes the first Stamp, "Next stop unlocked." and the Route clear.

**Validates: Requirements 17.1**

Test type: fast-check over payloads; static scan.

### Property 39: No silence longer than 5 seconds while Running

*For any* idle duration with the user visible and no Unit counted, the gap between consecutive emitted events during Running is at most `SILENCE_LIMIT_MS` plus one frame, and the `encourage` event is the one that fills the gap.

**Validates: Requirements 17.2**

Test type: fast-check with scripted frames.

### Property 40: Every on-screen Segment text fits

*For all* move names, all segment cue entries (including the Tutorial step texts) and count digit lengths 1 and 2, the estimated Segment screen height is at most `SEGMENT_ITEMS_MAX_VH`; every cue and the Raise-hands hint has at most 28 characters; the count row (2 digits at 15vh plus a 3-character time label at 8vh) fits on one line.

**Validates: Requirements 18.3, 18.4, 18.9, 18.10, 18.11**

Test type: exhaustive table over the finite catalogue (not fast-check, because the input set is finite and must be covered completely).

### Property 41: The Route map, Stop result, Route-cleared and settings screens fit

*For all* time-line texts, all Stop rows built from the shipped Route config in each of their three states, all primary labels, all Stop result sentences and info lines (including the stopped text and both Stamp texts), the Route-cleared texts and the settings sheet, the estimated height at the declared sizes is within the zone budget on a 390×844 viewport: Route map at most 94.5 vh with the primary label on one line, Stop result at most 95 vh with the coach sentence at near size, and the other two under 100 vh.

**Validates: Requirements 3.1, 18.10, 21.3**

Test type: exhaustive table over the finite catalogue and the shipped Route config.

### Property 42: The Stop result sentence follows the first-match rule

*For any* integers n, k, s with k, s <= n, `getResultsSentence(n, k, s)` returns the rule-a sentence when `k >= 1`, else rule-b when `s >= 1`, else rule-c when `n >= 1`, else rule-d, and it contains the given numbers. For a Stop with no squat Segment the same rules use the Session totals and the word "moves".

**Validates: Requirements 21.2**

Test type: fast-check.

### Property 43: Nothing blames the user and nothing breaks the culture rules

*For all* catalogue texts, spoken lines, Stop names, demon names, intro lines, Tutorial texts and builder outputs (builders called with random integers), none matches a blame pattern (lazy, failed, should have, gave up, quit, shame, disappoint, penalty, streak, "you didn't", "you missed"), none contains "sitting time" or "you have been sitting", none contains "correction", a medical-claim word or the word "Station", and none contains a banned culture term ("Mazu", "媽祖", "good brothers", "Ghost Month", "divination", "moon blocks"). The one allowed fault line, "Something went wrong. We saved what you did.", is on an explicit allow-list. The stopped-Session texts never call an early stop a failure.

**Validates: Requirements 3.7, 20.5, 20.7, 25.1, 25.2, 25.3, 25.4, 25.7, 25.10**

Test type: exhaustive over the catalogue and the Route config; fast-check over builder arguments; planted-word tests.

### Property 44: Builders never print junk

*For any* argument, including `undefined`, `NaN`, negative numbers, strings and error objects, every builder returns text without `undefined`, `NaN`, `[object` or `Error:`, and `getSegmentResult(count, move)` has the form "{count} {unit name}." for integer counts.

**Validates: Requirements 3.3, 9.5, 20.2, 26.5**

Test type: fast-check.

### Property 45: Catalogue-only text and single DOM writer

*For all* source files, every `setCoach()` argument is `''`, `MSG.<NAME>`, `getReady(...)` or `cueFor(...)`; every new element id is looked up only in `display-layer.js`; no other file assigns `textContent` or `innerHTML` on those elements.

**Validates: Requirements 1.6**

Test type: static scan (extends `messages.test.js` and `wiring.test.js`).

### Property 46: Tones are generated, listed and not louder than the voice

*For all* names in `TONE_RECIPES`, a row with that name exists in `docs/audio-sources.md`, no audio file is referenced, and `TONE_MASTER_GAIN <= VOICE_VOLUME`.

**Validates: Requirements 17.4, 17.5, 17.7**

Test type: example.

### Property 47: Session timing budgets

*For all* schedule constants, one segment gap is at most 8000 ms (the arm-check wait excepted), and for each shipped Stop with no pause the time from the end of Calibration to the Stop result screen is at most its planned total plus 30 s.

**Validates: Requirements 9.3, 9.7**

Test type: example (arithmetic on constants) plus the scripted full Session of Property 11.

### Property 48: One shared placeholder demon, any colour

*For any* `#rrggbb` colour and any name, `demonShape` returns a spec that uses only the allowed tags, contains no `image`, `href` or `url(`, carries the name in its `<title>` and uses the colour for the body; the Sitting Demon, the route demons and both Small demons are all produced by this one function, and Stop 1's colour equals `SITTING_DEMON_COLOUR`. `stampShape` is the only stamp drawing.

**Validates: Requirements 3.8, 24.1, 24.2, 24.3, 24.4**

Test type: fast-check over colours and names; static scan that `snack-art.js` exports one demon function and no other file draws a demon.

---

## Error Handling

All messages are catalogue entries, shown through `setCoach()` or the view-model `notice` slot, and spoken when voice is available. Raw errors go to `console.error` only and are never shown (Requirement 26 criterion 5).

| Failure | Handling | Message (catalogue name, tag) |
|---|---|---|
| Camera permission denied | `screen = 'route-map'`, buttons re-enabled | `CAMERA_BLOCKED` (near); spoken short variant |
| Other camera error | `screen = 'route-map'` | `CAMERA_ERROR` (near) |
| Model fails to load | `screen = 'route-map'` | `MODEL_FAILED` (near); spoken short variant |
| Model loading | progress bar | `LOADING` (far); "Loading. It won't take long." spoken once |
| Body cut off / too dark in Pre-Check | existing `PreCheckHandler` text, spoken | `STEP_BACK`, `CANT_SEE_KNEES` |
| Pose lost during Calibration | counts as not high-visibility; Pre-Check restarts when more than half of the window is not high-visibility (Requirement 2) | `CALIBRATION_RETRY`, spoken |
| Calibration restart | existing behaviour | spoken from the phase change |
| Knees or arms missing over 1 s in a Segment | Out-of-frame pause | `STEP_BACK_KNEES`, `STEP_BACK_ARMS` |
| Lion hip leaves the frame | same pause | `LION_EDGE` |
| Out-of-frame over 60 s | end as stopped Session, save | `AUTO_STOP` |
| Stop tap, Stop gesture | end as stopped Session, save | `STOPPED_ZERO` or the stopped acknowledgement |
| Page hidden during a Session | `CameraManager` already releases the camera; `SnackApp` ends the Session as stopped and saves; the Stop result shows when the page returns | stopped acknowledgement or `STOPPED_ZERO` |
| Unexpected exception in `tick()` or `onPoseFrame()` | `main.js` try/catch calls `SnackApp.fail(err)`: log, end as stopped, save; if `fail` itself throws, return to the Route map | `RUNTIME_ERROR` (near) |
| Route config fails `validateRoute` at load | `SnackApp` uses `FALLBACK_ROUTE` (a frozen, tested copy of Stop 1, also in `stops.js`) so the Route map shows Stop 1 only; no message (Requirement 26 criterion 7) | none |
| Unknown Stop id in stored progress (Route changed) | ignored by `derive`; known Stops keep their state | none |
| `speechSynthesis` missing or voice never starts | cues stay on screen, Count sounds continue | `VOICE_UNAVAILABLE` (near, once) |
| Voice fails after the first cue | silent mode | none |
| AudioContext not running | `ctx.resume()` once, play anyway; no message | none |
| `localStorage` unavailable or throws | in-memory data for the visit | `STORAGE_UNAVAILABLE` (near, once) |
| Stored data missing, unreadable, unknown version | defaults, Demon size 0, Stop 1 unlocked, no Stamps | none |
| Stored version 1 | migrated (progress reset to empty) | none |
| End time not later than start time | previous settings kept | `SETTINGS_END_BEFORE_START` (near) |
| Device clock moved back | no growth, `updatedAtMs = now`, elapsed text reads 0 h 00 min | none |
| Camera released while the result screen is open (60 s idle) | screen and buttons stay; gesture off | none |
| Landmark-like data passed to `Storage.save` | rejected, nothing written, developer log | none (cannot happen in normal use; guarded by a test) |

---

## Testing Strategy

### Layers

| Layer | Tool | Used for |
|---|---|---|
| Unit and example tests | Vitest (`npm test` = `vitest --run`) | state machines, call order in the Start tap, texts, schedules, camera hand-over |
| Property tests | fast-check 3.22.0, at least 100 runs each, tag `// Feature: exorcism-snack, Property N: <text>` | properties marked fast-check above |
| Exhaustive tables | Vitest | fit and catalogue checks over the finite message set and the shipped Route config |
| Static scans | Vitest reading source files | privacy, single writer, catalogue-only text, event-type coverage, no Stop id outside `stops.js` |
| Hand tests on a real phone | the owner | everything the browser decides: voice, tones, camera, layout, the Punch gate, the whole route |

Both the unit and the property tests are needed: examples pin concrete behaviour (the Start tap order, the negative gesture test, the shipped Route), properties cover the input space (time arithmetic, storage, rates, unlock and stamp rules over any event order). Time-based tests use injected clocks; there is no `setTimeout` in tests. `process.env.TZ` is fixed to `America/New_York` through `test.env` in `vite.config.js` (that file is excluded from the source scans, as today).

### Test files

`stops.test.js` (the shipped Route passes `validateRoute`, data-only scan), `stop-plan.test.js` (resolution, validation, budgets for all four shipped totals), `route-progress.test.js` (unlock, stamp, replay, stopped, route cleared, primary action), `route-view.test.js` (Stop rows, hints, labels), `demon-time.test.js`, `snack-data.test.js` (`finishSession`), `storage.test.js` (including the v1 migration), `frame-metrics.test.js`, `squat-detector.test.js` (real `RepCounter`), `punch-detector.test.js`, `sumo-detector.test.js`, `lion-detector.test.js`, `moves.test.js`, `gesture-detector.test.js`, `segment-clock.test.js`, `session-runner.test.js` (one shared flow for all three Stops, Tutorial, Stop request, pauses), `small-demons.test.js`, `audio-director.test.js`, `voice-policy.test.js`, `voice.test.js` (fake `speechSynthesis`), `tone.test.js` (fake `AudioContext`), `punch-gate.test.js`, `snack-art.test.js`, `snack-app.test.js` (Start-tap order, intents, view model, camera hand-over, idle release), `calibration-engine.test.js` (new; the additive fields and the Requirement 2 regression tests), plus the extended `privacy.test.js`, `wiring.test.js`, `messages.test.js`.

### Edits to existing tests (the only ones)

| File | Edit | Why it keeps its intent |
|---|---|---|
| `privacy.test.js` | `localStorage` rule moves from the global list to a per-file rule | still forbidden in every file except `storage.js`; new planted-violation tests prove it |
| `messages.test.js` | (1) the assertion "the catalogue exports no error-formatting helper" lists the new builder names instead of `['MSG', 'getReady']`; (2) the `setCoach()` argument regex also accepts `cueFor(...)`; (3) the fit table handles entries with a `screen` tag | Property 44 adds a stronger check: every builder given junk or an error object never prints it |
| `wiring.test.js` | additions listed in "Storage module" | existing assertions untouched |

### Mutation checks for the key guards

The project already requires proof that tests are not vacuous. For each row: make the one-line change, run the named test, confirm it fails, then undo the change by re-editing (never `git checkout`, `git restore` or `git stash`, per the competition steering file).

| Guard | Mutation | Test that must turn red |
|---|---|---|
| Standing rule | remove `depthRatio > Config.upThreshold` from the raised test | Property 31 negative test |
| Standing boundary | change `>` to `>=` | Property 31 boundary example |
| Stop window | change 5000 to 50000 | Property 34 |
| Clock pause | let `elapsedMs` add time while paused | Property 20 |
| Work-hours window | ignore `daysOff` | Property 1 |
| Cap | remove the clamp in `applyGrowth` | Property 2 |
| Backwards clock | remove the `updatedAtMs > nowMs` branch | Property 3 |
| Forbidden keys | remove `pose` from the list | Property 6 |
| 30 cap | change 30 to 31 | Property 7 |
| `localStorage` outside the module | add one to `main.js` | Property 9 |
| **Unlock on clear** | make `derive` ignore the predecessor rule (a cleared Stop does not unlock the next) | Property 13 |
| **Unlock on a stopped Session** | let `reduceProgress` add to `cleared` for `outcome: 'stopped'` | Properties 13, 14 and 17 |
| **Stamp once** | overwrite the stored date on a replay (drop the "already cleared" branch) | Property 14 |
| **Stamp only on a clear** | grant the Stamp when the outcome is `stopped` and Units ≥ 1 | Property 14 and 17 |
| **Locked Stop starts** | make `canStart` return true for every Stop | Property 15 |
| **Route cleared too early** | use `some` instead of `every` in `routeCleared` | Property 16 |
| **Route cleared twice** | set `routeJustCleared` on replays of the last Stop | Property 16 |
| **Stopped Session shrinks by 3** | apply the cleared shrink when `completed < planned` | Property 17 |
| **Next stop re-requests the camera** | call `CameraManager.start()` unconditionally in the start path | Property 19 |
| **Idle camera release** | change `RESULTS_IDLE_MS` to 600000 | Property 19 |
| **Per-Stop code path** | add `if (stopId === 'stop-3')` to `session-runner.js` | the static scan of Property 18 |
| **Lion-off budget** | make `resolveSegments` ignore `lionOffSeconds` | Properties 10 and 11 |
| **Lion not dropped** | keep the lion Segment when `lionEnabled` is false | Property 12 |
| **Tutorial evaluates the gesture** | call `GestureDetector.step` in the `tutorial` phase | Property 33 |
| **Tutorial too long** | change a Tutorial slot to 9000 ms | Property 33 |
| **Calibration pose lost** | remove the `!lm \|\| lm.length < 27` guard | Property 23 (both regression examples) |
| One demon per kind | remove the "already present" check | Property 29 |
| Conversion by unclean unit | drop the `clean` check | Property 29 |
| Low stance for punches | remove the `low` condition | Property 25 |
| Refractory time | change 300 to 0 | Property 25 |
| Voice rate | change 8000 to 800 | Property 36 |
| Director | delete one table entry | Property 38 |
| Silence timer | change 5000 to 15000 | Property 39 |
| Cue length | add a 29-character segment cue | Property 40 |
| Route-map fit | add a fourth text line to a Stop row template | Property 41 |
| Blame scan | add the text "You gave up" to the catalogue | Property 43 |
| "Station" scan | add the text "Station 1" to a Stop name | Property 43 |
| Arm check | skip the wait | the Announce test "no countdown until arms are visible" |
| Torso fallback | return `'punch'` with a `null` torso | Property 24 |

### Hand-test checklist (real phone)

After each batch of tasks the owner runs these on an iPhone (Safari) and, where noted, an Android phone (Chrome). The app is served over HTTPS as for Step 1 (`npx vite --host`).

1. **iPhone voice unlock.** Open the page fresh (no earlier tap). Tap "Start: Stop 1" once. Expect the first line, "Let's go. Step back until I can see your knees.", within about one second, then the camera permission prompt. Repeat with the side ringer/silent switch on and off and note whether tones or voice are muted by it.
2. **Route map.** The Sitting Demon, the three Stops (only Stop 1 ready, Stops 2 and 3 locked with "Clear Stop 1 to unlock.") and the primary button show on one screen, nothing cut off. Tap "I just moved": the demon shrinks, the line is spoken only after a Start tap has unlocked audio, no camera light.
3. **Listening-only run.** Start Stop 3, stand 2 m away and turn the screen away so it cannot be read. Finish all three segments by sound alone. Check you hear: calibration start and result, the intro line, each move name, every countdown, a tone per Unit, "Five." at every 5th Unit, a form line with a bad tone for a deliberate error, "Nice, that one's gone.", seconds-left calls in Sumo hold, a segment result line, and the Stop result sentence. No silence longer than 5 s.
4. **Stop by gesture.** In a low stance raise both hands above the head for 3 s: nothing happens. Stand up, raise both hands for 1 s: "Stop now?" is spoken and shown. Lower the hands and wait 6 s: the Segment continues. Raise again twice within 5 s: the Session ends with the acknowledgement.
5. **Stop by tap.** Tap Stop mid-segment: immediate Stop result, acknowledgement spoken, camera light off after "Back to the map".
6. **Out of frame for 60 s.** Walk out of the frame in Segment 1. Within about 1 s hear "Paused. Step back in when you're ready." After 60 s hear "No problem. We saved what you did." and see the Stop result with the units counted, "This stop isn't cleared yet. Try it again any time.", no Stamp and the next Stop still locked.
7. **Walk back in.** Step out for 10 s and return: "Welcome back. Three, two, one, go." and the clock resumes (the time left matches).
8. **Punch gate (the go/no-go test).** Open `?debug=1`, tap *Punch test*. Phone about 2 m away, front camera, normal indoor light. Run the gate twice: each run is Test A (30 deliberate alternating punches in a horse stance, 15 per arm, then stand up and raise both hands) and Test B (30 s in a horse stance, swaying and moving the arms without extending them). Pass needs 27 to 33 in each Test A and at most 1 in each Test B. Write date, phone model, the four counts and the decision into `docs/punch-gate.md`, then set `SECOND_MOVE` once.
9. **Work hours.** In settings put the work window around the current time; the time line shows with hours and minutes. Move the window away: "The demon is resting. It only grows during your work hours." Mark today as a day off: "Day off. The demon is resting." Try an end time before the start: the previous values stay and the near message shows.
10. **Private browsing.** Open in a private tab: the storage message shows and the Session still works.
11. **Layout.** On 390×844 and on a smaller phone (about 360×640) check the three items never overlap the Stop button, demons or Debug panel. Provoke the long cues: step out in Lion steps ("Smaller steps, stay in view.") and raise hands while standing ("Stop now? Raise hands again."). Check the Route map, the Stop result screen with a long sentence, and the Route-cleared screen each fit on one screen.
12. **Performance.** With `?debug=1` the FPS line stays near the Step 1 value while two Small demons are on screen; the phone does not get hot in one Stop.
13. **Network and storage.** On desktop Chrome, open the Network tab: only the model files load. In Application → Local Storage only `exfit.*` keys exist and none contains pose or frame data.
14. **Step 1 still works.** Open `?mode=squat`: the old flow runs as before.
15. **Clear all three Stops in one sitting.** From a clean browser profile, tap "Start: Stop 1" and clear Stop 1 (hear the Tutorial first, 14 s). On the result screen check "Stop stamp earned!", "Next stop unlocked." and the buttons "Next stop" and "Back to the map". Tap "Next stop": **no camera permission prompt appears and the camera light stays on**; Pre-Check and Calibration run again, then Stop 2. Repeat for Stop 3. After the third clear, taking the primary button shows the Route-cleared screen once, then the map with three Stamps and the button "Replay a Stop". Note the total time and compare with the planned totals (about 1.5 min, 1.6 min, 1.8 min of exercise).
16. **Replay a Stop.** With the Route cleared, tap "Replay a Stop", pick Stop 2 and clear it. The result shows "Stamp already earned.", the Stamp date on the map does not change, the Route-cleared screen does not appear again, and the Sitting Demon still shrinks if it had grown. Replay Stop 1: the Tutorial plays again.
17. **Stop early in Stop 2.** Start Stop 2 on a fresh profile that already has Stop 1 cleared. Stop with the gesture during the second Segment. The result acknowledges the Units counted, shows no Stamp and says the Stop is not cleared yet; the map shows Stop 3 still locked and the primary button still reads "Continue: Stop 2". Then clear Stop 2 and confirm Stop 3 unlocks.
18. **Judge flow from a fresh browser profile.** Use a new browser profile (or a private tab with storage allowed) with no earlier visit. Without opening settings: one tap on "Start: Stop 1", answer the camera prompt, and clear all three Stops, using only what the screen and the voice say. Count the taps (the Start tap, the camera prompt once, then "Next stop" twice) and confirm nobody has to read a small text.
19. **Result idle.** On a result screen wait 60 s: the camera light goes off, the screen and buttons stay, "Next stop" asks for the camera again.

Before each commit: `npm test` and `npx vite build --mode development` pass, `.gitignore` does not exclude `.kiro`, and the Kiro journal gets its entry.

---

## Approved design decisions (2026-11-18)

The owner approved all 22 items of the earlier "Design decisions to confirm" list on 2026-11-18. They are recorded here, updated for the Route.

1. **Result sentence at near size (4vh)**, always spoken, because at 8vh it cannot share the screen with the demons and the Stamp (Requirement 21 criterion 3).
2. **The camera stays on during the Stop result screen** for the Raise-hands gesture. It is released on "Back to the map", on leaving the page, or after 60 s idle. "Next stop" keeps the camera running with no new request. This replaces the old "Done" action with "Next stop" and "Back to the map" (Requirement 20 criteria 8, 9).
3. **Hip width is added to Calibration** next to the torso length; the squat baseline fields and the restart rule are unchanged.
4. **A missing torso baseline** makes that Session use Sumo hold (Requirement 1 criterion 3).
5. **The on-screen knees text** during a Segment or pause is "Step back. Show your knees." (Requirement 1 criterion 8).
6. **The step-1 squat page** stays reachable at `?mode=squat`; the default URL is the snack.
7. **The Debug panel** in snack mode appears only with `?debug=1`; the Punch gate lives there, its results are copied by hand into `docs/punch-gate.md`, and `SECOND_MOVE` defaults to `'sumo-hold'`.
8. **The Segment clock pauses during the Stop request** (5 s) and the detector is frozen.
9. **Out-of-frame timing:** the pause starts after more than 1 s of missing landmarks and that first second still counts (at most 1 s per pause); the 3-second welcome-back countdown keeps the clock paused.
10. **The arm check may exceed the 8-second gap;** only that wait is exempt (Requirement 9 criterion 3).
11. **A clean unit converts every Small demon of that move** (up to two), and "Nice, that one's gone." is spoken once.
12. **Short spoken variants** for the two long error texts (`CAMERA_BLOCKED`, `MODEL_FAILED`).
13. **If the first utterance never starts** within 3 s, voice is treated as missing and the near message shows once.
14. **No Last-moved time yet:** the welcome text shows until the first Unit or "I just moved"; the demon grows from the first stored visit.
15. **Finish bonus:** a Stop clear shrinks the demon by 3 in total, also when lion is disabled and only two Segments are planned.
16. **Seconds-left calls** in Sumo hold refer to the Segment time left, not the hold seconds left.
17. **Stopped-Session acknowledgement count** uses the most recent Segment that has at least one Unit.
18. **Placeholder art:** simple SVG shapes. The earlier design had three separate demon drawings; Requirement 24 now asks for ONE shared demon, so that part is replaced (see "Visual placeholders"). The Stamp stays a ring with a geometric lantern, now one design shown per Stop.
19. **The model preloads on the Route map** (no camera), so the Start tap usually goes straight to the camera.
20. **A page that becomes hidden during a Session** ends it as a stopped Session and the Stop result shows when the user returns.
21. **Step-1 calibration defect:** Requirement 2 requires the fix and its regression tests; it is a design item above ("Calibration pose-lost fix") and **its task is to be scheduled when tasks are written**.
22. **Lion step "low"** is judged at the direction change, with one design-added constant `stepTurnFactor = 0.15`.

---

## Design decisions to confirm

New choices made in this revision for the Route. Item 1 changes what the requirements literally say.

1. **Stop 3 with lion disabled would fail the Requirement 4 criterion 9 window.** Two 30-second Segments plus one 8-second gap are 68 s, below the 90 s lower bound (120 s − 30 s). The design adds an optional per-Segment `lionOffSeconds` (45 s for Stop 3's squat and second Segments), which gives 98 s and keeps the lion Segment out as Requirement 4 criterion 5 says. Alternative: keep every Segment at 30 s and change the requirement (a lower target for the lion-disabled case); then the config test for that case would need a different target.
2. **A `targetSeconds` field is added to each Stop config.** Requirement 4 criterion 1 does not list it; without it the validation test cannot read its target from the data. The shared flow never reads the field.
3. **The Route map body text is smaller than near size.** The time line is 3vh and the Stop rows are 2.5vh (the three Stops with name, state, lock hint and Stamp column cannot fit on 390×844 at 4vh). Buttons and the "I just moved" label stay at 4vh or more. Alternative: scroll the map, which Requirement 18 criterion 10 does not allow.
4. **A Stop clear does not require any Unit.** The clear means every planned Segment ran to the end (Glossary), so a user who stands still through every Segment would earn a Stamp. The demon still shrinks only when at least one Unit was counted. Alternative: also require at least one Unit in each Segment.
5. **The Tutorial is 14 s** (4.5 s, 4.5 s, 5.0 s), plus a 3 s intro slot. Stop 1 then plans at 82 s, 8 s under the 90 s upper bound. The Tutorial does not pause when the user leaves the frame, because it needs no pose.
6. **A page hidden before the first Segment** (while loading, Pre-Check or Calibration) also ends the Session as stopped, with 0 Units, so nothing changes and the user sees "That's okay. Come back whenever you like." when returning. Requirement 9 criterion 10 says "during a Session", and a Session starts at the tap.
7. **Progress is stored as one map** `{ stopId: firstClearDate }` under `exfit.progress` (version 2). The unlocked Stops and the route-cleared flag are derived, so a clear and its Stamp cannot disagree, and a cleared Stop can never be locked.
