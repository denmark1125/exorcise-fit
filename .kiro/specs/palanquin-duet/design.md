# Design Document: Palanquin Duet

## Overview

One phone, two players side by side. The camera keeps running hidden after positioning, as in the Exorcism Snack play screen. A Duet is a separate screen of `SnackApp` (`duet`, then `duet-results`); it reuses the drum guide (`rhythm.js`), hit effects (`display-layer.js`), recorded voice (`voice-clips.js`), the depth-to-pose rule (`player-pose.js`) and RepCounter. It does not use `SessionRunner`, because Stops have one player and per-Segment targets; the Duet has its own small pure state machine.

## Modules

| Module | Kind | Role |
|---|---|---|
| `duo.js` | pure | `assignPlayers`, `createSync` / `syncRep` / `syncTick`, `palanquinPose`, `createDuet` / `duetStep`, `duetStats` |
| `duo-calibration.js` | pure | per-player standing calibration (1 s stable, 1 s sample) |
| `duo-mode.js` | adapter | two RepCounter instances (`Object.create(RepCounter)` + `reset()`), per-player EMA, calls the pure parts each frame |
| `duo-screen.js` | markup | stage: demon, palanquin, two Apprentices, sync bar, need-two card, results |
| `snack-app.js` | flow | map intent `duet`, screens, audio, finishing without touching progress |
| `main.js` | loop | `numPoses` 2 while `wantsTwoPoses()`, passes all poses, lite-model fallback under 20 fps |

## Player matching (`assignPlayers(poses, prev)`)

Each pose is reduced to its hip midpoint x (landmarks 23, 24; poses without hips are ignored). With no previous positions, the smaller x is left. With previous positions `{ leftX, rightX }`, both assignments of the two poses are scored by total distance to the previous positions and the smaller one wins; one pose goes to the nearer previous slot. This keeps identity when MediaPipe returns the poses in a different order, and when the two people briefly cross.

## Sync judgement

```js
createSync() -> { pending: null | { side, atMs } }
syncRep(state, side, atMs) -> { state, event: null | { type: 'sync' } }
syncTick(state, nowMs) -> { state, event: null | { type: 'solo', side } }
```

A rep from one side with a pending rep from the other side at most `SYNC_WINDOW_MS = 800` earlier is a sync lift. A second rep from the same side while one is pending turns the older one into a solo lift. A pending rep older than 800 ms becomes a solo lift on the next tick.

## Duet state (`duetStep`)

`phase`: `position` → `play` (round 1) → `rest` (10 s) → `play` (round 2) → `done`. HP starts at 20; a sync lift deals 2; a solo lift gives 1 back, at most 3 per round. Each round ends at 5 sync lifts (cumulative 5 and 10) or 90 s of play time. Stats: sync lifts, longest streak, valid reps per side; sync rate = sync × 2 ÷ (left reps + right reps).

## Palanquin pose

`palanquinPose(dL, dR) = { lift: (dL + dR) / 2, tiltDeg: clamp((dL − dR) × 15, −15, 15) }`. A positive angle is clockwise, so the right end goes down when the left player is deeper: the palanquin leans towards the shallower side, as specified.

## Detection and performance

`setOptions({ numPoses: 2 })` on entering, `{ numPoses: 1 }` on leaving. If the measured FPS stays under 20 for 3 s during a Duet, `setOptions({ baseOptions: { modelAssetPath: LITE } })` once; the lite URL is the second allowed MediaPipe asset URL in `pose-landmarker-loader.js`.

## Screens

Background `bg_plaza`; HUD as in a Stop (demon and HP, sync count "n/10", sync bar); the banner says "Squat together!" while playing, "Rest 10" in the rest, the need-two text when someone is missing. The right Apprentice uses `filter: hue-rotate(...)` to turn the red headband blue. A sync lift calls the Perfect-size hit effect; a solo lift shakes and tilts the palanquin.

## Testing

Property tests (fast-check) for the sync window, solo lifts and stable matching; unit tests for palanquin pose, the duet rounds and stats; a mutation check removing the 0.8 s condition.
