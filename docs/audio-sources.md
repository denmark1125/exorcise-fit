# Audio sources

Every sound in the app, with where it is used and where it comes from (Requirement 17 criteria 5, 6).
No music, no recordings and no external audio files are used yet. The Coach voice is the browser's built-in speech synthesis (`speechSynthesis`, en-US), generated on the device.

| Sound | Used for | Source |
|---|---|---|
| `count` | each counted Unit, countdown numbers, Stop request | generated in code, no external file (`tone.js`, Web Audio square wave) |
| `good` | good-form Unit, "Go!", Segment start and end, calibration done | generated in code, no external file (`tone.js`, two triangle notes) |
| `bad` | form error (Small demon appears), pause, runtime error | generated in code, no external file (`tone.js`, low sawtooth) |
| `converted` | Small demon converted, "I just moved" | generated in code, no external file (`tone.js`, three rising notes) |
| `stamp` | new Stamp on the Stop result screen, Map cleared | generated in code, no external file (`tone.js`, low thump plus click) |
| `hit` | each counted Unit, as a hit on the demon (play screen, UI mockup v2) | generated in code, no external file (`tone.js`, low square thud plus a short sawtooth swish) |
| `drum` | the drum guide beat, one per squat cycle (game feel v3) | generated in code, no external file (`tone.js`, low sine thud plus a short triangle knock) |
| `perfect` | a Perfect rep (on the beat) | generated in code, no external file (`tone.js`, two rising triangle notes) |
| `drumroll` | combo 5 and combo 10 | generated in code, no external file (`tone.js`, seven quick low sine hits and a final thud) |
| `finisher` | the last hit that defeats the demon | generated in code, no external file (`tone.js`, low boom plus three rising notes) |
| `windup` | the demon winding up an attack (fight spectacle) | generated in code, no external file (`tone.js`, five rising sawtooth notes) |
| `counter` | a Counter: a rep during the wind-up | generated in code, no external file (`tone.js`, high click, triangle note and low knock) |
| `whoosh` | a demon projectile reaching the Apprentice | generated in code, no external file (`tone.js`, falling sawtooth and sine) |
| `special` | the special move "Lion Burst" | generated in code, no external file (`tone.js`, low boom and a rising triangle run) |
| `roar` | Night-Owl Boss phase 2 | generated in code, no external file (`tone.js`, two low sawtooth notes) |
| Coach voice (recorded) | the coach lines in the owner's clip table (`voice-clips.js`), `public/voice/zh/<id>.mp3` and `public/voice/en/<id>.mp3` | Generated with the Gemini API text-to-speech (gemini-3.8-flash-tts, prebuilt voice "Charon") from our own script, 2026-11-27. Under the Gemini API Additional Terms of Service, Google does not claim ownership of generated content (https://ai.google.dev/gemini-api/terms). Speech only, no music. The owner releases these clips under the repository's license. |
| Coach voice (fallback) | only when no recorded clip can be loaded at all (for example offline) | the browser's speech synthesis on the device; no audio file, no server |

If a CC0 or recorded file is added later, add its licence and source here before it is committed.
