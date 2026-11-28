# Audio sources

Every sound in the app, with where it is used and where it comes from (Requirement 17 criteria 5, 6).
**Recorded instrument sounds (`public/sfx/`, CC0) and the original background music (`public/music/`, original composition with CC0 instrument recordings): see [`docs/sfx-sources.md`](sfx-sources.md).** The synthesised tones below are the fallback when a recorded sound cannot be loaded. The Coach voice is the owner's recorded clips (row below); the browser's speech synthesis is used only when no clip loads.

| Sound | Used for | Source |
|---|---|---|
| `count` | countdown numbers and the Stop request (no longer played for each rep: the coach counts aloud) | generated in code, no external file (`tone.js`, a soft low wood knock) |
| `good` | "Go!", Segment start and end, a good-form rep | generated in code, no external file (`tone.js`, two soft sine notes) |
| `bad` | form error (Small demon appears), lazy imp | generated in code, no external file (`tone.js`, low sine thud and a short lowpass noise) |
| `converted` | Small demon converted, "I just moved" | generated in code, no external file (`tone.js`, three rising notes) |
| `stamp` | new Stamp on the Stop result screen, Map cleared | generated in code, no external file (`tone.js`, low thump plus click) |
| `hit` | each counted Unit, as a hit on the demon | generated in code, no external file (`tone.js`, 180 Hz sine drum over a low floor and a short white-noise burst through a lowpass filter) |
| `drum` | the drum guide "Down" beat, once per squat cycle | generated in code, no external file (`tone.js`, a falling 200 Hz sine drum plus a 30 ms 1.5 kHz triangle wood knock, with a quiet 70 Hz floor) |
| `drumUp` | the drum guide "Up" beat, at the bottom of each squat cycle | generated in code, no external file (`tone.js`, the same drum quieter and higher: 260 Hz plus a 1.9 kHz knock) |
| `perfect` | a Perfect rep (on the beat) | generated in code, no external file (`tone.js`, a short low gong: a few sine partials and a little noise) |
| `drumroll` | combo 5 and combo 10 | generated in code, no external file (`tone.js`, seven quick 170–220 Hz sine hits and a final drum with a wood knock) |
| `finisher` | the last hit that defeats the demon | generated in code, no external file (`tone.js`, low boom plus three rising notes) |
| `windup` | the demon winding up an attack (fight spectacle) | generated in code, no external file (`tone.js`, four rising low sine knocks) |
| `counter` | a Counter: a rep during the wind-up | generated in code, no external file (`tone.js`, high click, triangle note and low knock) |
| `whoosh` | a demon projectile reaching the Apprentice | generated in code, no external file (`tone.js`, lowpass noise sweeps and a low thud) |
| `special` | the special move "Lion Burst" | generated in code, no external file (`tone.js`, low boom and a rising triangle run) |
| `roar` | Night-Owl Boss phase 2 | generated in code, no external file (`tone.js`, a low sine thud with lowpass noise) |
| `playerhit` | the Apprentice is hit (projectile or standing still) | generated in code, no external file (`tone.js`, low thud and lowpass noise) |
| `ko` | the Apprentice is knocked out (K.O.) | generated in code, no external file (`tone.js`, deep sine thuds and noise) |
| Coach voice (recorded) | the coach lines in the owner's clip table (`voice-clips.js`), `public/voice/zh/<id>.mp3` and `public/voice/en/<id>.mp3` | Generated with the Gemini API text-to-speech (gemini-3.8-flash-tts, prebuilt voice "Charon") from our own script, 2026-11-27. Under the Gemini API Additional Terms of Service, Google does not claim ownership of generated content (https://ai.google.dev/gemini-api/terms). Speech only, no music. The owner releases these clips under the repository's license. |
| Coach voice (fallback) | only when no recorded clip can be loaded at all (for example offline) | the browser's speech synthesis on the device; no audio file, no server |

If a CC0 or recorded file is added later, add its licence and source here before it is committed.
