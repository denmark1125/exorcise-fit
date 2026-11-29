# Exorcise Fit

A mobile-first browser workout game inspired by Taiwanese temple festival culture: the Sitting Demon grows while you sit, and short temple-fair squat moves drive it back. No app install, no hardware.

Live: https://exorcise-fit.vercel.app

## How to play
- **Solo:** lean the phone against a wall (portrait, front camera), step about 2 m back so your whole body is in frame, and follow the coach. Clear the three Stops on the Temple Fair Map; each first clear adds a stamp.
- **Palanquin Duet:** two players stand side by side about 3 m from one phone and squat together to carry the palanquin.
- Raise both hands to confirm; step out of frame to pause.

## Privacy
Everything runs on the phone. Pose detection (MediaPipe PoseLandmarker) runs in the browser; no camera image or skeleton data is uploaded or recorded. Progress is kept in the browser's localStorage only.

## Run locally
```sh
npm install
npm run dev      # Vite dev server (HTTPS, open it on a phone on the same network)
npm test         # Vitest + fast-check
```

## Tech
Plain JavaScript (ES modules), Vite, `@mediapipe/tasks-vision` 0.10.14 PoseLandmarker in VIDEO mode, Web Audio for drums and effects, recorded coach voice clips, Vitest and fast-check for tests. Deployed on Vercel.

## How Kiro was used
- **4 specs** (requirements → design → tasks): `.kiro/specs/squat-counter/`, `.kiro/specs/exorcism-snack/`, `.kiro/specs/palanquin-duet/`, `.kiro/specs/rep-insights/`.
- **5 steering files** in `.kiro/steering/`: product, structure, tech, UX and competition rules.
- **3 hooks** in `.kiro/hooks/`: run tests when the rep counter is saved, a no-data-upload check, and a UI-text principles check.
- **Property tests and mutation checks:** key rules (rep counting, sync window, player HP range) have fast-check properties; important guards were removed on purpose to confirm the tests fail.
- MCP: Context7 (`.kiro/settings/mcp.json`) to check the MediaPipe PoseLandmarker setup against the official docs; results in [`docs/kiro-journal.md`](docs/kiro-journal.md).
- The full development log is in [`docs/kiro-journal.md`](docs/kiro-journal.md).

## Art and audio sources
- Art: [`docs/art-sources.md`](docs/art-sources.md)
- Audio: [`docs/audio-sources.md`](docs/audio-sources.md)

- **Form analysis:** each valid squat records its depth, timing and left-right asymmetry; after the set, the workout report shows up to 3 lines of movement analysis (depth trend, tempo, balance).

## License
[MIT](LICENSE)
