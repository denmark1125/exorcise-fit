# Exorcise Fit

A mobile-first browser workout game inspired by Taiwanese temple festival culture: the Sitting Demon grows while you sit, and short temple-fair squat moves drive it back. No app install, no hardware.

![Exorcise Fit](docs/images/cover.jpg)

- **Play:** https://exorcise-fit.vercel.app
- **Alternate demo (same version):** https://denmark1125.github.io/ (progress is stored separately on each site)
- **Demo video (2:28):** https://youtu.be/jnSvg2USWE0
- **Devpost:** https://devpost.com/software/exorcise-fit (Kiroween 2026, Costume Contest)

## How to play
- **Solo:** lean the phone against a wall (portrait, front camera), step about 2 m back so your whole body is in frame, and follow the coach. Clear the three Stops on the Temple Fair Map; each first clear adds a stamp.
- **Palanquin Duet:** two players stand side by side about 3 m from one phone and squat together to carry the palanquin.
- Raise both hands to confirm; step out of frame to pause.
- **Form analysis:** each valid squat records its depth, timing and left-right asymmetry; after the set, the workout report shows up to 3 lines of movement analysis (depth trend, tempo, balance).

## Privacy
Everything runs on the phone. Pose detection (MediaPipe PoseLandmarker) runs in the browser; no camera image or skeleton data is uploaded or recorded. Progress is kept in the browser's localStorage only.

## How Kiro was used

![How we built it with Kiro](docs/images/kiro-loop.png)

- **4 specs** (requirements → design → tasks): `.kiro/specs/squat-counter/`, `.kiro/specs/exorcism-snack/`, `.kiro/specs/palanquin-duet/`, `.kiro/specs/rep-insights/`.
- **5 steering files** in `.kiro/steering/`: product, structure, tech, UX and competition rules.
- **3 hooks** in `.kiro/hooks/`: run tests when the rep counter is saved, a no-data-upload check, and a UI-text principles check.
- **Property tests and mutation checks:** key rules (rep counting, sync window, player HP range) have fast-check properties; important guards were removed on purpose to confirm the tests fail.
- **MCP:** Context7 (`.kiro/settings/mcp.json`), used twice: to check the MediaPipe PoseLandmarker setup against the official docs (Batch 17), and to read the MDN pages behind an iPhone audio bug (Batch 18).
- The full development log is in [`docs/kiro-journal.md`](docs/kiro-journal.md).

A real case: a returning player counted 0 squats. Kiro wrote it as Requirement 27, reproduced it with a property test, and the fix is guarded by a mutation check.

![A real player found it. Kiro reproduced it. Tests now guard it.](docs/images/real-player-bug.jpg)

## Run locally
```sh
npm install
npm run dev      # Vite dev server (HTTPS, open it on a phone on the same network)
npm test         # Vitest + fast-check
```

## Tech
Plain JavaScript (ES modules), Vite, `@mediapipe/tasks-vision` 0.10.14 PoseLandmarker in VIDEO mode, Web Audio for drums and effects, recorded coach voice clips, Vitest and fast-check for tests. Deployed on Vercel.

## Art and audio sources
- Art: [`docs/art-sources.md`](docs/art-sources.md)
- Audio: [`docs/audio-sources.md`](docs/audio-sources.md) and [`docs/sfx-sources.md`](docs/sfx-sources.md)

## License
[MIT](LICENSE)
