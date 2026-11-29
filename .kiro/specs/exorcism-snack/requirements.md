# Requirements Document

## Introduction

Build Order Step 2: the "exorcism snack", playable solo in a phone browser. The theme is a temple fair. It is the first demo for friends and judges. The user opens the page and sees the Temple Fair Map with 3 Stops, one demon per Stop, played like levels, climbing from the bottom of the map to the top. The Sitting Demon, a boss that grows with the time since the user last moved with us (counted only inside the user's own work hours), is shown on the map. One tap on one big button starts the next unlocked Stop. A coach speaks every cue in English through the browser's speech synthesis, so a whole Stop can be finished by listening only.

The Temple Fair Map has three Stops:

- Stop 1, "Temple Plaza" with the Sitting Demon: palanquin squats only, about 1 minute. It doubles as the tutorial: a short spoken and on-screen demonstration (how to stand, how to squat, how the stop gesture works) comes before two 30-second squat segments.
- Stop 2, "Troupe Ground" with the Phone-Scroll Demon: a 45-second squat segment, then a 45-second Second-move segment (punches, or sumo hold if the Punch gate fails), about 1.5 minutes.
- Stop 3, "Lion Dance Stage" with the Night-Owl Boss: the original snack. Three 30-second segments (squats, the Second move, optional lion steps) plus gaps, about 2 minutes. With lion steps disabled, Stop 3 runs squats, then the Second move, then squats again: still three 30-second segments, still a three-segment boss Stop (so it differs from Stop 2), and the coach lines do not mention lion steps.

A Stop is cleared only when every one of its segments counted at least one Unit; a Session that does not clear a Stop is saved and acknowledged, without blame. Clearing a Stop unlocks the next Stop immediately, so a judge can clear the whole map in one sitting. The Temple Fair Map is also the stamp book: each Stop earns a stamp the first time it is cleared, and clearing all three shows a Map-cleared screen. Progress persists in `localStorage` only, and any unlocked Stop can be replayed. Bad form (knees caving in, not deep enough) makes a small demon appear, and the next clean unit of that move converts it. Each Stop ends with a Stop result screen: one coach sentence, the demon defeated or pushed back, and the Stop's stamp on first clear. An "I just moved" button lets the user shrink the Sitting Demon without training.

Stops are described by configuration data (place, demon, background, stamp, move order, seconds per segment, and the lion-off variant). All Stops run through ONE shared session flow; there are no separate code paths per Stop.

This spec REUSES the Step 1 (squat-counter) parts: camera, PoseLandmarker, Pre-Check, standing Calibration, EMA smoothing, squat counting with its leg-lift, hip-descent and duration guards, the knees-caving-in check, the visibility pause, the message catalogue with far (8vh) and near (4vh) sizes, and the Debug panel. Squat counting rules are NOT re-specified here; they are referenced by squat-counter requirement number. This spec also records and requires the fix of one Step 1 defect (Requirement 2).

OUT OF SCOPE for this spec: two-device palanquin sync (a separate spec, built later), the 15-minute Station sessions, animated demon art and demon summon/convert animation art (this step uses the owner's finished art only as static images), streaks and day counts, web push reminders, Mandarin or Hokkien voice and any language other than English, and reading Apple Health or any sensor.

## Glossary

- **System**: the exorcism-snack web application, built on the squat-counter System.
- **Squat_Counter_Spec**: the existing spec `.kiro/specs/squat-counter/requirements.md`. "Squat_Counter_Spec Req N.M" means acceptance criterion M of its requirement N.
- **Temple Fair Map**: the first screen, titled "Temple Fair Map": the map background with three round stop markers climbing from bottom to top, the Sitting Demon with its time text, the lock state and Stamp of each Stop inside its marker, the primary button, and the "I just moved" button.
- **Stop**: one point on the Temple Fair Map, numbered Stop 1, Stop 2 and Stop 3, each with a place name and one demon: Stop 1 "Temple Plaza" with the Sitting Demon, Stop 2 "Troupe Ground" with the Phone-Scroll Demon, Stop 3 "Lion Dance Stage" with the Night-Owl Boss. The last Stop is the boss. The word "Station" is NOT used for a Stop; "Station" stays reserved for the 15-minute sessions.
- **Stop config**: the configuration data of one Stop: id, place name, demon name, fallback colour, background art name, demon art name, Stamp art name, marker position on the Temple Fair Map (centre x, centre y, radius, as fractions of the map image), tutorial yes/no, the ordered list of Segments (each with a move id, a number of seconds and, for a "lion" Segment, the move id that replaces it when lion steps are disabled), and a spoken intro line.
- **Map config**: the ordered list of the three Stop configs.
- **Art folder**: the owner's folder `../美術/`, outside the repository, which holds the finished AI-generated art and, in `../美術/AI生成紀錄/`, the generation records (prompt text files). The System never reads from it at run time; used files are copied (Requirement 24).
- **Move id**: one of "squat" (Palanquin squats), "second" (the Second move) and "lion" (Lion steps).
- **Stop clear**: the state in which every planned Segment of a Stop ran to the end (all Segments are Completed segments) in one Session AND every one of those Segments counted at least one Unit.
- **Not-cleared Session**: a Session that ends without a Stop clear: either a stopped Session (Requirement 20), or a Session in which all Segments ran to the end but at least one Segment counted no Unit. A not-cleared Session is saved and acknowledged; it is never called a failure.
- **Map clear**: the state in which all three Stops have a Stop clear recorded.
- **Session**: one run of one Stop from the tap that starts it to the Stop result screen.
- **Segment**: one timed move inside a Session. The Segments of a Stop are those listed in its Stop config, in order. A Segment lasts its configured number of seconds of unpaused time.
- **Completed segment**: a Segment whose configured seconds of unpaused time ran to the end.
- **Tutorial**: the part of Stop 1 between Calibration and its first Segment: a short spoken and on-screen demonstration of how to stand, how to squat and how the stop gesture works. Its planned length is at most 20 seconds (named constant).
- **Palanquin squats**: the "squat" move; bodyweight squats counted exactly as in the Squat_Counter_Spec.
- **Horse stance punches**: the "Song Jiang troupe horse stance + punches" move; the user holds a low stance and throws alternating punches.
- **Sumo hold**: the "sumo squat hold" move; the user holds a wide, low stance. Only hips and knees are measured.
- **Second move**: Horse stance punches when the Punch gate result is "go"; Sumo hold when the result is "no-go" or no passing result has been recorded. The default is Sumo hold.
- **Lion steps**: the "lion dance lateral steps" move; the user takes low steps from side to side. OPTIONAL.
- **Punch gate**: the hands-on go/no-go test in Requirement 13 that decides the Second move.
- **Unit**: the counted thing of a move: one valid rep (Palanquin squats), one punch (Horse stance punches), one lateral step (Lion steps), or one 3-second hold interval (Sumo hold).
- **Low stance**: depth ratio below the Low stance threshold (depth ratio as defined in the Squat_Counter_Spec).
- **Low stance threshold**: one shared named value, 0.80, used for punches, Lion steps and Sumo hold. Confirmed by the owner (2026-11-18); configurable in the Debug panel.
- **Up threshold**: the Squat_Counter_Spec Up threshold (depth ratio 0.88; Squat_Counter_Spec Req 3.7). "Standing" in this spec means the depth ratio is above the Up threshold.
- **Torso baseline**: the standing distance between the shoulder midpoint (average of landmarks 11 and 12) and the hip midpoint (average of landmarks 23 and 24), recorded during Calibration (Requirement 1 criterion 1). Used as the divisor of the punch extension ratio.
- **Hip width baseline**: the standing distance between hip landmarks 23 and 24, recorded during Calibration (Requirement 1 criterion 1). Used as the reference length of Lion steps.
- **Sitting Demon**: the boss character shown on the Temple Fair Map and the demon of Stop 1, drawn from `demon_sitting_cut.png`. It is original and not based on any real deity or spirit.
- **Demon size**: a number of steps from 0 to 5 (decimals allowed). Visual scale is 1.0 + 0.2 × steps.
- **Work hours**: the daily time window set by the user, on days that are not days off. Default 09:00–18:00 local time.
- **Day off**: a weekday the user marked as not a work day. Default: Saturday and Sunday.
- **Work-hours elapsed time**: the length of time since the Last-moved time that falls inside Work hours on work days.
- **Last-moved time**: the time of the most recent of: a Session in which at least one Unit was counted (finished or stopped), or a tap on the "I just moved" button.
- **Small demon**: a demon that appears during a Segment because of a form error. Two kinds: the Knee Pincher (knees caving in, `demon_knee_v2_cut.png`) and the Shallow Imp (not deep enough or stance too high, `demon_shallow_cut.png`).
- **Clean unit**: the next Unit of the same move, after a Small demon appeared, that has no form error.
- **Converted**: the state of a Small demon after a Clean unit. A converted Small demon leaves the screen and is counted as "demons converted".
- **Coach**: the original troupe-master character (image `coach_cut.png`) whose voice and text deliver every cue. The Coach never imitates a real person or deity.
- **Coach voice**: speech produced only by the browser `speechSynthesis` API (SpeechSynthesisUtterance).
- **Count sound**: a short tone generated in code with the Web Audio API for each counted Unit. A separate good-form tone and bad-form tone also exist.
- **Raise-hands gesture**: both wrists (landmarks 15 and 16) higher on screen than the nose (landmark 0), all three with visibility score ≥ 0.5, while the depth ratio is above the Up threshold, continuously for the whole 1 second.
- **Stop request**: the state entered after a first Raise-hands gesture during a Segment, lasting 5 seconds, in which a second Raise-hands gesture ends the Session. (This is the stop gesture; it is unrelated to a "Stop" of the Temple Fair Map.)
- **Out-of-frame pause**: the pause entered when the required landmarks are not high-visibility for more than 1 second (see Squat_Counter_Spec Req 5.5 to 5.7).
- **Storage module**: the single source file through which the System reads and writes `localStorage`.
- **Stamp**: the round red-ink stamp image of a Stop (gong for Stop 1, drum for Stop 2, lion head for Stop 3), cut from `stamps_v2.png` (Requirement 24), shown on the Stop result screen and inside the Stop's marker on the Temple Fair Map. A Stop's Stamp is earned the first time that Stop is cleared.
- **Stop result screen**: the screen shown when a Session ends: coach sentence, the demon defeated or pushed back, the Stop's Stamp on first clear, and the buttons.
- **Map-cleared screen**: the screen shown once, after the Stop result screen of the Stop clear that completes the Map clear.
- **Far message**: text the user reads from about 2 m, shown at 8% of viewport height or larger (Squat_Counter_Spec Req 6.2). **Near message**: text read while holding the phone, about 4% of viewport height. **Map text**: text on the Temple Fair Map, read with the phone in hand: 3% of viewport height for the Sitting Demon time line and 2.5% of viewport height for Stop labels and hints (Requirement 3 criterion 16).

---

## Requirements

### Requirement 1: Reuse of Step 1 Components

**User Story:** As the product owner, I want this step to build on the verified squat counter, so that squat rules are defined once and the demo stays reliable.

#### Acceptance Criteria

1. THE System SHALL reuse the Squat_Counter_Spec camera initialisation (Req 1), Pre-Check (Req 2), rep counting (Req 4), form feedback (Req 5) and display rules (Req 6) unchanged for the Pre-Check and Palanquin squats parts of every Session, and SHALL reuse the Squat_Counter_Spec Calibration (Req 3) and extend it: during the same 2-second standing sample, THE System SHALL also record the Torso baseline and the Hip width baseline.
2. WHERE the Torso baseline or the Hip width baseline cannot be recorded because the shoulders (landmarks 11, 12) or hips (23, 24) are not high-visibility for more than half the sampling window, THE System SHALL still complete Calibration with the squat baselines of Squat_Counter_Spec Req 3.4 and leave the missing baseline unset; a missing Torso baseline or Hip width baseline SHALL NOT restart Pre-Check and SHALL NOT block a Session whose Second move is Sumo hold.
3. IF the Torso baseline is unset when the Second move is Horse stance punches, THEN THE System SHALL use Sumo hold as the Second move for that Session only. This rule is confirmed by the owner (2026-11-18).
4. THE System SHALL keep the Squat_Counter_Spec Pre-Check (hips and knees only) unchanged for every Session; the arm visibility check of Requirement 12 criterion 10 applies only before a Segment whose move is Horse stance punches.
5. THE System SHALL keep the Squat_Counter_Spec Req 7 rules in force: all pose inference on-device, no microphone request, hips and knees as the only landmarks required for safety checks of squat moves.
6. THE System SHALL add every new message of this spec to the existing message catalogue with a far, near or map tag (map: the Map text sizes of Requirement 3 criterion 16, used only on the Temple Fair Map).
7. THE System SHALL keep the Debug panel available and add the new thresholds of this spec (the single Low stance threshold 0.80, punch thresholds in Requirement 12, step thresholds in Requirement 14) to the thresholds it makes configurable without a page reload.
8. WHILE a Segment or an Out-of-frame pause is active, THE System SHALL show the Squat_Counter_Spec Req 5.5 message as the on-screen text "Step back. Show your knees." and speak "I can't see your knees. Step back a little." (the longer Squat_Counter_Spec text is kept for Pre-Check only), so that every cue meets Requirement 18 criterion 3. This rule is confirmed by the owner (2026-11-18).

---

### Requirement 2: Calibration Restarts Pre-Check When the Pose Is Lost

**User Story:** As a user, I want the app to ask me to step back again if it loses sight of me while it measures me, so that I am never stuck on "Hold still…".

This requirement records a defect of Step 1: Squat_Counter_Spec Req 3.5 is not met when the pose is lost entirely during the 2-second calibration sample. The calibration engine throws on an empty landmark array and the user stays on "Hold still…". The fix itself will be scheduled when tasks are written.

#### Acceptance Criteria

1. IF no pose is detected (an empty landmark array) in a frame during the 2-second calibration sample, THEN THE System SHALL count that frame as a frame in which the required landmarks are not high-visibility, and SHALL NOT throw an error.
2. IF the required landmarks are not high-visibility for more than half the sampling window, including the case where the pose is lost for the whole window, THEN THE System SHALL restart Pre-Check and display the Squat_Counter_Spec Req 3.5 Coach Message "Step back a little — let's try again."
3. THE System SHALL apply criteria 1 and 2 to the calibration used by every Stop, through the one shared calibration code.
4. THE automated tests SHALL include a regression test that feeds empty landmark arrays for the whole sampling window and asserts that Pre-Check restarts and no error is thrown, and a second test that feeds empty arrays for part of the window and asserts the Squat_Counter_Spec Req 3.5 rule on the remaining frames.

---

### Requirement 3: Temple Fair Map and Sitting Demon Display

**User Story:** As a user, I want to see the Temple Fair Map, the Sitting Demon and one big button for what to do next, so that I know why I should move and can begin immediately.

#### Acceptance Criteria

1. WHEN the page loads, THE System SHALL show the Temple Fair Map containing the Sitting Demon, the three Stops in order, one primary button that is the largest control on the screen, and the "I just moved" button.
2. THE System SHALL draw the Sitting Demon at the visual scale 1.0 + 0.2 × (current Demon size).
3. THE System SHALL show a text line under the Sitting Demon in the form "Time since you last moved with us: H h MM min (work hours only)" using the Work-hours elapsed time.
4. WHILE the current local time is outside Work hours, THE System SHALL show the text "The demon is resting. It only grows during your work hours." instead of the time line in criterion 3.
5. WHILE the current local day is a Day off, THE System SHALL show the text "Day off. The demon is resting." instead of the time line in criterion 3.
6. WHEN no Last-moved time exists yet (first visit), THE System SHALL show the Sitting Demon at Demon size 0 with the text "Welcome! Your demon starts small."
7. THE System SHALL NOT display the words "sitting time", "you have been sitting", or any statement that the user sat for a measured duration; THE System SHALL describe the demon only as growing with time since the user last moved with us.
8. THE System SHALL show for each Stop: a text label with its number ("Stop 1", "Stop 2", "Stop 3"), its place name ("Temple Plaza", "Troupe Ground", "Lion Dance Stage") and its demon name; and its state inside its stop marker on the Temple Fair Map background (Requirement 24 criteria 6 to 8): a lock symbol drawn in code when locked, the Stop number when unlocked and not cleared, and the Stop's Stamp image when cleared. A Stop without a Stamp SHALL also show the text "No stamp yet." (Requirement 5 criterion 5). The demons of Stop 2 and Stop 3 are shown on their Session screens and result screens, not on the Temple Fair Map.
9. THE System SHALL treat the Sitting Demon as the demon of Stop 1, drawn on the Temple Fair Map from `demon_sitting_cut.png` at the scale of criterion 2, and SHALL place it so that, at every Demon size from 0 to 5, it covers none of the three stop markers, the primary button or the "I just moved" button (checked by an automated layout test on a 390×844 viewport).
10. WHEN no Stop has a Stop clear recorded, THE System SHALL make the primary button start Stop 1 with the label "Start: Stop 1"; WHILE at least one Stop is unlocked and not cleared, THE System SHALL make the primary button start the lowest-numbered Stop that is unlocked and not cleared with the label "Continue: Stop N", where N is that Stop's number. One tap on the primary button SHALL start the Session (Requirement 8 criterion 1), so that the first squat needs at most two taps (the primary button plus the browser's camera permission prompt, if shown).
11. WHILE a Map clear is recorded, THE System SHALL label the primary button "Replay a Stop"; WHEN the user taps it, THE System SHALL show three large buttons, one per Stop, and start the chosen Stop with one more tap.
12. WHEN the user taps an unlocked Stop on the Temple Fair Map, THE System SHALL start that Stop (replay or first play) with the same Session flow.
13. THE System SHALL show each locked Stop as visible but not startable, with the plain hint "Clear Stop N to unlock.", where N is the number of the previous Stop.
14. THE System SHALL show the primary button, the Stops and the "I just moved" button in fixed positions that do not change between visits.
15. WHERE the user opens the optional settings control on the Temple Fair Map, THE System SHALL show the Work hours and Day off settings of Requirement 6.
16. THE System SHALL show on the Temple Fair Map the Sitting Demon time line of criteria 3 to 6 at 3% of viewport height or larger and every Stop label and hint (criteria 8 and 13, "No stamp yet.") at 2.5% of viewport height or larger, because the screen is read with the phone in hand; the primary button, the "I just moved" button and the settings control SHALL be near-message size (4%) or larger. Far message rules (8% of viewport height) SHALL still apply to every text that is read from about 2 m (Requirement 18). Each Stop label SHALL wrap to at most 2 lines at 390 px width without overlapping a stop marker. This rule is confirmed by the owner (2026-11-18).
17. THE System SHALL show the Temple Fair Map on the background `bg_fairmap_v1.png` and SHALL leave the bottom third of the screen free of stop markers, so that the buttons sit on the calm part of the image (Requirement 24).

---

### Requirement 4: Stop Configuration Data and One Shared Session Flow

**User Story:** As the product owner, I want the Stops described by data, so that I can add, reorder or retime a Stop without writing new code.

#### Acceptance Criteria

1. THE System SHALL describe the Temple Fair Map by a Map config in which each Stop config contains: an id, a place name, a demon name, a fallback colour (used when art cannot load, Requirement 24 criterion 12), the name of its background art, of its demon art and of its Stamp art, its marker position on the Temple Fair Map (centre x, centre y and radius as fractions of the map image), a tutorial flag (yes or no), an ordered list of Segments (each with a Move id, a number of seconds and, for a Segment with Move id "lion", the Move id that replaces it when Segment lion is disabled), and a spoken intro line.
2. THE System SHALL ship the Map config with these three Stops: Stop 1 "Temple Plaza" with the "Sitting Demon" (tutorial yes; Segments squat 30 s, squat 30 s; background `bg_plaza`, demon `demon_sitting`, Stamp gong), Stop 2 "Troupe Ground" with the "Phone-Scroll Demon" (tutorial no; Segments squat 45 s, second 45 s; background `bg_troupe`, demon `demon_phone`, Stamp drum), Stop 3 "Lion Dance Stage" with the "Night-Owl Boss" (tutorial no; Segments squat 30 s, second 30 s, lion 30 s with the lion-off replacement "squat"; background `bg_lionstage`, demon `demon_nightowl_boss`, Stamp lion head). The art names refer to the files of Requirement 24 criterion 9.
3. THE System SHALL run every Stop through ONE shared session flow driven by the Stop config; THE System SHALL NOT contain separate code paths per Stop id.
4. WHEN a Stop is added, removed or reordered in the Map config, or the seconds of a Segment are changed, THE System SHALL need only a data change to follow it (the Temple Fair Map, the unlock order, the Segment timing and the coach lines SHALL follow the data).
5. WHERE Segment lion is disabled (Requirement 14 criterion 1), THE System SHALL replace every Segment with Move id "lion" by a Segment with the replacement Move id named in the Stop config and the same seconds; Stop 3 SHALL then run squats, the Second move, squats, as three 30-second Segments, SHALL still work as a complete boss Stop that differs from Stop 2, and the coach lines SHALL NOT mention lion steps. The lion-off variant SHALL be expressed only as Stop config data (no "lion off" seconds value and no separate code path). This rule is confirmed by the owner (2026-11-18).
6. THE System SHALL resolve the Move id "second" to the Second move chosen by the Punch gate result (Requirement 13) when a Session starts.
7. THE System SHALL speak the spoken intro line of the Stop once at the start of the Session, after Calibration; each spoken intro line SHALL be at most 10 words.
8. THE automated tests SHALL include a Map config validation test that fails WHEN: a Move id is not one of "squat", "second" or "lion"; a Segment's seconds is not a positive number; a Stop has no Segment; a Stop id or demon name is missing or duplicated; a fallback colour is missing; a spoken intro line is missing or longer than 10 words; a place name, background art name, demon art name or Stamp art name is missing; a place name is duplicated; a marker position is missing or lies outside 0 to 1; or a Segment with Move id "lion" has no replacement Move id (or one that is "lion"). The check that every named art file exists in `public/art/` SHALL be part of the art test of Requirement 24 criterion 17, not of the load-time validation (a missing art file must not block play).
9. (Changed by the owner, 2026-11-25: defeat the demon instead of a fixed time.) Each Segment SHALL have a count target instead of seconds: Stop 1 squat 5, squat 5; Stop 2 squat 6, Second move 3 (Sumo hold: 3 holds of 3 s); Stop 3 squat 6, Second move 3, lion 6 (replacement squat 6). The Stop's demon HP SHALL be the sum of its targets and SHALL lose 1 HP per counted Unit; the Stop is played through when the HP reaches 0. Every Segment SHALL end at its target or after at most 60 seconds of unpaused time, whichever comes first; the 60-second end counts as passing the Segment and SHALL show no blame. Segments SHALL be separated by a 15-second rest that shows "Rest" and a countdown, during which nothing is counted. The validation test SHALL fail WHEN a target is not a positive whole number or a Stop still has a `targetSeconds` field. The earlier time windows (60, 90, 120 s ± 30 s) and the 8-second gap no longer apply; criteria 2 and 5 and Requirement 9 criteria 3, 4 and 7 are read with this rule.
10. THE System SHALL read from the Map config, and not from fixed numbers in code, the Segment seconds used by the Segment clock, the Stop's Segment count used by the Stop clear, and the shrink amounts' Segment count of Requirement 21 criterion 4.

---

### Requirement 5: Stop Progress, Unlocking and Stamps

**User Story:** As a user, I want clearing a Stop to unlock the next one right away and to earn a stamp, so that I can play the Temple Fair Map like levels.

#### Acceptance Criteria

1. THE System SHALL unlock Stop 1 at the first visit; WHEN a Stop clear is recorded for a Stop, THE System SHALL unlock the next Stop in the Map config immediately, without waiting for another day.
2. WHEN a Session ends with a Stop clear for a Stop that has no Stop clear recorded yet, THE System SHALL record the Stop clear and the Stop's Stamp with the local calendar date of the Session start.
3. WHEN a Session ends with a Stop clear for a Stop that already has a Stop clear recorded, THE System SHALL show the existing Stamp with the text "Stamp already earned." and SHALL NOT add a new Stamp.
4. WHEN a Session ends without a Stop clear (a Not-cleared Session: stopped before the end, or ran to the end with at least one Segment that counted no Unit), THE System SHALL NOT record a Stop clear, SHALL NOT add a Stamp and SHALL NOT unlock a Stop (Requirement 20).
5. WHILE a Stop has no Stamp, THE System SHALL show the text "No stamp yet." on its place on the Temple Fair Map; WHILE a Stop has a Stamp, THE System SHALL show the Stamp inside its stop marker on the Temple Fair Map, so that the Temple Fair Map is the stamp book.
6. THE System SHALL allow any unlocked Stop to be replayed any number of times.
7. THE System SHALL persist the Stop clears and Stamps only through the Storage module in `localStorage` (Requirement 7).
8. THE System SHALL NOT show or store a streak, a count of days in a row, or a penalty for a missed day.
9. THE System SHALL draw each Stamp from the finished stamp art of Requirement 24 criterion 4 (gong for Stop 1, drum for Stop 2, lion head for Stop 3) and SHALL NOT use any real temple stamp, name or logo.
10. THE automated tests SHALL include tests that: a first Stop clear adds the Stamp and unlocks the next Stop; a repeated Stop clear adds no Stamp; a stopped Session adds no Stamp and does not unlock a Stop; a Session in which all Segments ran to the end but one Segment counted no Unit adds no Stamp, does not unlock a Stop and is not recorded as a Stop clear; and a Stop that is locked cannot be started.

---

### Requirement 6: Work Hours, Days Off and Demon Growth

**User Story:** As a user, I want to set my own work hours and days off, so that the demon only pressures me during times I choose to be active.

#### Acceptance Criteria

1. THE System SHALL use the default Work hours 09:00–18:00 local time and the default Days off Saturday and Sunday when the user has changed no setting.
2. THE System SHALL allow every Session to start without the user opening settings (settings are never required before the first Session).
3. WHERE the user opens settings, THE System SHALL let the user set a start time and an end time in steps of 30 minutes, and mark each weekday as a work day or a Day off.
4. WHEN the user changes a setting, THE System SHALL apply the new value to the next Demon size calculation and save the value within 1 second.
5. IF the user sets an end time earlier than or equal to the start time, THEN THE System SHALL keep the previous values and show the near message "The end time must be later than the start time."
6. WHILE the local time is inside Work hours on a work day, THE System SHALL increase Demon size by 1 step for every 60 minutes of Work-hours elapsed time, up to a maximum of 5.
7. WHILE the local time is outside Work hours or on a Day off, THE System SHALL keep Demon size unchanged.
8. WHEN the page loads after being closed, THE System SHALL add the growth for the Work-hours elapsed time between the stored update time and now, using only the parts of that period that fall inside Work hours on work days.
9. IF the stored update time is later than the current time (device clock moved back), THEN THE System SHALL add no growth and set the stored update time to the current time.
10. THE System SHALL never reduce Demon size below 0 and never raise it above 5.
11. THE System SHALL define all growth and shrink amounts (60 minutes per step, maximum 5, "I just moved" −1, each Segment that counted at least one Unit −1, a cleared Stop −3 in total) as named constants that can be changed in one place.

---

### Requirement 7: Local-Only Storage and the Privacy Check

**User Story:** As a user, I want my habit data kept only in my own browser and my camera data never kept, so that I can trust the app with my camera.

#### Acceptance Criteria

1. THE System SHALL read and write `localStorage` only inside the Storage module.
2. THE System SHALL store only these values: Last-moved time, Work hours and Day off settings, Demon state (Demon size and stored update time), map progress (the ids of the Stops that have a Stop clear), the per-Stop Stamps (Stop id and the local calendar date of the first Stop clear), and per-Session summary counts (date, Stop id, Units counted per Segment, form-error counts, demons converted).
3. THE System SHALL NOT store camera frames, images, canvas data, video, audio recordings, or landmark coordinates in `localStorage` or in any other persistent store.
4. THE Storage module SHALL accept only keys from a fixed list and SHALL reject any value whose object keys include "landmarks", "frame", "image", "video" or "pose".
5. THE System SHALL keep at most the 30 most recent per-Session summaries and delete older ones.
6. THE System SHALL NOT transmit any stored value to a server.
7. THE privacy check of the Squat_Counter_Spec (`privacy.test.js`) SHALL be updated so that the pattern `localStorage` is allowed in the Storage module file only and remains forbidden in every other source file; THE privacy check SHALL keep forbidding `sessionStorage`, `indexedDB`, `toDataURL`, `toBlob`, `captureStream`, `ImageCapture`, `SpeechRecognition`, network calls, and microphone capture.
8. THE privacy check SHALL include a test that the Storage module rejects a value containing landmark-like or frame-like keys (criterion 4), and a test that map progress and per-Stop Stamps are accepted by the allow-list of criterion 2.
9. IF `localStorage` is unavailable or throws (for example private browsing), THEN THE System SHALL keep the data in memory for the current page visit and show the near message "Your progress can't be saved in this browser mode."
10. IF the stored data is missing, unreadable or has an unknown version, THEN THE System SHALL use the defaults of Requirement 6, Demon size 0, Stop 1 unlocked and no Stamps, without showing an error.

---

### Requirement 8: One-Tap Start and Audio Unlock

**User Story:** As a user on an iPhone, I want one tap to start and the coach's voice to work from the first word, so that I do not have to fix sound settings.

#### Acceptance Criteria

1. WHEN the user taps the primary button or an unlocked Stop on the Temple Fair Map, THE System SHALL begin the Session of that Stop, so that the first squat needs at most two taps (the tap plus the browser's camera permission prompt, if shown).
2. WHEN the user taps a button that starts a Session, THE System SHALL, inside that same tap event handler, resume the Web Audio context and speak a first Coach voice utterance, so that speech and audio are unlocked on iOS before any later cue.
3. THE System SHALL start the camera request only after the unlock actions in criterion 2 have been issued, within the same tap event handler.
4. WHEN the first utterance is spoken, THE System SHALL use the text "Let's go. Step back until I can see your knees."
5. IF `speechSynthesis` is not available in the browser, THEN THE System SHALL continue the Session with on-screen cues and Count sounds only, and show the near message "Voice isn't available in this browser. You'll see the coach on screen instead."
6. IF no English voice is installed, THEN THE System SHALL use the default voice with language "en-US" and continue the Session.
7. IF speech is blocked or fails after the first cue (for example the browser suspends it), THEN THE System SHALL keep every cue visible on screen and continue the Session without an error message.
8. WHEN the Session is started from the Stop result screen by the Raise-hands gesture (Requirement 21 criterion 8), THE System SHALL rely on the audio unlock of the earlier tap in the same page visit and SHALL NOT require a new tap.

---

### Requirement 9: Session Flow and Timing

**User Story:** As a user, I want the same clear rhythm every time, so that I always know what comes next.

#### Acceptance Criteria

1. WHEN a Session starts, THE System SHALL run, in this order: Pre-Check, Calibration, the spoken intro line of the Stop, the Tutorial (only when the Stop config has the tutorial flag yes), the Segments of the Stop config in their order, and the Stop result screen.
2. WHEN a Segment is about to begin, THE System SHALL show the move name as a Far message, speak the move name, and run a spoken and displayed countdown "3, 2, 1, go".
3. THE System SHALL spend at most 8 seconds between the end of one Segment and the start of the next, including the move-name announcement and the countdown; ONLY the wait for the arms check of Requirement 12 criterion 11 is exempt from this limit. This exemption is confirmed by the owner (2026-11-18).
4. THE System SHALL end each Segment after its configured seconds of unpaused time.
5. WHEN a Segment ends and another Segment follows, THE System SHALL speak one short result line for that Segment in the form "{count} {unit name}." (for example "12 squats.") followed by the name of the next move.
6. WHEN the last Segment of the Stop ends, THE System SHALL speak the result line of criterion 5 followed by the coach sentence of the Stop result screen (Requirement 21).
7. THE System SHALL make the total time from the end of Calibration to the Stop result screen no more than the planned total of Requirement 4 criterion 9 plus 30 seconds when no pause occurs.
8. WHEN the Stop result screen is shown, THE System SHALL NOT start a new Session until the user starts one.
9. THE System SHALL use the Second move name chosen by the Punch gate result (Requirement 13) as the name of every Segment whose Move id is "second".
10. WHILE the page is hidden during a Session (the user switches tabs or locks the phone), THE System SHALL end the Session as a stopped Session (Requirement 20), saved and acknowledged, and SHALL show the Stop result screen when the user returns. This rule is confirmed by the owner (2026-11-18).

---

### Requirement 10: Stop 1 Tutorial

**User Story:** As a first-time user, I want a short demonstration before the first squats, so that I know how to stand, how to squat and how to stop.

#### Acceptance Criteria

1. WHERE the Stop config has the tutorial flag yes, THE System SHALL run the Tutorial after the spoken intro line and before the first Segment, and SHALL finish it within the planned Tutorial length of at most 20 seconds without requiring a tap.
2. THE Tutorial SHALL speak and show, in this order: (a) how to stand (feet shoulder-width apart, facing the phone, whole body in frame), (b) how to squat (sit back and down as if sitting in a palanquin chair, knees over toes, then stand up), (c) how the stop gesture works (stand tall and raise both hands for 1 second; do it again to stop).
3. THE Tutorial SHALL show each of the three steps as a Far message of at most 28 characters including spaces, together with a simple illustration, and SHALL speak each step in at most 10 words.
4. THE Tutorial SHALL show the Raise-hands hint of Requirement 19 criterion 10 while the stop gesture is explained.
5. THE System SHALL NOT evaluate the Raise-hands gesture during the Tutorial (Requirement 19 criterion 11) and SHALL NOT count Units during the Tutorial.
6. WHEN the Tutorial has been shown, THE System SHALL run the first Segment of Stop 1 with the countdown of Requirement 9 criterion 2.
7. THE System SHALL show the Tutorial in every Session of a Stop whose Stop config has the tutorial flag yes, including replays, and SHALL NOT show it for a Stop whose tutorial flag is no.

---

### Requirement 11: Move "squat": Palanquin Squats

**User Story:** As a user, I want a squat segment I already know, so that I warm up on something simple.

#### Acceptance Criteria

1. WHEN a Segment with Move id "squat" starts, THE System SHALL count valid reps with the rules of Squat_Counter_Spec Req 4 and give form feedback with the rules of Squat_Counter_Spec Req 5.
2. THE System SHALL show the move name "SQUATS" and speak the name "Palanquin squats."
3. WHEN a valid rep is counted with form tag "Good", THE System SHALL play the good-form tone together with the Count sound.
4. WHEN a valid rep is counted with form tag "Knees caved in", THE System SHALL play the bad-form tone together with the Count sound and trigger a Knee Pincher per Requirement 15.
5. WHEN a shallow rep is detected per Squat_Counter_Spec Req 4.5, THE System SHALL trigger a Shallow Imp per Requirement 15 and speak "Go a little lower."
6. THE System SHALL tally per Segment: valid reps, reps tagged "Knees caved in", and shallow attempts, and SHALL add the tallies of all "squat" Segments of the Session into the Stop's squat tally for use in Requirement 21.

---

### Requirement 12: Move "second", Option A: Song Jiang Troupe Horse Stance and Punches

**User Story:** As a user, I want a punching move that feels like a troupe performance, so that the Stop is not only squats.

#### Acceptance Criteria

1. WHEN a Segment with Move id "second" starts and the Second move is Horse stance punches, THE System SHALL show the move name "PUNCHES" and speak the name "Song Jiang horse stance and punches."
2. THE System SHALL compute the punch extension ratio for each arm as the distance from the wrist (landmark 15 or 16) to the same-side shoulder (landmark 11 or 12) divided by the Torso baseline recorded at Calibration (Requirement 1 criterion 1).
3. WHEN the punch extension ratio of one arm rises above 0.90 after having been below 0.50 on that arm, AND the depth ratio is below the Low stance threshold at that moment, THE System SHALL count one punch for that arm. The 0.90 and 0.50 values are starting values, configurable in the Debug panel and tuned in the Punch gate test.
4. THE System SHALL ignore a second punch on the same arm within 0.30 seconds of the previous counted punch on that arm.
5. WHEN the punch extension ratio rises above 0.90 and the depth ratio is at or above the Low stance threshold at that moment, THE System SHALL NOT count the punch, SHALL speak "Stay low, punch out!" and SHALL trigger a Shallow Imp per Requirement 15.
6. WHEN the knee-width ratio check of Squat_Counter_Spec Req 5.1 detects knees caving in during a punches Segment, THE System SHALL trigger a Knee Pincher per Requirement 15 and speak "Knees out!"
7. IF the shoulders (landmarks 11 and 12) or the wrists (landmarks 15 and 16) are not high-visibility for more than 1 second during a punches Segment, THEN THE System SHALL pause the Segment clock, show "Step back. Show your arms." and speak "I can't see your arms. Step back a little."
8. WHEN a punch is counted, THE System SHALL play the Count sound within 100 ms.
9. THE System SHALL count punches per Segment and show the total as the number of Units.
10. WHEN the Second move is Horse stance punches, THE System SHALL, BEFORE a Segment with Move id "second" starts, check that the shoulders (landmarks 11, 12) and the wrists (landmarks 15, 16) are high-visibility for 1 continuous second during the move-name announcement and countdown.
11. IF the check of criterion 10 has not succeeded, THEN THE System SHALL show "Step back. Show your arms." as a Far message, speak "I can't see your arms. Step back a little.", and wait; THE System SHALL NOT start the countdown (and SHALL NOT start the Segment clock) until the check succeeds. This wait MAY exceed the 8-second gap of Requirement 9 criterion 3.
12. WHEN the Second move is Sumo hold, THE System SHALL NOT run the arm check of criterion 10 and SHALL NOT require landmarks 11, 12, 15 or 16 for the "second" Segment.

---

### Requirement 13: Punch Go/No-Go Gate and Sumo Hold Fallback (Move "second", Option B)

**User Story:** As the product owner, I want a measured decision about whether punch detection is trustworthy, so that the demo never shows a move that counts wrongly.

#### Acceptance Criteria

1. THE System SHALL include a Punch test mode reachable only from the Debug panel, which shows live punch counts using the rules of Requirement 12 criteria 2 to 4.
2. THE product owner SHALL run the Punch gate on a real phone (iPhone Safari), front camera, phone about 2 m away, normal indoor light, BEFORE the Horse stance punches move is built for the Session flow.
3. THE Punch gate SHALL consist of Test A and Test B. Test A: the tester throws 30 deliberate alternating punches (15 per arm) in a horse stance. Test B: the tester stays in a horse stance for 30 seconds with no punches, swaying and moving the arms normally without extending them.
4. THE Punch gate SHALL pass ("go") only WHEN, in Test A, the counted punches are at least 27 of 30 (detection rate ≥ 90%) AND at most 33 (false-count rate ≤ 10% above the real total), AND, in Test B, at most 1 punch is counted. The numbers 27, 33 and 1 were confirmed by the owner on 2026-11-18.
5. THE Punch gate SHALL be run twice in a row, and SHALL pass only WHEN both runs pass.
6. WHEN the Punch gate passes, THE System SHALL set the Second move to Horse stance punches.
7. IF the Punch gate does not pass, THEN THE System SHALL set the Second move to Sumo hold and SHALL NOT offer Horse stance punches in a Session.
8. THE System SHALL read the Second move from one configuration constant ("punch" or "sumo-hold"), so that changing the decision needs one edit. THE default value SHALL be "sumo-hold" until the owner records a passing Punch gate. This default is confirmed by the owner (2026-11-18).
9. THE product owner SHALL record the Punch gate counts, date, phone model and the decision in the project docs before the Second move constant is set to "punch".
10. WHEN the Second move is Sumo hold, THE System SHALL show the move name "SUMO HOLD" and speak the name "Sumo squat hold."
11. WHILE the Second move is Sumo hold, THE System SHALL accumulate hold time only while the depth ratio is below the Low stance threshold AND the left and right depth ratios differ by no more than 0.15 (leg-lift guard of Squat_Counter_Spec Req 4.4c), using hips (23, 24) and knees (25, 26) only.
12. WHILE the Second move is Sumo hold, THE System SHALL show the hold seconds left (the Segment seconds minus accumulated hold time, rounded up) and count one Unit for each uninterrupted 3 seconds of hold time.
13. WHEN the user's depth ratio is at or above the Low stance threshold for more than 1 second during Sumo hold, THE System SHALL speak "Sink down a little." and trigger a Shallow Imp per Requirement 15.
14. WHEN knees caving in is detected during Sumo hold per Squat_Counter_Spec Req 5.1, THE System SHALL speak "Knees out!" and trigger a Knee Pincher per Requirement 15.
15. WHILE the Second move is Sumo hold, THE System SHALL speak the Segment seconds left at 20, 10 and 5 ("Ten seconds left.") for every such time that is less than the Segment's configured seconds.

---

### Requirement 14: Move "lion": Lion Dance Lateral Steps (Optional)

**User Story:** As a user, I want a lively third move when it works reliably, and a complete Stop 3 without it when it does not.

#### Acceptance Criteria

1. THE System SHALL read whether Segment lion is enabled from one configuration constant; the default value SHALL be "enabled" and the owner MAY set it to "disabled" without any other code change.
2. THE System SHALL work and make sense as a complete Session with Segment lion disabled (Requirement 4 criterion 5).
3. WHEN a Segment with Move id "lion" starts, THE System SHALL show the move name "LION STEPS" and speak the name "Lion dance lateral steps."
4. THE System SHALL measure one lateral step as a movement of the hip midpoint (average of landmarks 23 and 24) sideways by at least 0.60 times the Hip width baseline from the position at the previous direction change, followed by a direction change. The 0.60 value is a starting value, configurable in the Debug panel.
5. WHEN a lateral step is measured AND the depth ratio is below the Low stance threshold, THE System SHALL count one Unit and play the Count sound within 100 ms.
6. WHEN a lateral step is measured AND the depth ratio is at or above the Low stance threshold, THE System SHALL NOT count the step, SHALL speak "Stay low, step wide!" and SHALL trigger a Shallow Imp per Requirement 15.
7. IF the hip midpoint leaves the camera frame sideways, THEN THE System SHALL treat the event as an Out-of-frame pause, show "Smaller steps, stay in view." and speak "Stay in the frame. Take smaller steps."
8. IF the owner finds in a hands-on test that step counting is unreliable, THEN THE owner MAY disable Segment lion per criterion 1 without affecting the other Segments.

---

### Requirement 15: Small Demons for Bad Form

**User Story:** As a user, I want a small demon to show up when my form slips and go away when I fix it, so that form feels like part of the game.

#### Acceptance Criteria

1. WHEN a form error occurs (knees caving in, or not deep enough or stance too high as defined in Requirements 11 to 14), THE System SHALL show a Small demon of the matching kind and play the bad-form tone within 100 ms.
2. THE System SHALL use the Knee Pincher for knees caving in and the Shallow Imp for not deep enough or stance too high.
3. WHILE a Small demon of a kind is on screen, THE System SHALL NOT add a second Small demon of the same kind for the same move.
4. WHEN a Clean unit of the same move is counted while a Small demon of that kind is on screen, THE System SHALL mark the Small demon as Converted, play a short success sound, speak "Nice, that one's gone.", and remove the Small demon from the screen.
5. THE System SHALL treat a Clean unit as: for Palanquin squats, the next valid rep with form tag "Good"; for Horse stance punches, the next counted punch with no knees-caving-in event since the last counted punch; for Lion steps, the next counted step; for Sumo hold, the next uninterrupted 3-second hold interval with no form error.
6. THE System SHALL show at most 2 Small demons on screen at the same time (one per kind).
7. THE System SHALL carry no Small demon into the next Segment; WHEN a Segment ends with a Small demon not yet Converted, THE System SHALL remove it silently and SHALL NOT speak or show any blame.
8. THE System SHALL count the number of Converted demons in the Session for the Stop result screen.
9. THE System SHALL draw the Knee Pincher from `demon_knee_v2_cut.png` and the Shallow Imp from `demon_shallow_cut.png` (Requirement 24 criterion 3), and SHALL NOT depict a real deity, spirit or temple figure.

---

### Requirement 16: Coach Voice

**User Story:** As a user standing 2 m from the phone, I want the coach to speak every cue, so that I can follow the Stop without reading.

#### Acceptance Criteria

1. THE System SHALL produce all Coach voice output only with `speechSynthesis` and `SpeechSynthesisUtterance`, with language "en-US".
2. THE System SHALL NOT use `SpeechRecognition`, `webkitSpeechRecognition`, the microphone, or any server-based speech service.
3. THE Coach voice SHALL announce: each move name (Requirement 9 criterion 2), the Stop's spoken intro line, the Tutorial steps, the 3-2-1-go countdown, the form reminders of Requirements 11 to 15, the seconds-left calls of Requirement 13 criterion 15, the Pre-Check and Calibration prompts (the Squat_Counter_Spec far messages for Req 2.1, 2.3, 3.5 and 5.5), the pause and resume lines of Requirement 19, the coach sentence of Requirement 21, and the Map-cleared line of Requirement 22.
4. THE System SHALL speak the rep total every 5th counted Unit (for example "Five.", "Ten.") in addition to the Count sound.
5. WHEN a time-critical cue (form reminder, pause notice, countdown number) is due while another utterance is playing, THE System SHALL cancel the playing utterance and speak the time-critical cue.
6. THE System SHALL speak the same form reminder at most once every 8 seconds, and SHALL speak at most one form reminder in any 4-second window.
7. THE System SHALL limit each spoken Coach line to at most 10 words, except the Stop result coach sentence (Requirement 21 criterion 2), the stopped-Session acknowledgement (Requirement 20 criterion 2) and the Map-cleared line (Requirement 22 criterion 2), which are exempt.
8. THE System SHALL cancel all queued and playing utterances WHEN the Session ends (except the utterances of the Stop result screen) or the user leaves the page.
9. THE System SHALL describe cues by outcome in plain language (for example "Knees out!", "Sink down a little."), and SHALL NOT use anatomy terms such as "glute", "adductor" or "valgus".
10. THE System SHALL include in the spoken start of the first Segment of every Session the line "Go at your own pace. Stop any time." (spoken only; it is not shown as a cue line).

---

### Requirement 17: Listening-Only Completeness and Sounds

**User Story:** As a user, I want to finish a whole Stop by listening only, so that I never need to look at the screen.

#### Acceptance Criteria

1. THE System SHALL make every state change a user needs to know about audible: Session start, calibration start and result, the Tutorial steps, each Segment start and end, each counted Unit, each form error, each Small demon converted, every pause and resume, the Stop result (including a first Stamp and "Next stop unlocked"), and the Map clear.
2. THE System SHALL play no silent period longer than 5 seconds during a Segment while the user is moving; WHEN no Unit is counted for 5 seconds during a Segment, THE System SHALL speak a short encouragement drawn from the Coach lines ("Keep going." or "You've got this.").
3. WHEN a Unit is counted, THE System SHALL start the Count sound within 100 ms of the frame in which the Unit was detected.
4. THE System SHALL generate the Count sound, good-form tone, bad-form tone and the demon-converted sound in code with the Web Audio API, and SHALL NOT use copyrighted music or any external audio file in this step.
5. THE System SHALL record every sound in `docs/audio-sources.md`, one row per sound with name, where it is used, and source ("generated in code, no external file" or the CC0 source and its link).
6. IF a CC0 or recorded sound file is added later, THEN THE project SHALL add its licence and source to `docs/audio-sources.md` before the file is committed.
7. THE System SHALL keep Count sounds quieter than or equal to the Coach voice volume so that the Coach voice stays clear.

---

### Requirement 18: On-Screen Display During a Segment

**User Story:** As a user glancing at the phone from 2 m, I want only the few things I need in very large type, so that I understand at a glance.

#### Acceptance Criteria

1. WHILE a Segment is running, THE System SHALL show exactly these three items as Far messages: (a) the move name, (b) the Unit count (reps or punches or steps) or, for Sumo hold, the hold seconds left, together with the Segment time left in seconds, and (c) one Coach cue line.
2. THE System SHALL show the Unit count at 15% of viewport height or larger (Squat_Counter_Spec Req 6.1).
3. THE System SHALL show the Coach cue line at 8% of viewport height or larger and SHALL limit every text shown as a cue during the Tutorial, a Segment, a Pause or a Stop request (including the Raise-hands hint text) to at most 28 characters including spaces. Spoken text MAY be longer than the on-screen text only while it stays at most 10 words (Requirement 16 criterion 7).
4. THE System SHALL fit the three items of criterion 1 and any Small demon on screen at the same time without reducing any Far message below 8% of viewport height; WHEN text does not fit on one line, THE System SHALL wrap it.
5. THE System SHALL keep the Debug panel from covering the three items of criterion 1 (Squat_Counter_Spec Req 6.5).
6. WHEN a Unit is counted, THE System SHALL update the displayed count and show a visible pop effect on the number within 100 ms.
7. THE System SHALL hide the repeated status bar during a Segment (Squat_Counter_Spec Req 6.6).
8. THE System SHALL show the Stop button of Requirement 19 as a near-sized control that does not overlap the three items of criterion 1.
9. THE System SHALL show these on-screen move names (the spoken names stay as in Requirements 11 to 14): "SQUATS" (squat), "PUNCHES" (Horse stance punches), "SUMO HOLD" and "LION STEPS".
10. THE message catalogue fit test (the squat-counter `messages.test.js`, Squat_Counter_Spec Req 6.2) SHALL cover every on-screen text of this spec, including the Temple Fair Map texts (Stop numbers, the place names "Temple Plaza", "Troupe Ground" and "Lion Dance Stage", the demon names "Sitting Demon", "Phone-Scroll Demon" and "Night-Owl Boss", lock hints, stamp texts, button labels, time lines) and the Stop result screen and Map-cleared screen texts, and SHALL fail WHEN: the move name, the count/time line and the cue line do not fit together at 8% of viewport height (count line at 15%) on a 390×844 viewport, alongside the Stop button and at most 2 Small demons; the Temple Fair Map with three Stops (labels at 2.5% of viewport height, each with its place name and demon name), the Sitting Demon (time line at 3%), the primary button and the "I just moved" button does not fit on one 390×844 screen at the sizes it declares (Requirement 3 criterion 16); or the Stop result screen (coach sentence at near size 4vh, the Coach image, demon, Stamp, Next-stop text and buttons) or the Tutorial screen (three Far message steps, illustration and the Coach image) does not fit on one 390×844 screen.
11. THE message catalogue test SHALL fail WHEN any on-screen cue text of criterion 3 is longer than 28 characters.

---

### Requirement 19: Hands-Free Control, Pause and Stop

**User Story:** As a user who cannot tap while training, I want to pause and stop with my body, and I also want a button, so that I am never locked in.

#### Acceptance Criteria

1. WHILE a Segment is running, THE System SHALL NOT require any tap to continue.
2. WHEN the Out-of-frame pause begins during a Segment, THE System SHALL pause the Segment clock, speak "Paused. Step back in when you're ready." and show "Paused. Step back in." as a Far message.
3. WHEN the required landmarks have been high-visibility again for 1 second during an Out-of-frame pause, THE System SHALL speak "Welcome back. Three, two, one, go.", show "Welcome back. 3, 2, 1, go." and resume the Segment clock.
4. IF the Out-of-frame pause lasts longer than 60 seconds, THEN THE System SHALL end the Session as a stopped Session (Requirement 20) and speak "No problem. We saved what you did."
5. WHEN the Raise-hands gesture is detected during a Segment, THE System SHALL enter the Stop request state, speak "Stop now? Raise both hands again.", and show "Stop now? Raise hands again." as a Far message with the Raise-hands hint.
6. WHEN the Raise-hands gesture is detected a second time within 5 seconds of entering the Stop request state, THE System SHALL end the Session as a stopped Session.
7. IF 5 seconds pass in the Stop request state without a second Raise-hands gesture, THEN THE System SHALL leave the Stop request state and continue the Segment without a message.
8. WHILE the Session is running, THE System SHALL show a Stop button; WHEN the user taps it, THE System SHALL end the Session as a stopped Session immediately, without a confirmation dialog.
9. WHEN the Stop result screen is shown, THE System SHALL accept the Raise-hands gesture as "Done/Next" as defined in Requirement 21 criterion 8; THE System SHALL also show the buttons of Requirement 21 criterion 7.
10. THE System SHALL show the Raise-hands hint (an image of two raised hands plus the text "Raise both hands, 1 second") together with the voice prompt whenever a gesture is expected.
11. THE System SHALL NOT evaluate the Raise-hands gesture during Pre-Check, Calibration, the Tutorial or the countdown before a Segment.
12. WHILE the depth ratio is at or below the Up threshold, THE System SHALL NOT start or continue timing a Raise-hands gesture, and the 1-second timer SHALL reset.
13. WHILE the depth ratio is at or below the Up threshold in the Stop request state, THE System SHALL NOT start or continue timing the second Raise-hands gesture (the 1-second timer resets); the 5-second Stop request window of criterion 7 keeps running.
14. THE System SHALL apply criterion 12 on the Stop result screen in the same way as during a Segment, so that the rule is uniform.
15. THE automated tests SHALL include a negative test that feeds frames in a Low stance (depth ratio below 0.80) with both wrists above the nose for at least 2 seconds and asserts that no Stop request is entered, and a positive control that feeds the same arm position while standing (depth ratio above 0.88) for 1 second and asserts that the Stop request IS entered.

---

### Requirement 20: Never Locked In: Stopping Early, Saving and Acknowledging

**User Story:** As a user, I want to stop at any moment and still be thanked for what I did, so that the app feels like a companion and not a jailer.

#### Acceptance Criteria

1. WHEN a Session ends for any reason (Stop clear, stopped by gesture, stopped by tap, auto-ended by Requirement 19 criterion 4, ended by Requirement 9 criterion 10, or ran to the end without a Stop clear per criterion 11), THE System SHALL save within 1 second: the Session summary counts, the Last-moved time (when at least one Unit was counted), the Demon size change of Requirement 21 criterion 4, and, only for a Stop clear, the Stop clear and Stamp per Requirement 5.
2. WHEN a Session is stopped before the Stop clear, THE System SHALL show the Stop result screen with the text of the Units already counted and speak a line that acknowledges them, for example "Thanks for moving with us. {count} {unit name} counted."; THE Stop result screen SHALL say that the Stop is not cleared yet in plain words ("This stop isn't cleared yet. Try it again any time.").
3. WHEN a Session is stopped before the Stop clear, THE System SHALL NOT record a Stop clear, SHALL NOT add a Stamp and SHALL NOT unlock the next Stop; THE System SHALL still update the Last-moved time and shrink the Sitting Demon when at least one Unit was counted.
4. IF a Session ends without a Stop clear and no Unit was counted, THEN THE System SHALL speak and show "That's okay. Come back whenever you like." and SHALL change neither Demon size nor Last-moved time, and SHALL NOT add a Stamp.
5. THE System SHALL NOT show or speak any message that blames, shames or guilts the user, including for stopping early, skipping days, or leaving Small demons unconverted; THE System SHALL NOT call an early stop or a Not-cleared Session a failure, and SHALL NOT use the words "fail" or "failed" in any text or voice line (checked by the banned-word scan of Requirement 25 criterion 4).
6. THE System SHALL NOT lock, block or delay the Temple Fair Map or any unlocked Stop after a stopped Session.
7. THE System SHALL NOT show any streak-loss message or penalty for a missed day.
8. THE System SHALL keep the camera on during the Stop result screen so that the Raise-hands "Done/Next" gesture works, and SHALL release the camera stream WHEN the user returns from the Stop result screen to the Temple Fair Map (by tap or by gesture), WHEN the user leaves the page, or after 60 seconds without any action on the Stop result screen, whichever happens first (Squat_Counter_Spec Req 7.4). This rule is confirmed by the owner (2026-11-18).
9. WHEN the user goes from the Stop result screen directly to the next Stop (by tap or by gesture), THE System SHALL keep the camera stream running and start the next Stop without a new camera request; audio stays unlocked from the earlier Start tap.
10. WHEN the camera is released after the 60-second idle time, THE System SHALL keep the Stop result screen visible and SHALL keep the buttons working, with the Raise-hands gesture no longer available.
11. WHEN all Segments of a Session ran to the end but at least one Segment counted no Unit, THE System SHALL treat the Session as a Not-cleared Session: SHALL NOT record a Stop clear, add a Stamp or unlock the next Stop; SHALL update the Last-moved time and shrink the Sitting Demon by the rules of Requirement 21 criterion 4 when at least one Unit was counted; and SHALL show (at near size, 4% of viewport height, wrapping) and speak, as the Coach sentence of the Stop result screen in place of the sentence of Requirement 21 criterion 2, the line "Nice moving! Do every move once to clear this stop." The line is 10 words and so within the spoken limit of Requirement 16 criterion 7. The Stop's demon SHALL be shown pushed back, with no blame. This rule is approved by the owner (2026-11-18, Decisions entry 19); the exact wording is the proposed wording and stays open until the owner confirms it.
12. WHEN the Stop result screen is shown for a Not-cleared Session, THE System SHALL NOT show the "Next stop" button, the "Stop stamp earned!" text or the "Stamp already earned." text, and SHALL show the Stop's Stamp area as "No stamp yet." when the Stop has no Stamp.

---

### Requirement 21: Stop Result Screen

**User Story:** As a user, I want one clear sentence about my Stop, to see the demon defeated or pushed back, and to get my stamp, so that I feel my effort counted.

#### Acceptance Criteria

1. WHEN a Session ends, THE System SHALL show the Stop result screen with: one Coach sentence, the Coach image (Requirement 24 criterion 13), the Stop's demon (defeated after a Stop clear, pushed back otherwise), the Sitting Demon at its new size, the Stop's Stamp area, the number of demons Converted, "Next stop unlocked" when relevant, and the buttons of criterion 7.
2. THE System SHALL build the Coach sentence from the Stop's squat tally (Requirement 11 criterion 6) by the first matching rule, where n is the number of valid reps, k the reps tagged "Knees caved in" and s the shallow attempts in the Stop's squat tally:
   a. IF k is at least 1, THEN THE sentence SHALL be "{n} reps, {k} with knees caving in — widen your stance next time."
   b. IF k is 0 and s is at least 1, THEN THE sentence SHALL be "{n} reps, {s} a little shallow — go a bit lower if it feels steady."
   c. IF n is at least 1 and k and s are both 0, THEN THE sentence SHALL be "{n} reps, all with good form. Nice work!"
   d. IF n is 0, THEN THE sentence SHALL be "Thanks for moving with us. See you next time."
   WHEN the Session is a Not-cleared Session in which all Segments ran to the end, THE Coach sentence SHALL be the line of Requirement 20 criterion 11 instead of rules a to d.
   WHERE the Stop had no "squat" Segment, THE System SHALL apply the same rules with n set to the total Units counted in the Session, k to the knees-caving-in count and s to the shallow-stance count of the Session, and the word "reps" replaced by "moves".
3. THE System SHALL always speak the Coach sentence aloud when the Stop result screen is shown, and SHALL show it as a Near message (4% of viewport height) that wraps and fits on screen together with the demon and the Stamp area. This rule is confirmed by the owner (2026-11-18): at 8% of viewport height the sentence cannot fit with the demon and the Stamp.
4. WHEN the Stop result screen is shown for a Session in which at least one Unit was counted, THE System SHALL reduce Demon size by 1 step for each Segment that counted at least one Unit (a Segment that counted no Unit does not shrink the Sitting Demon) and, when the Session is a Stop clear, by a total of 3 steps (the 1-step amounts of those Segments are included in that total); the size SHALL NOT go below 0 and SHALL NOT go above 5. THE System SHALL animate the Sitting Demon shrinking from the old to the new size.
5. THE System SHALL set the Last-moved time to the end time of the Session WHEN at least one Unit was counted.
6. WHEN the Session is a Stop clear for a Stop with no earlier Stop clear, THE System SHALL show the Stop's Stamp being stamped with a sound and the text "Stop stamp earned!"; WHEN the Stop had an earlier Stop clear, THE System SHALL show the text "Stamp already earned." (Requirement 5 criteria 2 and 3); WHEN the Session is a Not-cleared Session, THE System SHALL show neither Stamp text.
7. WHEN the Session is a Stop clear that unlocked the next Stop, THE System SHALL show and speak "Next stop unlocked."; THE System SHALL show a primary button labelled "Next stop" (when a next Stop is unlocked) and a button labelled "Back to the map", both near-sized or larger and in fixed positions; WHEN no next Stop is unlocked, the primary button SHALL be "Back to the map".
8. WHEN the user taps a button, THE System SHALL do what the button says; WHEN the user makes the Raise-hands gesture, THE System SHALL do the action of the primary button. "Next stop" SHALL start the next Stop's Session; "Back to the map" SHALL show the Temple Fair Map with the new Demon size, the Work-hours elapsed time text of Requirement 3, and the new Stamp.
9. WHEN the Session is a Stop clear that completes the Map clear for the first time, THE System SHALL show the Map-cleared screen (Requirement 22) after the user takes the action of criterion 8, before the Temple Fair Map.
10. THE System SHALL draw the defeated demon and the pushed-back demon from the Stop's own demon art (Requirement 24 criterion 2); the two states SHALL differ only by a static scale and opacity defined as named constants, with no extra art file.

---

### Requirement 22: Map-Cleared Screen

**User Story:** As a user who cleared all three Stops, I want a clear, warm celebration, so that I feel the whole map was worth it.

#### Acceptance Criteria

1. WHEN a Stop clear makes the third distinct Stop cleared (Map clear) for the first time, THE System SHALL show the Map-cleared screen with the three Stamps, the text "Map cleared! Well done." and a button "Back to the map".
2. THE System SHALL speak an encouraging line when the Map-cleared screen is shown, for example "You cleared the whole map. Thank you for moving with us."
3. THE System SHALL show the Map-cleared screen only once, at the first Map clear; replays of Stops SHALL NOT show it again.
4. WHILE a Map clear is recorded, THE System SHALL show the three Stamps on the Temple Fair Map and SHALL label the primary button "Replay a Stop" (Requirement 3 criterion 11).
5. THE System SHALL NOT show a streak, a day count or a ranking on the Map-cleared screen.
6. THE Map-cleared texts SHALL be covered by the message catalogue fit test (Requirement 18 criterion 10) and by the banned-word scan (Requirement 25 criterion 4).

---

### Requirement 23: "I Just Moved" Button

**User Story:** As a user who walked or climbed stairs on my own, I want to shrink the demon with one tap, so that I am credited without training.

#### Acceptance Criteria

1. THE System SHALL show an "I just moved" button on the Temple Fair Map, smaller than the primary button but of near-message size or larger.
2. WHEN the user taps the "I just moved" button, THE System SHALL reduce Demon size by 1 step (not below 0), set the Last-moved time to the current time, save both within 1 second, and animate the Sitting Demon shrinking.
3. WHEN the user taps the "I just moved" button, THE System SHALL show and speak "Thanks for telling us. The demon shrank." (speech only if audio is unlocked).
4. THE System SHALL NOT ask the user to confirm, prove or explain the movement.
5. THE System SHALL NOT grant a Stamp or a Stop clear for an "I just moved" tap.
6. THE System SHALL NOT use the camera for the "I just moved" action.

---

### Requirement 24: Finished Art Assets and Provenance

**User Story:** As the product owner, I want the finished art used in the right places, light enough for a phone, and documented, so that the demo looks like the game and the submission can show where every picture came from.

#### Acceptance Criteria

1. THE System SHALL use these backgrounds, all 1024×1536 portrait and opaque, copied from the Art folder: `bg_plaza_v1.png` behind Stop 1 "Temple Plaza"; `bg_troupe_v1.png` behind Stop 2 "Troupe Ground"; `bg_lionstage_v1.png` behind Stop 3 "Lion Dance Stage"; and `bg_fairmap_v1.png` behind the Temple Fair Map. The art of the Stop is shown behind the whole Session of that Stop (Tutorial, Segments and Stop result screen).
2. THE System SHALL draw the Stop demons (transparent cut-outs) from: `demon_sitting_cut.png` for the Sitting Demon, which is also the growing demon on the Temple Fair Map; `demon_phone_cut.png` for the Phone-Scroll Demon; and `demon_nightowl_boss_cut.png` for the Night-Owl Boss. THE Sitting Demon's growth SHALL use the same image as the Stop 1 demon, scaled by the Demon size of Requirement 3 criterion 2.
3. THE System SHALL draw the Small demons (transparent) from: `demon_knee_v2_cut.png` for the Knee Pincher and `demon_shallow_cut.png` for the Shallow Imp.
4. THE System SHALL draw the three Stamps from `stamps_v2.png` (1536×1024, opaque aged paper), which holds three round red-ink stamps side by side, left to right: gong (Stop 1), drum (Stop 2), lion head (Stop 3). The asset preparation SHALL cut the three stamps apart and remove the paper background, so that each Stamp file is red ink on transparency. The starting crop boxes in source pixels (x0–x1, y0–y1) are: gong 36–500, 275–752; drum 535–995, 275–752; lion head 1033–1497, 275–752; they are approximate and are refined when the assets are prepared.
5. THE System SHALL draw the Coach (transparent) from `coach_cut.png`.
6. THE Map config SHALL hold the marker position of each Stop on `bg_fairmap_v1.png` as three fractions of the image: centre x, centre y, and radius as a fraction of the image width. The starting values, approximate and to be refined in a hands-on check, are: Stop 1 Temple Plaza (0.511, 0.574, 0.061); Stop 2 Troupe Ground (0.461, 0.359, 0.057); Stop 3 Lion Dance Stage (0.649, 0.151, 0.056). The image shows three empty round gold-rimmed stop markers climbing from the bottom to the top, with the bottom third calm for buttons. Marker positions SHALL be configuration data only, not fixed numbers in layout code.
7. THE System SHALL draw the state of each Stop inside its marker on the Temple Fair Map (locked, unlocked or Stamp, Requirement 3 criterion 8), and SHALL make the tap area of each unlocked marker at least 44×44 CSS pixels.
8. THE System SHALL show the map image with `object-fit: cover` centred, and SHALL place the markers with the same cover mapping: scale = max(viewport width ÷ 1024, viewport height ÷ 1536); each marker centre in pixels = (viewport width − 1024 × scale) ÷ 2 + centre x × 1024 × scale horizontally, and (viewport height − 1536 × scale) ÷ 2 + centre y × 1536 × scale vertically; marker radius in pixels = radius × 1024 × scale. THE System SHALL keep all three markers completely inside the visible area on a 390×844 viewport, where the cover crop removes about 15% of the image width on each side (the visible part of the image is about 0.154 to 0.846 of its width; the starting markers span about 0.404 to 0.705, so they pass with margin). THE automated tests SHALL compute this mapping for the viewports 360×740, 375×667, 390×844 and 430×932 and fail WHEN any marker circle is not completely inside the viewport, so that the markers stay aligned on any portrait phone.
9. THE System SHALL serve every used art file from `public/art/` (served at `/art/...` by Vite), as a copy of the Art folder file, converted and compressed for phones (WebP, with an alpha channel for the cut-outs and Stamps). THE file names SHALL be: `bg_plaza`, `bg_troupe`, `bg_lionstage`, `bg_fairmap`, `demon_sitting`, `demon_phone`, `demon_nightowl_boss`, `demon_knee`, `demon_shallow`, `coach`, `stamp_gong`, `stamp_drum`, `stamp_lion`. THE original files in the Art folder SHALL never be edited in place.
10. THE total size of all files in `public/art/` SHALL be at most 2 MB (2,097,152 bytes). THE pixel cap per image SHALL be: backgrounds at most 1024×1536 (the source size, never enlarged; a 390×844 screen at 3× density shows them scaled by the browser); the Sitting Demon, Stop demons and Coach at most 768 pixels on the long edge; Small demons at most 512; each Stamp at most 320. These values are named constants of the asset check.
11. THE System SHALL load all art from local paths under `/art/` only. THE privacy check (Requirement 7 criterion 7) SHALL keep forbidding any network URL in the source files other than the MediaPipe assets, and SHALL include a test that no art reference starts with "http".
12. IF an art file is missing or fails to load, THEN THE System SHALL continue the Session or screen without an error message: a background falls back to the fallback colour of the Stop config (a fixed dark colour for the Temple Fair Map), and a demon, the Coach or a Stamp falls back to a plain coloured shape with its text name ("Sitting Demon", "Knee Pincher", "Coach", "Stamp"), so that play is never blocked.
13. THE System SHALL show the Coach image at least on the Stop 1 Tutorial and the Stop result screen, placed so that it covers no Far message and no button (checked by the layout fit test of Requirement 18 criterion 10).
14. THE System SHALL keep every Far message readable over its background art (text on a semi-opaque panel or an equivalent that keeps contrast; the contrast value is chosen in the design).
15. THE System SHALL keep the pose detection frame rate with art on within 10% of the frame rate of the same build with art switched off in the Debug panel, measured by the owner on a real phone and read from the Debug panel FPS. THE backgrounds SHALL be static images, and THE System SHALL NOT add animated full-screen effects in this step (the existing count pop, Demon shrink and Stamp animations stay). THE System SHALL decode each Stop's art before its Session starts, so that no image decoding happens while a Segment runs.
16. THE System SHALL require the file `docs/art-sources.md` in the repository, with one row per used art file giving: the source file name in the Art folder, the `public/art` file name, what the picture shows, the generation tool and date, and the prompt (copied or summarised from the record file, with the record file's name in `../美術/AI生成紀錄/`). THE recorded tool is the Codex CLI built-in image_generation, with generation dates 2026-11-04 and 2026-11-19. For the six `_cut` files the row SHALL also record the cut-out step: tool rembg run locally with the `isnet-general-use` model, with the dates of Decisions entry 24 (`coach_cut.png` and `demon_knee_v2_cut.png` on 2026-11-04; `demon_sitting_cut.png`, `demon_phone_cut.png`, `demon_nightowl_boss_cut.png` and `demon_shallow_cut.png` on 2026-11-19). THE submission write-up SHALL cite `docs/art-sources.md`. THE file SHALL also record the culture check: the art shows no deities, no real temples, no logos and no text (as stated in the prompts), and the owner has confirmed this by eye once, with the date of that check.
17. THE automated tests SHALL include an art test that fails WHEN: a file named in the Map config or in criteria 1 to 5 is missing from `public/art/`; the total size exceeds the budget of criterion 10; any image exceeds its pixel cap; any pixel on the border of a Stamp file is not fully transparent; `docs/art-sources.md` is missing or lacks a row for a used file; or the marker test of criterion 8 fails.
18. THE art preparation script SHALL set to 0 the alpha of every cut-out pixel whose alpha is below 8 out of 255 (named constant) before it finds the bounding box and trims, so that the faint steam residue on the edge of `demon_nightowl_boss_cut.png` does not count as figure. THE art preparation script SHALL NOT pad or re-crop `demon_shallow_cut.png` in a way that moves its top or side edges: the Shallow Imp touching the top and sides of its canvas is intended (the drawing shows only its legs up to the waist).

---

### Requirement 25: Culture, Safety and Tone

**User Story:** As the product owner, I want every demon, word and move to follow the project's culture and safety rules, so that the demo is respectful and safe.

#### Acceptance Criteria

1. THE System SHALL NOT show Mazu in any image, text or voice line.
2. THE System SHALL NOT include "good brothers" or Ghost Month spirits, and SHALL NOT use real ritual objects (for example divination blocks) as game mechanics.
3. THE System SHALL NOT show any real temple name or logo; the finished art SHALL show no deity, no real temple, no logo and no text (Requirement 24 criterion 16).
4. THE message catalogue test SHALL scan all message and coach-line texts, including the Stop names, demon names, Stop intro lines, Tutorial texts, Temple Fair Map texts and Map-cleared texts, for a banned-word list (at least "Mazu", "媽祖", "good brothers", "Ghost Month", "divination", "moon blocks", and the whole words "fail" and "failed") and fail when any appears.
5. THE System SHALL call the setting "inspired by Taiwanese temple festival culture" wherever the origin of the theme is described.
6. THE System SHALL ask only for depths the user can control: the deepest requirement is the Squat_Counter_Spec Down threshold (depth ratio below 0.60); THE System SHALL NOT include any jumping move in this step.
7. THE System SHALL call safety messages "form reminders" and SHALL NOT use the word "correction" or make any medical claim in any text or voice line.
8. THE System SHALL keep the tone of every message encouraging, like a friend.
9. THE System SHALL use English as the default and only language for UI text and Coach voice in this step.
10. THE System SHALL use the word "Stop" for a point of the Temple Fair Map and SHALL NOT use the word "Station" for it in any text or voice line.

---

### Requirement 26: Plain-Language Failures and No Dead Ends

**User Story:** As a user, I want a clear fix for every problem, so that I never face a raw error or a silent screen.

#### Acceptance Criteria

1. IF camera permission is denied, THEN THE System SHALL show and speak the plain-language message of Squat_Counter_Spec Req 1.3 and keep the Temple Fair Map available so the user can start again after allowing the camera.
2. IF the pose model fails to load, THEN THE System SHALL show the message of Squat_Counter_Spec Req 1.6 and keep the Temple Fair Map available.
3. IF the body is cut off or too dark during Pre-Check, THEN THE System SHALL speak and show a plain instruction ("Take one step back." or "Too dark. Turn on a light.") within 2 seconds.
4. WHILE the pose model is loading, THE System SHALL show a progress indicator and the message of Squat_Counter_Spec Req 1.5 and SHALL speak "Loading. It won't take long." once.
5. THE System SHALL NOT show a raw error object, stack trace or error code to the user.
6. IF an unexpected runtime error occurs during a Session, THEN THE System SHALL end the Session as a stopped Session (Requirement 20), keep the progress saved so far, and show and speak "Something went wrong. We saved what you did."
7. IF the Map config fails validation at load time, THEN THE System SHALL show the Temple Fair Map with Stop 1 only, built from the shipped default config, and SHALL NOT show an error to the user.

### Requirement 27: A First-Time Player Is Counted Without Anyone Explaining

**User Story:** As a first-time player, I want my squats counted even if I walked closer to the phone during Calibration and stepped back afterwards, so that nobody has to explain where to stand.

Origin: a friend who had already played it on several days (2026-11-29), on the day it failed: whole body in frame at Pre-Check, then he walked up to the phone during the Calibration countdown (only waist to knees in frame) and stepped back when the Stop began; the whole Stop counted 0.

#### Acceptance Criteria

1. WHILE Pre-Check runs, THE System SHALL accept the body only when the shoulders (landmarks 11, 12), hips (23, 24) and knees (25, 26) all have a visibility of at least the visibility threshold (Config.visibilityMin). The ankles (27, 28) SHALL NOT be required.
2. IF the shoulders and knees are in view but the ankles are not, THEN THE System SHALL show a hint once per page load that the feet in the frame make the count more accurate, and SHALL NOT delay or block Pre-Check or Calibration.
3. WHILE the Calibration countdown or the 2-second standing sample runs, IF any frame has a shoulder, hip or knee below the visibility threshold (or no pose at all), THEN THE System SHALL discard the frames so far, wait until the shoulders-to-knees are in view again, restart the 5-second countdown, and SHALL NOT produce a baseline from that attempt. The Coach Message is "Step back a little so your shoulders and knees fit in the frame." (zh-TW: 「請退後一點，讓肩膀和膝蓋都進到畫面裡」), spoken with the existing "Take one step back." clip; the tone never blames the player.
4. The Palanquin Duet SHALL apply criteria 1 and 3 to each of its two players during its standing calibration, with the same coach tone: a player whose shoulders or knees are not in view is guided one step back and the calibration does not start.
5. WHILE a squat Segment runs, IF the hip midpoint stays still (within 6% of the standing hip-to-knee distance) for more than 4 seconds AND the depth ratio stays below Config.upThreshold for the whole time (or stays above 1.3 for the whole time), THEN THE System SHALL treat the baseline as not matching the player's current distance, pause counting, show "Stand still, lining up again." (zh-TW: 「站好別動，重新對準」), measure a new standing baseline during the next 2 seconds of stillness, void any rep in progress and resume counting with the new baseline.
6. The re-baseline of criterion 5 SHALL NOT cost Apprentice HP, SHALL NOT count as idle time toward a K.O., SHALL NOT end or fail the Segment, and SHALL NOT trigger during normal squats (including a 3-second stay at the bottom) or during a Sumo hold Segment.
7. This requirement SHALL NOT change Config.upThreshold, Config.downThreshold or any rule that decides whether one rep is valid.

#### Properties

- **P-scale:** WHEN a recorded "stand, squat N times, stand" sequence is scaled around the image centre by a factor between 0.6 and 0.9 (the player stepped back) while the baseline was measured at full size, THEN THE System SHALL count at least N − 1 reps. Without criterion 5 this property fails.
- **P-no-false-trigger:** FOR any squat sequence at the calibrated distance, including a 3-second stay at the bottom, THE System SHALL NOT start a re-baseline.
- **P-calibration-gate:** FOR any Calibration run in which at least one frame during the countdown or the sample has a shoulder, hip or knee below the visibility threshold, THE System SHALL NOT set a baseline from that run.

---

## Decisions

Owner decisions. All entries are dated; a later entry replaces an earlier one only where it says so.

1. **Stretch segment (2026-11-18):** No stretch segment. Stop 3 keeps three 30-second moves. `.kiro/steering/product.md` is already updated.
2. **Demon growth and shrink amounts (2026-11-18, updated 2026-11-18):** 1 step per 60 work-minutes, maximum 5; "I just moved" −1; each Segment that counted at least one Unit −1 (changed 2026-11-19, Decisions entry 23); a cleared Stop −3 in total (Requirement 6 criterion 11, Requirement 21 criterion 4). They stay named constants. The earlier wording "a finished Session −3" is replaced by "a cleared Stop −3".
3. **Stamp for a stopped Session (2026-11-18): REPLACED.** The earlier rule "a stopped Session earns today's stamp" no longer holds. A stopped Session is not a Stop clear and earns no Stamp. What was done is recorded and acknowledged, the Last-moved time updates, and the Sitting Demon still shrinks when at least one Unit was counted. No blame; an early stop is never called a failure (Requirement 20).
4. **Punch gate numbers (2026-11-18):** Confirmed as written in Requirement 13 criteria 3 to 5: Test A 30 punches, pass at 27 to 33 counted; Test B 30 seconds without punching, at most 1 counted; two runs in a row.
5. **Stamp book and streak (2026-11-18): REPLACED.** The single "today's stamp" is gone. The Temple Fair Map is the stamp book and is IN SCOPE: one Stamp per Stop, earned the first time the Stop is cleared (Requirement 5). Streaks and day counts stay out of scope.
6. **Low stance value (2026-11-18):** One shared Low stance threshold of 0.80 for punches, Lion steps and Sumo hold, configurable in the Debug panel (Glossary: Low stance threshold).
7. **Temple Fair Map (2026-11-18):** The Entry screen becomes the Temple Fair Map with 3 Stops: Stop 1 Temple Plaza with the Sitting Demon (about 1 minute, and the tutorial); Stop 2 Troupe Ground with the Phone-Scroll Demon (about 1.5 minutes); Stop 3 Lion Dance Stage with the Night-Owl Boss (about 2 minutes). The word is "Stop"; "Station" stays reserved for the 15-minute sessions.
8. **Unlocking (2026-11-18):** Clearing a Stop unlocks the next Stop immediately. Any unlocked Stop can be replayed. Progress lives in `localStorage` only.
9. **Stops as configuration data (2026-11-18):** Stops are described by a Map config and run through one shared session flow, with a test that validates the config (Requirement 4).
10. **Placeholder demon art (2026-11-18): REPLACED.** The single shared placeholder image is gone. The finished art of Decision 21 replaces it (Requirement 24).
11. **Stop result coach sentence at near size (2026-11-18):** The sentence is shown at 4vh because at 8vh it cannot fit with the demon and the Stamp; it is always spoken (Requirement 21 criterion 3). This replaces the earlier rule that required far size.
12. **Camera during the result screen (2026-11-18):** The camera stays on so the Raise-hands "Done/Next" gesture works, and is released on returning to the Temple Fair Map, leaving the page, or after 60 s idle (Requirement 20 criterion 8). Going straight to the next Stop keeps the camera running, so the next Stop needs no new camera request (Requirement 20 criterion 9). This replaces "release the camera when the Session ends".
13. **Second move default (2026-11-18):** The Second move defaults to Sumo hold until the Punch gate passes (Requirement 13 criterion 8).
14. **Arms-check wait (2026-11-18):** Waiting for the arms check before a punch segment may exceed the 8 s gap; only that wait is exempt (Requirement 9 criterion 3).
15. **Page hidden during a Session (2026-11-18):** The Session ends as a stopped Session, saved and acknowledged (Requirement 9 criterion 10).
16. **Missing torso baseline and on-screen knees text (2026-11-18):** Confirmed: a missing Torso baseline makes that Session use Sumo hold (Requirement 1 criterion 3); the on-screen text during segments is "Step back. Show your knees." (Requirement 1 criterion 8).
17. **Step-1 defect (2026-11-18):** Squat_Counter_Spec Req 3.5 is not met when the pose is lost entirely during the calibration sample. Requirement 2 requires the fix and a regression test; the fix will be scheduled when tasks are written.
18. **Theme renamed (2026-11-18):** The theme is a temple fair, not a procession. Earlier drafts of this spec called the first screen the "exorcism route" or "route map", called clearing all Stops a "route clear" with a "route-cleared screen", and called Stop 3 the "Late-Night Boss". These names are replaced by Temple Fair Map, Map clear, Map-cleared screen and Night-Owl Boss. Stops keep the word "Stop" and gain place names: Temple Plaza, Troupe Ground, Lion Dance Stage.
19. **Stop 3 with lion steps disabled (2026-11-18):** Stop 3 then runs squats, the Second move, squats, as three 30-second Segments, so it stays a three-segment boss Stop and differs from Stop 2. There is no separate "lion off" seconds value (no 45-second variant); the variant is Stop config data (Requirement 4 criterion 5).
20. **Stop clear needs every segment (2026-11-18):** A Stop is cleared only if every Segment of that Stop counted at least one Unit. Otherwise the Session is a not-cleared Session: saved and acknowledged, the Sitting Demon shrinks by the existing rules when at least one Unit was counted, no Stamp, no unlock, no blame, and the words "fail" and "failed" are never used. The acknowledging line is "Nice moving! Do every move once to clear this stop." (Requirement 20 criteria 11 and 12).
21. **Finished art (2026-11-19):** The owner's finished AI-generated art in `../美術/` replaces the shared placeholder. It is copied and compressed into `public/art/`, with a 2 MB total budget, and its provenance is recorded in `docs/art-sources.md` (Requirement 24). Marker positions on the map image are starting values to be refined in a hands-on check.
22. **Smaller text on the Temple Fair Map (2026-11-18):** The Temple Fair Map may use text below near size: 3vh for the Sitting Demon time line and 2.5vh for Stop labels and hints, because it is read with the phone in hand. Far-size rules still apply to everything read from 2 m (Requirement 3 criterion 16).
23. **Shrink only for Segments with a Unit (2026-11-19):** The owner approved that only a Segment that counted at least one Unit shrinks the Sitting Demon, 1 step each; a Stop clear is still 3 in total; never below 0 (Requirement 21 criterion 4). This replaces "each Completed segment −1" in entry 2.
24. **Cut-out provenance (2026-11-19):** All six `_cut` files were made locally with rembg using the `isnet-general-use` model: `coach_cut.png` and `demon_knee_v2_cut.png` on 2026-11-04; `demon_sitting_cut.png`, `demon_phone_cut.png`, `demon_nightowl_boss_cut.png` and `demon_shallow_cut.png` on 2026-11-19. `docs/art-sources.md` records this tool and these dates (Requirement 24 criterion 16). Owner's edge notes: the Night-Owl Boss image is not cropped, what touches its edge is faint steam residue; the Shallow Imp touching the top and sides is intended (Requirement 24 criterion 18).
25. **Seven design decisions approved (2026-11-19):** (1) the Sitting Demon sits in the map's bottom area with a capped scale; (2) the next Stop's demon is a small portrait beside its marker, stamps sit in cleared markers and locks on locked ones; (3) a not-cleared result speaks the acknowledging line first, then the form sentence; (4) shrink only for Segments with at least one Unit (entry 23); (5) `sharp` is the image library; (6) cut-out provenance as in entry 24; (7) map controls: settings gear, two-line primary button, and a notice banner that may cover the Stop 3 marker for up to 6 seconds.
26. **Shoulder-to-knee calibration (2026-11-29): REPLACES Requirement 2 criterion 2 and Requirement 1 criterion 4 for Calibration.** A player walked closer during the Calibration countdown, so the baseline was measured at the wrong distance. Pre-Check and Calibration now need the shoulders, hips and knees in view; any frame without them restarts the 5-second countdown (inside Calibration, with no baseline made) instead of restarting Pre-Check at the end of the sample. The ankles stay optional. A re-baseline during a squat Segment covers a player who changes distance later (Requirement 27).
