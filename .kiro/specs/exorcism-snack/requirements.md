# Requirements Document

## Introduction

Build Order Step 2: the "2-minute exorcism snack", playable solo in a phone browser. It is the first demo for friends. The user opens the page and sees the Sitting Demon, a boss that grows with the time since the user last moved with us, counted only inside the user's own work hours. One tap on one big button starts a session of about two minutes: pre-check, calibration, then three segments of about 30 seconds each (palanquin squats, a second move, an optional third move), then a results screen. A coach speaks every cue in English through the browser's speech synthesis, so the whole session can be finished by listening only. Bad form (knees caving in, not deep enough) makes a small demon appear, and the next clean rep of that move converts it. The results screen gives one coach sentence, pushes the Sitting Demon back, and stamps today's stamp. An "I just moved" button lets the user shrink the demon without training.

This spec REUSES the Step 1 (squat-counter) parts: camera, PoseLandmarker, Pre-Check, standing Calibration, EMA smoothing, squat counting with its leg-lift, hip-descent and duration guards, the knees-caving-in check, the visibility pause, the message catalogue with far (8vh) and near (4vh) sizes, and the Debug panel. Squat counting rules are NOT re-specified here; they are referenced by squat-counter requirement number.

OUT OF SCOPE for this spec: two-device palanquin sync (a separate spec, built later), the 15-minute Station 1 session, demon summon/convert animation art (this step uses simple placeholder visuals), web push reminders, Mandarin or Hokkien voice, a stamp book or streak display, and reading Apple Health or any sensor.

## Glossary

- **System**: the exorcism-snack web application, built on the squat-counter System.
- **Squat_Counter_Spec**: the existing spec `.kiro/specs/squat-counter/requirements.md`. "Squat_Counter_Spec Req N.M" means acceptance criterion M of its requirement N.
- **Session**: one run of the snack from the Start button tap to the Results screen.
- **Segment**: one timed move inside a Session. Planned segments are Segment 1 (Palanquin squats), Segment 2 (the second move) and Segment 3 (Lion steps, optional). A Segment lasts 30 seconds of unpaused time.
- **Completed segment**: a Segment whose 30 seconds of unpaused time ran to the end.
- **Palanquin squats**: Segment 1; bodyweight squats counted exactly as in the Squat_Counter_Spec.
- **Horse stance punches**: the "Song Jiang troupe horse stance + punches" move; the user holds a low stance and throws alternating punches.
- **Sumo hold**: the "sumo squat hold" move; the user holds a wide, low stance. Only hips and knees are measured.
- **Second move**: Horse stance punches when the Punch gate result is "go"; Sumo hold when the result is "no-go".
- **Lion steps**: the "lion dance lateral steps" move; the user takes low steps from side to side. OPTIONAL.
- **Punch gate**: the hands-on go/no-go test in Requirement 9 that decides the Second move.
- **Unit**: the counted thing of a move: one valid rep (Palanquin squats), one punch (Horse stance punches), one lateral step (Lion steps), or one 3-second hold interval (Sumo hold).
- **Low stance**: depth ratio below the Low stance threshold (depth ratio as defined in the Squat_Counter_Spec).
- **Low stance threshold**: one shared named value, 0.80, used for punches, Lion steps and Sumo hold. Confirmed by the owner (2026-11-18); configurable in the Debug panel.
- **Up threshold**: the Squat_Counter_Spec Up threshold (depth ratio 0.88; Squat_Counter_Spec Req 3.7). "Standing" in this spec means the depth ratio is above the Up threshold.
- **Torso baseline**: the standing distance between the shoulder midpoint (average of landmarks 11 and 12) and the hip midpoint (average of landmarks 23 and 24), recorded during Calibration (Requirement 1 criterion 1). Used as the divisor of the punch extension ratio.
- **Sitting Demon**: the boss character shown on the Entry screen. It is original and not based on any real deity or spirit.
- **Demon size**: a number of steps from 0 to 5 (decimals allowed). Visual scale is 1.0 + 0.2 × steps.
- **Work hours**: the daily time window set by the user, on days that are not days off. Default 09:00–18:00 local time.
- **Day off**: a weekday the user marked as not a work day. Default: Saturday and Sunday.
- **Work-hours elapsed time**: the length of time since the Last-moved time that falls inside Work hours on work days.
- **Last-moved time**: the time of the most recent of: a Session in which at least one Unit was counted (ended or stopped), or a tap on the "I just moved" button.
- **Small demon**: a demon that appears during a Segment because of a form error. Two kinds: the Knee Pincher (knees caving in) and the Shallow Imp (not deep enough or stance too high).
- **Clean unit**: the next Unit of the same move, after a Small demon appeared, that has no form error.
- **Converted**: the state of a Small demon after a Clean unit. A converted Small demon leaves the screen and is counted as "demons converted".
- **Coach**: the original troupe-master character whose voice and text deliver every cue. The Coach never imitates a real person or deity.
- **Coach voice**: speech produced only by the browser `speechSynthesis` API (SpeechSynthesisUtterance).
- **Count sound**: a short tone generated in code with the Web Audio API for each counted Unit. A separate good-form tone and bad-form tone also exist.
- **Raise-hands gesture**: both wrists (landmarks 15 and 16) higher on screen than the nose (landmark 0), all three with visibility score ≥ 0.5, while the depth ratio is above the Up threshold, continuously for the whole 1 second.
- **Stop request**: the state entered after a first Raise-hands gesture during a Segment, lasting 5 seconds, in which a second Raise-hands gesture ends the Session.
- **Out-of-frame pause**: the pause entered when the required landmarks are not high-visibility for more than 1 second (see Squat_Counter_Spec Req 5.5 to 5.7).
- **Storage module**: the single source file through which the System reads and writes `localStorage`.
- **Stamp**: an original image stamped on the Results screen, one per local calendar date.
- **Entry screen**: the first screen: the Sitting Demon, its time text, the Start button, and the "I just moved" button.
- **Far message**: text the user reads from about 2 m, shown at 8% of viewport height or larger (Squat_Counter_Spec Req 6.2). **Near message**: text read while holding the phone, about 4% of viewport height.

---

## Requirements

### Requirement 1: Reuse of Step 1 Components

**User Story:** As the product owner, I want this step to build on the verified squat counter, so that squat rules are defined once and the demo stays reliable.

#### Acceptance Criteria

1. THE System SHALL reuse the Squat_Counter_Spec camera initialisation (Req 1), Pre-Check (Req 2), rep counting (Req 4), form feedback (Req 5) and display rules (Req 6) unchanged for the Pre-Check and Palanquin squats parts of a Session, and SHALL reuse the Squat_Counter_Spec Calibration (Req 3) and extend it: during the same 2-second standing sample, THE System SHALL also record the Torso baseline.
2. WHERE the Torso baseline cannot be recorded because the shoulders (landmarks 11, 12) or hips (23, 24) are not high-visibility for more than half the sampling window, THE System SHALL still complete Calibration with the squat baselines of Squat_Counter_Spec Req 3.4 and leave the Torso baseline unset; a missing Torso baseline SHALL NOT restart Pre-Check and SHALL NOT block a Session whose Second move is Sumo hold.
3. IF the Torso baseline is unset when the Second move is Horse stance punches, THEN THE System SHALL use Sumo hold as the Second move for that Session only.
4. THE System SHALL keep the Squat_Counter_Spec Pre-Check (hips and knees only) unchanged for Segment 1; the arm visibility check of Requirement 8 criterion 10 applies only before Segment 2.
5. THE System SHALL keep the Squat_Counter_Spec Req 7 rules in force: all pose inference on-device, no microphone request, hips and knees as the only landmarks required for safety checks of squat moves.
6. THE System SHALL add every new message of this spec to the existing message catalogue with a far or near tag.
7. THE System SHALL keep the Debug panel available and add the new thresholds of this spec (the single Low stance threshold 0.80, punch thresholds in Requirement 8, step thresholds in Requirement 10) to the thresholds it makes configurable without a page reload.
8. WHILE a Segment or an Out-of-frame pause is active, THE System SHALL show the Squat_Counter_Spec Req 5.5 message as the on-screen text "Step back. Show your knees." and speak "I can't see your knees. Step back a little." (the longer Squat_Counter_Spec text is kept for Pre-Check only), so that every cue meets Requirement 14 criterion 3.

---

### Requirement 2: Entry Screen and Sitting Demon Display

**User Story:** As a user, I want to see how big the Sitting Demon is and start with one big button, so that I know why I should move and can begin immediately.

#### Acceptance Criteria

1. WHEN the page loads and the camera has not yet been requested, THE System SHALL show the Entry screen containing the Sitting Demon beside one Start button that is the largest control on the screen.
2. THE System SHALL draw the Sitting Demon at the visual scale 1.0 + 0.2 × (current Demon size).
3. THE System SHALL show a text line under the Sitting Demon in the form "Time since you last moved with us: H h MM min (work hours only)" using the Work-hours elapsed time.
4. WHILE the current local time is outside Work hours, THE System SHALL show the text "The demon is resting. It only grows during your work hours." instead of the time line in criterion 3.
5. WHILE the current local day is a Day off, THE System SHALL show the text "Day off. The demon is resting." instead of the time line in criterion 3.
6. WHEN no Last-moved time exists yet (first visit), THE System SHALL show the Sitting Demon at Demon size 0 with the text "Welcome! Your demon starts small."
7. THE System SHALL NOT display the words "sitting time", "you have been sitting", or any statement that the user sat for a measured duration; THE System SHALL describe the demon only as growing with time since the user last moved with us.
8. THE System SHALL show the Start button and the "I just moved" button on the Entry screen in fixed positions that do not change between visits.
9. WHERE the user opens the optional settings control on the Entry screen, THE System SHALL show the Work hours and Day off settings of Requirement 3.

---

### Requirement 3: Work Hours, Days Off and Demon Growth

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
11. THE System SHALL define all growth and shrink amounts (60 minutes per step, maximum 5, "I just moved" −1, each Completed segment −1, finished Session −3 in total) as named constants that can be changed in one place.

---

### Requirement 4: Local-Only Storage and the Privacy Check

**User Story:** As a user, I want my habit data kept only in my own browser and my camera data never kept, so that I can trust the app with my camera.

#### Acceptance Criteria

1. THE System SHALL read and write `localStorage` only inside the Storage module.
2. THE System SHALL store only these values: Last-moved time, Work hours and Day off settings, Stamp dates (local calendar dates), Demon state (Demon size and stored update time), and per-Session summary counts (date, Units counted per Segment, form-error counts, demons converted).
3. THE System SHALL NOT store camera frames, images, canvas data, video, audio recordings, or landmark coordinates in `localStorage` or in any other persistent store.
4. THE Storage module SHALL accept only keys from a fixed list and SHALL reject any value whose object keys include "landmarks", "frame", "image", "video" or "pose".
5. THE System SHALL keep at most the 30 most recent per-Session summaries and delete older ones.
6. THE System SHALL NOT transmit any stored value to a server.
7. THE privacy check of the Squat_Counter_Spec (`privacy.test.js`) SHALL be updated so that the pattern `localStorage` is allowed in the Storage module file only and remains forbidden in every other source file; THE privacy check SHALL keep forbidding `sessionStorage`, `indexedDB`, `toDataURL`, `toBlob`, `captureStream`, `ImageCapture`, `SpeechRecognition`, network calls, and microphone capture.
8. THE privacy check SHALL include a test that the Storage module rejects a value containing landmark-like or frame-like keys (criterion 4).
9. IF `localStorage` is unavailable or throws (for example private browsing), THEN THE System SHALL keep the data in memory for the current page visit and show the near message "Your progress can't be saved in this browser mode."
10. IF the stored data is missing, unreadable or has an unknown version, THEN THE System SHALL use the defaults of Requirement 3 and Demon size 0 without showing an error.

---

### Requirement 5: One-Tap Start and Audio Unlock

**User Story:** As a user on an iPhone, I want one tap to start and the coach's voice to work from the first word, so that I do not have to fix sound settings.

#### Acceptance Criteria

1. WHEN the user taps the Start button, THE System SHALL begin the Session, so that the first squat needs at most two taps (Start button plus the browser's camera permission prompt, if shown).
2. WHEN the user taps the Start button, THE System SHALL, inside that same tap event handler, resume the Web Audio context and speak a first Coach voice utterance, so that speech and audio are unlocked on iOS before any later cue.
3. THE System SHALL start the camera request only after the unlock actions in criterion 2 have been issued, within the same tap event handler.
4. WHEN the first utterance is spoken, THE System SHALL use the text "Let's go. Step back until I can see your knees."
5. IF `speechSynthesis` is not available in the browser, THEN THE System SHALL continue the Session with on-screen cues and Count sounds only, and show the near message "Voice isn't available in this browser. You'll see the coach on screen instead."
6. IF no English voice is installed, THEN THE System SHALL use the default voice with language "en-US" and continue the Session.
7. IF speech is blocked or fails after the first cue (for example the browser suspends it), THEN THE System SHALL keep every cue visible on screen and continue the Session without an error message.

---

### Requirement 6: Session Flow and Timing

**User Story:** As a user, I want the same clear rhythm every time, so that I always know what comes next.

#### Acceptance Criteria

1. WHEN the Start button is tapped, THE System SHALL run, in this order: Pre-Check, Calibration, Segment 1, Segment 2, Segment 3 (when enabled), Results.
2. WHEN a Segment is about to begin, THE System SHALL show the move name as a Far message, speak the move name, and run a spoken and displayed countdown "3, 2, 1, go".
3. THE System SHALL spend at most 8 seconds between the end of one Segment and the start of the next, including the move-name announcement and the countdown.
4. THE System SHALL end each Segment after 30 seconds of unpaused time.
5. WHEN a Segment ends, THE System SHALL speak one short result line for that Segment in the form "{count} {unit name}." (for example "12 squats.") followed by the name of the next move.
6. WHERE Segment 3 is disabled (Requirement 10), THE System SHALL run only Segment 1 and Segment 2, and THE coach lines SHALL NOT mention a third move.
7. THE System SHALL make the total time from the end of Calibration to the Results screen no more than 2 minutes 30 seconds when no pause occurs and Segment 3 is enabled.
8. WHEN the Results screen is shown, THE System SHALL NOT start a new Session until the user starts one.
9. THE System SHALL use the Second move name chosen by the Punch gate result (Requirement 9) as the name of Segment 2.

---

### Requirement 7: Segment 1: Palanquin Squats

**User Story:** As a user, I want the first move to be the squats I already know, so that I warm up on something simple.

#### Acceptance Criteria

1. WHEN Segment 1 starts, THE System SHALL count valid reps with the rules of Squat_Counter_Spec Req 4 and give form feedback with the rules of Squat_Counter_Spec Req 5.
2. THE System SHALL show the move name "SQUATS" and speak the name "Palanquin squats."
3. WHEN a valid rep is counted with form tag "Good", THE System SHALL play the good-form tone together with the Count sound.
4. WHEN a valid rep is counted with form tag "Knees caved in", THE System SHALL play the bad-form tone together with the Count sound and trigger a Knee Pincher per Requirement 11.
5. WHEN a shallow rep is detected per Squat_Counter_Spec Req 4.5, THE System SHALL trigger a Shallow Imp per Requirement 11 and speak "Go a little lower."
6. THE System SHALL tally per Segment: valid reps, reps tagged "Knees caved in", and shallow attempts, for use in Requirement 17.

---

### Requirement 8: Segment 2: Song Jiang Troupe Horse Stance and Punches

**User Story:** As a user, I want a punching move that feels like a troupe performance, so that the snack is not only squats.

#### Acceptance Criteria

1. WHEN Segment 2 starts and the Second move is Horse stance punches, THE System SHALL show the move name "PUNCHES" and speak the name "Song Jiang horse stance and punches."
2. THE System SHALL compute the punch extension ratio for each arm as the distance from the wrist (landmark 15 or 16) to the same-side shoulder (landmark 11 or 12) divided by the Torso baseline recorded at Calibration (Requirement 1 criterion 1).
3. WHEN the punch extension ratio of one arm rises above 0.90 after having been below 0.50 on that arm, AND the depth ratio is below the Low stance threshold at that moment, THE System SHALL count one punch for that arm. The 0.90 and 0.50 values are starting values, configurable in the Debug panel and tuned in the Punch gate test.
4. THE System SHALL ignore a second punch on the same arm within 0.30 seconds of the previous counted punch on that arm.
5. WHEN the punch extension ratio rises above 0.90 and the depth ratio is at or above the Low stance threshold at that moment, THE System SHALL NOT count the punch, SHALL speak "Stay low, punch out!" and SHALL trigger a Shallow Imp per Requirement 11.
6. WHEN the knee-width ratio check of Squat_Counter_Spec Req 5.1 detects knees caving in during Segment 2, THE System SHALL trigger a Knee Pincher per Requirement 11 and speak "Knees out!"
7. IF the shoulders (landmarks 11 and 12) or the wrists (landmarks 15 and 16) are not high-visibility for more than 1 second during Segment 2, THEN THE System SHALL pause the Segment clock, show "Step back. Show your arms." and speak "I can't see your arms. Step back a little."
8. WHEN a punch is counted, THE System SHALL play the Count sound within 100 ms.
9. THE System SHALL count punches per Segment and show the total as the number of Units.
10. WHEN the Second move is Horse stance punches, THE System SHALL, BEFORE Segment 2 starts, check that the shoulders (landmarks 11, 12) and the wrists (landmarks 15, 16) are high-visibility for 1 continuous second during the move-name announcement and countdown.
11. IF the check of criterion 10 has not succeeded, THEN THE System SHALL show "Step back. Show your arms." as a Far message, speak "I can't see your arms. Step back a little.", and wait; THE System SHALL NOT start the countdown (and SHALL NOT start the Segment clock) until the check succeeds.
12. WHEN the Second move is Sumo hold, THE System SHALL NOT run the arm check of criterion 10 and SHALL NOT require landmarks 11, 12, 15 or 16 for Segment 2.

---

### Requirement 9: Punch Go/No-Go Gate and Sumo Hold Fallback

**User Story:** As the product owner, I want a measured decision about whether punch detection is trustworthy, so that the demo never shows a move that counts wrongly.

#### Acceptance Criteria

1. THE System SHALL include a Punch test mode reachable only from the Debug panel, which shows live punch counts using the rules of Requirement 8 criteria 2 to 4.
2. THE product owner SHALL run the Punch gate on a real phone (iPhone Safari), front camera, phone about 2 m away, normal indoor light, BEFORE the Horse stance punches move is built for the Session flow.
3. THE Punch gate SHALL consist of Test A and Test B. Test A: the tester throws 30 deliberate alternating punches (15 per arm) in a horse stance. Test B: the tester stays in a horse stance for 30 seconds with no punches, swaying and moving the arms normally without extending them.
4. THE Punch gate SHALL pass ("go") only WHEN, in Test A, the counted punches are at least 27 of 30 (detection rate ≥ 90%) AND at most 33 (false-count rate ≤ 10% above the real total), AND, in Test B, at most 1 punch is counted. The numbers 27, 33 and 1 were confirmed by the owner on 2026-11-18.
5. THE Punch gate SHALL be run twice in a row, and SHALL pass only WHEN both runs pass.
6. WHEN the Punch gate passes, THE System SHALL set the Second move to Horse stance punches.
7. IF the Punch gate does not pass, THEN THE System SHALL set the Second move to Sumo hold and SHALL NOT offer Horse stance punches in a Session.
8. THE System SHALL read the Second move from one configuration constant ("punch" or "sumo-hold"), so that changing the decision needs one edit.
9. THE product owner SHALL record the Punch gate counts, date, phone model and the decision in the project docs before the Second move constant is set.
10. WHEN the Second move is Sumo hold, THE System SHALL show the move name "SUMO HOLD" and speak the name "Sumo squat hold."
11. WHILE the Second move is Sumo hold, THE System SHALL accumulate hold time only while the depth ratio is below the Low stance threshold AND the left and right depth ratios differ by no more than 0.15 (leg-lift guard of Squat_Counter_Spec Req 4.4c), using hips (23, 24) and knees (25, 26) only.
12. WHILE the Second move is Sumo hold, THE System SHALL show the hold seconds left (30 minus accumulated hold time, rounded up) and count one Unit for each uninterrupted 3 seconds of hold time.
13. WHEN the user's depth ratio is at or above the Low stance threshold for more than 1 second during Sumo hold, THE System SHALL speak "Sink down a little." and trigger a Shallow Imp per Requirement 11.
14. WHEN knees caving in is detected during Sumo hold per Squat_Counter_Spec Req 5.1, THE System SHALL speak "Knees out!" and trigger a Knee Pincher per Requirement 11.
15. WHILE the Second move is Sumo hold, THE System SHALL speak the seconds left at 20, 10 and 5 ("Ten seconds left.").

---

### Requirement 10: Segment 3: Lion Dance Lateral Steps (Optional)

**User Story:** As a user, I want a lively third move when it works reliably, and a complete snack without it when it does not.

#### Acceptance Criteria

1. THE System SHALL read whether Segment 3 is enabled from one configuration constant; the default value SHALL be "enabled" and the owner MAY set it to "disabled" without any other code change.
2. THE System SHALL work and make sense as a complete Session with Segment 3 disabled (Requirement 6 criterion 6).
3. WHEN Segment 3 starts, THE System SHALL show the move name "LION STEPS" and speak the name "Lion dance lateral steps."
4. THE System SHALL measure one lateral step as a movement of the hip midpoint (average of landmarks 23 and 24) sideways by at least 0.60 times the standing hip width from the position at the previous direction change, followed by a direction change. The 0.60 value is a starting value, configurable in the Debug panel.
5. WHEN a lateral step is measured AND the depth ratio is below the Low stance threshold, THE System SHALL count one Unit and play the Count sound within 100 ms.
6. WHEN a lateral step is measured AND the depth ratio is at or above the Low stance threshold, THE System SHALL NOT count the step, SHALL speak "Stay low, step wide!" and SHALL trigger a Shallow Imp per Requirement 11.
7. IF the hip midpoint leaves the camera frame sideways, THEN THE System SHALL treat the event as an Out-of-frame pause, show "Smaller steps, stay in view." and speak "Stay in the frame. Take smaller steps."
8. IF the owner finds in a hands-on test that step counting is unreliable, THEN THE owner MAY disable Segment 3 per criterion 1 without affecting Segments 1 and 2.

---

### Requirement 11: Small Demons for Bad Form

**User Story:** As a user, I want a small demon to show up when my form slips and go away when I fix it, so that form feels like part of the game.

#### Acceptance Criteria

1. WHEN a form error occurs (knees caving in, or not deep enough or stance too high as defined in Requirements 7 to 10), THE System SHALL show a Small demon of the matching kind and play the bad-form tone within 100 ms.
2. THE System SHALL use the Knee Pincher for knees caving in and the Shallow Imp for not deep enough or stance too high.
3. WHILE a Small demon of a kind is on screen, THE System SHALL NOT add a second Small demon of the same kind for the same move.
4. WHEN a Clean unit of the same move is counted while a Small demon of that kind is on screen, THE System SHALL mark the Small demon as Converted, play a short success sound, speak "Nice, that one's gone.", and remove the Small demon from the screen.
5. THE System SHALL treat a Clean unit as: for Palanquin squats, the next valid rep with form tag "Good"; for Horse stance punches, the next counted punch with no knees-caving-in event since the last counted punch; for Lion steps, the next counted step; for Sumo hold, the next uninterrupted 3-second hold interval with no form error.
6. THE System SHALL show at most 2 Small demons on screen at the same time (one per kind).
7. THE System SHALL carry no Small demon into the next Segment; WHEN a Segment ends with a Small demon not yet Converted, THE System SHALL remove it silently and SHALL NOT speak or show any blame.
8. THE System SHALL count the number of Converted demons in the Session for the Results screen.
9. THE System SHALL draw every Small demon as an original character and SHALL NOT depict a real deity, spirit or temple figure.

---

### Requirement 12: Coach Voice

**User Story:** As a user standing 2 m from the phone, I want the coach to speak every cue, so that I can follow the session without reading.

#### Acceptance Criteria

1. THE System SHALL produce all Coach voice output only with `speechSynthesis` and `SpeechSynthesisUtterance`, with language "en-US".
2. THE System SHALL NOT use `SpeechRecognition`, `webkitSpeechRecognition`, the microphone, or any server-based speech service.
3. THE Coach voice SHALL announce: each move name (Requirement 6 criterion 2), the 3-2-1-go countdown, the form reminders of Requirements 7 to 11, the seconds-left calls of Requirement 9 criterion 15, the Pre-Check and Calibration prompts (the Squat_Counter_Spec far messages for Req 2.1, 2.3, 3.5 and 5.5), the pause and resume lines of Requirement 15, and the results sentence of Requirement 17.
4. THE System SHALL speak the rep total every 5th counted Unit (for example "Five.", "Ten.") in addition to the Count sound.
5. WHEN a time-critical cue (form reminder, pause notice, countdown number) is due while another utterance is playing, THE System SHALL cancel the playing utterance and speak the time-critical cue.
6. THE System SHALL speak the same form reminder at most once every 8 seconds, and SHALL speak at most one form reminder in any 4-second window.
7. THE System SHALL limit each spoken Coach line to at most 10 words, except the Results-screen Coach sentence (Requirement 17 criterion 2) and the stopped-session acknowledgement (Requirement 16 criterion 2), which are exempt.
8. THE System SHALL cancel all queued and playing utterances WHEN the Session ends or the user leaves the page.
9. THE System SHALL describe cues by outcome in plain language (for example "Knees out!", "Sink down a little."), and SHALL NOT use anatomy terms such as "glute", "adductor" or "valgus".
10. THE System SHALL include in the spoken start of the first Segment the line "Go at your own pace. Stop any time." (spoken only; it is not shown as a cue line).

---

### Requirement 13: Listening-Only Completeness and Sounds

**User Story:** As a user, I want to finish the whole session by listening only, so that I never need to look at the screen.

#### Acceptance Criteria

1. THE System SHALL make every state change a user needs to know about audible: Session start, calibration start and result, each Segment start and end, each counted Unit, each form error, each Small demon converted, every pause and resume, and the Results.
2. THE System SHALL play no silent period longer than 5 seconds during a Segment while the user is moving; WHEN no Unit is counted for 5 seconds during a Segment, THE System SHALL speak a short encouragement drawn from the Coach lines ("Keep going." or "You've got this.").
3. WHEN a Unit is counted, THE System SHALL start the Count sound within 100 ms of the frame in which the Unit was detected.
4. THE System SHALL generate the Count sound, good-form tone, bad-form tone and the demon-converted sound in code with the Web Audio API, and SHALL NOT use copyrighted music or any external audio file in this step.
5. THE System SHALL record every sound in `docs/audio-sources.md`, one row per sound with name, where it is used, and source ("generated in code, no external file" or the CC0 source and its link).
6. IF a CC0 or recorded sound file is added later, THEN THE project SHALL add its licence and source to `docs/audio-sources.md` before the file is committed.
7. THE System SHALL keep Count sounds quieter than or equal to the Coach voice volume so that the Coach voice stays clear.

---

### Requirement 14: On-Screen Display During a Segment

**User Story:** As a user glancing at the phone from 2 m, I want only the few things I need in very large type, so that I understand at a glance.

#### Acceptance Criteria

1. WHILE a Segment is running, THE System SHALL show exactly these three items as Far messages: (a) the move name, (b) the Unit count (reps or punches or steps) or, for Sumo hold, the hold seconds left, together with the Segment time left in seconds, and (c) one Coach cue line.
2. THE System SHALL show the Unit count at 15% of viewport height or larger (Squat_Counter_Spec Req 6.1).
3. THE System SHALL show the Coach cue line at 8% of viewport height or larger and SHALL limit every text shown as a cue during a Segment, a Pause or a Stop request (including the Raise-hands hint text) to at most 28 characters including spaces. Spoken text MAY be longer than the on-screen text only while it stays at most 10 words (Requirement 12 criterion 7).
4. THE System SHALL fit the three items of criterion 1 and any Small demon on screen at the same time without reducing any Far message below 8% of viewport height; WHEN text does not fit on one line, THE System SHALL wrap it.
5. THE System SHALL keep the Debug panel from covering the three items of criterion 1 (Squat_Counter_Spec Req 6.5).
6. WHEN a Unit is counted, THE System SHALL update the displayed count and show a visible pop effect on the number within 100 ms.
7. THE System SHALL hide the repeated status bar during a Segment (Squat_Counter_Spec Req 6.6).
8. THE System SHALL show the Stop button of Requirement 15 as a near-sized control that does not overlap the three items of criterion 1.
9. THE System SHALL show these on-screen move names (the spoken names stay as in Requirements 7 to 10): "SQUATS" (Segment 1), "PUNCHES" (Horse stance punches), "SUMO HOLD" and "LION STEPS".
10. THE message catalogue fit test (the squat-counter `messages.test.js`, Squat_Counter_Spec Req 6.2) SHALL cover every on-screen text of this spec, and SHALL fail WHEN the move name, the count/time line and the cue line do not fit together at 8% of viewport height (count line at 15%) on a 390×844 viewport, alongside the Stop button and at most 2 Small demons.
11. THE message catalogue test SHALL fail WHEN any on-screen cue text of criterion 3 is longer than 28 characters.

---

### Requirement 15: Hands-Free Control, Pause and Stop

**User Story:** As a user who cannot tap while training, I want to pause and stop with my body, and I also want a button, so that I am never locked in.

#### Acceptance Criteria

1. WHILE a Segment is running, THE System SHALL NOT require any tap to continue.
2. WHEN the Out-of-frame pause begins during a Segment, THE System SHALL pause the Segment clock, speak "Paused. Step back in when you're ready." and show "Paused. Step back in." as a Far message.
3. WHEN the required landmarks have been high-visibility again for 1 second during an Out-of-frame pause, THE System SHALL speak "Welcome back. Three, two, one, go.", show "Welcome back. 3, 2, 1, go." and resume the Segment clock.
4. IF the Out-of-frame pause lasts longer than 60 seconds, THEN THE System SHALL end the Session as a stopped Session (Requirement 16) and speak "No problem. We saved what you did."
5. WHEN the Raise-hands gesture is detected during a Segment, THE System SHALL enter the Stop request state, speak "Stop now? Raise both hands again.", and show "Stop now? Raise hands again." as a Far message with the Raise-hands hint.
6. WHEN the Raise-hands gesture is detected a second time within 5 seconds of entering the Stop request state, THE System SHALL end the Session as a stopped Session.
7. IF 5 seconds pass in the Stop request state without a second Raise-hands gesture, THEN THE System SHALL leave the Stop request state and continue the Segment without a message.
8. WHILE the Session is running, THE System SHALL show a Stop button; WHEN the user taps it, THE System SHALL end the Session as a stopped Session immediately, without a confirmation dialog.
9. WHEN the Results screen is shown, THE System SHALL accept the Raise-hands gesture as "Done" and return to the Entry screen; THE System SHALL also show a Done button.
10. THE System SHALL show the Raise-hands hint (an image of two raised hands plus the text "Raise both hands, 1 second") together with the voice prompt whenever a gesture is expected.
11. THE System SHALL NOT evaluate the Raise-hands gesture during Pre-Check, Calibration or the countdown before a Segment.
12. WHILE the depth ratio is at or below the Up threshold, THE System SHALL NOT start or continue timing a Raise-hands gesture, and the 1-second timer SHALL reset.
13. WHILE the depth ratio is at or below the Up threshold in the Stop request state, THE System SHALL NOT start or continue timing the second Raise-hands gesture (the 1-second timer resets); the 5-second Stop request window of criterion 7 keeps running.
14. THE System SHALL apply criterion 12 on the Results screen in the same way as during a Segment, so that the rule is uniform.
15. THE automated tests SHALL include a negative test that feeds frames in a Low stance (depth ratio below 0.80) with both wrists above the nose for at least 2 seconds and asserts that no Stop request is entered, and a positive control that feeds the same arm position while standing (depth ratio above 0.88) for 1 second and asserts that the Stop request IS entered.

---

### Requirement 16: Never Locked In: Stopping, Saving and Acknowledging

**User Story:** As a user, I want to stop at any moment and still be thanked for what I did, so that the app feels like a companion and not a jailer.

#### Acceptance Criteria

1. WHEN a Session ends for any reason (finished, stopped by gesture, stopped by tap, or auto-ended by Requirement 15 criterion 4), THE System SHALL save within 1 second: the Session summary counts, the Last-moved time (when at least one Unit was counted), the Demon size change of Requirement 17 criterion 4, and the Stamp per Requirement 17 criterion 6.
2. WHEN a Session is stopped before it finishes, THE System SHALL show a Results screen with the text of the Units already counted and speak a line that acknowledges them, for example "Thanks for moving with us. {count} {unit name} counted."
3. IF a Session is stopped before any Unit was counted, THEN THE System SHALL speak and show "That's okay. Come back whenever you like." and SHALL change neither Demon size nor Last-moved time, and SHALL NOT add a Stamp.
4. THE System SHALL NOT show or speak any message that blames, shames or guilts the user, including for stopping early, skipping days, or leaving Small demons unconverted.
5. THE System SHALL NOT lock, block or delay the Entry screen or the Start button after a stopped Session.
6. THE System SHALL NOT show any streak-loss message or penalty for a missed day.
7. THE System SHALL release the camera stream whenever the Session ends (Squat_Counter_Spec Req 7.4).

---

### Requirement 17: Results Screen

**User Story:** As a user, I want one clear sentence about my session, to see the demon pushed back, and to get today's stamp, so that I feel my effort counted.

#### Acceptance Criteria

1. WHEN a Session ends, THE System SHALL show the Results screen with: one Coach sentence, the Sitting Demon, today's Stamp area, the number of demons Converted, and a Done button.
2. THE System SHALL build the Coach sentence from the Segment 1 tally of Requirement 7 criterion 6 by the first matching rule:
   a. IF the reps tagged "Knees caved in" k is at least 1, THEN THE sentence SHALL be "{n} reps, {k} with knees caving in — widen your stance next time."
   b. IF k is 0 and the shallow attempts s is at least 1, THEN THE sentence SHALL be "{n} reps, {s} a little shallow — go a bit lower if it feels steady."
   c. IF n is at least 1 and k and s are both 0, THEN THE sentence SHALL be "{n} reps, all with good form. Nice work!"
   d. IF n is 0, THEN THE sentence SHALL be "Thanks for moving with us. See you next time."
   Here n is the number of valid reps counted in Segment 1.
3. THE System SHALL speak the Coach sentence aloud when the Results screen is shown, and SHALL show it as a Far message that wraps and fits on screen together with the Sitting Demon and the Stamp area.
4. WHEN the Results screen is shown for a Session in which at least one Unit was counted, THE System SHALL reduce Demon size by 1 step for each Completed segment and, when all planned Segments completed, by a total of 3 steps; the size SHALL NOT go below 0. THE System SHALL animate the Sitting Demon shrinking from the old to the new size.
5. THE System SHALL set the Last-moved time to the end time of the Session WHEN at least one Unit was counted.
6. WHEN at least one Unit was counted in the Session and no Stamp exists for the local calendar date of the Session start, THE System SHALL add that date to the stored Stamp dates and show the Stamp being stamped with a sound and the text "Today's stamp!"
7. IF a Stamp already exists for that date, THEN THE System SHALL show the existing Stamp with the text "Today's stamp is already yours."
8. THE System SHALL draw the Stamp as an original design and SHALL NOT use any real temple stamp, name or logo.
9. WHEN the user taps Done or makes the Raise-hands gesture, THE System SHALL return to the Entry screen, showing the new Demon size and the Work-hours elapsed time text of Requirement 2.

---

### Requirement 18: "I Just Moved" Button

**User Story:** As a user who walked or climbed stairs on my own, I want to shrink the demon with one tap, so that I am credited without training.

#### Acceptance Criteria

1. THE System SHALL show an "I just moved" button on the Entry screen, smaller than the Start button but of near-message size or larger.
2. WHEN the user taps the "I just moved" button, THE System SHALL reduce Demon size by 1 step (not below 0), set the Last-moved time to the current time, save both within 1 second, and animate the Sitting Demon shrinking.
3. WHEN the user taps the "I just moved" button, THE System SHALL show and speak "Thanks for telling us. The demon shrank." (speech only if audio is unlocked).
4. THE System SHALL NOT ask the user to confirm, prove or explain the movement.
5. THE System SHALL NOT grant a Stamp for an "I just moved" tap.
6. THE System SHALL NOT use the camera for the "I just moved" action.

---

### Requirement 19: Culture, Safety and Tone

**User Story:** As the product owner, I want every demon, word and move to follow the project's culture and safety rules, so that the demo is respectful and safe.

#### Acceptance Criteria

1. THE System SHALL NOT show Mazu in any image, text or voice line.
2. THE System SHALL NOT include "good brothers" or Ghost Month spirits, and SHALL NOT use real ritual objects (for example divination blocks) as game mechanics.
3. THE System SHALL NOT show any real temple name or logo.
4. THE message catalogue test SHALL scan all message and coach-line texts for a banned-word list (at least "Mazu", "媽祖", "good brothers", "Ghost Month", "divination", "moon blocks") and fail when any appears.
5. THE System SHALL call the setting "inspired by Taiwanese temple festival culture" wherever the origin of the theme is described.
6. THE System SHALL ask only for depths the user can control: the deepest requirement is the Squat_Counter_Spec Down threshold (depth ratio below 0.60); THE System SHALL NOT include any jumping move in this step.
7. THE System SHALL call safety messages "form reminders" and SHALL NOT use the word "correction" or make any medical claim in any text or voice line.
8. THE System SHALL keep the tone of every message encouraging, like a friend.
9. THE System SHALL use English as the default and only language for UI text and Coach voice in this step.

---

### Requirement 20: Plain-Language Failures and No Dead Ends

**User Story:** As a user, I want a clear fix for every problem, so that I never face a raw error or a silent screen.

#### Acceptance Criteria

1. IF camera permission is denied, THEN THE System SHALL show and speak the plain-language message of Squat_Counter_Spec Req 1.3 and keep the Entry screen available so the user can start again after allowing the camera.
2. IF the pose model fails to load, THEN THE System SHALL show the message of Squat_Counter_Spec Req 1.6 and keep the Entry screen available.
3. IF the body is cut off or too dark during Pre-Check, THEN THE System SHALL speak and show a plain instruction ("Take one step back." or "Too dark. Turn on a light.") within 2 seconds.
4. WHILE the pose model is loading, THE System SHALL show a progress indicator and the message of Squat_Counter_Spec Req 1.5 and SHALL speak "Loading. It won't take long." once.
5. THE System SHALL NOT show a raw error object, stack trace or error code to the user.
6. IF an unexpected runtime error occurs during a Session, THEN THE System SHALL end the Session as a stopped Session (Requirement 16), keep the progress saved so far, and show and speak "Something went wrong. We saved what you did."

---

## Decisions

Owner decisions recorded on 2026-11-18.

1. **Stretch segment (2026-11-18):** No stretch segment. The snack keeps three 30-second moves. `.kiro/steering/product.md` is already updated.
2. **Demon growth and shrink amounts (2026-11-18):** Approved as written in Requirement 3 criterion 11: 1 step per 60 work-minutes, maximum 5; "I just moved" −1; each Completed segment −1; a finished Session −3 in total. They stay named constants.
3. **Stamp for a stopped Session (2026-11-18):** A stopped Session earns today's Stamp if at least one Unit was counted (Requirement 16 criterion 1 and Requirement 17 criterion 6).
4. **Punch gate numbers (2026-11-18):** Confirmed as written in Requirement 9 criteria 3 to 5: Test A 30 punches, pass at 27 to 33 counted; Test B 30 seconds without punching, at most 1 counted; two runs in a row.
5. **Stamp book and streak (2026-11-18):** Only today's Stamp in this step. No stamp book and no streak display; both stay in Out of scope.
6. **Low stance value (2026-11-18):** One shared Low stance threshold of 0.80 for punches, Lion steps and Sumo hold, configurable in the Debug panel (Glossary: Low stance threshold).
