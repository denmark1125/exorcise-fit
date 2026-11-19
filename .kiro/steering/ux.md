# UX and flow

Goal: the flow should feel as smooth and familiar as mature casual games (fitness adventure games on consoles, classic online kart-racing and party games).
Borrow their **interaction principles only** — never their art, characters, names, music, UI layouts or screens.

## Principles
1. **Two taps to start training.** From opening the page to the first squat: at most two taps plus the camera permission. Returning users get a big "Continue: Stop N" button on the route map (exorcism route); the 15-minute stations get a "Continue: Station N" button when they exist.
2. **Hands-free once you step back.** The user is 2 m from the phone and cannot tap. While training, every confirmation is a body gesture (e.g. raise both hands for 1 second = "OK / next"), always shown with a big on-screen hint and a voice prompt. Pausing = step out of the frame.
3. **Every action gets instant feedback (under 100 ms feel).** Each counted rep: number pops, sound, small visual hit. Bad rep: the demon appears immediately with a sound. Never a silent moment where the user wonders "did it count?".
4. **Always show three things during a set:** current move name, reps or time left, and one coach cue. Nothing else competes for attention.
5. **Clear rhythm, fixed every session:** map → pre-check → countdown 3-2-1 → set → short rest screen (coach judgment + next move preview) → … → results.
6. **Results screen rewards effort.** Per-station summary: reps, good-form percentage, demons won back, one coach sentence, a simple grade or stamp. Then one big button: next station / finish.
7. **No dead ends, no waiting without feedback.** Loading the pose model shows progress and a tip. Camera or permission problems show a plain-language fix, never a raw error.
8. **Consistent controls everywhere:** same button positions, same gesture for "OK", same sounds for success/failure.
9. **Multiplayer room (add-on), lobby-style:** create room → share a short code → each player sees others join with a "Ready" state → automatic 3-2-1 when everyone is ready. If someone drops, the others continue and are told plainly.
10. **Performance is part of UX:** keep a steady frame rate on a mid-range phone; animations are lightweight and never block pose detection.
11. **Phone placement guidance is the first gate (most important).** The pre-check speaks live, plain instructions until the whole body is in frame: "take one step back", "your head is cut off — tilt the phone down", "too dark — turn on a light". When the body is fully visible it moves on automatically, no tap needed. First-time users see one simple illustration: phone leaning against a wall or propped on the floor.
12. **Audio is the primary interface; the screen supports it.** The coach's voice alone must carry a full set: move name, countdown, a count sound per rep, form reminders, and the judgment between sets. The screen shows only big numbers and big images. A user should be able to train without looking at the screen.
13. **Daily temple-fair stamps (a reason to come back).** Inspired by the Taiwanese habit of collecting commemorative stamps at temples: finishing a station adds an original stamp to a stamp book, which also shows how many days in a row the user trained. Stamps are original designs (never real temple stamps). Missing a day is never punished. In build-order step 2 the route map is the stamp book: one stamp per Stop, on its first clear, with no day counts yet.

## Sound and game feel (rich, festival-like)
- Sound is a core part of the fun, not decoration. Every event has its own sound: rep counted, good form, bad form, demon appears (each demon has its own voice), demon won back, set complete, station complete.
- Palanquin carriers shout "Hey-ho!" ("嘿咻") on the beat; the palanquin visibly sways and tilts, with creaking sounds; out of sync → it wobbles harder.
- Festival ambience: gongs, drums, firecracker-like pops for big moments (keep volume balanced so the coach's voice is always clear).
- Language: the audience is international. **English is the default** for all UI text and coach voice; Mandarin Chinese is an optional setting.
- Taiwanese Hokkien is only a cultural accent: the coach occasionally shouts a short phrase (e.g. "足讚！" = "Awesome!", "閣一下！" = "One more!") with an English subtitle. Never constantly, so it stays special and never blocks understanding.
- Audio sources must be licensed: our own recordings (preferred: real voices of the team and family), CC0 sound libraries, or tools whose license allows commercial use and open-source redistribution. Keep a list of every audio file and its source.
- Build order: the first version only needs basic count/good/bad sounds. The full sound set comes with the art and animation stage.

## Screen list (station 1)
1. Home / temple-fair map (Continue button)
2. Pre-check: "Stand back until your whole body is in the frame" with live silhouette check and light check
3. Calibration countdown
4. Training set screen
5. Rest screen
6. Station results
