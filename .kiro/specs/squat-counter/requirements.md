# Requirements Document

## Introduction

Build Order Step 1: a single-player squat counter running entirely in a phone browser, with no styling, art, or sound. The user opens a web page, grants camera permission, stands back ~2 m from the phone, completes a standing calibration, and then squats. The system counts valid reps and flags form issues using MediaPipe Pose Landmarker — all processing stays on the device. This prototype establishes the core pose-detection pipeline and rep-counting logic that every later build step depends on.

## Glossary

- **System**: the squat-counter web application.
- **PoseLandmarker**: the MediaPipe Tasks Vision PoseLandmarker model (`pose_landmarker_lite`, float16) running in the browser via `@mediapipe/tasks-vision@0.10.14`.
- **Landmark**: a 2-D screen coordinate produced by PoseLandmarker for a named body joint.
- **Hip landmarks**: MediaPipe landmarks 23 (left hip) and 24 (right hip).
- **Knee landmarks**: MediaPipe landmarks 25 (left knee) and 26 (right knee).
- **Visibility score**: the per-landmark confidence value (0–1) returned by PoseLandmarker.
- **High-visibility landmark**: a landmark whose visibility score is ≥ 0.5.
- **Calibration**: the 5-second countdown followed by a 2-second standing sample in which the System records the user's standing hip-to-knee distance and standing hip width.
- **Calibration baseline**: the values captured during Calibration — standing vertical hip-to-knee distance and standing knee width relative to hip width.
- **EMA**: exponential moving average with alpha ≈ 0.35, applied to raw landmark coordinates before any ratio is computed.
- **Depth ratio**: (current vertical hip-to-knee distance) ÷ (standing hip-to-knee distance from Calibration baseline). Values below 0.60 indicate sufficient squat depth; values above 0.88 indicate a standing position.
- **Down threshold**: depth ratio < 0.60 — the user is considered to be at the bottom of a squat.
- **Up threshold**: depth ratio > 0.88 — the user is considered to be standing.
- **Knee-width ratio**: (current knee width) ÷ (current hip width), smoothed with EMA.
- **Knees-caving-in**: knee-width ratio below 0.95 of the standing knee-width ratio during the lowering phase of a valid squat.
- **Lowering phase**: the portion of a rep during which depth ratio is decreasing (moving from Up threshold toward Down threshold) and has not yet reached Down threshold.
- **Valid rep**: one complete down-and-up motion that meets all criteria defined in Requirement 4. The 0.6-second minimum duration is measured from when the depth ratio first drops below the Up threshold (leaving standing position) to when it next rises back above the Up threshold (returning to standing).
- **Leg-lift guard**: the check that rejects a motion as a leg lift when the left and right depth ratios diverge by more than 0.15.
- **Hip-descent threshold**: the minimum downward displacement of the hip midpoint required for a valid rep, expressed as a fraction of the standing hip-to-knee length (default 0.25, configurable via Debug panel).
- **Standing hip height**: the EMA-smoothed y-coordinate of the hip midpoint (average of landmarks 23 and 24) recorded during Calibration.
- **Rep result**: the per-rep record: rep number, timestamp, and form tag (Good / Knees caved in).
- **Debug panel**: an overlay displaying live values (depth ratio, knee-width ratio, EMA-smoothed landmark positions, FPS) and all configurable thresholds.
- **Coach message**: a short plain-language text string shown in large type on screen to guide the user.

---

## Requirements

### Requirement 1: Camera and Model Initialisation

**User Story:** As a user, I want the app to load the pose model and start the camera so that I can begin training without any setup steps.

#### Acceptance Criteria

1. WHEN the page loads, THE System SHALL request front-camera access from the browser.
2. WHEN the browser has not yet granted camera permission, THE System SHALL display a plain-language Coach Message: "Tap Allow so the camera can see you."
3. IF the browser denies camera permission, THEN THE System SHALL display a plain-language Coach Message: "Camera access was blocked. Open your browser settings and allow the camera, then reload the page."
4. WHEN camera access is granted, THE System SHALL load PoseLandmarker (`pose_landmarker_lite` float16, `runningMode: "VIDEO"`, `numPoses: 1`) in the browser with no data sent to any server.
5. WHILE the PoseLandmarker model is loading, THE System SHALL display a loading progress indicator and a Coach Message: "Loading… won't be long."
6. IF the PoseLandmarker model fails to load, THEN THE System SHALL display a plain-language Coach Message: "Couldn't load the pose model. Check your connection and reload."
7. THE System SHALL run all pose detection on-device; camera frames SHALL NOT be transmitted to any external server.

---

### Requirement 2: Pre-Check — Body in Frame

**User Story:** As a user, I want the system to tell me when I am standing in the right position so that calibration works correctly.

#### Acceptance Criteria

1. WHEN PoseLandmarker has loaded, THE System SHALL enter the Pre-Check phase and display a Coach Message: "Step back until your whole body is in the frame."
2. WHILE in the Pre-Check phase, THE System SHALL evaluate every video frame and check whether all four required landmarks (hips 23/24, knees 25/26) are high-visibility.
3. WHILE one or more required landmarks are not high-visibility, THE System SHALL display a Coach Message: "I can't see your knees — step back a little."
4. WHEN all four required landmarks become high-visibility for 1 continuous second, THE System SHALL automatically advance to Calibration without requiring a tap.
5. THE System SHALL display a live video feed with landmark positions visible during the Pre-Check phase so the user can see themselves from 2 m away.

---

### Requirement 3: Standing Calibration

**User Story:** As a user, I want the system to measure my standing proportions so that it can judge squat depth relative to my own body, not a fixed number.

#### Acceptance Criteria

1. WHEN the Pre-Check phase completes, THE System SHALL start a 5-second countdown displayed in large type so the user can walk into position.
2. WHEN the 5-second countdown ends, THE System SHALL sample landmark positions for 2 seconds while the user stands still.
3. WHILE sampling, THE System SHALL apply EMA (alpha ≈ 0.35) to all landmark coordinates before computing any ratio.
4. WHEN the 2-second sample completes, THE System SHALL record the Calibration baseline: (a) the mean vertical hip-to-knee distance and (b) the mean knee-width ratio relative to hip width, computed from the EMA-smoothed landmarks.
5. IF any required landmark has a visibility score below 0.5 for more than half the sampling window, THEN THE System SHALL restart Pre-Check and display the Coach Message: "Step back a little — let's try again."
6. WHEN Calibration succeeds, THE System SHALL automatically enter the Rep-Counting phase.
7. THE System SHALL make all detection thresholds (Down threshold 0.60, Up threshold 0.88, Knees-caving-in threshold 0.95, EMA alpha 0.35, minimum rep duration 0.6 s, landmark visibility minimum 0.5, leg-lift divergence limit 0.15, hip-descent threshold 0.25, maximum pause during a rep 1000 ms) configurable via the Debug panel without a page reload.

---

### Requirement 4: Rep Counting

**User Story:** As a user, I want the system to count only real squats so that my rep total is accurate and false counts from incidental movements are excluded.

#### Acceptance Criteria

1. WHEN in the Rep-Counting phase, THE System SHALL apply EMA (alpha ≈ 0.35) to all landmark coordinates on every video frame before computing any ratio.
2. WHEN depth ratio drops below the Up threshold (< 0.88) after having been above the Up threshold (> 0.88), THE System SHALL record the start of a candidate rep.
3. WHEN depth ratio rises back above the Up threshold (> 0.88) after a candidate rep has started, THE System SHALL evaluate whether the candidate rep is valid.
4. THE System SHALL count a rep as valid only when ALL of the following are true:
   a. The depth ratio reached below the Down threshold (< 0.60).
   b. The elapsed time from when depth ratio first drops below the Up threshold (rep start) to when it next rises back above the Up threshold (rep end) is at least 0.6 seconds.
   c. The left and right depth ratios did not diverge by more than 0.15 at any point during the rep (Leg-lift guard).
   d. The vertical midpoint of the two hip landmarks (average of landmarks 23 and 24 y-coordinates, EMA-smoothed) must have moved downward by at least the Hip-descent threshold (default: 0.25) multiplied by the standing hip-to-knee length recorded during Calibration, compared with the Standing hip height.
5. IF a candidate rep fails any validity criterion, THEN THE System SHALL discard it silently without incrementing the rep count. IF a candidate rep fails only criterion (d), THEN THE System SHALL additionally treat it as a shallow rep and trigger the "Go a little lower" Coach Message per Requirement 5.
6. WHEN a valid rep completes, THE System SHALL increment the displayed rep count by 1 and append a Rep Result entry to the rep list.

---

### Requirement 5: Form Feedback

**User Story:** As a user, I want real-time form cues so that I can correct my technique during the session.

#### Acceptance Criteria

1. WHEN a user is in the lowering phase of a valid rep and the knee-width ratio drops below 0.95 of the standing knee-width ratio, THE System SHALL display the Coach Message: "Knees out!"
2. WHEN a candidate rep starts (depth ratio drops below the Up threshold), and depth ratio never reaches the Down threshold, and the user then returns to standing (depth ratio rises back above the Up threshold), THEN THE System SHALL display the Coach Message: "Go a little lower." THE System SHALL NOT display this message during an active descent.
3. WHEN a valid rep completes with no Knees-caving-in event, THE System SHALL record the Rep Result form tag as "Good."
4. WHEN a valid rep completes with one or more Knees-caving-in events, THE System SHALL record the Rep Result form tag as "Knees caved in."
5. WHILE all four required landmarks are not high-visibility during the Rep-Counting phase, THE System SHALL pause counting and display the Coach Message: "I can't see your knees — step back a little."
6. WHEN all four required landmarks return to high-visibility, THE System SHALL resume counting automatically.
7. IF the required landmarks are not high-visibility for more than the maximum pause (default 1000 ms) while a candidate rep is in progress, THEN THE System SHALL discard that candidate rep without counting it and without a Coach Message.
8. WHEN a candidate rep has been discarded under criterion 7, THE System SHALL NOT start a new candidate rep until the depth ratio has risen above the Up threshold (the user is standing again).

---

### Requirement 6: Display

**User Story:** As a user training 2 m from the phone, I want large, unambiguous feedback on screen so that I can read it at a glance without stepping closer.

#### Acceptance Criteria

1. THE System SHALL display the current rep count in text large enough to be legible from 2 m (minimum 15% of viewport height).
2. THE System SHALL display every far-distance Coach Message (one the user reads from about 2 m) at a fixed size of at least 8% of viewport height; such messages SHALL wrap onto more lines, SHALL NOT be shrunk, and SHALL be short enough to fit on screen at that size. Near-phone error messages, seen only while the user is holding the phone (camera blocked, pose model failed, camera error, start-up error), MAY use a smaller size of about 4% of viewport height.
3. THE System SHALL display a scrollable list of Rep Results, each showing rep number and form tag.
4. THE System SHALL display a Debug panel showing: live depth ratio, live knee-width ratio, EMA-smoothed landmark coordinates for landmarks 23–26, current FPS, and all configurable thresholds with their current values.
5. THE System SHALL keep the Debug panel visible at all times during the Rep-Counting phase without obscuring the rep count or Coach Message.
6. THE System SHALL hide the status bar (phase, rep count and latest message, which repeat on-screen information) except while the Debug panel's threshold controls are expanded; WHILE the status bar is shown, it SHALL NOT cover the rep count or Coach Message.

---

### Requirement 7: Privacy and Safety

**User Story:** As a user, I want to be sure the camera feed stays on my device and that the app will not ask me to move in ways I cannot control.

#### Acceptance Criteria

1. THE System SHALL perform all pose inference on-device using PoseLandmarker; no video frame, landmark coordinate, or user data SHALL be sent to any external server.
2. THE System SHALL NOT request microphone access.
3. THE System SHALL present no movement instruction that requires ankle or foot visibility to execute safely (all depth and form checks use hips and knees only).
4. IF the user closes or reloads the page at any time, THEN THE System SHALL stop camera access immediately and release the media stream.

