# Requirements Document: Palanquin Duet

## Introduction

Carrying a palanquin together is the classic image of a Taiwanese temple fair. This feature adds a two-player mode on **one phone**: two people stand side by side in front of the same camera, each controls one Apprentice under one end of the carrying pole, and the palanquin only moves forward when they squat together. Cross-device play is out of scope (listed as a next step in the README).

It builds on the Exorcism Snack spec (`.kiro/specs/exorcism-snack/`): the same counting rules (Squat_Counter_Spec Req 4), the same "figure follows the depth only when the body is visible" rule, drum guide, hit effects, recorded coach voice, and privacy rules. The Duet has no player HP or K.O. (the solo Stops gained them on 2026-11-29); the players never lose here.

## Glossary

- **Duet**: one Palanquin Duet session.
- **Left / Right player**: the person whose hip midpoint is further left / right on screen, kept stable frame to frame by nearest-position matching.
- **Sync lift**: both players each complete a valid squat, and the two completions are at most 0.8 s apart.
- **Solo lift**: a valid squat by one player that the other does not match within 0.8 s.
- **Sync streak**: consecutive sync lifts without a solo lift between them (the sync bar).
- **Sync rate**: sync lifts × 2 ÷ (all valid squats of both players), as a percentage.

## Requirements

### Requirement 1: Entry on the map
**User Story:** As a pair of players, we want to start the duet right away, so that we can try the headline mode first.
1. THE Temple Fair Map SHALL show a special node "Palanquin Duet" (zh-TW 「雙人扛轎」) that is always startable, without clearing Stop 1.
2. THE Duet SHALL use the Temple Plaza background and the Sitting Demon, and SHALL NOT add a Stamp, unlock a Stop or change the progress of Stops 1 to 3.

### Requirement 2: Two-person detection
1. WHILE a Duet runs, THE System SHALL detect up to two poses (`numPoses: 2`) and SHALL go back to one pose when the Duet ends.
2. THE System SHALL split each frame's poses into left and right players by hip-midpoint x and SHALL match each pose to the nearest previous position, so that two people crossing paths do not swap control within one frame.
3. IF the pose frame rate in a Duet stays under 20 fps for 3 s, THEN THE System SHALL switch the pose model to `pose_landmarker_lite` for the rest of the visit.
4. (2026-11-29, boss's test) A pose SHALL count as a person only with hips, knees and ankles at visibility ≥ 0.6 and a body box at least 25% of the frame tall. Two poses whose hip midpoints are less than 15% of the frame width apart, or whose boxes overlap by more than 50%, SHALL count as one person. The debug panel SHALL show poses detected and people counted.

### Requirement 3: Getting into position
1. THE Duet SHALL start only when both players are in view (2.4) and have stood still for 1.5 s (their standing calibration is the mean of that window), followed by a 3-2-1 countdown; if a player leaves, the countdown restarts. No movement before the start SHALL count. The stage SHALL show only after its art is decoded. (Changed 2026-11-29 from "1 s still + 1 s sample".)
2. WHILE fewer than two players are in view, THE System SHALL dim the stage and show one card "Two players: stand side by side, 3 m back" (zh-TW 「要兩個人：並排站到 3 公尺外」) and play the `duo_need_two` clip (at most every 8 s).

### Requirement 4: Counting per player
1. EACH player SHALL have an independent rep counter with the rules of Squat_Counter_Spec Req 4 and their own calibration baseline.
2. EACH Apprentice SHALL follow its own player's squat depth only while that player's body is visible, and stand otherwise (the exorcism-snack `playerDepthTarget` rule). The right Apprentice SHALL be tinted blue with a CSS filter; no new art file.

### Requirement 5: The palanquin
1. THE palanquin height SHALL be the mean of the two depths (0 to 1), and its tilt SHALL be (left depth − right depth) × 15°, at most ±15°, leaning towards the shallower side.

### Requirement 6: Sync lift and solo lift
1. WHEN a sync lift happens, THE System SHALL move the palanquin one step forward, deal 2 HP to the demon with the enlarged hit effect, add 1 to the sync streak, and play `duo_sync` on every third sync lift.
2. WHEN a solo lift happens, THE System SHALL tilt and shake the palanquin, reset the sync streak to 0, let the demon regain 1 HP (at most 3 per round, the exorcism-snack regen cap), play `duo_tilt` at most every 8 s, and SHALL NOT count it as progress.

### Requirement 7: Rounds, goal and pace
1. THE Duet goal SHALL be 10 sync lifts (demon HP 20). Round 1 ends at the 5th sync lift and is followed by a 10 s rest; round 2 runs to the 10th. Each round SHALL end after at most 90 s, which counts as passing it, with no blame.
2. THE drum guide SHALL run with one shared beat for both players; "Squat together!" is the banner while playing.

### Requirement 8: Result
1. WHEN the Duet ends, THE System SHALL show the sync lifts, the longest sync streak and the sync rate, plus "Great carrying!", and SHALL offer "Back to the map".

### Requirement 9: Text, voice and privacy
1. ALL new texts SHALL be in `messages.js` and `messages-zh.js`; the clips `duo_intro`, `duo_need_two`, `duo_sync`, `duo_tilt`, `duo_done` SHALL follow the recorded-voice rules (a missing clip is text only).
2. Camera frames and landmarks SHALL stay on the device; the existing privacy test SHALL keep passing.

### Requirement 10: Tests
1. THE sync judgement SHALL have fast-check property tests: a pair counts only within 0.8 s; a solo lift never counts as progress; the left/right matching stays stable when the pose order is shuffled.
2. A mutation check SHALL show that removing the 0.8 s condition makes the tests fail.
