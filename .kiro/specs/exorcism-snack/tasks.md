# Implementation Plan: Exorcism Snack

## Overview

Build the Temple Fair Map snack on top of the working squat counter, in dependency order. The current app goes to Vercel first so the owner can test on a phone this weekend. Language: JavaScript (as in the design). Tests: Vitest and fast-check 3.22.0 (`npm test`).

> **Working note:** Small contradictions found while working are fixed inside the task that finds them and recorded with one line in the spec (no large rewrites). Edit app files with Kiro's file tools so the hooks fire. Never use `git checkout`, `git restore`, `git stash` or `git reset --hard`.
> **Every batch** passes `npm test` and `npx vite build --mode development` before commit.

## Tasks

- [ ] 1. Deploy the current squat counter to Vercel
  - [x] 1.1 Add Vercel config for the Vite static build
    - Build `npm run build`, output `dist`; add `vercel.json` only if the defaults fail
    - No secrets or tokens in the repository
    - _Requirements: Squat_Counter_Spec Req 1.1, 7.1; tech.md_
    - Verify: `npx vite build` succeeds; `git diff` shows no secrets

  - [ ] 1.2 Production deploy
    - Deploy with the Vercel CLI or Git integration; note the HTTPS URL
    - _Requirements: Squat_Counter_Spec Req 1.1, 7.1; tech.md_
    - Verify: on a phone the HTTPS URL opens, the camera prompt appears, the squat counter runs; the Network tab shows only MediaPipe asset requests

  - [x] 1.3 Write `docs/deploy.md`
    - Short steps: how to redeploy, where the URL is, how to roll back
    - _Requirements: Squat_Counter_Spec Req 1.1; tech.md_
    - Verify: a second redeploy by following only this file works

- [x] 2. Hook check
  - [x] 2.1 Confirm the three hooks fire on an agent file save
    - Hooks in `.kiro/hooks/`: `no-data-upload`, `test-on-counter-save`, `ui-text-principles`
    - Save a matching file with a Kiro file tool; record the result in `docs/kiro-journal.md`
    - _Requirements: competition.md working rules_
    - Verify: all three appear in the Agent Hooks panel; each fired at least once (or the journal says which did not and why)

- [x] 3. Step-1 calibration pose-lost fix
  - [x] 3.1 Fix `calibration-engine.js` so an empty landmark array counts as not high-visibility
    - No throw; restart Pre-Check when low visibility exceeds half the window
    - _Requirements: 2.1, 2.2, 2.3_
    - Verify: `npx vitest --run calibration-engine.test.js`

  - [x] 3.2 Add `calibration-engine.test.js` regression tests
    - Whole window empty: Pre-Check restarts, no error; partly empty: Squat_Counter_Spec Req 3.5 rule on the rest
    - _Requirements: 2.4_
    - Verify: tests pass; mutation: remove the `!lm || lm.length < 27` guard, both examples go red, then re-edit to restore

  - [x] 3.3 Record Torso baseline and Hip width baseline in the same 2 s sample
    - Additive fields; missing baseline is `null` and never restarts Pre-Check
    - _Requirements: 1.1, 1.2_
    - Verify: `npm test` passes, existing squat baseline values unchanged

  - [ ]* 3.4 Write property tests for calibration
    - **Property 22: Torso and hip width recorded without changing the squat baseline**
    - **Property 23: Calibration restarts Pre-Check when the pose is lost**
    - _Requirements: 1.1, 1.2, 2.1, 2.2, 2.3, 2.4_
    - Verify: `npx vitest --run calibration-engine.test.js`

- [ ] 4. Art pipeline and provenance
  - [x] 4.1 Add `scripts/prepare-art.mjs`, `art-manifest.js` output and `npm run prepare-art`
    - `sharp` as exact-version devDependency; add `.art-preview/` to `.gitignore`
    - Copy the listed files from `../美術/` to `public/art/` as WebP (alpha for cut-outs); never modify originals
    - Stamps cut from `stamps_v2.png`; alpha below 8 set to 0 before trimming; Shallow Imp not re-cropped
    - _Requirements: 24.1, 24.2, 24.3, 24.4, 24.5, 24.9, 24.18_
    - Verify: `npm run prepare-art` exits 0 and writes 13 files; `git status` shows nothing changed under `../美術/`

  - [-] 4.2 Run the script and check the cut stamps by eye
    - Open `.art-preview/stamps.png` and `.art-preview/contact-sheet.png`
    - _Requirements: 24.4, 24.16_
    - Verify: the owner confirms by eye that the three cut stamps (gong, drum, lion head) are clean ink on transparency

  - [-] 4.3 Write `docs/art-sources.md`
    - One row per used file: source name, `public/art` name, content, tool and date, prompt summarised from `../美術/AI生成紀錄/`
    - rembg `isnet-general-use` for the six `_cut` files with dates (2026-11-04: coach, knee; 2026-11-19: sitting, phone, nightowl boss, shallow); culture check with owner date
    - _Requirements: 24.16, 25.3_
    - Verify: 13 rows present; the owner's culture-check date is filled in

  - [x] 4.4 Write `art.test.js`: files, ≤ 2,097,152 bytes total, pixel caps, transparent Stamp border, `art-sources.md` rows
    - **Property 51: The art files fit the budget and the caps**
    - _Requirements: 24.9, 24.10, 24.16, 24.17_
    - Verify: `npx vitest --run art.test.js`; mutation: add a 2.1 MB file to `public/art/`, test goes red, then delete it

  - [ ]* 4.5 Write `prepare-art.test.js` for the pure parts
    - **Property 52: Stamp extraction keeps ink, drops paper and leaves a transparent border**
    - _Requirements: 24.4, 24.17_
    - Verify: `npx vitest --run prepare-art.test.js`; mutation: set `STAMP_ALPHA_LO` to 40, test goes red

- [x] 5. Storage module and Sitting Demon time
  - [x] 5.1 Create `storage.js` and update `privacy.test.js` and `wiring.test.js`
    - Fixed key list, rejects forbidden keys, 30-summary cap, in-memory fallback, version-1 defaults
    - `localStorage` allowed in `storage.js` only; planted-violation tests prove it
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.7, 7.8, 7.9, 7.10_
    - Verify: `npm test` passes

  - [x] 5.2 Write property test for storage rejection
    - **Property 6: Storage never accepts landmark-like data or unknown keys**
    - _Requirements: 7.2, 7.3, 7.4, 7.8_
    - Verify: `npx vitest --run storage.test.js`; mutation: remove `pose` from the forbidden list, test goes red

  - [ ]* 5.3 Write property tests for storage load and fallback
    - **Property 7: Load is total, saved data round-trips, summaries capped**
    - **Property 8: In-memory fallback when localStorage fails**
    - _Requirements: 7.2, 7.5, 7.9, 7.10_
    - Verify: `npx vitest --run storage.test.js`; mutation: cap 30 to 31 goes red

  - [x] 5.4 Create `snack-constants.js` and `demon-time.js`
    - Work hours, Days off, growth and shrink as named constants; time text; backwards-clock rule
    - `process.env.TZ` fixed in `vite.config.js` `test.env`
    - _Requirements: 3.2, 3.3, 3.4, 3.5, 3.6, 6.1, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8, 6.9, 6.10, 6.11_
    - Verify: `npx vitest --run demon-time.test.js`

  - [x] 5.5 Write property tests for demon growth
    - **Property 1: Work-hours elapsed time is contained and additive**
    - **Property 3: A clock that moves backwards adds no growth**
    - _Requirements: 6.6, 6.7, 6.8, 6.9_
    - Verify: `npx vitest --run demon-time.test.js`; mutations: ignore `daysOff` (Property 1 red), remove the `updatedAtMs > nowMs` branch (Property 3 red)

  - [ ]* 5.6 Write property tests for size, text and settings
    - **Property 2: Demon size stays within 0 to 5**
    - **Property 4: Map time text selection and demon scale**
    - **Property 5: Settings validation keeps the previous values on bad input**
    - _Requirements: 3.2, 3.3, 3.4, 3.5, 3.6, 6.3, 6.5, 6.10_
    - Verify: `npx vitest --run demon-time.test.js`; mutation: remove the clamp in `applyGrowth`, Property 2 red

- [x] 6. Stop config, validation and progress rules
  - [x] 6.1 Create `stops.js` (data only) and `stop-plan.js` (`resolveSegments`, `validateMap`, `plannedTotalMs`)
    - Three shipped Stops, `FALLBACK_MAP`, lion-off replacement as data
    - `stops.test.js` and `stop-plan.test.js`: validation failures, totals for Stop 3 with and without lion
    - _Requirements: 4.1, 4.2, 4.4, 4.5, 4.6, 4.8, 4.9, 4.10, 26.7_
    - Verify: `npx vitest --run stops.test.js stop-plan.test.js`; mutation: keep the `lion` Segment when lion is off, tests go red

  - [ ]* 6.2 Write property tests for the config
    - **Property 10: Map config validation accepts exactly the valid configs**
    - **Property 11: Planned total, duration windows and real run time**
    - **Property 12: Move ids resolve at run time from the constants**
    - _Requirements: 4.2, 4.5, 4.6, 4.8, 4.9, 4.10, 14.1, 14.2_
    - Verify: `npx vitest --run stop-plan.test.js`

  - [x] 6.3 Create `map-progress.js` (reducer, `canStart`, `mapCleared`, primary action) and `snack-data.js` (`finishSession`, `classifySession`)
    - Clear needs every Segment with at least 1 Unit; Stamp once; shrink only for Segments with a Unit, 3 in total on a clear
    - _Requirements: 3.10, 3.11, 3.13, 5.1, 5.2, 5.3, 5.4, 5.6, 5.8, 20.1, 20.3, 20.4, 20.11, 21.4, 21.5, 22.1, 22.3_
    - Verify: `npx vitest --run map-progress.test.js snack-data.test.js`

  - [x] 6.4 Write property tests for unlock and stamps
    - **Property 13: Unlocking is monotonic and immediate**
    - **Property 14: A Stamp is granted at most once per Stop and only on a clear**
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.6, 5.10_
    - Verify: `npx vitest --run map-progress.test.js`; mutations: a not-cleared outcome adds to `cleared` (Properties 13, 14 red); overwrite the stored date on replay (Property 14 red)

  - [x] 6.5 Write property tests for clear and bookkeeping
    - **Property 16: The Map is cleared exactly when all Stops have a first clear**
    - **Property 17: Session bookkeeping for cleared and not-cleared Sessions**
    - **Property 49: A Stop is cleared only when every Segment counted a Unit**
    - _Requirements: 5.2, 5.4, 5.10, 20.1, 20.3, 20.11, 20.12, 21.4, 22.1, 22.3_
    - Verify: `npx vitest --run map-progress.test.js snack-data.test.js`; mutations: `some` instead of `every` in `mapCleared` (16 red); drop `units >= 1` in `classifySession` (49 red); apply the clear shrink when `completed < planned` (17 red)

  - [ ]* 6.6 Write property test for locked Stops
    - **Property 15: Locked Stops cannot start, and the primary button follows the progress**
    - _Requirements: 3.10, 3.11, 3.13, 5.10_
    - Verify: `npx vitest --run map-progress.test.js`; mutation: `canStart` always true, goes red

- [x] 7. Checkpoint: art and foundation
  - Run `npm test` and `npx vite build --mode development`; both must pass.
  - Commit; add a journal entry (My decisions / What Kiro did).
  - _Requirements: competition.md working rules_
  - Verify: both commands exit 0; `.gitignore` does not exclude `.kiro`; journal entry exists

- [x] 8. App flow, segment engine and squat detector
  - [x] 8.1 Add the mode switch and `snack-app.js` shell
    - `main.js`: default is snack, `?mode=squat` keeps the step-1 page; `?debug=1` shows the Debug panel
    - Additive `PhaseController.aspect`/`reset()` and `CameraManager.isStreaming`; screen flow Map → Stop → result → next Stop or map; camera kept for "Next stop"
    - _Requirements: 1.1, 1.4, 1.5, 20.8, 20.9, 20.10, 26.1, 26.2_
    - Verify: `npm test` passes; `?mode=squat` on a phone behaves as before

  - [x] 8.2 Create `frame-metrics.js` and `squat-detector.js` (wraps the existing `RepCounter`)
    - Squat rules referenced by Squat_Counter_Spec number, not re-specified
    - _Requirements: 1.1, 11.1, 11.6_
    - Verify: `npx vitest --run frame-metrics.test.js squat-detector.test.js`

  - [x] 8.3 Create `segment-clock.js` and `session-runner.js` (one shared flow driven by the resolved Segments)
    - Intro, Segments with countdown, result lines, pause/resume, 60 s auto-end, page-hidden stop
    - _Requirements: 4.3, 4.7, 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 9.8, 9.10, 19.2, 19.3, 19.4, 26.6_
    - Verify: `npx vitest --run segment-clock.test.js session-runner.test.js`

  - [x] 8.4 Add the Segment screen: snack branch in `display-layer.js`, `index.html` containers, Stop button, catalogue entries
    - Exactly three Far items (move name, count/time, cue ≤ 28 characters); Stop button never overlaps them
    - _Requirements: 1.6, 1.8, 11.2, 18.1, 18.2, 18.3, 18.4, 18.6, 18.7, 18.8, 18.9, 18.11, 19.8_
    - Verify: `npx vitest --run messages.test.js display-layer.test.js` pass; on a phone the Segment screen shows three items

  - [x] 8.5 Write property test for the segment clock
    - **Property 20: The segment clock never advances while paused**
    - _Requirements: 9.4, 19.2, 19.3, 19.5_
    - Verify: `npx vitest --run segment-clock.test.js`; mutation: let `elapsedMs` add time while paused, goes red

  - [x] 8.6 Write property test for the shared flow
    - **Property 18: One shared flow runs every Stop**
    - _Requirements: 4.3, 4.4, 4.10_
    - Verify: `npx vitest --run session-runner.test.js`; mutation: add `if (stopId === 'stop-3')` to `session-runner.js`, the static scan goes red

  - [ ]* 8.7 Write property tests for camera hand-over and the squat wrapper
    - **Property 19: The camera hand-over between Stops and screens**
    - **Property 21: Shared frame metrics and the squat wrapper agree with the existing counter**
    - _Requirements: 1.1, 11.1, 20.8, 20.9, 20.10_
    - Verify: `npx vitest --run snack-app.test.js squat-detector.test.js`; mutations: `CameraManager.start()` always called (19 red); `RESULTS_IDLE_MS` 600000 (19 red)

  - [ ]* 8.8 Write property tests for fit and timing
    - **Property 40: Every on-screen Segment text fits**
    - **Property 47: Session timing budgets**
    - _Requirements: 9.3, 9.7, 18.3, 18.4, 18.9, 18.10, 18.11_
    - Verify: `npx vitest --run messages.test.js session-runner.test.js`; mutation: add a 29-character cue, Property 40 red

- [x] 9. Voice, tones and iOS unlock
  - [x] 9.1 Create `voice.js` and `voice-policy.js`; add spoken variants to `messages.js`
    - `speechSynthesis` only, en-US; rate limits; time-critical cues cancel playing speech; lines ≤ 10 words
    - _Requirements: 16.1, 16.2, 16.3, 16.4, 16.5, 16.6, 16.7, 16.8, 16.9, 16.10, 8.5, 8.6, 8.7_
    - Verify: `npx vitest --run voice.test.js voice-policy.test.js`

  - [x] 9.2 Create `tone.js` and `audio-director.js`; write `docs/audio-sources.md`
    - Count, good-form, bad-form and converted tones generated with Web Audio; no audio files
    - Every state change in Requirement 17 criterion 1 has an audio cue; 5 s silence encouragement
    - _Requirements: 17.1, 17.2, 17.3, 17.4, 17.5, 17.6, 17.7_
    - Verify: `npx vitest --run tone.test.js audio-director.test.js`

  - [x] 9.3 Wire the Start tap in `snack-app.js`: resume audio, speak the first line, then request the camera
    - All inside the same tap handler; Raise-hands start relies on the earlier unlock
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.8_
    - Verify: `npx vitest --run snack-app.test.js` (call-order test); on an iPhone the first line is heard before the camera prompt

  - [ ]* 9.4 Write property tests for voice and director
    - **Property 36: Voice policy rate limits and priorities**
    - **Property 38: Listening-only completeness**
    - **Property 39: No silence longer than 5 seconds while Running**
    - _Requirements: 16.5, 16.6, 16.8, 17.1, 17.2_
    - Verify: `npx vitest --run voice-policy.test.js audio-director.test.js`; mutations: 8000 to 800 (36 red); delete a director entry (38 red); 5000 to 15000 (39 red)

  - [ ]* 9.5 Write property tests for text and tones
    - **Property 37: Spoken lines are short and plain**
    - **Property 44: Builders never print junk**
    - **Property 45: Catalogue-only text and single DOM writer**
    - **Property 46: Tones are generated, listed and not louder than the voice**
    - _Requirements: 1.6, 4.8, 16.7, 16.9, 17.4, 17.5, 17.7_
    - Verify: `npx vitest --run messages.test.js tone.test.js`

- [x] 10. Stop gesture and Small demons
  - [x] 10.1 Create `gesture-detector.js` and wire the Stop request into `session-runner.js`
    - Raise-hands counts only while depth ratio is above the Up threshold; 1 s hold; 5 s Stop request window; not evaluated in Pre-Check, Calibration, Tutorial or countdown
    - _Requirements: 19.5, 19.6, 19.7, 19.9, 19.10, 19.11, 19.12, 19.13, 19.14_
    - Verify: `npx vitest --run gesture-detector.test.js`

  - [x] 10.2 Write the standing-only stop rule tests
    - **Property 31: The Raise-hands gesture never fires at or below the Up threshold**
    - Negative test: Low stance (depth below 0.80), wrists above nose for 2 s, no Stop request; positive control: standing for 1 s, Stop request entered
    - _Requirements: 19.12, 19.13, 19.14, 19.15_
    - Verify: `npx vitest --run gesture-detector.test.js`; mutations: remove `depthRatio > Config.upThreshold` (negative test red); change `>` to `>=` (boundary example red)

  - [ ]* 10.3 Write property tests for gesture timing and pauses
    - **Property 32: The gesture needs 1 s, visibility and a release between firings**
    - **Property 34: The Stop request window**
    - **Property 35: Out-of-frame pause, resume and automatic end**
    - _Requirements: 1.8, 19.2, 19.3, 19.4, 19.5, 19.6, 19.7, 19.13_
    - Verify: `npx vitest --run gesture-detector.test.js session-runner.test.js`; mutation: 5000 to 50000 (34 red)

  - [x] 10.4 Create `small-demons.js` and wire it into `session-runner.js`
    - Knee Pincher and Shallow Imp; one per kind; converted by a Clean unit; cleared silently at Segment end
    - _Requirements: 11.3, 11.4, 11.5, 15.1, 15.2, 15.3, 15.4, 15.5, 15.6, 15.7, 15.8, 15.9_
    - Verify: `npx vitest --run small-demons.test.js`

  - [ ]* 10.5 Write property tests for Small demons
    - **Property 29: Small-demon invariants**
    - **Property 30: The clean flag follows each move's definition**
    - _Requirements: 11.3, 11.4, 15.1, 15.3, 15.4, 15.5, 15.6, 15.7, 15.8_
    - Verify: `npx vitest --run small-demons.test.js`; mutations: drop the "already present" check (29 red); drop the `clean` check (29 red)

- [x] 11. Temple Fair Map, Stop result and Map-cleared screens
  - [x] 11.1 Create `snack-art.js` and `art-loader.js`: manifest lookup, fallback shapes, pre-decode before a Session
    - Local `/art/` paths only; a missing file never blocks play; art switch in the Debug panel
    - _Requirements: 24.11, 24.12, 24.15, 26.2_
    - Verify: `npx vitest --run snack-art.test.js`

  - [x] 11.2 Build the Temple Fair Map screen (`map-view.js`, `display-layer.js`, `index.html`)
    - Map background, markers by the cover mapping, Sitting Demon with time line, primary button, "I just moved", settings gear
    - Extend `messages.test.js` fit table for the Map texts (390×844)
    - _Requirements: 3.1, 3.8, 3.9, 3.12, 3.13, 3.14, 3.15, 3.16, 3.17, 6.3, 6.4, 6.5, 23.1, 23.2, 23.3, 23.4, 23.5, 23.6, 24.6, 24.7, 24.8_
    - Verify: `npx vitest --run map-view.test.js messages.test.js`; on a phone the Map fits one screen and "I just moved" shrinks the demon without a camera

  - [x] 11.3 Build the Stop result and Map-cleared screens
    - Coach sentence by first-match rule at 4vh, demon defeated or pushed back, Stamp text, "Next stop" / "Back to the map", Raise-hands as primary action, 60 s idle camera release
    - Extend `messages.test.js` for these screens; cover the not-cleared line and no "fail" wording
    - _Requirements: 20.2, 20.4, 20.5, 20.12, 21.1, 21.2, 21.3, 21.6, 21.7, 21.8, 21.9, 21.10, 22.1, 22.2, 22.3, 22.4, 22.5, 22.6, 24.13, 25.4, 25.10_
    - Verify: `npx vitest --run messages.test.js snack-app.test.js`; on a phone clear Stop 1 and see the stamp, "Next stop unlocked." and both buttons

  - [x] 11.4 Build the Stop 1 Tutorial
    - Three Far steps ≤ 28 characters each, ≤ 10 spoken words, planned ≤ 20 s, no Unit counting, no gesture check
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 10.7, 19.10, 19.11_
    - Verify: `npx vitest --run session-runner.test.js messages.test.js`; mutation: call `GestureDetector.step` in the `tutorial` phase, tutorial test goes red

  - [ ]* 11.5 Write property tests for art and layout
    - **Property 48: Art resolves through the manifest and never blocks play**
    - **Property 50: The three markers stay on the painted circles and inside the screen**
    - **Property 54: The growing Sitting Demon never covers a marker or a button**
    - _Requirements: 3.2, 3.9, 3.17, 24.2, 24.6, 24.7, 24.8, 24.11, 24.12_
    - Verify: `npx vitest --run snack-art.test.js map-view.test.js`; mutations: starting `cx` 0.95 (50 red); remove the slot cap and use width 320 (54 red); `whenReady` without timeout (48 red)

  - [ ]* 11.6 Write property tests for screens and tone
    - **Property 33: The Tutorial neither counts nor evaluates the gesture, and fits its budget**
    - **Property 41: The Map, result, Map-cleared, Tutorial and settings screens fit**
    - **Property 42: The Stop result sentence follows the first-match rule**
    - **Property 43: Nothing blames the user and nothing breaks the culture rules**
    - _Requirements: 3.7, 10.1, 10.5, 18.10, 20.5, 21.2, 21.3, 25.1, 25.2, 25.3, 25.4, 25.7, 25.10_
    - Verify: `npx vitest --run messages.test.js`; mutations: add "This stop failed." (43 red); add "Station 1" (43 red); 9000 ms tutorial slot (33 red)

- [x] 12. Checkpoint: Stop 1 playable on a phone
  - Run `npm test` and `npx vite build --mode development`; commit; redeploy to Vercel (`docs/deploy.md`); add a journal entry (My decisions / What Kiro did).
  - _Requirements: competition.md working rules_
  - Verify: on the Vercel URL on a phone, one tap on "Start: Stop 1" starts the voice, the Tutorial runs, both squat Segments count, the result shows the stamp and "Next stop unlocked."

- [ ] 13. Second move and Stops 2 and 3
  - [x] 13.1 Create `sumo-detector.js` and `moves.js`; `SECOND_MOVE` defaults to `'sumo-hold'`
    - Hold time only below the Low stance threshold (0.80) with the leg-lift guard; 1 Unit per 3 s; seconds-left calls; torso fallback
    - _Requirements: 4.6, 13.8, 13.10, 13.11, 13.12, 13.13, 13.14, 13.15, 1.3, 12.12_
    - Verify: `npx vitest --run sumo-detector.test.js moves.test.js`; mutation: return `'punch'` with a `null` torso, test goes red; on a phone Stop 2 runs squats then Sumo hold

  - [ ] 13.2 Create `punch-detector.js` and the Punch test mode (Debug panel only)
    - Deferred (owner, 2026-11-21): wait until after the iPhone gate test (13.2 to 13.4).
    - Extension ratio over the Torso baseline; low-stance rule; 0.30 s repeat guard; thresholds in the Debug panel
    - _Requirements: 12.2, 12.3, 12.4, 12.5, 12.9, 13.1_
    - Verify: `npx vitest --run punch-detector.test.js`; mutations: remove the `low` condition, change 300 to 0, tests go red

  - [ ] 13.3 Create `punch-gate.js` and `docs/punch-gate.md` (procedure and result table)
    - Deferred (owner, 2026-11-21): wait until after the iPhone gate test.
    - Test A 27 to 33 of 30, Test B at most 1, two runs in a row; owner fills date, phone, four counts, decision
    - _Requirements: 13.2, 13.3, 13.4, 13.5, 13.9_
    - Verify: `npx vitest --run punch-gate.test.js`; the owner runs the gate on the iPhone and records it

  - [ ] 13.4 Wire punches into the Session flow, only after the gate passes
    - Deferred (owner, 2026-11-21): wait until after the iPhone gate test.
    - Set `SECOND_MOVE` to `'punch'` only after `docs/punch-gate.md` shows a pass; arm check before the Segment; arm-visibility pause
    - _Requirements: 12.1, 12.6, 12.7, 12.8, 12.10, 12.11, 13.6, 13.7, 9.3_
    - Verify: `npm test` passes; on a phone Stop 2 runs punches and the countdown waits until the arms are visible

  - [ ]* 13.5 Create `lion-detector.js` and wire the lion Segment
    - Skipped (owner, 2026-11-21): `LION_ENABLED` set to `'disabled'` in `snack-constants.js`; Stop 3 runs squats, Sumo hold, squats.
    - Step = hip-midpoint move ≥ 0.60 × Hip width baseline, counted only in a low stance; if skipped, set `LION_ENABLED` to `'disabled'` before checkpoint 14
    - _Requirements: 14.1, 14.2, 14.3, 14.4, 14.5, 14.6, 14.7, 14.8_
    - Verify: `npx vitest --run lion-detector.test.js`; mutation: keep the lion Segment when lion is disabled (Property 12 red)

  - [ ]* 13.6 Write property test for Sumo hold
    - **Property 27: Sumo hold accounting**
    - _Requirements: 13.11, 13.12, 13.13, 13.15_
    - Verify: `npx vitest --run sumo-detector.test.js`

  - [ ]* 13.7 Write property tests for the Second move, punches and the gate
    - **Property 24: The Second move follows the single constant and the torso baseline**
    - **Property 25: Punch counting rules**
    - **Property 26: Punch gate evaluation**
    - _Requirements: 1.3, 4.6, 12.2, 12.3, 12.4, 12.5, 12.9, 12.12, 13.4, 13.5, 13.6, 13.7, 13.8_
    - Verify: `npx vitest --run moves.test.js punch-detector.test.js punch-gate.test.js`

  - [ ]* 13.8 Write property test for Lion steps
    - **Property 28: Lion step counting**
    - _Requirements: 14.4, 14.5, 14.6_
    - Verify: `npx vitest --run lion-detector.test.js`

- [ ] 14. Checkpoint: whole map clearable in one sitting
  - Run `npm test` and `npx vite build --mode development`; commit; redeploy to Vercel; add a journal entry (My decisions / What Kiro did).
  - _Requirements: competition.md working rules_
  - Verify: from a fresh browser profile on the Vercel URL on a phone, clear Stops 1, 2 and 3 in one sitting with no second camera prompt; the Map-cleared screen shows once; the map shows three Stamps and "Replay a Stop"

## Notes

- Tasks marked `*` are optional. Property tests that guard core behaviour are required (Properties 1, 3, 6, 13, 14, 16, 17, 18, 20, 31, 49, plus the Requirement 2 regression and art budget tests).
- Each property test uses `fast-check`, at least 100 runs, tagged `// Feature: exorcism-snack, Property N: <text>`.
- A mutation check means: make the one-line change, confirm the named test fails, then undo by re-editing (never `git checkout`).
- Journal entries use two parts: **My decisions** / **What Kiro did**.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "2.1", "3.1", "4.1", "5.1", "5.4"] },
    { "id": 1, "tasks": ["1.2", "3.2", "4.2", "5.2", "5.5", "6.1"] },
    { "id": 2, "tasks": ["1.3", "3.3", "4.3", "5.3", "5.6", "6.2", "6.3"] },
    { "id": 3, "tasks": ["3.4", "4.4", "6.4", "6.5", "8.1"] },
    { "id": 4, "tasks": ["4.5", "6.6", "8.2", "9.1"] },
    { "id": 5, "tasks": ["8.3", "9.2"] },
    { "id": 6, "tasks": ["8.4", "10.1"] },
    { "id": 7, "tasks": ["8.5", "8.6", "9.3", "10.2", "10.4"] },
    { "id": 8, "tasks": ["8.7", "8.8", "9.4", "10.5", "11.1"] },
    { "id": 9, "tasks": ["9.5", "10.3"] },
    { "id": 10, "tasks": ["11.2"] },
    { "id": 11, "tasks": ["11.3", "11.5"] },
    { "id": 12, "tasks": ["11.4"] },
    { "id": 13, "tasks": ["11.6"] },
    { "id": 14, "tasks": ["13.1", "13.2"] },
    { "id": 15, "tasks": ["13.3", "13.5", "13.6"] },
    { "id": 16, "tasks": ["13.4", "13.7", "13.8"] }
  ]
}
```
