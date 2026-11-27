# Exorcise Fit

A mobile-first browser workout game inspired by Taiwanese temple festival culture. The Sitting Demon grows while you sit; short temple-fair moves drive it back. Open the page, allow the camera, and train: no app install, no hardware.

Live: https://exorcise-fit.vercel.app

## Privacy

Your camera image is not shown during play and never leaves the phone. Pose detection (MediaPipe PoseLandmarker) runs in the browser; nothing is uploaded or recorded.

## Run locally

```sh
npm install
npx vite --host      # HTTPS on the LAN, open it on a phone
npm test             # Vitest + fast-check
```

## Specs

Built spec-first in Kiro: `.kiro/specs/squat-counter/`, `.kiro/specs/exorcism-snack/`, `.kiro/specs/palanquin-duet/`.

## Next steps

- **Palanquin Duet across devices**: today two players carry the palanquin side by side in front of one phone. Next, each player uses their own phone and only small events (phase, timestamp) are exchanged in real time.
