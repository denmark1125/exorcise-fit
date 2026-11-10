# Structure and working rules

## Build order (do not skip ahead)
The core product is a **single-player daily workout game**. Multiplayer palanquin sync is an add-on built on top of it; the single-player game must be complete and enjoyable without it.

1. Single-player prototype: squat counter + knees-caving-in warning on a phone (no styling).
2. The 2-minute exorcism snack playable solo (the first demo for friends): squats + punches + lion steps, coach cues, Sitting Demon that grows with time since the last snack during work hours.
2b. Station 1 full 15-minute session (weekend session): warm-up → main → cool-down, one judgment per set.
3. Demon summon / convert animation, temple-festival art (lightweight).
4. Add-on: two-device palanquin sync (only small events). If it does not work reliably, ship without it.
5. Stations 2–3, polish, English write-up.

Each step must pass a hands-on test by the product owner on a real phone before moving on.

## Working rules for the AI
- The product owner is not a programmer. Explain results in plain language; never ask them to read code.
- Language: talk to the product owner in Traditional Chinese (questions, explanations, test steps). Write every file (specs, code, comments, docs) in English, because the judges are international.
- After each task, state exactly how to test it by hand (what to open, what to do, what should appear).
- If something is ambiguous, ask instead of guessing.
- Do not claim a task works until it has been run; say what was verified and what was not.
- Keep changes small and focused on the current task.
