# Design Document: Exorcism Snack

## Overview

The exorcism snack is build-order step 2: a three-Stop temple fair map the user can play by listening only, plus a boss (the Sitting Demon) that grows with the time since the user last moved with us, counted only inside the user's own work hours. Stop 1 (about 1 minute) is also the tutorial, Stop 2 (about 1.5 minutes) adds the Second move, and Stop 3 (about 2 minutes) is the original three-move snack. Clearing a Stop unlocks the next one at once, so a judge can clear the whole map in one sitting.

The design adds a layer on top of the verified squat counter. It does **not** rewrite it. These existing modules are reused and keep their behaviour: `CameraManager` (one additive getter), `PoseLandmarkerLoader`, `EMASmoother`, `PreCheckHandler`, `CalibrationEngine` (extended, plus the Requirement 2 fix), `RepCounter`, `FormChecker`, `VisibilityGuard`, `status-bus.js`, `messages.js` (extended), `DisplayLayer` (extended), `DebugPanel` (extended) and `Config` (extended). The squat counting rules are not restated here; they are referenced by Squat_Counter_Spec requirement number.

The page is still one vanilla-JavaScript module graph served by Vite, with every `.js` source file flat in `app/` (the privacy scan and the wiring tests read that one directory, so a sub-folder would escape them).

Nothing of this spec exists in code yet. Every module named below except the ones listed as existing in the table of changes is **new and not yet written**.

Key design choices, each explained in its own subsection:

| Question | Decision |
|---|---|
| Map config and Stops | `stops.js` holds the Map config as **data only**: place, demon, art keys, marker position, fallback colour, Segments, and the lion-off replacement move of each lion Segment. One shared `SessionRunner` runs any Stop from its config. `stop-plan.js` (pure) resolves the move ids and computes planned totals. No code path names a Stop. |
| Progress and the clear rule | `classifySession()` decides, in one place, whether a Session is a Stop clear (every Segment ran to the end and counted at least one Unit). `map-progress.js` is a pure reducer `(state, event, mapConfig) → { state, effects }` that stamps and unlocks only on a clear. Only a map `{ stopId: firstClearDate }` is persisted; unlocked Stops and the map-cleared flag are derived. |
| Top-level flow | New `SnackApp` screen machine (FairMap → Starting → PreCheck → Calibration → Session → StopResult → next Stop or FairMap, plus MapCleared). `PhaseController` keeps its three pipeline phases; the existing `counting` slot is left to `SessionRunner` instead of `CountingHandler`. |
| Step-1 squat page | Still works, unchanged, at `?mode=squat`. |
| Moves | One `MoveDetector` interface, four implementations. Detectors are pure: no DOM, no audio, no clock reads. |
| Event flow | `SessionRunner.step()` **returns an array of events**. `SnackApp.dispatch()` hands the array to four consumers in a fixed order. No pub/sub bus. |
| Time and demon | Pure functions in `demon-time.js`; every time is a parameter. |
| Storage | `storage.js` is the only file that mentions `localStorage`. Schema version 2. |
| Audio | `voice-policy.js` (pure rules) + `voice.js` (speechSynthesis adapter) + `tone.js` (Web Audio). One pure `audio-director.js` table maps every event to sound. |
| Art | The owner's finished art, prepared once by `scripts/prepare-art.mjs` (`sharp`, WebP, 13 files, about 1.1 MB) into `public/art/`, named by a generated `art-manifest.js`. `art-loader.js` preloads and decodes it; a missing file falls back to a plain colour and a text name, so play is never blocked. Map markers use the existing `mapLandmarkToCanvas` cover mapping. Provenance is in `docs/art-sources.md`. |

### What this design does not cover

Out of scope as in the requirements: two-device sync, the 15-minute Station sessions, animated demon art and summon/convert animation art (this step shows the owner's finished art as static images), web push, other languages, streaks and day counts, Apple Health. The Punch gate is a hands-on test; this design provides the Punch test mode that the test needs, and the numbers it records.

---

## Architecture

### Top-level state machine and app structure

Today `main.js` starts everything on `DOMContentLoaded`: load model, ask for camera, start the loop, advance to `precheck`, and the flow never ends. The snack needs a Temple Fair Map first, a Stop result screen last, a way to chain Stops without asking for the camera again, and a way back.

```mermaid
stateDiagram-v2
    [*] --> FairMap : page load, no camera, model preloads
    FairMap --> FairMap : I just moved tap, settings, replay picker
    FairMap --> Starting : primary button or unlocked Stop tap
    FairMap --> Starting : Punch test tap, debug only
    Starting --> FairMap : camera denied or model failed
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
    Session --> StopResult : cleared, not cleared, stopped, auto-ended, error
    Starting --> StopResult : page hidden, stopped with 0 Units
    PreCheck --> StopResult : page hidden, stopped with 0 Units
    Calibration --> StopResult : page hidden, stopped with 0 Units
    Session --> StopResult : page hidden, stopped Session
    PunchTest --> FairMap : test ended, camera released
    StopResult --> StopResult : 60 s idle, camera released, buttons stay
    StopResult --> PreCheck : Next stop tap or gesture, camera stays on, no new camera request
    StopResult --> Starting : Next stop after idle release or page hide, camera requested again
    StopResult --> FairMap : Back to the map, camera released
    StopResult --> MapCleared : first Map clear, after Next stop or Back to the map action
    MapCleared --> FairMap : Back to the map, camera released
```

Reading the diagram:

- **Start tap** on the Temple Fair Map (primary button or an unlocked Stop) goes to `Starting`. The audio unlock runs inside that tap.
- **Next stop** from `StopResult` goes straight to `PreCheck` with the camera stream kept. It skips `Starting` only while `CameraManager.isStreaming` is true. If the camera was released (60 s idle, or the page was hidden), the same tap goes through `Starting` and asks again; the tap handler makes this allowed.
- **Pre-Check and Calibration run again** for every Stop (Requirement 9 criterion 1). With the user already in frame they pass quickly.
- **MapCleared** is shown after the user takes the action of the primary button on the `StopResult` of the Stop clear that completes the Map clear (Requirement 21 criterion 9). That Stop is the last unlocked one, so no next Stop exists and the primary button is "Back to the map". The unlock order means the last first-clear is always Stop 3, so the path is `StopResult → MapCleared → FairMap`.
- **Page hidden** during a Session (any state from `Starting` to the last Segment) ends it as a stopped Session. `CameraManager` has already released the camera on `visibilitychange`. Before the first Unit the Session has 0 Units, so it changes nothing and shows "That's okay. Come back whenever you like." The `StopResult` is shown when the user returns.
- **Calibration → PreCheck** is the restart of Squat_Counter_Spec Req 3.5. Requirement 2 extends it to the case where no pose is detected at all (see "Calibration pose-lost fix").

**Screens and owners.** `SnackApp.screen` is the new top-level value. It is separate from `PhaseController.currentPhase`, which keeps describing only the camera pipeline.

| `SnackApp.screen` | `PhaseController.currentPhase` | Driven by |
|---|---|---|
| `fair-map` | `loading` (reset) | `SnackApp` intents (start, I just moved, settings, replay picker) |
| `starting` | `loading` | `SnackApp.startAsync()` waits for model and, when not streaming, camera, and in parallel for the Stop's art (with a 4 s timeout, never blocking) |
| `precheck` | `precheck` | existing `PreCheckHandler` (unchanged) |
| `calibration` | `calibration` | existing `CalibrationEngine` (extended and fixed) |
| `session` | `counting` | `SessionRunner` (new) in the `counting` slot's place; its own sub-phases are `intro`, `tutorial` and the Segment phases |
| `punch-test` | `counting` | `PunchTestRunner` (new, debug only) |
| `results` | `counting` (frozen) | `SnackApp`; the camera stays on for the Raise-hands gesture until a release rule fires |
| `map-cleared` | `counting` (frozen) | `SnackApp`; no camera use, the camera is already released or is released on leaving |

**How `PhaseController` and `main.js` change.**

`PhaseController` gets two additive members and no behavioural change:

```js
aspect: 1,                    // video width / height, set by main.js each frame; read by CalibrationEngine
reset() { this.currentPhase = 'loading'; this.baseline = null; setCoach(''); }
```

In snack mode `main.js` registers only `precheck` and `calibration` handlers. The `counting` slot stays `null`, so `PhaseController.onFrame()` does nothing in that phase and `SnackApp` sends the frame to `SessionRunner` itself. When `CalibrationEngine._finalize()` calls `PhaseController.advance('counting')`, `SnackApp.tick()` notices the phase change, resolves the Stop's Segments (see "Map config, Stop configuration and the shared SessionRunner") and starts the Session. That keeps `CalibrationEngine`'s flow, `CountingHandler` and `PhaseController.advance()` untouched.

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
  if (mode === 'snack') SnackApp.onPoseFrame(smoothedLandmarks, now);   // goes to PhaseController.onFrame or SessionRunner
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
| `config.js` | add keys `lowStanceThreshold`, `punchExtendThreshold`, `punchRetractThreshold`, `punchRepeatMs`, `stepWidthFactor`, `stepTurnFactor`, `artEnabled` | existing keys unchanged |
| `debug-panel.js` | add `THRESHOLD_SPECS` rows, optional extra live lines, Punch gate buttons | existing lines/specs unchanged |
| `display-layer.js` | new `render()` branch when `state.snack` is present, new `visibilityForScreen()`, `bindControls()` | legacy branch unchanged |
| `messages.js` | new entries, optional `spoken` and `screen` fields, builders | existing entries keep `text` and `distance` |
| `main.js` | mode switch, `SnackApp` calls | legacy `init()` body moved into `initSquatMode()` |
| `index.html` | new hidden containers, the full-screen art stage, CSS for snack screens and the text panels, `viewport-fit=cover` | legacy elements and CSS unchanged |
| `package.json`, `.gitignore` | add `sharp` (exact version, `devDependencies`) and the script `"prepare-art": "node scripts/prepare-art.mjs"`; add `.art-preview/` to `.gitignore` (`.kiro` and `public/` stay tracked) | existing scripts and dependencies unchanged |
| `privacy.test.js`, `wiring.test.js`, `messages.test.js` | see Storage and Fit estimator | |

### Map config, Stop configuration and the shared SessionRunner

**`stops.js` holds data only.** No imports, no functions, no branches: a frozen array. A new Stop, a reordered Map config, a retimed Segment, a new background or a moved marker is an edit to this file and nothing else (Requirement 4 criterion 4). Art is named by key (`bg_plaza`), never by path; the path lives in the art manifest (see "Art pipeline").

```js
// stops.js
export const FAIR_MAP_FALLBACK_COLOUR = '#2a1d14';   // dark brown, used when bg_fairmap cannot load (Requirement 24 criterion 12)

/** Stop config (Requirement 4 criterion 1):
 *  id, placeName, demonName, colour (fallback colour), tutorial (boolean), intro (spoken, <= 10 words),
 *  art: { background, demon, stamp }  keys of the art manifest,
 *  marker: { cx, cy, r }              fractions of bg_fairmap: centre x, centre y, radius as a fraction of the image WIDTH,
 *  targetSeconds                      design addition, read only by the config validation test (Requirement 4 criterion 9),
 *  segments: ordered [{ move: 'squat'|'second'|'lion', seconds, replaceWhenLionOff? }]
 *     replaceWhenLionOff: required on every 'lion' Segment; the move id that takes its place when lion is disabled. */
export const MAP_CONFIG = Object.freeze([
  { id: 'stop-1', placeName: 'Temple Plaza', demonName: 'Sitting Demon', colour: '#3a2a52', tutorial: true,
    art: { background: 'bg_plaza', demon: 'demon_sitting', stamp: 'stamp_gong' },
    marker: { cx: 0.511, cy: 0.574, r: 0.061 },
    intro: 'Stop one. The Sitting Demon.', targetSeconds: 60,
    segments: [ { move: 'squat', seconds: 30 }, { move: 'squat', seconds: 30 } ] },
  { id: 'stop-2', placeName: 'Troupe Ground', demonName: 'Phone-Scroll Demon', colour: '#3b2a1e', tutorial: false,
    art: { background: 'bg_troupe', demon: 'demon_phone', stamp: 'stamp_drum' },
    marker: { cx: 0.461, cy: 0.359, r: 0.057 },
    intro: 'Stop two. The Phone-Scroll Demon.', targetSeconds: 90,
    segments: [ { move: 'squat', seconds: 45 }, { move: 'second', seconds: 45 } ] },
  { id: 'stop-3', placeName: 'Lion Dance Stage', demonName: 'Night-Owl Boss', colour: '#4a1f1f', tutorial: false,
    art: { background: 'bg_lionstage', demon: 'demon_nightowl_boss', stamp: 'stamp_lion' },
    marker: { cx: 0.649, cy: 0.151, r: 0.056 },
    intro: 'Last stop. The Night-Owl Boss.', targetSeconds: 120,
    segments: [ { move: 'squat', seconds: 30 },
                { move: 'second', seconds: 30 },
                { move: 'lion', seconds: 30, replaceWhenLionOff: 'squat' } ] },
]);   // each object, art, marker and segments array is frozen too
```

The marker numbers are the starting values of Requirement 24 criterion 6. The owner refines them in a hands-on check (decision 21), which is a data edit in this file.

`stops.js` also exports `FALLBACK_MAP`, a frozen copy of the Stop 1 entry alone, used only when `validateMap(MAP_CONFIG)` fails at load (Requirement 26 criterion 7). Every intro line has 5 words (limit 10, Requirement 4 criterion 8). The Sitting Demon is the demon of Stop 1: the map's growing demon and the Stop 1 demon both use the art key `demon_sitting`, and a test asserts that the map view reads that key from the Stop 1 config instead of a second constant (Requirement 24 criterion 2).

**`stop-plan.js` (pure)** turns a Stop config into what runs:

```js
resolveSegments(stop, { secondMove, lionEnabled }) -> ResolvedSegment[]
// ResolvedSegment = { moveId: 'squat'|'second'|'lion', detectorId: 'squats'|'punch'|'sumo-hold'|'lion', seconds }
validateMap(mapConfig) -> { ok: boolean, problems: string[] }               // Requirement 4 criterion 8
plannedTotalMs(stop, { lionEnabled }) -> number                              // Requirement 4 criterion 9
STOP_TOLERANCE_MS = 30000; GAP_PLANNED_MS = 8000; TUTORIAL_PLANNED_MS        // from snack-constants.js
```

`resolveSegments` rules, in order: (1) when `lionEnabled` is false, replace the move of every `'lion'` Segment by its `replaceWhenLionOff` move and keep its seconds; (2) map `'squat'` to `'squats'`; (3) map `'second'` to `secondMove`, which is `chooseSecondMove(SECOND_MOVE, baseline)` computed once when Calibration ends (Requirement 4 criterion 6); (4) map `'lion'` to `'lion'`. The result is fixed for the whole Session. With lion disabled Stop 3 runs squats, the Second move, squats: three 30-second Segments, still a three-Segment boss Stop that differs from Stop 2 (Requirement 4 criterion 5), and the coach lines name no lion move, because every spoken and shown line is built from the resolved list, never from the config. There is no "lion off" seconds value anywhere.

`validateMap` reports a problem when: a move id is not one of the three; `seconds` is not a positive finite number; a Stop has no Segment; a Stop id or demon name is missing or duplicated; a place name is missing or duplicated; a fallback colour is missing or not `#rrggbb`; an intro is missing or has more than 10 words; a background, demon or Stamp art key is missing; a marker is missing, has a coordinate outside 0 to 1, or has a radius outside (0, 0.5]; a `'lion'` Segment has no `replaceWhenLionOff` or one that equals `'lion'`; or the planned total, computed for **both** `lionEnabled` values, is outside `targetSeconds ± 30 s`. It does **not** check that the art files exist: a missing file must not block play, so that check belongs to the art test (Requirement 4 criterion 8, Requirement 24 criterion 17).

`plannedTotalMs(stop, { lionEnabled }) = (stop.tutorial ? TUTORIAL_PLANNED_MS : 0) + Σ resolved seconds × 1000 + GAP_PLANNED_MS × (resolved count − 1)`. The Second move (punches or Sumo hold) has the same seconds either way, and the lion replacement keeps its seconds, so the total depends on neither `secondMove` nor `lionEnabled` for the shipped data.

**One shared flow, no per-Stop code.** `SessionRunner` takes `{ stopId, intro, tutorial, plan, baseline }`. `stopId` is only copied into the Session summary; no branch reads it. The only things that differ between Stops are the data fields above. Two guards keep this true: a static scan fails when any source file other than `stops.js` contains a Stop id, place name or demon name literal (tests may), and a test runs all three shipped Stop configs through the same `SessionRunner` with synthetic detectors (Property 18).

**Count targets replace the time budget (owner, 2026-11-25; Requirement 4 criterion 9).** Stop configs give each Segment a `target` (5+5, 6+3, 6+3+6) and no `targetSeconds`. `resolveSegments` adds `seconds: SEGMENT_MAX_SECONDS` (60) to every Segment. `SessionRunner` keeps `rem[i]` = hits left in Segment i; a counted Unit first removes a lazy imp (`lazy-imps.js`, pure: over 6 s idle → one imp, one per 6 s, at most 3, cleared at Segment end, rest and pause), otherwise takes 1 from `rem[i]`. The demon HP is Σ `rem`. 4 s without a Unit: `taunt` ("Tired already?"), `rem[i] + 1`, at most 3 per Segment. HP 3 after a hit: "Last three!" once. A Segment ends when `rem[i]` is 0 or its 60 s clock runs out (then `rem[i]` is set to 0, no blame); a `rest` phase of `REST_MS` (15 s, "Rest" and a countdown, no counting) follows every Segment but the last. `plannedTotalMs` is now the longest run: tutorial + 60 s per Segment + 15 s per rest. The table below is the earlier time budget and no longer applies.

### Game feel (owner's game feel v3, 2026-11-26)

Feedback only: the counting rules, thresholds and privacy rules are unchanged, and a rep off the beat counts like any other.
- **Drum guide** (`rhythm.js`, pure): during a squat Segment a `drum` tone sounds at the end of each beat cycle (default 3.0 s). A ring under the Apprentice fills on "Down" and empties on "Up". Sumo hold keeps its charge ring and has no drum.
- **Perfect / Good**: RepCounter counts a rep when the user stands up again, so `judgeRep` compares the count time with the nearest drum hit (cycle end) instead of the bottom of the squat: within ±0.6 s it is Perfect (gold "-1 Perfect!", `perfect` tone, bigger shake and more sparks), otherwise Good. There is no miss.
- **Adaptive pace** (`adaptPace`): three reps all slower than the beat slow it by 0.3 s (max 4.0 s); three all faster speed it up by 0.2 s (min 2.4 s); the beat restarts at that rep.
- **Hit juice** (`display-layer.js` `hitJuice`): 70 ms hit-stop and white flash, flinch to 0.92, screen shake 6 px (Perfect 10 px) for 120 ms, gold sparks and red firecracker-paper confetti, "-1"; `drumroll` at combo 5 and 10; every rep is counted aloud.
- **Finisher**: the hit that takes the demon to 0 HP plays the `finisher` tone, a big burst and "Demon down!" while the demon spins and shrinks away; the result screen follows 1.6 s later.
- **First time** (no Stop cleared yet, tutorial Stop): during Tutorial step (b) the coach appears large with "Watch me" and dips twice; the first Segment opens with "Your turn, one squat", and that first rep is always a Perfect.

### Fight spectacle (owner's game feel v3 section 8, 2026-11-26)

Original art only (record 16). Counting, clearing and privacy rules are unchanged, and being hit lets the demon regain 1 HP, sharing the cap of 3 per Segment with taunts. (2026-11-29: the Apprentice now also loses 1 of 5 HP per uncountered hit or 8 s without movement and can be knocked out; a K.O. offers "Try again" with no blame and does not clear the Stop. See `player-hp.js`.)
- **VS intro**: shown during the existing 3 s intro slot (Apprentice from the left, the Stop demon from the right, gold "VS", name plates); each Segment start shows "Round N — Fight!" with a drum hit.
- **Qi and "醒獅破 Lion Burst"** (`fight.js`, pure; Qi kept in `SessionRunner`): +1 per counted rep, +2 for a Perfect (the caller passes it in with `bonusQi`) or a Counter, full at 8. When full, the next Sumo hold fires the special, or the next rep on a Stop without Sumo. The special takes 3 HP from the current Segment (never below 0), clears the lazy imps and plays a 1.6 s cinematic with `fx_lion_blast` and `fx_hit_spark`. "千斤墜 Iron Anchor" shows small at combo 5.
- **Demon attacks**: every 8 s of Running (5 s in boss phase 2) a 1.5 s wind-up (red glow, "!"). A rep during it is a Counter (attack cancelled, +2 Qi, upgraded hit); otherwise the Stop's projectile (`art.projectile` in `stops.js`) flies at the Apprentice, who flinches. The timer restarts after a pause or Stop request.
- **Boss phase 2**: the last Stop of the map order is the boss (no Stop id in code). At half HP: "Phase 2!", red tint, background 30% darker, faster attacks.
- **Hits**: `fx_hit_spark` and `fx_slash` (±20° random) on each rep; Perfect and Counter add impact frames (white, then black silhouette), speed lines and a 4% zoom punch. Combo ranks: 3 Good, 5 Great, 8 Awesome, 12 Legend!.
- **Finish**: the finisher shows "Exorcised!" before the stamp screen.

**Duration budget per Stop.** Planned totals use the Requirement 4 criterion 9 formula (the tutorial planned length, the sum of Segment seconds, 8 s per gap between two consecutive Segments). The real run adds what the shared flow actually spends: `INTRO_SLOT_MS = 3000` for the spoken intro line, the 6 s lead-in of every Segment (2.5 s announce, 3 × 1 s countdown, 0.5 s go) including the first, and no pause. Requirement 9 criterion 7 limits the real run to the planned total plus 30 s.

| Stop | Tutorial | Segment seconds | Gaps (8 s each) | Planned total | Target ± 30 s | Window | Real run, no pause | Limit (planned + 30 s) |
|---|---|---|---|---|---|---|---|---|
| Stop 1 Temple Plaza | 14 s | 30 + 30 = 60 s | 1 × 8 = 8 s | **82 s** | 60 s | 30–90 s | 3 + 14 + 2 × (6 + 30) = 89 s | 112 s |
| Stop 2 Troupe Ground | none | 45 + 45 = 90 s | 1 × 8 = 8 s | **98 s** | 90 s | 60–120 s | 3 + 2 × (6 + 45) = 105 s | 128 s |
| Stop 3 Lion Dance Stage, lion enabled | none | 30 + 30 + 30 = 90 s | 2 × 8 = 16 s | **106 s** | 120 s | 90–150 s | 3 + 3 × (6 + 30) = 111 s | 136 s |
| Stop 3 Lion Dance Stage, lion disabled | none | 30 + 30 + 30 = 90 s (squat, second, squat) | 2 × 8 = 16 s | **106 s** | 120 s | 90–150 s | 3 + 3 × (6 + 30) = 111 s | 136 s |

Margins: Stop 1's planned total is 8 s under its upper bound (90 s); lengthening the tutorial to its 20 s maximum gives 88 s, still inside. Stop 3 is the same 106 s with and without lion, 16 s above its lower bound (90 s), so the validation test passes for both values of `lionEnabled` with the data as shipped and needs no second seconds value. A mutation check (replacing a lion-off move by a Segment with other seconds) turns the validation test red.

### Progress model (`map-progress.js`)

Pure. No clock, no storage, no DOM.

```js
// Persisted state: the one source of truth. A Stop is cleared iff it has an entry; the entry IS its Stamp.
ProgressState = { cleared: { [stopId: string]: 'YYYY-MM-DD' } }          // local date of the Session start of the FIRST clear

// Derived, never stored:
derive(state, mapConfig) -> {
  clearedIds: string[],          // Stop order
  unlockedIds: string[],         // Stop 1, every Stop whose predecessor is cleared, and every cleared Stop
  stamps: { [stopId]: 'YYYY-MM-DD' },
  mapCleared: boolean,           // every Stop id of the Map config is cleared
  nextStopId: string | null,     // lowest-numbered Stop that is unlocked and not cleared
}
canStart(state, mapConfig, stopId) -> boolean                              // stopId is unlocked
primaryAction(state, mapConfig) -> { kind: 'start'|'continue'|'replay', stopId: string|null, label: string }

reduceProgress(state, event, mapConfig) -> { state, effects }
// event   = { type: 'sessionEnded', stopId, outcome: 'cleared' | 'notCleared', dateKey }
// effects = { newStamp: boolean, stampAlreadyEarned: boolean, unlockedStopId: string | null, mapJustCleared: boolean }
```

**The clear rule lives in one pure function, `classifySession(summary)` in `snack-data.js`** (Glossary: Stop clear, Not-cleared Session):

```js
classifySession(summary) -> { outcome: 'cleared' | 'notCleared',
                              kind: 'cleared' | 'stopped' | 'segmentMissed',
                              countedSegments: number }
// summary.segments = [{ units, completed }]  one entry per PLANNED Segment (a Segment that never started has units 0, completed false)
// allCompleted  = every planned Segment is a Completed segment
// everyCounted  = every planned Segment has units >= 1
// cleared       = allCompleted && everyCounted
// kind          = cleared ? 'cleared' : allCompleted ? 'segmentMissed' : 'stopped'
// countedSegments = number of Segments with completed && units >= 1   (used by the shrink rule)
```

`kind: 'segmentMissed'` is a Session in which all Segments ran to the end but at least one counted no Unit (Requirement 20 criterion 11); `kind: 'stopped'` is every other end without a clear (gesture, tap, auto-end, page hidden, error, Requirement 20 criterion 1). Both give `outcome: 'notCleared'`, are saved and acknowledged, and neither is ever called a failure.

**Rules of `reduceProgress`** (every row is one test case or part of a property):

| Event | Condition | New state | Effects |
|---|---|---|---|
| `cleared` | Stop unlocked and not yet cleared | add `cleared[stopId] = dateKey` | `newStamp`; `unlockedStopId` = next Stop in the Map config if it was locked, else `null`; `mapJustCleared` = the add completes the set of Stop ids |
| `cleared` | Stop already cleared (replay) | unchanged, **the stored date never changes** | `stampAlreadyEarned` |
| `notCleared` | any | unchanged | all false |
| any | Stop id unknown or Stop locked | unchanged | all false |

- **Unlock rule.** Clearing Stop N makes Stop N + 1 unlocked in `derive` immediately, in the same reducer call (Requirement 5 criterion 1). Unlocking is a derived property of the cleared set, so a cleared Stop can never be locked again and the order of events cannot matter.
- **Replay.** Any unlocked Stop can be replayed any number of times (Requirement 5 criterion 6). A replay that ends in a Stop clear changes no progress state and shows "Stamp already earned." The Sitting Demon still shrinks per Session as the shrink rule says, because shrinking is a separate step (see below).
- **Not-cleared Session** (either kind): `reduceProgress` is a no-op. The rest of `finishSession` still records the Units, updates the Last-moved time and shrinks the demon, and the Stop result screen acknowledges the Units. A `segmentMissed` Session with all Segments run to the end gets no Stamp and no unlock, because the Stamp is the clear.
- **Map cleared flag.** `derive(...).mapCleared` is true exactly when every id of the Map config is a key of `cleared`. `mapJustCleared` is true once, for the event that adds the last missing Stop, so the Map-cleared screen appears only at the first Map clear and never for replays (Requirement 22 criterion 3).
- **Stamp is the clear.** Because one map entry is both the clear and the Stamp, a Stamp cannot exist without a clear and a clear cannot exist without a Stamp.

**`finishSession` (in `snack-data.js`) composes the bookkeeping** for one ended Session:

```js
finishSession(data, summary, mapConfig, nowMs, dateKey) -> { data, effects, classification }
// summary = { stopId, segments: [{ move, units, completed }], formErrors, converted, endReason, ... }
```

Steps: (1) `classifySession(summary)`; (2) `reduceProgress(data.progress, { type:'sessionEnded', stopId, outcome, dateKey })`; (3) when total Units ≥ 1: `shrink(demon, sessionShrinkSteps(classification, planned))` and set Last-moved to `nowMs`; (4) when total Units is 0: demon and Last-moved unchanged; (5) always append the summary, capped at 30. `sessionShrinkSteps` returns `FINISHED_SESSION_SHRINK_TOTAL` (3) when the outcome is `cleared`, otherwise `countedSegments × SEGMENT_SHRINK_STEPS`. **Only a Completed segment that counted at least one Unit shrinks the demon** (approved item 26; Requirement 21 criterion 4 now states the same rule). `planned` is the resolved Segment count, so Stop 3 with lion disabled is still three Segments and shrinks by 3 on a clear.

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
- **Stop clear.** The runner only reports what happened: the Session end carries `segments: [{ move, units, completed }]` for every planned Segment and the `endReason`. `classifySession()` (see "Progress model") turns that into the outcome: a Stop clear needs every planned Segment to have run to `SegmentEnd` **and** counted at least one Unit. A Session that reaches `Finished` with a zero-Unit Segment is therefore `notCleared` (kind `segmentMissed`), and every end through `Stopped` is `notCleared` (kind `stopped`). The runner holds no clear rule of its own.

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
| `sessionEnd{reason}`, `results`, `stamp`, `unlocked`, `mapCleared`, `justMoved`, `runtimeError` | `SnackApp` | end of flow and progress |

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
    Disp -->|session end| Fin[finishSession + map-progress]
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
| `stops.js` | data | the Map config (Stop configs); nothing else |
| `stop-plan.js` | pure | `resolveSegments`, `validateMap`, `plannedTotalMs` |
| `map-progress.js` | pure | the progress reducer, `derive`, `canStart`, `primaryAction` |
| `map-view.js` | pure | the Temple Fair Map view model: marker pixel positions (`markerToStage`, built on `mapLandmarkToCanvas`), marker states, Stop labels, next-Stop portrait, Sitting Demon slot and `mapDemonScale`, primary button, texts |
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
| `snack-art.js` | pure | code-drawn shapes only (lock, gear, Raise-hands hint, Tutorial illustrations, fallback shape) and `artView(key, status, fallback)` |
| `art-manifest.js` | data (generated) | art key → `/art/...webp` path, pixel size, bytes, kind, `p99Luma`; written by the preparation script |
| `art-limits.js` | data | `ART_BUDGET_BYTES` and the pixel caps per kind, shared by the script and the art test |
| `art-loader.js` | I/O | preloads and decodes art, one status per key, `whenReady` with a timeout |
| `scripts/prepare-art.mjs` | dev tool (outside the flat `app/*.js` set) | one-off, re-runnable art preparation with `sharp`; writes `public/art/` |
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
entryView(data, nowMs) -> { size, scale, kind: 'welcome'|'day-off'|'resting'|'time', hours, minutes }   // the Temple Fair Map's demon and time line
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
export const SEGMENT_SHRINK_STEPS = 1;         // per Segment that counted at least one Unit
export const FINISHED_SESSION_SHRINK_TOTAL = 3; // per cleared Stop, including replays
export const DEMON_SCALE_BASE = 1.0, DEMON_SCALE_PER_STEP = 0.2;
export const DEFAULT_WORK_START_MIN = 540, DEFAULT_WORK_END_MIN = 1080, DEFAULT_DAYS_OFF = [0, 6];
export const SETTINGS_STEP_MIN = 30;
```

`sessionShrinkSteps(classification, planned)` returns `FINISHED_SESSION_SHRINK_TOTAL` when the outcome is `cleared` and `classification.countedSegments * SEGMENT_SHRINK_STEPS` otherwise, where `countedSegments` is the number of Segments that ran to the end **and** counted at least one Unit. Shrink and growth results can be fractional (decimals are allowed by the Glossary). `planned` is the resolved Segment count of the Stop (Requirement 4 criterion 10), so no number of Segments is fixed in code. Shrinking and the clear rule use the same "counted" idea: a Segment that ran to the end with zero Units neither clears the Stop nor shrinks the Sitting Demon (approved item 26).

**Temple Fair Map text selection** (`entryView`), first match wins: no stored record at all → `welcome`; day off → `day-off`; outside work hours → `resting`; otherwise `time` with `formatElapsed(workElapsedMs(lastMovedMs, nowMs, settings))`. When no Last-moved time exists but a record does (the user opened the app before but never trained), the text stays `welcome` and the demon grows from the stored `updatedAtMs` (decision 14).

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

`Summary = { date, stopId, units: number[], formErrors: { knees, shallow }, converted, outcome: 'cleared' | 'stopped' | 'segmentMissed', second }` (integers and strings only; `units` has one entry per planned Segment). `RETIRED_KEYS = ['exfit.stamps']` (the version 1 key, never written by shipped code).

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

The violation message is unchanged, so the existing planted-violation test (`bad('main.js', 'localStorage.setItem(1,2)')` contains `"localStorage"`) still passes without edit. `sessionStorage`, `indexedDB`, `toDataURL`, `toBlob`, `captureStream`, `ImageCapture`, `SpeechRecognition`, the network patterns and the microphone patterns stay forbidden in every file, `storage.js` included. New tests in the same file: `storage.js` exists and mentions `localStorage` exactly where expected; a planted `localStorage` in `storage.js` is **not** flagged; a planted one in `snack-app.js` **is** flagged; a planted `sessionStorage` in `storage.js` **is** flagged; map progress and per-Stop Stamps are accepted by the allow-list, and landmark-like keys are rejected (Requirement 7 criterion 8).

**Extensions to `wiring.test.js`** (additions only): (a) every new text-bearing element id is looked up only in `display-layer.js`; the button ids too, because `bindControls()` lives there; (b) the assignment-scan regex lists the new ids and element variable names; (c) `speechSynthesis` appears only in `voice.js`; (d) `AudioContext` and `webkitAudioContext` appear only in `tone.js`; (e) `Date.now(` appears only in `snack-app.js`; (f) `performance.now(` and `Date.now(` do not appear in the pure modules (`stop-plan.js`, `map-progress.js`, `map-view.js`, `demon-time.js`, `snack-data.js`, `frame-metrics.js`, the four detectors, `gesture-detector.js`, `segment-clock.js`, `session-runner.js`, `small-demons.js`, `audio-director.js`, `voice-policy.js`); (g) `main.js` imports `snack-app.js` and calls `SnackApp.tick(` and `SnackApp.onPoseFrame(`; (h) every `type: '...'` string emitted in `session-runner.js`, the detectors and `snack-app.js` is a member of `SESSION_EVENT_TYPES`; (i) `stops.js` has no `import`, no `function` and no `=>` (data only), and no other file than `stops.js` contains a Stop id, place name or demon name literal; (j) `CameraManager.start(` is called only inside `snack-app.js` and only after an `isStreaming` check; (k) `new Image(` appears only in `art-loader.js`; (l) the string `/art/` appears only in `art-manifest.js` (and in tests), so no file builds an art path by hand; (m) no `app/*.js` file imports `sharp`; (n) `map-view.js` imports `mapLandmarkToCanvas` and contains no `Math.max(` cover formula of its own.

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
| `results` | none | the Coach sentence (normal); for a `segmentMissed` Session the acknowledging line "Nice moving! Do every move once to clear this stop." first, then the sentence (two normal lines, in order) |
| `stamp` | stamp | "Stop stamp earned!" (normal) |
| `unlocked` | none | "Next stop unlocked." (normal) |
| `mapCleared` | stamp | the Map-cleared line (normal, exempt from 10 words) |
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

The second tap is ignored while `screen` is not `fair-map` or `results`. A Session started by the Raise-hands gesture on the result screen (Requirement 8 criterion 8) calls the same function without a click: it skips steps 1 and 2 because audio is already unlocked from the first tap of the page visit, and speaks the first line through `Voice.speak`.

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

**Punch test mode.** Reachable only from the Debug panel: the panel (visible with `?debug=1`) has a "Punch gate" section with buttons *Test A*, *Test B* and *Reset gate*; the Temple Fair Map in debug mode shows a small *Punch test* button that performs the same unlock-then-camera sequence as Start. After Pre-Check and Calibration, `PunchTestRunner` replaces `SessionRunner` and drives a bare `PunchDetector` with no demons, no voice lines and the count tone only. The Segment screen shows the name "PUNCH TEST", the live count and a timer. Test A ends when the tester stands up and raises both hands (the standing rule makes this safe in a horse stance). Test B ends after 30 s with a short tone. After each test the Debug panel shows a table: `Run 1: A 29, B 0, pass`, the current decision and the numbers to copy by hand into `docs/punch-gate.md` (date, phone model, counts, decision). **Results are not persisted by the app:** the Requirement 7 allow-list has no key for them (decision 7). The test ends by releasing the camera and returning to the Temple Fair Map.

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

**Enable/disable.** `LION_ENABLED = true` in `snack-constants.js` (Requirement 14 criterion 1). `resolveSegments()` is the only reader. With `false`, Stop 3 resolves to squat, second, squat (the lion Segment's `replaceWhenLionOff` move, same 30 seconds), still three Segments, the coach lines name no lion move, and the Stop result screen, shrink rule and tallies work on the resolved count. Stops 1 and 2 are unaffected.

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

**Tutorial screen layout (390×844)** (Requirement 24 criterion 13, Requirement 18 criterion 10). The `bg_plaza` stage is behind. Zones: the step text on a panel at far 8vh, at most 4 lines (1–37.8); the illustration box 24vh (39–63); the Raise-hands hint at near size, 2 lines, in step (c) only (64–73.2); the Coach image 20vh high (about 18vh wide, right-aligned, 78–98); the Stop button bottom-left (91.2–98.2). The Coach covers no text and no button, and `estimateTutorialScreen()` in the fit test checks the zones for each of the three steps.

### Temple Fair Map screen (390×844)

The Temple Fair Map is built by `map-view.js`, a pure function of `(progress, mapConfig, data, nowMs, stage)` where `stage = { w, h }` is the pixel size of the full-screen background element. `DisplayLayer` draws the result once per change and exposes `DisplayLayer.getStageSize()`, so `SnackApp` reads the size without touching the DOM elsewhere. Positions are fixed and never change between visits (Requirement 3 criterion 14). `1vh = 8.44 px`; inner width = 390 − 2 × 4vw = 358.8 px.

**Layers, back to front.** (1) `bg_fairmap` as a full-screen `<img>` with `object-fit: cover` centred, `position: fixed; inset: 0` (the **stage**). (2) The stop markers' state art and 44 px tap targets, placed with pixel positions from `map-view.js`. (3) Text panels, the Sitting Demon, the buttons. When `bg_fairmap` fails to load the stage shows `FAIR_MAP_FALLBACK_COLOUR` and `DisplayLayer` draws a gold ring (a code-drawn circle) at each marker, so the Stops stay usable (Requirement 24 criterion 12).

**One cover mapping, shared.** The markers are placed with the existing, tested `mapLandmarkToCanvas` of `display-layer.js` (the same `object-fit: cover` mapping the camera overlay uses), treating the map image as the "video" and the stage as the "canvas". No second formula is written. `map-view.js` adds one thin helper:

```js
import { mapLandmarkToCanvas } from './display-layer.js';

/** marker = { cx, cy, r } (fractions of the image), img = { w, h } from the manifest entry bg_fairmap, stage = { w, h } */
export function markerToStage(marker, img, stage) {
  const c = mapLandmarkToCanvas({ x: marker.cx,            y: marker.cy }, img.w, img.h, stage.w, stage.h);
  const e = mapLandmarkToCanvas({ x: marker.cx + marker.r, y: marker.cy }, img.w, img.h, stage.w, stage.h);
  return { x: c.x, y: c.y, r: e.x - c.x };      // r = marker.r × drawn image width = r × 1024 × scale (Requirement 24 criterion 8)
}
```

The radius is the horizontal distance between two mapped points, so it equals `radius × 1024 × scale` of Requirement 24 criterion 8 without repeating the scale formula. `display-layer.js` does not import `map-view.js`, so there is no import cycle. The stage size is the **element's own box**, not `window.innerHeight`, so the markers stay on the painted circles when the iPhone address bar shows or hides; `DisplayLayer` re-reads the box on `resize` and `orientationchange`.

**Visible area at 390×844.** The image is 2:3 and the screen is taller, so the scale is 844 ÷ 1536 = 0.549 and about 15% of the image width is cropped on each side (visible 0.154–0.846). The three markers span about x 0.405–0.705 and stay inside with margin. The same holds at 360×740, 375×667 and 430×932 (Property 50).

**Marker states** (Requirement 3 criterion 8, Requirement 24 criterion 7). Each Stop is in exactly one of three states, derived from the progress:

| State | When | Drawn inside the marker | Beside the marker | Tap |
|---|---|---|---|---|
| locked | predecessor not cleared | a lock symbol drawn in code (`lockShape()`), dimmed | none | none; the label shows "Clear Stop N to unlock." |
| next | unlocked and not cleared (always the lowest such Stop) | the Stop number | the Stop's demon as a small portrait (approved item 24) | starts the Stop |
| cleared | has a Stamp | the Stop's Stamp image on a paper-coloured disc (`#f3deb0`, 92% opacity) so red ink reads against the dark marker centre | none | starts a replay |

Every unlocked marker has a transparent tap target of at least 44×44 CSS px (`max(2r, 44)` wide), centred on the marker. Because Stops unlock in order, "unlocked and not cleared" is always the single next Stop.

**Stop labels** (Requirement 3 criteria 8, 13, 16). Each Stop has a label panel at 2.5vh with a semi-opaque panel (see "Reading text over art"), centred under its marker and clamped to the 4vw margins. `layoutLabel(stop, state, innerWidthPx)` is a pure function that wraps with the same estimator as the fit test and returns the lines:

| State | Lines (worst case) |
|---|---|
| cleared | "Stop 3: Lion Dance Stage" / "Night-Owl Boss" |
| next | the two lines above, with " · No stamp yet." appended to the demon line when it fits the width, otherwise as a third line |
| locked | the two lines, then "Clear Stop 2 to unlock." and "No stamp yet." = 4 lines |

The number-and-place line plus the demon line never wrap further, so the label itself is at most 2 lines (Requirement 3 criterion 16); hint and "No stamp yet." are separate lines. A label is always placed **below** its marker, where the free gap is (see the table). The label panel never overlaps any marker circle, the next-Stop portrait, or another label (Property 54).

**The growing Sitting Demon** sits in the calm bottom third, **left of the primary button and the "I just moved" button** (approved item 23). Its slot is `MAP_DEMON_SLOT_W_FRACTION = 0.28` of the inner width (100.5 px at 390 px) by the height of the two buttons (16.2vh). The demon is drawn from `demon_sitting` with its bottom-left corner at the slot's bottom-left. The on-map scale is capped by the slot, so it can never reach a marker or a button:

```js
mapDemonScale(size, slot, base) = min(1.0 + 0.2 * size, slot.h / base.h, slot.w / base.w)
// base = { h: MAP_DEMON_BASE_VH × vh, w: base.h × (demonImage.w / demonImage.h) }, MAP_DEMON_BASE_VH = 8.1
```

At 390×844 the base is 8.1vh high by 5.7vh wide and the cap `min(2.0, 2.0, 2.0)` does not bite, so all sizes 0–5 show 1.0–2.0. On narrower phones the width cap can bite, and the demon then stops growing visually before size 5 instead of overlapping a button. The full 1.0–2.0 scale is used on the Stop session and result screens, where the demon has its own box. The text line under the demon of the earlier design moves into the time-line panel (below).

**Time line** (Requirement 3 criteria 3 to 6, 16): a panel at 3vh, full inner width, directly above the bottom row. Texts: "Time since you last moved with us: H h MM min (work hours only)", "The demon is resting. It only grows during your work hours.", "Day off. The demon is resting." or "Welcome! Your demon starts small." (the `entryView` result).

**Primary button logic** (`primaryAction`, Requirement 3 criteria 10 to 12):

| Progress | Label | Tap |
|---|---|---|
| No Stop cleared | "Start: Stop 1" | starts Stop 1 |
| At least one Stop unlocked and not cleared | "Continue: Stop N", N = the lowest-numbered Stop that is unlocked and not cleared | starts Stop N |
| Map cleared | "Replay a Stop" | opens the replay picker: three large buttons "Stop 1: Temple Plaza", "Stop 2: Troupe Ground", "Stop 3: Lion Dance Stage" and a "Back" button; one more tap starts the chosen Stop |

Tapping an unlocked marker starts that Stop (first play or replay) with the same flow (criterion 12). A locked marker does nothing. The first squat needs at most two taps: the primary button and, if the browser shows it, the camera prompt (Requirement 8 criterion 1).

**Other controls.** The title "Temple Fair Map" (near 4vh, one line) sits top-left; the **settings control is a gear icon button** (`gearShape()`, 46 px square, `aria-label="Settings"`, near size or larger) top-right (Requirement 3 criterion 15, approved item 29). "I just moved" is a near-size text button.

**Notices** (`STORAGE_UNAVAILABLE`, `VOICE_UNAVAILABLE`, `CAMERA_BLOCKED`, `MODEL_FAILED`, `SETTINGS_END_BEFORE_START`) are near messages in a banner at the top of the stage. The banner hides after 6 s or on tap. It can cover the Stop 3 marker for those seconds, but never the primary button, so the user is not blocked from starting. The longest, the 78-character voice notice, needs 5 near lines (23 vh).

**Settings** (Requirement 3 criterion 15) is an optional sheet opened from the gear: two steppers for the start and end time in steps of 30 minutes, seven day buttons (work day or Day off) in two rows, the error slot for `SETTINGS_END_BEFORE_START`, and a "Done" button. Nothing in it is needed before the first Session (Requirement 6 criterion 2).

**Vertical budget at 390×844** (vh of the stage, height-bound mapping so marker positions in vh are the same on every phone narrower than 2:3). Marker rows come from the shipped Map config: r in vh = r × 1024 ÷ 1536 × 100.

| Zone | Content | vh range | Height |
|---|---|---|---|
| Title and gear | one line at 4vh / 46 px icon | 0.5–6.0 | 5.5 |
| Free map art | | 6.0–11.4 | |
| Stop 3 marker | cy 15.1, r 3.73 | 11.4–18.8 | 7.5 |
| Stop 3 label | worst case locked, 4 lines at 2.875 + 0.6 padding | 19.3–31.4 | 12.1 |
| Stop 2 marker | cy 35.9, r 3.80 | 32.1–39.7 | 7.6 |
| Stop 2 label | worst case locked, 4 lines | 40.2–52.3 | 12.1 |
| Stop 1 marker | cy 57.4, r 4.07 (bottom third starts at 66.7) | 53.3–61.5 | 8.1 |
| Stop 1 label | "next" state, 2 lines at 2.875 + 0.6 padding | 62.0–68.4 | 6.4 |
| Time-line panel | 3 lines at 3vh × 1.15 + 0.55 padding (65 characters at 25 per line) | 69.0–79.9 | 10.9 |
| Gap | | 79.9–80.4 | 0.5 |
| Bottom row | left: Sitting Demon slot 28% wide, 80.4–96.6 (16.2). Right: primary button 2 lines at 4vh + padding 80.4–90.2 (9.8), gap 0.4, "I just moved" 90.6–96.6 (6.0) | 80.4–96.6 | 16.2 |
| Bottom margin | the iPhone home-bar area; CSS also adds `env(safe-area-inset-bottom)` | 96.6–100 | 3.4 |

The gaps between the label bottoms and the next marker are 0.7 vh (Stop 3 to Stop 2) and 1.0 vh (Stop 2 to Stop 1) in the locked worst case; both are positive, and the fit test (Property 41) fails if any changes sign. The primary button is the largest control: 250 × 9.8vh against 250 × 6.0vh. The primary label is at most 2 lines at 4vh in the 250 px column ("Continue:" and "Stop 3"), so all four labels use the same two-line height and the position never changes (criterion 14). The next-Stop portrait is 8vh high (`MAP_PORTRAIT_VH = 8`, 67 px), centred on the marker's centre y, on the side of the marker with more room, 4 px from the rim; 8vh is below every label's top offset (cy + r + 0.5vh) so the portrait never touches its own label. Marker positions are data; if the owner moves a marker the layout test says whether the zones still hold.

### Stop result and Map-cleared screens

**Stop result screen** (Requirement 21, Requirement 20). The Stop's own `bg_*` art stays behind it (Requirement 24 criterion 1), the texts sit on semi-opaque panels, and the Coach image (`coach`) stands in the bottom-right corner. Items: the Coach sentence (near, 4vh, always spoken), the Stop's demon from its own art (defeated after a Stop clear, pushed back otherwise, both static scale and opacity constants, Requirement 21 criterion 10), the Sitting Demon at its new size (shrink animation from old to new, full 1.0–2.0 scale), the Stamp area (the Stop's Stamp image, "Stop stamp earned!", "Stamp already earned.", or "No stamp yet."), "N demons converted.", "Next stop unlocked." when relevant, the Raise-hands hint while the camera is on, and the buttons.

There are three cases, and the case decides the sentence block and the buttons:

| Case | `classifySession` | Sentence block (near 4vh) | Stamp area | Buttons |
|---|---|---|---|---|
| Cleared | `cleared` | the first-match sentence of Requirement 21 criterion 2 | new Stamp with "Stop stamp earned!", or the existing one with "Stamp already earned." | primary "Next stop" when a next Stop is unlocked, else "Back to the map"; secondary "Back to the map" only when the primary is "Next stop" |
| Stopped | `stopped` | the same first-match sentence, then the text "This stop isn't cleared yet. Try it again any time." | the existing Stamp, or "No stamp yet." | primary "Back to the map" only |
| Ran to the end, a Segment counted nothing | `segmentMissed` | **first** the line "Nice moving! Do every move once to clear this stop." (10 words), **then** the first-match sentence | the existing Stamp, or "No stamp yet." | primary "Back to the map" only |

- **Acknowledging line first (approved item 25).** For `segmentMissed` the line of Requirement 20 criterion 11 is shown and spoken first, then the normal form sentence, so the form feedback (knees, depth) is not lost. When the first-match rule would be rule d ("Thanks for moving with us. See you next time."), only the acknowledging line is used, because the two together would contradict each other. The Stop's demon is shown pushed back, with no blame.
- A not-cleared Session never shows "Next stop", "Stop stamp earned!" or "Stamp already earned." (Requirement 20 criterion 12) and no text on it uses the word "fail" or "failed" (Property 43).
- The Raise-hands gesture does the action of the primary button (Requirement 21 criterion 8). When the Session is the first Map clear, the primary button is "Back to the map" (no next Stop exists) and taking it shows the Map-cleared screen before the Temple Fair Map (criterion 9).

Vertical budget at 390×844. Text: 4vh near, 19 characters per line, line height 4.6vh. The three cases are three rows of one enumerated table in the fit test.

| Zone | Content | Cleared | Stopped | Segment missed |
|---|---|---|---|---|
| Top margin | | 0–1 | 0–1 | 0–1 |
| Sentence block | first-match sentence worst case 62 characters = 4 lines (18.4); stopped text is in the info zone; acknowledging line 51 characters = 3 lines (13.8) | 1–19.4 | 1–19.4 | 1–33.2 |
| Demons | Stop demon box 11vh beside the Sitting Demon box (5.5vh base × scale up to 2.0 = 11vh) | 20.4–31.4 | 20.4–31.4 | 34.2–45.2 |
| Stamp area | Stamp image 10vh left, text right ("Stamp already earned." = 2 near lines) | 32.4–42.4 | 32.4–42.4 | 46.2–56.2 |
| Info lines | "Next stop unlocked." (1 line) + "12 demons converted." (2 lines) = 13.8; stopped text 3 lines (13.8) + converted 2 lines (9.2) = 23.0 | 43.4–57.2 | 43.4–66.4 | 57.2–66.4 |
| Hint | Raise-hands hint, "Raise both hands, 1 second" = 2 near lines | 58.2–67.4 | 67.4–76.6 | 67.4–76.6 |
| Primary button | near 4.5vh label, 1 line | 69.0–78.0 | 78.2–87.2 | 78.2–87.2 |
| Secondary button | "Back to the map", 4vh, 15 characters = 279 px | 79.0–86.0 | none | none |
| Coach image | `coach`, 10vh high (about 77 px wide), right-aligned, below the last control | 86.5–96.5 | 87.7–97.7 | 87.7–97.7 |

The worst bottom edge is 97.7 vh (Stopped and Segment missed), under the limit `RESULT_ITEMS_MAX_VH = 98.0`, so 2.3 vh of margin remain and the Coach image never overlaps a button or a text. The sentence stays at near size because at 8vh it needs 8 to 9 lines (74–83 vh) and cannot share the screen with the demons and the Stamp (Requirement 21 criterion 3).

**Map-cleared screen** (Requirement 22): the `bg_fairmap` stage behind, the title "Map cleared! Well done." at far 8vh (9 characters per line = 4 lines, 36.8 vh) on a panel, the three Stamp images in a row (10 vh each), one near button "Back to the map" (7 vh); 1 + 36.8 + 1 + 12 + 1 + 7 + margin = about 60 vh. The spoken line "You cleared the whole map. Thank you for moving with us." is spoken when the screen shows (exempt from the 10-word limit). No streak, day count or ranking is shown (criterion 5).

### Segment screen layout (390×844) and the fit estimator

`1vh = 8.44 px`; inner width = 390 − 2 × 4vw = 358.8 px. The estimator in `messages.test.js` uses 0.55 em average glyph width and line height 1.15. Results below come from that same arithmetic. An ALL-CAPS glyph factor of 0.68 is used for move names because capitals are wider.

| Zone | Content | Font | Worst-case height | vh range |
|---|---|---|---|---|
| Top margin | the text panel starts at 0.5 and has 0.5 of padding, so content starts at 1.0 (Requirement 24 criterion 14) | | 1.0 | 0–1 |
| Move name | "SQUATS", "PUNCHES" (1 line); "SUMO HOLD", "LION STEPS" (2 lines) | 8vh far | 18.4 | 1–19.4 |
| Count row | count (≤ 2 digits, 139 px) beside time left "45s" (111 px); 250 px of 358.8 px, one line | 15vh and 8vh | 15.0 | 19.4–34.4 |
| Cue | `#coach-message`, ≤ 28 chars; worst entries ("Smaller steps, stay in view.", "Stop now? Raise hands again.") wrap to 4 lines at 9 characters per line | 8vh far | 36.8 | 34.4–71.2 |
| Hint / spare | Raise-hands hint (icon + 26 chars at 4vh = 2 lines of 4.6vh), only in StopRequest | 4vh near | 9.2 | 72.0–81.2 |
| Small demons | at most 2 shapes side by side on the left, 9.5vh each | art | 9.5 | 81.5–91.0 |
| Stop button | near-size control, bottom-left | 4vh label | 7.0 | 91.2–98.2 |
| Stop demon | the Stop's demon image (`art.demon`), right-aligned in the bottom-right slot, 16.5vh high, about 11.6vh wide (98 px); hidden while the Debug panel is open, which takes the same slot | art | 16.5 | 81.5–98.0 |
| Debug panel | bottom-right, `max-height` 16.5vh (the existing panel's 18vh, trimmed in snack mode), only with `?debug=1` | 1.6vh | 16.5 | 81.5–98.0 |
| Bottom margin | | | 1.8 | 98.2–100 |

The three items total **71.2 vh** in the worst case (1.0 margin + 18.4 for a two-line name + 15.0 + 36.8 for a four-line cue; "LION STEPS" with "Smaller steps, stay in view." is such a pair). The item budget is `SEGMENT_ITEMS_MAX_VH = 72.0`, so 0.8 vh of slack remains (the panel's own 0.5 bottom padding ends at 71.7), and the estimator compares with a 1e-9 tolerance to avoid float noise. The lower 28 vh holds the hint, demons, Stop button and Debug panel. The Debug panel's top edge (81.5vh) is below the three items (72.0vh at most), so it cannot cover them (Requirement 18 criterion 5). Horizontally the two demons end at 185 px, left of the Debug panel's left edge at 210 px. The Segment screen is the same for every Stop: nothing in it depends on the Stop id except the background and the demon image, which come from the Stop config. The Small demons are the images `demon_knee` and `demon_shallow` at 9.5vh high.

**Fit estimator extension (`messages.test.js`, Requirement 18 criteria 10, 11).**

1. Catalogue entries get an optional `screen` tag: `'segment'` (cue, move name, Tutorial step text), `'fairmap'`, `'results'`, `'cleared'`, `'settings'`, or none (existing behaviour). Existing entries have none, so their checks (81vh non-counting, 61vh counting) are untouched.
2. New pure function `estimateSegmentScreen({ name, cue, countDigits = 2 })` returns `{ lines, heightVh, fits }` using the zone table above: `1 + nameHeight + 15 + cueHeight <= SEGMENT_ITEMS_MAX_VH` (72.0, the budget before the hint and bottom band).
3. The test enumerates **every** move name × **every** `screen: 'segment'` cue entry × `countDigits ∈ {1, 2}` (a finite table, not random) and requires `fits`.
4. A second test requires `text.length <= 28` for every segment cue, every Tutorial step text and the Raise-hands hint text.
5. A third test checks the count row: 2-digit count at 15vh plus a 3-character time label at 8vh fits in 358.8 px on one line.
6. New pure function `estimateFairMapScreen({ stage, mapConfig, states, sizes })` returns the **rectangles** of every element of the Temple Fair Map (marker circles from `markerToStage`, Stop labels from `layoutLabel`, next-Stop portrait, title, gear, time-line panel, Sitting Demon slot and its scaled demon, primary button, "I just moved") and `{ ok, problems }`. It is a geometry check, not a height sum: no rectangle leaves the stage, no two rectangles overlap (a marker's own tap target and state art excepted), each Stop label is at most 2 lines for its number, place and demon text, the time-line panel and Sitting Demon slot lie in the bottom third, and the primary button is the largest control. The test enumerates every time-line text (all four kinds, with `H` up to 3 digits), every Stop in each of its three states, every primary label ("Start: Stop 1", "Continue: Stop 2", "Continue: Stop 3", "Replay a Stop"), every Demon size 0, 0.5, … 5, on the four viewports 360×740, 375×667, 390×844 and 430×932, and requires `ok`. On 390×844 it also checks the vertical zone table of the Temple Fair Map section (bottom edge 96.6 vh).
7. New pure function `estimateResultScreen({ caseKind, sentence, ackLine, infoLines, hasHint })` returns the zone positions of the result table for the three cases (cleared, stopped, segmentMissed). The test enumerates the four sentence builders with two-digit worst-case numbers, the acknowledging line, the stopped text, both stamp texts, "Next stop unlocked.", and the converted line, and requires the bottom edge of the Coach image at most `RESULT_ITEMS_MAX_VH = 98.0`, with the coach sentence at near size (4vh) and the Coach image overlapping no text and no button.
8. New pure functions `estimateClearedScreen()` (the Map-cleared screen), `estimateTutorialScreen()` and `estimateSettingsSheet()` check the same way (settings: title 5 vh + two stepper rows 16 vh + two day rows 16 vh + error slot 13.8 vh + button 7 vh + gaps stays under 100 vh; 7 day buttons of 3 characters at 4vh need 56 px each, four per row).
9. The banned-word scan covers Stop names, demon names, intro lines, Tutorial texts, Temple Fair Map texts and Map-cleared texts, and also fails when any text contains the word "Station" (Requirement 25 criteria 4, 10).

### Art pipeline, art use and provenance

The owner's finished art replaces the earlier code-drawn placeholder demons and stamps (decision 21). The originals live outside the repository in `../美術/` and are never edited, moved or read at run time. A one-off script copies and compresses the used files into `public/art/`, Vite serves them at `/art/...`, and a generated manifest tells the app what exists.

**Where each file is used.**

| Screen | Background | Foreground art |
|---|---|---|
| Temple Fair Map | `bg_fairmap` | `demon_sitting` (the growing Sitting Demon in the bottom row; also the small portrait next to Stop 1 while it is the next Stop), the portrait of the next Stop's demon, `stamp_*` inside cleared markers |
| Pre-Check, Calibration | the camera picture | none |
| Tutorial (Stop 1) | `bg_plaza` | `coach` |
| Segment | the Stop's own `bg_*` | the Stop's demon (bottom-right slot), Small demons `demon_knee` and `demon_shallow` |
| Stop result | the Stop's own `bg_*` | the Stop's demon, `demon_sitting`, the Stop's `stamp_*`, `coach` |
| Map-cleared | `bg_fairmap` | the three `stamp_*` |

From the Intro until the Stop result is left, the Stop's `bg_*` is the full-screen stage behind the Session (Requirement 24 criterion 1). The camera `<video>` and the landmark overlay stay in the DOM (pose detection needs the video) but are painted at `opacity: 0` while the stage shows art; `display: none` is avoided because iOS Safari can stop decoding a hidden video. In Pre-Check and Calibration the video is painted as today.

#### The preparation script `scripts/prepare-art.mjs`

A re-runnable Node script, started by `npm run prepare-art`. It is a developer tool: nothing in `app/*.js` imports it, and `sharp` is not bundled.

- **Input and output.** It reads only the files listed in its `ART_SOURCES` table (the 11 source files below) from `../美術/` (resolved from the script's own location, overridable with `--art-dir`), and writes only into `public/art/` and `.art-preview/`. A guard `assertInside(outPath, allowedRoot)` throws before any write whose resolved path is outside those two folders, so the originals cannot be touched. Sources are opened read-only. Running it twice gives identical files (same inputs, same library version). It removes nothing.
- **Image library: `sharp`, as an exact-version `devDependency`** (0.35.5 when this was written, Node 20.9 or newer; the machine here has Node 24). Reasons: it resizes, crops, reads raw pixels and encodes WebP with alpha in a few lines, and it is the tool most documentation for these steps is written for. **It is a native dependency** (libvips, installed as a prebuilt binary for the platform through npm optional dependencies). It runs only on the developer machine and in the art test; the committed `public/art/` files mean the app and `vite build` never need it. Pure-JS options were considered: `jimp` cannot encode WebP; `@jsquash/webp` with `@jsquash/png` (WebAssembly, no native binary) can, but needs a hand-written resize and more code for the same result. This is approved item 27.
- **Output format: WebP.** Backgrounds are opaque lossy WebP with no alpha channel; cut-outs and Stamps are lossy WebP with alpha (`alphaQuality` set explicitly). WebP is supported by iPhone Safari 14+ and Android Chrome. The PNG originals are 1.2 to 2.9 MB each; the WebP outputs are 44 to 228 KB.
- **Steps per asset type** (all constants in one `ART_OPTIONS` object):

| Type | Steps | Sharp settings |
|---|---|---|
| background | read, drop alpha, no resize when already within 1024×1536 | `webp({ quality: 76, effort: 6 })` |
| cut-out (Stop demons, Sitting Demon, Coach, Small demons) | read as RGBA, set alpha to 0 where alpha is below 8 of 255 (`EDGE_ALPHA_CUTOFF = 8`, removes faint residue such as the steam on the Night-Owl Boss edge), find the bounding box of pixels with alpha above 8 in the raw buffer, extract it with 2 px padding, then scale so the long edge is at most the cap (never enlarge) | `webp({ quality: 80, alphaQuality: 85, effort: 6 })` |
| Stamp | crop, make the paper transparent, circular mask, scale to 320×320 (next sections) | `webp({ quality: 80, alphaQuality: 90, effort: 6 })` |

Trimming the cut-outs to their bounding box removes the empty margin the cut files carry (for example `demon_sitting_cut.png` has content in x 31–989, y 73–1436 of 1024×1536), so the figure fills its box and files are smaller. Layout code reads each image's width and height from the manifest, so it needs no knowledge of the original canvas. The Night-Owl Boss image is not cropped; what touches its edge is faint steam residue, which the alpha cleanup above removes before trimming. The Shallow Imp touches the top and sides on purpose (the drawing shows only its legs up to the waist), so the script does not pad or re-crop it in a way that changes that (`demon_shallow` is listed in `NO_RECROP` and is only scaled to its cap).

- **Pixel sizes for a 390×844 screen at 2× to 3× density.** The stage is 390×844 CSS px, which is 780×1688 to 1170×2532 device px. The cover scale of a 1024×1536 background is 844 ÷ 1536 = 0.549 CSS px per image px, so 1.10 device px per image px at 2× and 1.65 at 3×: even the source size is below the screen's native resolution. Backgrounds therefore keep the source size (the cap equals the source; never enlarged). The largest cut-out on screen is the Sitting Demon at scale 2.0 (16.2vh = 137 CSS px = 410 device px at 3×) and the Stop demon in the Segment slot (16.7vh = 141 CSS px = 423 device px); the caps of Requirement 24 criterion 10 (768 for demons and Coach, 512 for Small demons, 320 for Stamps) leave 1.8× headroom and are used as they stand. Small demons show at 9.5vh (80 CSS px, 240 device px); a Stamp inside a marker is about 54 CSS px (162 device px) and 10vh (253 device px) on result screens.

#### Stamp extraction from `stamps_v2.png`

The source is 1536×1024, three round red-ink stamps on aged paper, left to right: gong, drum, lion head. The script holds the three starting boxes of Requirement 24 criterion 4 in a table `STAMP_BOXES` (gong 36–500 × 275–752, drum 535–995 × 275–752, lion 1033–1497 × 275–752) and the owner can refine them there.

1. **Square crop with padding.** For each box, take its centre and a half side of `max(width, height) ÷ 2 + STAMP_PAD`, with `STAMP_PAD = 16` px (gong 508×508 around (268, 513), drum around (765, 513), lion around (1265, 513); all inside the image). The padding is needed because the boxes sit tight on the ring: measured on the source, the ring's outer edge reaches about 241 px from the centre, beyond the 232 px half side of the box.
2. **Alpha from redness.** The paper is warm yellow-orange (about R 253, G 209, B 138) and the ink is red, so brightness cannot separate them but redness can: `redness = R − max(G, B)`. On the three crops the paper stays between about 11 and 63, and the ink reaches about 190 to 235. `alpha = clamp((redness − LO) ÷ (HI − LO), 0, 1)` with `LO = 75` (above the paper's maximum of about 63) and `HI = 150`. Pixels between are the soft edge and worn ink.
3. **Remove the paper tint from the edge pixels.** The colour of each pixel is un-mixed from the paper: `colour = clamp((pixel − (1 − alpha) × paper) ÷ alpha, 0, 255)`, with `paper` the median RGB of the pixels whose alpha is below 0.02. This keeps a pale yellow halo from showing around the ring on a dark marker.
4. **Circular mask.** Multiply alpha by a disc of radius `n ÷ 2 − 4` px with a 2 px soft edge. It removes the paper corners and guarantees a fully transparent border.
5. **Scale and encode.** Scale to 320×320 with Lanczos and encode as described. Output names: `stamp_gong`, `stamp_drum`, `stamp_lion`.
6. **Self-checks inside the script** (exit code 1 with a plain message if one fails): every border pixel of each output has alpha 0; no ink is clipped, meaning alpha in the band between `R − 6` and `R` of the mask radius is below 0.02 (otherwise a box is too tight and the message names the stamp); ink covers between 10% and 50% of the disc.

I ran steps 1 to 5 on the real file with an independent prototype to choose the numbers: all three outputs had border alpha 0 and about 44 to 49 KB each, and the lion head looked clean on a dark background (ring complete, no yellow halo).

**How the owner checks the result by eye.** The script writes `.art-preview/stamps.png` (three rows: the padded crop as it is, the extracted stamp on dark navy, the extracted stamp on white) and `.art-preview/contact-sheet.png` (all 13 outputs at 160 px on a checkerboard). The owner opens them and checks: (1) the ring is complete on all three, nothing cut off; (2) no yellow or cream halo on the dark row; (3) the inner picture is intact (gong disc, drum studs and stand, lion eyes and teeth); (4) no paper speckles outside the ring; (5) the two cut-outs that touch the canvas edge look acceptable. If a stamp is clipped or speckled, change its box or `LO` in the script and run it again. `.art-preview/` is in `.gitignore`; the owner records the date of this check in `docs/art-sources.md` (Requirement 24 criterion 16).

#### The 13 assets and the budget

Sizes below were measured with an independent libwebp encoder (Pillow) at the settings above. `sharp` uses the same library, so its real output should differ by a few percent; the script prints the real numbers and writes them to the manifest.

| Key | Source file in the Art folder | Output pixels | Format | Estimated bytes |
|---|---|---|---|---|
| `bg_plaza` | `bg_plaza_v1.png` | 1024×1536 | WebP, opaque | 88,356 |
| `bg_troupe` | `bg_troupe_v1.png` | 1024×1536 | WebP, opaque | 86,110 |
| `bg_lionstage` | `bg_lionstage_v1.png` | 1024×1536 | WebP, opaque | 83,814 |
| `bg_fairmap` | `bg_fairmap_v1.png` | 1024×1536 | WebP, opaque | 227,726 |
| `demon_sitting` | `demon_sitting_cut.png` | 540×768 (trimmed) | WebP + alpha | 96,468 |
| `demon_phone` | `demon_phone_cut.png` | 454×768 (trimmed) | WebP + alpha | 95,682 |
| `demon_nightowl_boss` | `demon_nightowl_boss_cut.png` | 522×768 (trimmed) | WebP + alpha | 153,758 |
| `coach` | `coach_cut.png` | 704×768 (trimmed) | WebP + alpha | 64,102 |
| `demon_knee` | `demon_knee_v2_cut.png` | 460×512 (trimmed) | WebP + alpha | 53,450 |
| `demon_shallow` | `demon_shallow_cut.png` | 398×512 (trimmed) | WebP + alpha | 49,406 |
| `stamp_gong` | `stamps_v2.png`, gong box | 320×320 | WebP + alpha | 44,258 |
| `stamp_drum` | `stamps_v2.png`, drum box | 320×320 | WebP + alpha | 48,980 |
| `stamp_lion` | `stamps_v2.png`, lion box | 320×320 | WebP + alpha | 49,250 |
| **Total** | 11 source files | | | **about 1,141,360 bytes (1.09 MiB)** |

That is 54% of the 2,097,152-byte budget, leaving about 0.9 MB of headroom. The PNG originals total about 25 MB for the same set.

**The budget test (`art.test.js`, Requirement 24 criterion 17).** Constants live in `art-limits.js` (data only): `ART_BUDGET_BYTES = 2097152`, and the pixel caps per kind (background 1024×1536, demon and coach 768 on the long edge, small demon 512, stamp 320). The test reads the real files of `public/art/` and fails when:

1. a file named in the Map config or in the manifest keys list (criteria 1 to 5 of Requirement 24) is missing from `public/art/`;
2. the sum of the file sizes is above `ART_BUDGET_BYTES`;
3. an image is above its pixel cap (width and height read from the WebP header by a small pure function `readWebpSize(buffer)`; `sharp` is not needed for this);
4. any border pixel of a Stamp file is not fully transparent (this one test decodes with `sharp`);
5. `docs/art-sources.md` is missing or has no row for a used file;
6. the manifest does not match the files (name, width, height, bytes);
7. the marker test of Requirement 24 criterion 8 fails (Property 50).

#### Manifest, loading and fallback

**`art-manifest.js`** is generated by the script and committed. It is data only:

```js
// generated by scripts/prepare-art.mjs. Do not edit.
export const ART = Object.freeze({
  bg_plaza:  Object.freeze({ url: '/art/bg_plaza.webp',  w: 1024, h: 1536, bytes: 88356, kind: 'background', alpha: false, p99Luma: 0.31 }),
  demon_sitting: Object.freeze({ url: '/art/demon_sitting.webp', w: 540, h: 768, bytes: 96468, kind: 'demon', alpha: true }),
  /* ...13 entries... */
});
```

`p99Luma` is the 99th-percentile relative luminance of a background, used by the contrast test below. `stops.js` and the layout code refer to art by key only; the manifest is the one place that knows paths and sizes.

**`art-loader.js`** (I/O adapter, no DOM writes) keeps one status per key: `idle`, `loading`, `ready` or `failed`.

```js
ArtLoader.preload(keys)               // starts loading in the given order; never throws, never rejects
ArtLoader.status(key) -> 'idle' | 'loading' | 'ready' | 'failed'
ArtLoader.whenReady(keys, timeoutMs)  // resolves { ready, failed } after all settle or at the timeout; never rejects
```

Each load creates an `Image`, sets `decoding = 'async'` and `src` to the manifest URL, and awaits `img.decode()`, which both loads and decodes the picture before it is shown. A load that errors, or takes longer than `ART_LOAD_TIMEOUT_MS = 8000`, becomes `failed`. The loader keeps a reference to every `Image` so the decoded bitmap stays cached.

**Fallback that never blocks play (Requirement 24 criterion 12).** The pure function `artView(key, status, fallback)` in `snack-art.js` returns either `{ kind: 'image', url, w, h }` when the status is `ready`, or `{ kind: 'fallback', colour, label }` otherwise. For a background the fallback is the Stop's fallback colour (`FAIR_MAP_FALLBACK_COLOUR` for the map). For a demon, the Coach or a Stamp it is `fallbackShape({ colour, label })`, a plain coloured rounded shape with the text name ("Sitting Demon", "Knee Pincher", "Shallow Imp", "Coach", "Stamp", or the Stop's demon name). Nothing waits for an image: the flow never awaits art without a timeout, and a missing or late image changes only what is painted. A picture that becomes ready late is used from the next screen change, never in the middle of a Segment.

**Preloading so a Stop starts without visible loading (Requirement 24 criterion 15).**

1. On page load the Temple Fair Map starts `preload` for `bg_fairmap` and `demon_sitting`, which paint the first screen. The map paints immediately in the fallback colour if they are not ready yet.
2. Then, in idle time (`requestIdleCallback` where available, `setTimeout` otherwise), it preloads in this order: the three `stamp_*`, the art of the next Stop (`bg_*`, `demon_*`), the art of the other Stops, then `demon_knee`, `demon_shallow` and `coach`. All 13 files total 1.1 MB, so this finishes in a second or two on a normal connection.
3. When a Session starts, `SnackApp.startAsync()` calls `whenReady` for that Stop's keys plus the Small demons and the Coach, **in parallel** with the model and camera wait (`ART_START_WAIT_MS = 4000`). Pre-Check and Calibration take several seconds, so the pictures are decoded before the Intro, and no image decoding happens while a Segment runs. If the wait times out the Session starts with fallbacks for what is missing.

**Reading text over art (Requirement 24 criterion 14).** Every Far message, Near message and map text sits on a panel `rgba(18, 10, 8, 0.72)` with white text (`TEXT_PANEL_ALPHA = 0.72`). The contrast rule is: the white text against the panel composited over the 99th-percentile luminance of the background under it must be at least 4.5:1, and against a pure white pixel (the worst case) at least 3:1, the WCAG limit for large text; all Far messages and most Near messages are large text. With the estimated `p99Luma` values (0.21 to 0.43) the contrast is 6.0:1 or better, and against pure white it is 3.16:1. A test computes both numbers from the manifest for every background (Property 53).

**What stays drawn in code (`snack-art.js`).** No demon, Stamp or Coach is drawn in code any more. The module keeps only: `lockShape()` (the lock symbol of a locked marker), `gearShape()` (the settings icon), `raiseHandsShape()` (the Raise-hands hint), the three Tutorial illustrations (standing figure, squat arrow with a chair outline, the hint again), `fallbackShape({ colour, label })`, and `artView`. Shapes are pure arrays of `{ tag, attrs }` using only `g`, `title`, `text`, `circle`, `ellipse`, `rect`, `path` and `polygon`; `DisplayLayer` turns them into SVG nodes once and reuses them. A test asserts that no shape contains `image`, `href` or `url(`.

**Performance (Requirement 24 criterion 15).** All backgrounds are static images; there is no animated full-screen effect. Motion uses CSS `transform` and `opacity` only (spawn pop, convert fade, demon shrink, stamp press); the count "pop" uses `Element.animate()` with a 160 ms scale keyframe. `<img>` elements are created once per screen change and reused; `DisplayLayer`'s existing "write only when changed" helpers are reused. Nothing draws per frame except the existing four-landmark overlay. The Debug panel gets a switch "Art on/off" (a `Config` key `artEnabled`, default true) so the owner can read the FPS line with and without art and compare: the criterion needs the art-on rate to be within 10% of the art-off rate on a real phone (hand test 12).

**Privacy and local-only art (Requirement 24 criterion 11).** `art-manifest.js` URLs all start with `/art/`. The privacy test keeps forbidding network URLs in the source files other than the MediaPipe assets, and adds: no string in `art-manifest.js` or `stops.js` starts with `http`, every manifest URL matches `^/art/[a-z_]+\.webp$`, and no source file under `app/` imports `sharp` (the script and the art test, which live outside the flat `app/*.js` set or in a `*.test.js`, are the only users).

#### Provenance: `docs/art-sources.md`

A hand-written document (not generated), created in the same task as the art files, with one row for each used output. Its facts come only from the generation records in `../美術/AI生成紀錄/`; nothing is invented. The records state the tool as the Codex CLI built-in image_generation, dates 2026-11-04 and 2026-11-19, and Codex CLI versions 0.164.0 (01, 02, 03 dates 2026-11-04) and 0.167.2 (06 to 12, 2026-11-19, "called by Claude Code"); records 04, 05 and 13 give no version. Record 13 says "called by Claude Code" without a version.

| Public file | Source file | What it shows | Tool and date | Prompt (summary) | Record file |
|---|---|---|---|---|---|
| `bg_plaza.webp` | `bg_plaza_v1.png` | Temple plaza at night: roof ridges, red pillars, incense burner, lantern string; no people | Codex CLI built-in image_generation, 2026-11-04 | Background layer from the home-screen scene (`home_bg_v1.png` as scene reference), no characters or text, bottom 30% dark and calm | `05_背景層_prompt.txt` |
| `bg_troupe.webp` | `bg_troupe_v1.png` | Troupe practice ground: packed-earth yard, plain wooden staff racks, lanterns, drums | Codex CLI 0.167.2 built-in image_generation, 2026-11-19 | Background layer matching `bg_plaza_v1.png`, no people or text | `11_陣頭場背景_prompt.txt` |
| `bg_lionstage.webp` | `bg_lionstage_v1.png` | Lion dance stage: low wooden stage, red drapes, poles, lanterns, smoke; no costumes | Codex CLI 0.167.2 built-in image_generation, 2026-11-19 | Background layer matching `bg_plaza_v1.png`, no people or text | `12_舞獅台背景_prompt.txt` |
| `bg_fairmap.webp` | `bg_fairmap_v1.png` | Temple Fair Map: scroll map, lantern-lit path, three empty gold-rimmed markers, calm bottom | Codex CLI 0.167.2 built-in image_generation, 2026-11-19 | Map background, three empty markers bottom to top, no people, deities, text or logos | `10_廟會地圖_prompt.txt` |
| `demon_sitting.webp` | `demon_sitting_cut.png` (cut from `demon_sitting_v1.png`) | Sitting Demon: sluggish paper demon grown into an office chair | Codex CLI 0.167.2 built-in image_generation, 2026-11-19 | Original folded-paper creature, style reference `coach_v1.png` and `demon_knee_v2.png`, plain dark background | `06_久坐妖_prompt.txt` |
| `demon_phone.webp` | `demon_phone_cut.png` (from `demon_phone_v1.png`) | Phone-Scroll Demon: hunched long-necked demon with a blank glowing slab | same, 2026-11-19 | same style, blank slab with no screen content | `07_滑手機妖_prompt.txt` |
| `demon_nightowl_boss.webp` | `demon_nightowl_boss_cut.png` (from `demon_nightowl_boss_v1.png`) | Night-Owl Boss: tall demon king in a starry robe holding a tea cup | same, 2026-11-19 | same style, lantern-string crown with brass bells | `08_熬夜魔王_prompt.txt` |
| `demon_knee.webp` | `demon_knee_v2_cut.png` (from `demon_knee_v2.png`) | Knee Pincher: lanky paper imp with pincer hands squeezing a pair of knees | Codex CLI 0.164.0 built-in image_generation, 2026-11-04 | Redo of the rejected v1 so it does not resemble any existing cartoon character; style reference `coach_v1.png` | `03_夾膝妖v2_prompt.txt` (the rejected v1 is in `02_夾膝妖_prompt.txt`) |
| `demon_shallow.webp` | `demon_shallow_cut.png` (from `demon_shallow_v1.png`) | Shallow Imp: orange paper imp pushing up on a pair of hips | Codex CLI 0.167.2 built-in image_generation, 2026-11-19 | Same creature family as the Knee Pincher, bright orange | `09_蹲不夠小妖_prompt.txt` |
| `coach.webp` | `coach_cut.png` (from `coach_v1.png`) | Coach: original temple-troupe master in a horse stance, blank red flag | Codex CLI 0.164.0 built-in image_generation, 2026-11-04 | Original character, red headband, black jacket, no deity, text or logo | `01_陣頭師傅_prompt.txt` |
| `stamp_gong.webp`, `stamp_drum.webp`, `stamp_lion.webp` | `stamps_v2.png` (three crops) | Red-ink round stamps: gong, war drum on a stand, lion head | Codex CLI built-in image_generation, 2026-11-19 (v2, made with `stamps_v1.png` as reference after v1 was rejected) | Three round stamp marks on aged paper, no text, same red ink; drum seen from the front, not crossed sticks | `13_三顆章_prompt.txt` |

Rows for the six `_cut` files carry one more column, "Cut-out step": rembg run locally with the `isnet-general-use` model, on 2026-11-04 for `coach_cut.png` and `demon_knee_v2_cut.png` and on 2026-11-19 for `demon_sitting_cut.png`, `demon_phone_cut.png`, `demon_nightowl_boss_cut.png` and `demon_shallow_cut.png` (owner's answer, approved item 28). Stamp rows say "crop and paper removal by `scripts/prepare-art.mjs`, this repository". The document also holds a **Culture check** section: the art shows no deities, no real temples, no logos and no text, as stated in the prompts, and the owner confirmed it by eye on ____ (the owner fills the date; the test checks that the section exists). Files in the Art folder that are not used (`home_bg_v1.png`, `ui_*`, `sheet_*`, `demon_knee_v1.png`) are listed under "Not used". The submission write-up cites this file.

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
| `artEnabled` | 1 | 0–1, step 1 | 24.15 (art on or off, to compare FPS) |

### Constants (`snack-constants.js`, not tunable at run time)

`SECOND_MOVE`, `LION_ENABLED`, `SEGMENT_SCHEDULE` (announce 2500, countdown step 1000 × 3, go 500), `INTRO_SLOT_MS = 3000`, `TUTORIAL_STEPS` and `TUTORIAL_PLANNED_MS` (= 14000), `GAP_PLANNED_MS = 8000`, `STOP_TOLERANCE_MS = 30000`, `RAISE_HANDS_HOLD_MS = 1000`, `GESTURE_RELEASE_MS = 500`, `STOP_REQUEST_WINDOW_MS = 5000`, `OUT_OF_FRAME_END_MS = 60000`, `RESUME_VISIBLE_MS = 1000`, `RESUME_COUNTDOWN_MS = 3000`, `SILENCE_LIMIT_MS = 5000`, `SUMO_UNIT_MS = 3000`, `REMINDER_SAME_KEY_MS = 8000`, `REMINDER_ANY_MS = 4000`, `VOICE_START_TIMEOUT_MS = 3000`, `VOICE_VOLUME = 1.0`, `TONE_MASTER_GAIN = 0.25`, `RESULTS_IDLE_MS = 60000`, `RESULT_ITEMS_MAX_VH = 98.0`, `MAP_PORTRAIT_VH = 8`, `MAP_DEMON_BASE_VH = 8.1`, `MAP_DEMON_SLOT_W_FRACTION = 0.28`, `STAMP_PAD = 16`, `STAMP_ALPHA_LO = 75`, `STAMP_ALPHA_HI = 150`, `TEXT_PANEL_ALPHA = 0.72`, `ART_LOAD_TIMEOUT_MS = 8000`, `ART_START_WAIT_MS = 4000`, `DEFEATED_SCALE`, `DEFEATED_OPACITY`, `PUSHED_BACK_SCALE`, `PUSHED_BACK_OPACITY` (Requirement 21 criterion 10), `LION_EDGE_MARGIN = 0.04`, `SESSION_SUMMARY_CAP = 30`, `MAX_SCAN_DAYS = 400`, and the demon constants in "Time and the Sitting Demon". There is no global Segment length and no global Segment count: both come from the Stop config.

### Stop config, Map config and progress

The data shape of a Stop config (place, demon, art keys, marker position, fallback colour, Segments with the lion-off replacement move) and the three shipped entries are in "Map config, Stop configuration and the shared SessionRunner". The persisted progress is `{ cleared: { [stopId]: 'YYYY-MM-DD' } }`; everything else (`unlockedIds`, `stamps`, `mapCleared`, `nextStopId`) is derived (see "Progress model").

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

`spoken` is the voice line (at most 10 words unless exempt). `spokenOnly` entries have `text: ''` and are never passed to `setCoach()`. Builders (exported next to `MSG`, each takes integers or enums and falls back to `0` for anything else): `getReady(n)` (existing), `getCountdown(n)`, `getSecondsLeft(n)`, `getSegmentResult(count, move)`, `getEntryTime(h, m)`, `getContinue(n)`, `getLockHint(n)`, `getStopLabel(stop)` ("Stop N: Place" and the demon name), `getConverted(n)`, `getResultsSentence(n, k, s, unitWord)`, `getStoppedAck(count, move)`.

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
| `MAP_RESTING`, `MAP_DAY_OFF`, `MAP_WELCOME` | near, fairmap | the Requirement 3 texts | | none |
| `MAP_TITLE`, `PRIMARY_START`, `PRIMARY_REPLAY`, `NO_STAMP`, `JUST_MOVED_BTN`, `SETTINGS_BTN` | near or map, fairmap | "Temple Fair Map", "Start: Stop 1", "Replay a Stop", "No stamp yet.", "I just moved", "Settings" (the gear's accessible name) | | none |
| `STORAGE_UNAVAILABLE`, `VOICE_UNAVAILABLE`, `SETTINGS_END_BEFORE_START` | near | the Requirement 7, 8, 6 texts | | none |
| `NOT_CLEARED_ACK` | near, results | Nice moving! Do every move once to clear this stop. | | same (10 words) |
| `STOPPED_ZERO`, `AUTO_STOP`, `RUNTIME_ERROR`, `JUST_MOVED`, `STAMP_NEW`, `STAMP_HAVE`, `NEXT_UNLOCKED`, `NOT_CLEARED_YET`, `BTN_NEXT_STOP`, `BTN_BACK_TO_MAP` | near, results | the Requirement 19, 20, 21, 23, 26 texts | | same where the text is ≤ 10 words |
| `MAP_CLEARED_TITLE`, `MAP_CLEARED_SPOKEN` | far / spoken only, cleared | "Map cleared! Well done." / none | | "You cleared the whole map. Thank you for moving with us." (exempt) |
| existing `GO_LOWER`, `KNEES_OUT`, `STEP_BACK`, `CANT_SEE_KNEES`, `CALIBRATION_RETRY`, `HOLD_STILL`, `LOADING` | unchanged | unchanged | | gain a `spoken` field |
| existing `CAMERA_BLOCKED`, `MODEL_FAILED` | near, unchanged | unchanged | | short spoken variants (8 and 9 words) because the on-screen sentences exceed 10 words |

The Stop result Coach sentence, the Temple Fair Map time line, the lock hint, the continue label and the stopped acknowledgement are builders. Their spoken forms are exempt from the 10-word limit only for the results sentence, the stopped acknowledgement and the Map-cleared line (Requirement 16 criterion 7). The word "Station" appears in none of these texts (Requirement 25 criterion 10).

### Session, Segment and view-model state

```js
SessionState = {
  stopId, startedWallMs, startedMonoMs,
  plan: ResolvedSegment[],                  // from resolveSegments(); fixed when the Session starts
  tutorial: boolean,
  segmentIndex, phase: 'intro'|'tutorial'|'announce'|'countdown'|'running'|'outOfFrame'|'resuming'|'stopRequest',
  clock, lastEventAtMs, outOfFrameSinceMs, missingKind, stopRequestSinceMs, armsSeenSinceMs, tutorialStepIndex, phaseStartedMs,
  tally: [{ move, units, formErrors:{knees, shallow}, kneesTagged, completed }], converted,   // one entry per PLANNED Segment, units 0 and completed false until it runs
  endReason: null | 'finished' | 'tap' | 'gesture' | 'auto' | 'error' | 'hidden',
  outcome: null | 'cleared' | 'notCleared', kind: null | 'cleared' | 'stopped' | 'segmentMissed',   // set once by classifySession()
}
SmallDemonState = [{ kind: 'knee'|'shallow', move }]            // length <= 2, at most one per kind
ViewModel = {
  screen, notice,                                                // notice = catalogue entry or null
  fairMap: { size, scale, kind, hours, minutes, stage: { w, h },
              demon: { slot, scale },                              // mapDemonScale()
              stops: [{ id, number, placeName, demonName, state: 'locked'|'next'|'cleared', marker: { x, y, r },
                        label: { lines, rect }, portrait: { rect } | null, stampKey, stampDate, art }],   // art = artView() results
              primary: { kind: 'start'|'continue'|'replay', stopId, label }, replayPicker, settings },
  segment: { moveName, count, holdSecondsLeft, timeLeftS, cue, hint, demons, showStop },
  tutorial: { stepIndex, shown, shape, hint },
  results: { caseKind: 'cleared'|'stopped'|'segmentMissed', ackLine, sentence, stopDemonState, size, scale,
             stampState: 'new'|'have'|'none', converted, nextUnlocked, primary: 'next-stop'|'back', secondary, cameraOn,
             art: { background, demon, sittingDemon, stamp, coach } },   // artView() results
  mapCleared: { stamps },
  debug: { extraLines },
}
```

---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

**Property reflection.** The prework found many testable criteria. These were merged: Requirement 6 criteria 6, 7 and 8 into one additivity-and-containment property; Requirement 7 criteria 4 and 8 into one forbidden-key property; Requirement 12 criteria 2 to 5 and 9 into one punch property; Requirement 19 criteria 12, 13 and 14 into one standing-rule property (the same function serves all three screens); Requirement 15 criteria 3, 4, 6, 7 and 8 into one Small-demon invariant property; Requirement 5 criteria 1 and 6 into one unlock-monotonicity property; and Requirement 21 criterion 4 with Requirement 6 criterion 10 into one demon-size bounds property. The Map rules are split into one property each (unlock, stamp, map cleared, bookkeeping, and the clear rule of Property 49) because they fail for different reasons and each has its own mutation check. The art properties follow the same split: pure functions (`checkArt`, the stamp alpha and mask, `mapDemonScale`, `markerToStage`, `artView`, the contrast function) get fast-check properties, while the real files and the real `docs/art-sources.md` get example tests, because the files are the only input there. PBT is **not** used for the DOM, the browser audio and speech engines, camera permission, layout on a real phone, or the Punch gate itself; those are example tests, static scans, finite exhaustive tables, or hand tests. Each property below states its test type (**fast-check** is the property-based type; **example** is an example-based test). Generators for time-based properties use `fast-check` integers for timestamps; the test process runs in the `America/New_York` time zone.

### Property 1: Work-hours elapsed time is contained and additive

*For any* valid settings, any `fromMs <= midMs <= toMs`, `workElapsedMs(from, to)` is between 0 and `to - from`, equals `workElapsedMs(from, mid) + workElapsedMs(mid, to)`, and is 0 whenever `[from, to]` lies entirely outside the work window or entirely on days off. The Demon size added by `applyGrowth` equals `workElapsedMs / 60 minutes` before the cap.

**Validates: Requirements 6.6, 6.7, 6.8**

Test type: fast-check. Example tests add the DST days 2026-03-08 and 2026-11-01 (a 00:00–06:00 window measures 5 h and 7 h), a window ending at 24:00, and a gap longer than `MAX_SCAN_DAYS`.

### Property 2: Demon size stays within 0 to 5 under every update

*For any* starting size in [0, 5] and any sequence of growth, "I just moved" shrinks and Session shrinks, the size is always within [0, 5]. `sessionShrinkSteps(classification, planned)` is `FINISHED_SESSION_SHRINK_TOTAL` for a `cleared` outcome, otherwise `countedSegments × SEGMENT_SHRINK_STEPS` (only Segments that counted at least one Unit), and never negative, for any planned count of 1 or more.

**Validates: Requirements 6.10, 6.11, 21.4, 23.2**

Test type: fast-check.

### Property 3: A clock that moves backwards adds no growth

*For any* demon with `updatedAtMs > nowMs`, `applyGrowth` returns the same size and `updatedAtMs = nowMs`. *For any* `toMs <= fromMs`, `workElapsedMs` is 0.

**Validates: Requirements 6.9**

Test type: fast-check.

### Property 4: Temple Fair Map time text selection and demon scale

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

### Property 10: Map config validation accepts exactly the valid configs

*For any* generated Map config, `validateMap` reports a problem when, and only when, at least one of these holds: a move id is not `squat`, `second` or `lion`; a Segment's `seconds` is not a positive finite number; a Stop has no Segment; a Stop id, place name or demon name is missing or duplicated; a fallback colour is missing or not `#rrggbb`; an intro is missing or longer than 10 words; a background, demon or Stamp art key is missing; a marker is missing, has a coordinate outside 0 to 1 or a radius outside (0, 0.5]; a `lion` Segment has no replacement move or one that is `lion`; the planned total for either value of `lionEnabled` is outside `targetSeconds ± 30 s`. The shipped `MAP_CONFIG` passes, and a test mutates one field of each kind in the shipped data and expects the matching problem.

**Validates: Requirements 4.1, 4.2, 4.8, 4.9, 24.6**

Test type: fast-check for the validator; example for the shipped `MAP_CONFIG`.

### Property 11: Planned total, duration windows and real run time

*For any* valid Stop config and `lionEnabled` value, `plannedTotalMs` equals the tutorial planned length (when the flag is yes) plus the sum of the resolved Segment seconds plus 8000 ms times the resolved count minus 1. For the shipped Map config, the planned totals are 82 s, 98 s, 106 s (Stop 3, lion enabled) and 106 s (Stop 3, lion disabled, three 30-second Segments), each within its target ± 30 s, and the real run time (intro slot + tutorial + 6 s lead-in per Segment + Segment seconds) is at most the planned total plus 30 s.

**Validates: Requirements 4.2, 4.9, 9.7**

Test type: fast-check for the formula; example (arithmetic on the shipped constants) for the four shipped totals and the real run time, plus one scripted full Session per Stop with arms visible.

### Property 12: Move ids resolve at run time from the constants

*For any* Stop config, `secondMove` in `{ 'punch', 'sumo-hold' }` and `lionEnabled` boolean, `resolveSegments` keeps the order of the config, maps `squat` to `squats` and `second` to `secondMove`, contains no `lion` Segment when `lionEnabled` is false and puts the Segment's own `replaceWhenLionOff` move in its place with the same seconds, contains every `lion` Segment when it is true, and never changes the number of Segments or any Segment's seconds. `chooseSecondMove` returns `punch` only when the constant says `punch` and `standingTorsoLength` is not `null`.

**Validates: Requirements 4.5, 4.6, 4.10, 14.1, 14.2**

Test type: fast-check. Example: with lion disabled no resolved list for any shipped Stop contains a lion Segment, Stop 3 resolves to squat, second, squat (three 30-second Segments), and the spoken Stop result text names no lion move.

### Property 13: Unlocking is monotonic and immediate

*For any* sequence of `sessionEnded` events (any Stop ids, outcomes `cleared` or `notCleared`, and dates) applied with `reduceProgress`, a Stop that is unlocked never becomes locked, a Stop that is cleared never becomes uncleared, the number of cleared Stops never decreases, Stop 1 is always unlocked, and after a `cleared` event for an unlocked Stop N the Stop N + 1 (when it exists) is unlocked in the state returned by that same call.

**Validates: Requirements 5.1, 5.6**

Test type: fast-check (command sequences).

### Property 14: A Stamp is granted at most once per Stop and only on a clear

*For any* sequence of `sessionEnded` events, `newStamp` is true at most once for each Stop id, only for an event whose outcome is `cleared` on an unlocked Stop that was not yet cleared; the stored date of a Stop never changes after it is set; a `notCleared` event leaves the state equal to the previous state and all effects false; a `cleared` event on an already cleared Stop leaves the state equal and sets `stampAlreadyEarned`; the set of Stamps always equals the set of cleared Stops.

**Validates: Requirements 5.2, 5.3, 5.4, 5.10**

Test type: fast-check (command sequences against a simple reference model).

### Property 15: Locked Stops cannot start, and the primary button follows the progress

*For any* progress state and any Stop id, `canStart` is true exactly when the Stop is unlocked, and a `cleared` event for a locked or unknown Stop leaves the state unchanged. `primaryAction` returns "Start: Stop 1" when no Stop is cleared, "Continue: Stop N" with N the lowest-numbered Stop that is unlocked and not cleared when some but not all Stops are cleared, and "Replay a Stop" when all Stops are cleared; the hint of a locked Stop is "Clear Stop N to unlock." with N the previous Stop's number.

**Validates: Requirements 3.10, 3.11, 3.13, 5.10**

Test type: fast-check.

### Property 16: The Map is cleared exactly when all Stops have a first clear

*For any* progress state, `derive(...).mapCleared` is true if and only if every Stop id of the Map config is cleared. *For any* event sequence, `mapJustCleared` is true for at most one event, for the event that adds the last missing Stop, never for a replay, and never for a `notCleared` event; so the Map-cleared screen is requested at most once per progress history.

**Validates: Requirements 22.1, 22.3, 22.4**

Test type: fast-check (command sequences, Map configs of 1 to 5 Stops).

### Property 17: Session bookkeeping for cleared and not-cleared Sessions

*For any* previous data and any ended Session, `finishSession` appends the summary (capped at 30); a not-cleared Session (stopped, or ran to the end with a zero-Unit Segment) never changes the cleared set, the Stamps or the unlocked Stops, and is saved with its `outcome` kind; a Session with at least one Unit (cleared or not) sets Last-moved to the end time and shrinks the Sitting Demon by `sessionShrinkSteps(classification, planned)`, that is by `FINISHED_SESSION_SHRINK_TOTAL` for a clear and by the number of Segments that counted at least one Unit otherwise; a Session with no Unit changes neither the Demon size nor Last-moved; a cleared Session shrinks by `FINISHED_SESSION_SHRINK_TOTAL` for a first clear and for a replay alike; a replay adds no Stamp; `justMoved` shrinks by 1, sets Last-moved and never changes the progress.

**Validates: Requirements 5.4, 20.1, 20.3, 20.4, 20.11, 21.4, 21.5, 23.2, 23.5**

Test type: fast-check.

### Property 18: One shared flow runs every Stop

*For any* valid generated Stop config (1 to 4 Segments of 5 to 60 s, tutorial flag either value) and the same `SessionRunner`, driven by synthetic detectors that emit a Unit every second, the Session emits one `segmentStart` per resolved Segment in order, ends each Segment after exactly its configured seconds of unpaused time, finishes with outcome `cleared`, and the runner source contains no reference to a Stop id. The three shipped Stop configs run through the same runner with the same expectations. A static scan fails when a Stop id, place name or demon name literal appears in any source file other than `stops.js`.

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

*For any* catalogue `spoken` entry, Stop intro line and builder output, the word count is at most 10, except `getResultsSentence`, `getStoppedAck` and the Map-cleared line; no text contains `glute`, `adductor` or `valgus`.

**Validates: Requirements 4.8, 16.7, 16.9**

Test type: exhaustive over the catalogue and the Map config; fast-check over builder arguments.

### Property 38: Listening-only completeness

*For any* event of each type in `SESSION_EVENT_TYPES` with arbitrary payload, `AudioDirector.cuesFor` returns at least one of a tone or a voice line, and a static scan shows that every `type` emitted in the source is in the list and in the director table. The table includes the first Stamp, "Next stop unlocked." and the Map clear.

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

### Property 41: The Temple Fair Map, Stop result, Map-cleared, Tutorial and settings screens fit

*For all* time-line texts, every Stop of the shipped Map config in each of its three states (locked, next, cleared), all primary labels, every Demon size from 0 to 5, and the viewports 360×740, 375×667, 390×844 and 430×932, the rectangles of the Temple Fair Map elements lie inside the stage and overlap none of each other, each Stop label has at most 2 lines for its number, place and demon text, and the primary button is the largest control; on 390×844 the vertical zones end at or above 96.6 vh. *For all* result cases (cleared, stopped, segmentMissed) with worst-case sentences and info lines, the bottom edge of the result screen including the Coach image is at most `RESULT_ITEMS_MAX_VH` with the coach sentence at near size and the Coach image overlapping no text and no button. The Tutorial screen with its Coach image, the Map-cleared screen and the settings sheet fit in 100 vh.

**Validates: Requirements 3.1, 3.8, 3.9, 3.16, 18.10, 21.3, 24.7, 24.13**

Test type: exhaustive table over the finite catalogue and the shipped Map config.

### Property 42: The Stop result sentence follows the first-match rule

*For any* integers n, k, s with k, s <= n, `getResultsSentence(n, k, s)` returns the rule-a sentence when `k >= 1`, else rule-b when `s >= 1`, else rule-c when `n >= 1`, else rule-d, and it contains the given numbers. For a Stop with no squat Segment the same rules use the Session totals and the word "moves".

**Validates: Requirements 21.2**

Test type: fast-check.

### Property 43: Nothing blames the user and nothing breaks the culture rules

*For all* catalogue texts, spoken lines, Stop names, demon names, intro lines, Tutorial texts and builder outputs (builders called with random integers), none contains the whole words "fail" or "failed" (so an early stop or a Segment with no Unit is never called a failure), none matches a blame pattern (lazy, should have, gave up, quit, shame, disappoint, penalty, streak, "you didn't", "you missed"), none contains "sitting time" or "you have been sitting", none contains "correction", a medical-claim word or the word "Station", and none contains a banned culture term ("Mazu", "媽祖", "good brothers", "Ghost Month", "divination", "moon blocks"). The one allowed fault line, "Something went wrong. We saved what you did.", is on an explicit allow-list. The stopped-Session texts and the acknowledging line "Nice moving! Do every move once to clear this stop." are in the scanned set.

**Validates: Requirements 3.7, 20.5, 20.7, 20.11, 25.1, 25.2, 25.3, 25.4, 25.7, 25.10**

Test type: exhaustive over the catalogue and the Map config; fast-check over builder arguments; planted-word tests.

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

### Property 48: Art resolves through the manifest and never blocks play

*For any* art key of the manifest and any load outcome (ready, error, timeout, never started), `artView` returns either an image view whose URL matches `^/art/[a-z_]+\.webp$` and equals the manifest URL, or a fallback view with a colour and a non-empty text label, and never throws; no URL in `art-manifest.js` or `stops.js` starts with `http`; `ArtLoader.whenReady(keys, timeoutMs)` resolves (it never rejects and never takes longer than the timeout plus one tick), and every key named by the Map config exists in the manifest.

**Validates: Requirements 24.9, 24.11, 24.12, 24.15**

Test type: fast-check over keys and outcomes with a fake `Image`; static scan of the two data files.

### Property 49: A Stop is cleared only when every Segment counted a Unit

*For any* planned Segment list (1 to 4 Segments) with any `units` per Segment and any `completed` flags, `classifySession` returns `cleared` if and only if every Segment is completed and every Segment has `units >= 1`; it returns `segmentMissed` when every Segment is completed but one has no Unit; it returns `stopped` otherwise; `countedSegments` equals the number of Segments that are completed with `units >= 1`. A `reduceProgress` fed the outcome of `classifySession` adds a Stamp and an unlock only for `cleared`. Example: Stop 2 with 12 squats and 0 second-move Units, both Segments ran to the end, gives `segmentMissed`, no Stamp, Stop 3 still locked, and the Coach line "Nice moving! Do every move once to clear this stop."

**Validates: Requirements 5.2, 5.4, 5.10, 20.1, 20.3, 20.11, 20.12**

Test type: fast-check for the classification and its link to the reducer; example for the Stop 2 case.

### Property 50: The three markers stay on the painted circles and inside the screen

*For any* stage size with width 320 to 480 px and aspect ratio (width ÷ height) between 0.35 and 0.667, the three markers of the shipped Map config, placed by `markerToStage` (which uses `mapLandmarkToCanvas`), lie completely inside the stage, have a diameter of at least 44 px, are in the order Stop 1 lowest to Stop 3 highest, and leave the bottom third free (the lowest marker's bottom edge is above two thirds of the stage height). The same holds as named examples for 360×740, 375×667, 390×844 and 430×932. `markerToStage` agrees with the formula of Requirement 24 criterion 8 (`scale = max(w ÷ 1024, h ÷ 1536)`, centre and radius in pixels) for any marker and stage. A mutation that moves one starting marker's `cx` to 0.95 turns the test red.

**Validates: Requirements 3.17, 24.6, 24.7, 24.8**

Test type: fast-check over stage sizes; example for the four named viewports.

### Property 51: The art files fit the budget and the caps

*For any* list of manifest entries, `checkArt(entries)` reports a problem if and only if the total bytes are above `ART_BUDGET_BYTES`, or an image is above the pixel cap of its kind, or a required key is missing, or an entry's size or bytes differ from the file on disk. On the real `public/art/` folder it reports no problem: 13 files, total at most 2,097,152 bytes, backgrounds at most 1024×1536, demons and Coach at most 768 on the long edge, Small demons at most 512, Stamps at most 320, and `docs/art-sources.md` has a row for every file.

**Validates: Requirements 24.9, 24.10, 24.16, 24.17**

Test type: fast-check for `checkArt` on generated entries; example on the real folder. A mutation that adds a 2.1 MB file turns it red.

### Property 52: Stamp extraction keeps ink, drops paper and leaves a transparent border

*For any* pixel colour, the stamp alpha `clamp((R − max(G, B) − LO) ÷ (HI − LO), 0, 1)` is between 0 and 1, does not decrease when redness increases, is 0 for every pixel whose redness is at most `LO` (the aged paper) and 1 for every pixel whose redness is at least `HI` (the ink). *For any* stamp size, the circular mask is 0 for every pixel at the border and for every pixel at or beyond the mask radius. On the three real stamp files every border pixel has alpha 0 and no ink is clipped by the mask (alpha near the mask edge is below 0.02).

**Validates: Requirements 24.4, 24.17**

Test type: fast-check for the two pure functions; example on the three output files (this one decodes with `sharp`).

### Property 53: Text over art keeps its contrast

*For all* backgrounds of the manifest, white text on the panel `rgba(18, 10, 8, 0.72)` composited over the background's `p99Luma` has a contrast ratio of at least 4.5, and over a pure white pixel (the worst case) at least 3.0. *For any* `p99Luma` in [0, 1] the ratio is non-increasing as `p99Luma` grows.

**Validates: Requirements 24.14**

Test type: exhaustive over the 4 backgrounds; fast-check for the monotonicity of the contrast function.

### Property 54: The growing Sitting Demon never covers a marker or a button

*For any* Demon size in [0, 5] and any slot size, `mapDemonScale` is at most `1.0 + 0.2 × size`, at most `slot.h ÷ base.h` and at most `slot.w ÷ base.w`, so the scaled demon fits its slot. *For all* sizes 0, 0.5, … 5 and the four named viewports, the slot lies in the bottom third and overlaps no marker circle, no Stop label, no next-Stop portrait, the primary button or the "I just moved" button; on 390×844 the scale for size 5 is 2.0.

**Validates: Requirements 3.2, 3.9, 24.2**

Test type: fast-check for `mapDemonScale`; exhaustive table for the viewports.

---

## Error Handling

All messages are catalogue entries, shown through `setCoach()` or the view-model `notice` slot, and spoken when voice is available. Raw errors go to `console.error` only and are never shown (Requirement 26 criterion 5).

| Failure | Handling | Message (catalogue name, tag) |
|---|---|---|
| Camera permission denied | `screen = 'fair-map'`, buttons re-enabled | `CAMERA_BLOCKED` (near); spoken short variant |
| Other camera error | `screen = 'fair-map'` | `CAMERA_ERROR` (near) |
| Model fails to load | `screen = 'fair-map'` | `MODEL_FAILED` (near); spoken short variant |
| Model loading | progress bar | `LOADING` (far); "Loading. It won't take long." spoken once |
| Body cut off / too dark in Pre-Check | existing `PreCheckHandler` text, spoken | `STEP_BACK`, `CANT_SEE_KNEES` |
| Pose lost during Calibration | counts as not high-visibility; Pre-Check restarts when more than half of the window is not high-visibility (Requirement 2) | `CALIBRATION_RETRY`, spoken |
| Calibration restart | existing behaviour | spoken from the phase change |
| Knees or arms missing over 1 s in a Segment | Out-of-frame pause | `STEP_BACK_KNEES`, `STEP_BACK_ARMS` |
| Lion hip leaves the frame | same pause | `LION_EDGE` |
| Out-of-frame over 60 s | end as stopped Session, save | `AUTO_STOP` |
| Stop tap, Stop gesture | end as stopped Session, save | `STOPPED_ZERO` or the stopped acknowledgement |
| Page hidden during a Session | `CameraManager` already releases the camera; `SnackApp` ends the Session as stopped and saves; the Stop result shows when the page returns | stopped acknowledgement or `STOPPED_ZERO` |
| Unexpected exception in `tick()` or `onPoseFrame()` | `main.js` try/catch calls `SnackApp.fail(err)`: log, end as stopped, save; if `fail` itself throws, return to the Temple Fair Map | `RUNTIME_ERROR` (near) |
| Map config fails `validateMap` at load | `SnackApp` uses `FALLBACK_MAP` (a frozen, tested copy of Stop 1, also in `stops.js`) so the Temple Fair Map shows Stop 1 only; no message (Requirement 26 criterion 7) | none |
| Unknown Stop id in stored progress (Map config changed) | ignored by `derive`; known Stops keep their state | none |
| `speechSynthesis` missing or voice never starts | cues stay on screen, Count sounds continue | `VOICE_UNAVAILABLE` (near, once) |
| Voice fails after the first cue | silent mode | none |
| AudioContext not running | `ctx.resume()` once, play anyway; no message | none |
| `localStorage` unavailable or throws | in-memory data for the visit | `STORAGE_UNAVAILABLE` (near, once) |
| Stored data missing, unreadable, unknown version | defaults, Demon size 0, Stop 1 unlocked, no Stamps | none |
| Stored version 1 | migrated (progress reset to empty) | none |
| End time not later than start time | previous settings kept | `SETTINGS_END_BEFORE_START` (near) |
| Device clock moved back | no growth, `updatedAtMs = now`, elapsed text reads 0 h 00 min | none |
| Camera released while the result screen is open (60 s idle) | screen and buttons stay; gesture off | none |
| An art file is missing, fails to decode or is slow | `artView` returns the fallback: the Stop's fallback colour for a background, a coloured shape with the text name for a demon, the Coach or a Stamp; the Session or screen continues; `console.warn` only | none |
| Art arrives after the screen was drawn | used from the next screen change, never in the middle of a Segment | none |
| Landmark-like data passed to `Storage.save` | rejected, nothing written, developer log | none (cannot happen in normal use; guarded by a test) |

---

## Testing Strategy

### Layers

| Layer | Tool | Used for |
|---|---|---|
| Unit and example tests | Vitest (`npm test` = `vitest --run`) | state machines, call order in the Start tap, texts, schedules, camera hand-over |
| Property tests | fast-check 3.22.0, at least 100 runs each, tag `// Feature: exorcism-snack, Property N: <text>` | properties marked fast-check above |
| Exhaustive tables | Vitest | fit and catalogue checks over the finite message set and the shipped Map config |
| Static scans | Vitest reading source files | privacy, single writer, catalogue-only text, event-type coverage, no Stop id, place name or demon name outside `stops.js`, local-only art paths, no `sharp` import in `app/*.js` |
| Art checks | Vitest reading `public/art/`, `art-manifest.js`, `docs/art-sources.md` (decoding with `sharp` for the Stamp border check) | file presence, total budget, pixel caps, manifest matches files, provenance rows, contrast over art |
| Tool check | `npm run prepare-art` run by the owner or the agent | rebuilds `public/art/` and `art-manifest.js` from `../美術/`; fails with a plain message if a self-check fails |
| Hand tests on a real phone | the owner | everything the browser decides: voice, tones, camera, layout, the Punch gate, the whole map |

Both the unit and the property tests are needed: examples pin concrete behaviour (the Start tap order, the negative gesture test, the shipped Map config), properties cover the input space (time arithmetic, storage, rates, unlock and stamp rules over any event order). Time-based tests use injected clocks; there is no `setTimeout` in tests. `process.env.TZ` is fixed to `America/New_York` through `test.env` in `vite.config.js` (that file is excluded from the source scans, as today).

### Test files

`stops.test.js` (the shipped Map config passes `validateMap`, data-only scan, the lion-off Stop 3 resolves to squat, second, squat), `art.test.js` (Properties 48, 51, 52, 53: manifest, budget, caps, Stamp border, contrast, `docs/art-sources.md` rows), `prepare-art.test.js` (the pure parts of the script: `stampAlpha`, circular mask, `assertInside` refusing any output path outside `public/art/` and `.art-preview/`, `ART_SOURCES` lists only existing source names), `map-view.test.js` also covers Properties 50, 54 and the label wrapping, `stop-plan.test.js` (resolution, validation, budgets for all four shipped totals), `map-progress.test.js` (unlock, stamp, replay, stopped, map cleared, primary action), `map-view.test.js` (Stop rows, hints, labels), `demon-time.test.js`, `snack-data.test.js` (`finishSession`), `storage.test.js` (including the v1 migration), `frame-metrics.test.js`, `squat-detector.test.js` (real `RepCounter`), `punch-detector.test.js`, `sumo-detector.test.js`, `lion-detector.test.js`, `moves.test.js`, `gesture-detector.test.js`, `segment-clock.test.js`, `session-runner.test.js` (one shared flow for all three Stops, Tutorial, Stop request, pauses), `small-demons.test.js`, `audio-director.test.js`, `voice-policy.test.js`, `voice.test.js` (fake `speechSynthesis`), `tone.test.js` (fake `AudioContext`), `punch-gate.test.js`, `snack-art.test.js`, `snack-app.test.js` (Start-tap order, intents, view model, camera hand-over, idle release), `calibration-engine.test.js` (new; the additive fields and the Requirement 2 regression tests), plus the extended `privacy.test.js`, `wiring.test.js`, `messages.test.js`.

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
| **Unlock on a not-cleared Session** | let `reduceProgress` add to `cleared` for `outcome: 'notCleared'` | Properties 13, 14 and 17 |
| **Stamp once** | overwrite the stored date on a replay (drop the "already cleared" branch) | Property 14 |
| **Stamp only on a clear** | grant the Stamp when the outcome is `stopped` and Units ≥ 1 | Property 14 and 17 |
| **Locked Stop starts** | make `canStart` return true for every Stop | Property 15 |
| **Map cleared too early** | use `some` instead of `every` in `mapCleared` | Property 16 |
| **Map cleared twice** | set `mapJustCleared` on replays of the last Stop | Property 16 |
| **Stopped Session shrinks by 3** | apply the cleared shrink when `completed < planned` | Property 17 |
| **Next stop re-requests the camera** | call `CameraManager.start()` unconditionally in the start path | Property 19 |
| **Idle camera release** | change `RESULTS_IDLE_MS` to 600000 | Property 19 |
| **Per-Stop code path** | add `if (stopId === 'stop-3')` to `session-runner.js` | the static scan of Property 18 |
| **Lion-off replacement** | make `resolveSegments` keep the `lion` Segment (or change the replacement's seconds) when lion is disabled | Properties 10, 11 and 12 |
| **Clear needs every Segment** | in `classifySession`, drop the `units >= 1` condition | Property 49 and the Stop 2 example |
| **Segment-missed Session stamps** | let `segmentMissed` give outcome `cleared` | Properties 14, 17 and 49 |
| **Zero-Unit Segment shrinks the demon** | count every completed Segment in `countedSegments` | Properties 2 and 17 |
| **Marker mapping** | change a starting `cx` in `stops.js` to 0.95, or write a second cover formula that ignores the crop | Property 50 |
| **Art budget** | add a 2.1 MB file to `public/art/` | Property 51 |
| **Stamp border** | raise the circular mask radius to the full half side | Property 52 |
| **Stamp paper** | set `STAMP_ALPHA_LO` to 40 (below the paper's redness) | Property 52 |
| **Panel contrast** | set `TEXT_PANEL_ALPHA` to 0.3 | Property 53 |
| **Demon over a button** | remove the slot cap in `mapDemonScale` and shrink the viewport width to 320 | Property 54 |
| **Art blocks play** | make `whenReady` wait without a timeout on a never-loading fake image | Property 48 |
| **Remote art URL** | change one manifest URL to `https://...` | Properties 9 and 48 |
| **Fail wording** | add the text "This stop failed." to the catalogue | Property 43 |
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
| Temple Fair Map fit | add a fifth line to a locked Stop's label so it reaches the next marker | Property 41 |
| Blame scan | add the text "You gave up" to the catalogue | Property 43 |
| "Station" scan | add the text "Station 1" to a Stop name | Property 43 |
| Arm check | skip the wait | the Announce test "no countdown until arms are visible" |
| Torso fallback | return `'punch'` with a `null` torso | Property 24 |

### Hand-test checklist (real phone)

After each batch of tasks the owner runs these on an iPhone (Safari) and, where noted, an Android phone (Chrome). The app is served over HTTPS as for Step 1 (`npx vite --host`).

1. **iPhone voice unlock.** Open the page fresh (no earlier tap). Tap "Start: Stop 1" once. Expect the first line, "Let's go. Step back until I can see your knees.", within about one second, then the camera permission prompt. Repeat with the side ringer/silent switch on and off and note whether tones or voice are muted by it.
2. **Temple Fair Map.** The map picture fills the screen, the three markers show their state (Stop 1 with its number and the Sitting Demon portrait beside it, Stops 2 and 3 with a lock and "Clear Stop 1 to unlock."), the Sitting Demon, the time line and the primary button show on one screen, nothing cut off and no marker hidden. Open the page with the Safari address bar shown and hidden (scroll the page or rotate and back): the lock and number stay centred on the painted gold circles. Tap "I just moved": the demon shrinks, the line is spoken only after a Start tap has unlocked audio, no camera light.
3. **Listening-only run.** Start Stop 3, stand 2 m away and turn the screen away so it cannot be read. Finish all three segments by sound alone. Check you hear: calibration start and result, the intro line, each move name, every countdown, a tone per Unit, "Five." at every 5th Unit, a form line with a bad tone for a deliberate error, "Nice, that one's gone.", seconds-left calls in Sumo hold, a segment result line, and the Stop result sentence. No silence longer than 5 s.
4. **Stop by gesture.** In a low stance raise both hands above the head for 3 s: nothing happens. Stand up, raise both hands for 1 s: "Stop now?" is spoken and shown. Lower the hands and wait 6 s: the Segment continues. Raise again twice within 5 s: the Session ends with the acknowledgement.
5. **Stop by tap.** Tap Stop mid-segment: immediate Stop result, acknowledgement spoken, camera light off after "Back to the map".
6. **Out of frame for 60 s.** Walk out of the frame in Segment 1. Within about 1 s hear "Paused. Step back in when you're ready." After 60 s hear "No problem. We saved what you did." and see the Stop result with the units counted, "This stop isn't cleared yet. Try it again any time.", no Stamp and the next Stop still locked.
7. **Walk back in.** Step out for 10 s and return: "Welcome back. Three, two, one, go." and the clock resumes (the time left matches).
8. **Punch gate (the go/no-go test).** Open `?debug=1`, tap *Punch test*. Phone about 2 m away, front camera, normal indoor light. Run the gate twice: each run is Test A (30 deliberate alternating punches in a horse stance, 15 per arm, then stand up and raise both hands) and Test B (30 s in a horse stance, swaying and moving the arms without extending them). Pass needs 27 to 33 in each Test A and at most 1 in each Test B. Write date, phone model, the four counts and the decision into `docs/punch-gate.md`, then set `SECOND_MOVE` once.
9. **Work hours.** In settings put the work window around the current time; the time line shows with hours and minutes. Move the window away: "The demon is resting. It only grows during your work hours." Mark today as a day off: "Day off. The demon is resting." Try an end time before the start: the previous values stay and the near message shows.
10. **Private browsing.** Open in a private tab: the storage message shows and the Session still works.
11. **Layout.** On 390×844 and on a smaller phone (about 360×640) check the three items never overlap the Stop button, demons or Debug panel. Provoke the long cues: step out in Lion steps ("Smaller steps, stay in view.") and raise hands while standing ("Stop now? Raise hands again."). Check the Temple Fair Map, the Stop result screen with a long sentence, and the Map-cleared screen each fit on one screen.
12. **Performance.** With `?debug=1` the FPS line stays near the Step 1 value while two Small demons are on screen; the phone does not get hot in one Stop. Read the FPS with "Art on" and "Art off" in the Debug panel during a Segment: art on must be within 10% of art off (Requirement 24 criterion 15). Start a Stop right after the page loads: no picture pops in during the Segments.
13. **Network and storage.** On desktop Chrome, open the Network tab: only the model files load. In Application → Local Storage only `exfit.*` keys exist and none contains pose or frame data.
14. **Step 1 still works.** Open `?mode=squat`: the old flow runs as before.
15. **Clear all three Stops in one sitting.** From a clean browser profile, tap "Start: Stop 1" and clear Stop 1 (hear the Tutorial first, 14 s). On the result screen check "Stop stamp earned!", "Next stop unlocked." and the buttons "Next stop" and "Back to the map". Tap "Next stop": **no camera permission prompt appears and the camera light stays on**; Pre-Check and Calibration run again, then Stop 2. Repeat for Stop 3. After the third clear, taking the primary button shows the Map-cleared screen once, then the map with three Stamps and the button "Replay a Stop". Note the total time and compare with the planned totals (about 1.5 min, 1.6 min, 1.8 min of exercise).
16. **Replay a Stop.** With the Map cleared, tap "Replay a Stop", pick Stop 2 and clear it. The result shows "Stamp already earned.", the Stamp date on the map does not change, the Map-cleared screen does not appear again, and the Sitting Demon still shrinks if it had grown. Replay Stop 1: the Tutorial plays again.
17. **Stop early in Stop 2.** Start Stop 2 on a fresh profile that already has Stop 1 cleared. Stop with the gesture during the second Segment. The result acknowledges the Units counted, shows no Stamp and says the Stop is not cleared yet; the map shows Stop 3 still locked and the primary button still reads "Continue: Stop 2". Then clear Stop 2 and confirm Stop 3 unlocks.
18. **Judge flow from a fresh browser profile.** Use a new browser profile (or a private tab with storage allowed) with no earlier visit. Without opening settings: one tap on "Start: Stop 1", answer the camera prompt, and clear all three Stops, using only what the screen and the voice say. Count the taps (the Start tap, the camera prompt once, then "Next stop" twice) and confirm nobody has to read a small text.
19. **Result idle.** On a result screen wait 60 s: the camera light goes off, the screen and buttons stay, "Next stop" asks for the camera again.
20. **Segment ran to the end with a move missed.** In Stop 2 do the squats but stand still during the Second move. The result says "Nice moving! Do every move once to clear this stop." first (spoken and shown), then the squat sentence, the Stop 2 demon is pushed back, there is no Stamp and no "Next stop" button, Stop 3 stays locked, and the demon shrinks by 1 (only the squat Segment counted). Nothing says "fail".
21. **Art check by eye.** Run `npm run prepare-art`, open `.art-preview/stamps.png` and `.art-preview/contact-sheet.png`, and tick the five points of the stamp check; look at every Stop background, every demon and the Coach on the phone. Write the date in the Culture check section of `docs/art-sources.md`.
22. **Markers on a small phone.** On the smallest phone you own (or the browser's 360×740 and 375×667 device modes) the three markers are fully visible, the labels do not touch the next marker, and the Sitting Demon touches no button at any size it reaches.

Before each commit: `npm test` and `npx vite build --mode development` pass, `.gitignore` does not exclude `.kiro`, and the Kiro journal gets its entry.

---

## Approved design decisions (2026-11-18)

The owner approved all 22 items of the earlier "Design decisions to confirm" list on 2026-11-18. They are recorded here, updated for the Temple Fair Map naming (Temple Fair Map, Map clear, Map-cleared screen, Stops Temple Plaza, Troupe Ground and Lion Dance Stage).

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
15. **Finish bonus:** a Stop clear shrinks the demon by 3 in total, also when lion is disabled (Stop 3 then still has three Segments).
16. **Seconds-left calls** in Sumo hold refer to the Segment time left, not the hold seconds left.
17. **Stopped-Session acknowledgement count** uses the most recent Segment that has at least one Unit.
18. **Placeholder art: replaced.** The code-drawn placeholder demons and stamps are gone. The owner's finished art (Requirement 24, decision 21) is used instead; see "Art pipeline, art use and provenance". Only the lock, gear, hint and Tutorial shapes stay drawn in code.
19. **The model preloads on the Temple Fair Map** (no camera), so the Start tap usually goes straight to the camera.
20. **A page that becomes hidden during a Session** ends it as a stopped Session and the Stop result shows when the user returns.
21. **Step-1 calibration defect:** Requirement 2 requires the fix and its regression tests; it is a design item above ("Calibration pose-lost fix") and **its task is to be scheduled when tasks are written**.
22. **Lion step "low"** is judged at the direction change, with one design-added constant `stepTurnFactor = 0.15`.
23. **Sitting Demon placement (approved 2026-11-19):** in the map's calm bottom area, left of the buttons, with a capped on-map scale.
24. **Next-Stop portrait (approved 2026-11-19):** the next Stop's demon is a small portrait beside its marker; cleared markers hold the Stamp, locked markers a lock.
25. **Not-cleared result order (approved 2026-11-19):** the acknowledging line is shown and spoken first, then the form sentence.
26. **Shrink rule (approved 2026-11-19):** only a Segment that counted at least one Unit shrinks the Sitting Demon, 1 step each; a clear is 3 in total; never below 0.
27. **Image library (approved 2026-11-19):** `sharp`, exact-version dev dependency, used only by the art script and one art test.
28. **Cut-out provenance (approved 2026-11-19):** rembg, `isnet-general-use`, dates as in the art-sources plan.
29. **Map controls (approved 2026-11-19):** gear icon for settings, two-line primary button, and a notice banner that may cover the Stop 3 marker for up to 6 s.

---

## Design decisions to confirm (resolved)

All seven items were approved by the owner on 2026-11-19 and are listed above as items 23 to 29.

## Implementation notes (small fixes made while building)

- 2026-11-20 (task 3.3): baseline fields are `standingTorsoLength` and `standingHipWidth`; torso uses `PhaseController.aspect ?? 1` until the aspect is set (task 8.1).
- 2026-11-20 (task 4.1): `art-manifest.js` entries are `{ src, width, height, bytes, kind, alpha }`, not `{ url, w, h }`. `demon_shallow` is 341×512 (scaled only, no trim).
- 2026-11-20 (task 5.5): `storage.js` accepts a fractional demon size in [0, 5]; work-hours defaults have one source (`demon-time.js` / `snack-constants.js`). The `updatedAtMs > nowMs` branch in `applyGrowth` is redundant with the `toMs <= fromMs` guard; it is kept as an explicit guard.
- 2026-11-20 (task 6.3): progress is `{ cleared: { stopId: date } }`. `finishSession(data, stop, result, nowMs, map)` takes the map to compute `nextUnlocked` / `mapClearedNow`, and applies growth up to `nowMs` before shrinking, so a capped demon is not shrunk and then regrown. Shrink counts every Segment with ≥ 1 Unit, whether or not it ran to the end (Req 21.4); the wording above was aligned on this date.
- 2026-11-24 (UI mockup v2, owner): the camera image is shown only in Pre-Check and Calibration; during a Session the Stop background, the Stop demon and the Apprentice (`player_*`, 3 extra art files, 16 in total) fill the screen and the camera appears only as a hideable stick-figure window. Every counted Unit plays a hit effect and the `hit` tone; display only, counting unchanged. Camera asks for 1280×720 and the model is `pose_landmarker_full` (the lite model lost a person 2 m away in the owner's test).
- 2026-11-21 (UI mockup v1, owner): the map shows one small pill per Stop ("N · Place"); "No stamp yet." and the lock hint ("Clear Stop N to unlock.") move to the bottom sheet, and the stamp book slots show each Stop's stamp state. This changes where Req 3.8/3.13 texts appear, not the texts.
- 2026-11-20 (task 8): button taps call `SnackApp.intent()` synchronously instead of going through a queue (only the runner's `stop`/`hidden` intents are queued for the next tick); no DOM is written there. Until the Sumo and Lion detectors exist (tasks 13, 14), `playablePlan()` runs a Segment without a detector as squats so Stops 2 and 3 stay playable. The lead-in is 5.5 s (announce 2.5 + 3 × 1 s, the clock starts at "Go").

