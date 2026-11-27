# Tech

## Platform
- **Mobile-first web app.** Must run in iPhone Safari and Android Chrome; desktop Chrome is secondary.
- Portrait orientation, front camera. The phone stands ~2 m away so the whole body fits vertically.
- The user cannot read a small screen from 2 m: use very large text, big visuals, and spoken/audio cues.
- Camera access requires HTTPS (deployed on Vercel).

## Pose detection
- MediaPipe Tasks Vision **PoseLandmarker**, running fully in the browser.
- **Follow the official MediaPipe documentation exactly. Do not invent API functions.** If unsure, check the type definitions of the installed version.
- Verified working combination (tested 2026-11-03): `@mediapipe/tasks-vision@0.10.14`, model `pose_landmarker_lite` (float16), `runningMode: "VIDEO"`, `numPoses: 1`, `detectForVideo(video, timestamp)`.

## Measurement rules (from a real test on the target laptop)
- Laptop webcams usually cannot see the feet → **require only hips (23/24) and knees (25/26)**; ankles are optional.
- Never use fixed knee-angle thresholds: MediaPipe systematically underestimates knee angles. Use ratios relative to a standing calibration.
- Calibration: 5-second countdown so the user can walk back into position, then sample 2 seconds of standing.
- Depth ratio = current vertical hip-to-knee distance ÷ the same distance while standing. Down < 0.75 counts a rep (half squat, since 2026-11-30), < 0.60 is "deep" and needed for a Perfect; up > 0.88. Hips must drop at least 15% of the hip-to-knee length; a rep takes at least 0.5 s.
- Knees caving in = (knee width ÷ hip width) at the bottom of the rep, relative to standing, < 0.95.
  Measured: normal reps 1.25–1.49, deliberate knees-in reps 0.63–0.66.
- Smooth landmark measurements with an exponential moving average (alpha ≈ 0.35).
- Keep all thresholds configurable; show a debug panel with live values and frames per second.

## Multiplayer sync
- Realtime channel sending only small events. Candidate: Supabase Realtime broadcast. Secrets never committed.
- Do not compare raw device clocks; use server-received time or a generous window (≈1 s) to decide "in sync".
- Handle disconnect/reconnect and devices with different frame rates.

## Known risks
- Punching straight at the camera is hard to see → use diagonal punches or wrist size/speed; validate early.
- Performance on phones (heat, battery, frame rate) → keep art lightweight, measure every week.

## Repository rules (competition)
- Public GitHub repository with an OSI-approved open source license shown in the repo's About section.
- Keep the `/.kiro` directory at the repository root. Never add it to `.gitignore`.
- All submission materials in English.
