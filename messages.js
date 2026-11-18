/**
 * messages.js — the single catalogue of every user-facing coach message.
 *
 * Each entry is { text, distance }:
 *   'far'  — read from about 2 m away; shown at 8vh, so it must be short.
 *   'near' — read while holding the phone (errors); shown at 4vh.
 * messages.test.js estimates whether each message fits its font size.
 * Callers pass these entries to setCoach(); no other file may pass a string
 * literal to setCoach() (except '' to clear).
 */
const far = (text) => Object.freeze({ text, distance: 'far' });
const near = (text) => Object.freeze({ text, distance: 'near' });

export const MSG = Object.freeze({
  STARTING_UP: far('Starting up…'),
  LOADING: far("Loading… won't be long."),
  MODEL_READY: far('Model ready — camera next'),
  TAP_ALLOW: far('Tap Allow so the camera can see you.'),
  CAMERA_BLOCKED: near(
    'Camera access was blocked. Open your browser settings and allow the camera, then reload the page.',
  ),
  MODEL_FAILED: near("Couldn't load the pose model. Check your connection and reload."),
  CANT_SEE_KNEES: far("I can't see your knees — step back a little."),
  STEP_BACK: far('Step back until your whole body is in the frame.'),
  HOLD_STILL: far('Hold still…'),
  CALIBRATION_RETRY: far("Step back a little — let's try again."),
  CALIBRATION_DONE: far('Calibration done! Starting…'),
  GO_LOWER: far('Go a little lower.'),
  KNEES_OUT: far('Knees out!'),
});

/** Countdown shown during calibration: "Get ready… N" (far). */
export const getReady = (n) => far(`Get ready… ${n}`);

/** Dynamic camera failure text (near). */
export const cameraError = (message) => near(`Camera error: ${message}`);

/** Uncaught init error (near). */
export const initError = (err) => near(String(err));
