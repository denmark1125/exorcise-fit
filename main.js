/**
 * main.js — ES-module entry point for the ExorciseFit Squat Counter.
 *
 * Pipeline overview (Loading → Pre-Check → Calibration → Rep-Counting):
 *   1. DOMContentLoaded: write initial phase to #status-bar immediately so it
 *      is visible from 2 m on the phone screen before anything else loads.
 *   2. init(): instantiate all components and start the requestAnimationFrame loop.
 *
 * Components imported here (stubs replaced task-by-task):
 *   Config                 — shared threshold singleton         (task 1.1 ✓)
 *   PoseLandmarkerLoader   — MediaPipe model loader             (task 3.1 ✓)
 *   CameraManager          — getUserMedia + stream lifecycle    (task 2.1 ✓)
 *   EMASmoother            — per-landmark EMA filter            (task 4.1 ✓)
 *   PhaseController        — phase routing + advancement        (task 5.3)
 */

import { Config } from './config.js';                               // task 1.1 ✓
import { PoseLandmarkerLoader } from './pose-landmarker-loader.js'; // task 3.1 ✓
import { CameraManager } from './camera-manager.js';                // task 2.1 ✓
import { EMASmoother } from './ema-smoother.js';                    // task 4.1 ✓
import { PhaseController } from './phase-controller.js';            // task 5.3 ✓
import { PreCheckHandler } from './pre-check-handler.js';           // task 6.1 ✓
import { CalibrationEngine } from './calibration-engine.js';        // task 7.1/7.2 ✓

// ─── DOM refs ────────────────────────────────────────────────────────────────

const video     = document.getElementById('video');
const statusBar = document.getElementById('status-bar');

// ─── Minimal status helper (used before DisplayLayer is wired) ────────────────

/**
 * setStatus — writes phase + optional detail to #status-bar.
 * Large text visible from 2 m without opening DevTools.
 *
 * @param {string} phase    - current phase name
 * @param {string} [detail] - optional coach message or error
 */
function setStatus(phase, detail) {
  statusBar.textContent = detail ? `${phase}\n${detail}` : phase;
}

// ─── requestAnimationFrame loop ──────────────────────────────────────────────

/** @type {PoseLandmarker | null} */
let poseLandmarker = null;

/** @type {number} - tracks last video timestamp to avoid re-running inference on the same frame */
let lastVideoTime = -1;

/**
 * loop — called once per animation frame.
 * Drives the full pipeline: detect → smooth → phase-route → display.
 * Stubs are safe to call: they are no-ops until real modules replace them.
 *
 * @param {DOMHighResTimeStamp} _timestamp - provided by rAF (unused until PoseLandmarker is real)
 */
function loop(_timestamp) {
  requestAnimationFrame(loop);

  // Update status bar with current phase on every frame so it stays current
  // before DisplayLayer is wired in task 12.
  setStatus(PhaseController.currentPhase);

  // Skip inference until the model and camera are both ready.
  if (!poseLandmarker || !video || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
    return;
  }

  // Avoid calling detectForVideo with the same timestamp twice (MediaPipe requirement).
  const videoTime = video.currentTime;
  if (videoTime === lastVideoTime) return;
  lastVideoTime = videoTime;

  // 1. Run pose detection on the current video frame.
  const result = poseLandmarker.detectForVideo(video, performance.now());

  // 2. Extract raw landmarks (first pose only; zero poses → empty array).
  const rawLandmarks = result?.landmarks?.[0] ?? [];

  // 3. Apply EMA smoothing (no-op stub until task 4.1).
  const smoothedLandmarks = EMASmoother.smooth(rawLandmarks);

  // 4. Route the frame to the active phase handler (no-op stub until task 5.3).
  PhaseController.onFrame(smoothedLandmarks);
}

// ─── Startup ─────────────────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', () => {
  // Show "loading" immediately so the user sees something from the phone.
  setStatus('loading', 'Starting up…');

  // Kick off the async pipeline.
  init().catch((err) => {
    console.error('[main] Uncaught init error:', err);
    setStatus('error', String(err));
  });
});

// ─── init ─────────────────────────────────────────────────────────────────────

async function init() {
  // Log the config so the developer can confirm values in DevTools.
  console.info('[main] Config:', Config);

  // ── PoseLandmarker ──────────────────────────────────────────────────────
  PoseLandmarkerLoader.onProgress((fraction) => {
    const pct = Math.round(fraction * 100);
    setStatus('loading', `Loading… ${pct}%`);
  });

  try {
    poseLandmarker = await PoseLandmarkerLoader.load();
    console.info('[main] PoseLandmarker ready');
    setStatus('loading', 'Model ready — camera next');
  } catch (err) {
    // Model load failed — most likely a network error or GPU initialisation failure.
    // Surface a plain-language message to the user (design: Error Handling table).
    console.error('[main] PoseLandmarkerLoader error:', err);
    setStatus('error', "Couldn't load the pose model. Check your connection and reload.");
    // A model failure is fatal — the rAF loop cannot run without it.
    return;
  }

  // ── CameraManager ───────────────────────────────────────────────────────
  // Show a prompt while waiting for the user to respond to the permission dialog.
  setStatus('loading', 'Tap Allow so the camera can see you.');

  try {
    await CameraManager.start();
    console.info('[main] CameraManager state:', CameraManager.state);
  } catch (err) {
    if (CameraManager.state === 'denied') {
      // Requirement 1.3 — camera explicitly blocked
      setStatus('error', 'Camera access was blocked. Open your browser settings and allow the camera, then reload the page.');
    } else {
      // Other hardware / browser errors
      setStatus('error', `Camera error: ${err.message}`);
    }
    console.error('[main] CameraManager error:', err);
    // Camera failure is fatal for this app — stop here and don't start the loop.
    return;
  }

  // ── Start the rAF loop ──────────────────────────────────────────────────
  // The loop runs immediately; it guards internally against missing model/camera.
  requestAnimationFrame(loop);

  console.info('[main] rAF loop started — phase:', PhaseController.currentPhase);

  // ── Register phase handlers ─────────────────────────────────────────────
  // Wire PreCheckHandler (task 6.1) and CalibrationEngine (task 7.1/7.2).
  // The counting handler will be registered in a later task.
  PhaseController.setHandlers({
    precheck:    PreCheckHandler,
    calibration: CalibrationEngine,
  });

  // ── Advance to Pre-Check ────────────────────────────────────────────────
  // Camera and model are both ready — transition out of loading phase.
  PhaseController.advance('precheck');
}
