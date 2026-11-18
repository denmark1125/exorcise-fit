/**
 * main.js — ES-module entry point for the ExorciseFit Squat Counter.
 *
 * Pipeline overview (Loading → Pre-Check → Calibration → Rep-Counting):
 *   1. DOMContentLoaded: write initial phase to #status-bar immediately.
 *   2. init(): instantiate all components and start the requestAnimationFrame loop.
 *
 * Status-bar rendering rule:
 *   ONLY this file writes to #status-bar, once per rAF frame, by combining:
 *     PhaseController.currentPhase  (phase name)
 *     getCoach()                    (latest coach message, set by handlers via setCoach())
 *   Handlers must NEVER write to #status-bar directly — they call setCoach() only.
 */

import { Config } from './config.js';
import { PoseLandmarkerLoader } from './pose-landmarker-loader.js';
import { CameraManager } from './camera-manager.js';
import { EMASmoother } from './ema-smoother.js';
import { PhaseController } from './phase-controller.js';
import { PreCheckHandler } from './pre-check-handler.js';
import { CalibrationEngine } from './calibration-engine.js';
import { RepCounter } from './rep-counter.js';
import { FormChecker } from './form-checker.js';
import { CountingHandler } from './counting-handler.js';
import { setCoach, getCoach } from './status-bus.js';

// ─── DOM refs ─────────────────────────────────────────────────────────────────

const video     = document.getElementById('video');
const statusBar = document.getElementById('status-bar');

// ─── Status-bar renderer (single writer) ──────────────────────────────────────

/** Last rendered string — used to skip redundant DOM writes. */
let _lastStatusText = '';

/**
 * renderStatus — compose phase + coach message and write to #status-bar.
 * Called once per rAF frame. Only touches the DOM when the text changes.
 */
function renderStatus() {
  const phase = PhaseController.currentPhase;
  const coach = getCoach();
  let text;
  if (phase === 'counting') {
    // Temporary rep-result readout until DisplayLayer's rep list exists (task 12).
    const recent = RepCounter.repList
      .slice(-5)
      .map((r) => `#${r.repNumber} ${r.formTag}`)
      .join(', ');
    text = `${phase} | reps: ${RepCounter.repCount}\n${recent}\n${coach}`;
  } else {
    text = coach ? `${phase}\n${coach}` : phase;
  }
  if (text !== _lastStatusText) {
    statusBar.textContent = text;
    _lastStatusText = text;
  }
}

// ─── requestAnimationFrame loop ───────────────────────────────────────────────

/** @type {import('@mediapipe/tasks-vision').PoseLandmarker | null} */
let poseLandmarker = null;

/** Tracks the last video timestamp to avoid re-running inference on the same frame. */
let lastVideoTime = -1;

function loop() {
  requestAnimationFrame(loop);

  // Render phase + coach message — single DOM write point for #status-bar.
  renderStatus();

  // Skip inference until model and camera are both ready.
  if (!poseLandmarker || !video || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
    return;
  }

  // MediaPipe requires a strictly increasing timestamp.
  const videoTime = video.currentTime;
  if (videoTime === lastVideoTime) return;
  lastVideoTime = videoTime;

  // 1. Pose detection.
  const result = poseLandmarker.detectForVideo(video, performance.now());

  // 2. Extract raw landmarks (first pose only).
  const rawLandmarks = result?.landmarks?.[0] ?? [];

  // 3. EMA smoothing.
  const smoothedLandmarks = EMASmoother.smooth(rawLandmarks);

  // 4. Route to active phase handler.
  PhaseController.onFrame(smoothedLandmarks);
}

// ─── Startup ──────────────────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', () => {
  setCoach('Starting up…');
  renderStatus();

  init().catch((err) => {
    console.error('[main] Uncaught init error:', err);
    setCoach(String(err));
    renderStatus();
  });
});

// ─── init ─────────────────────────────────────────────────────────────────────

async function init() {
  console.info('[main] Config:', Config);

  // ── PoseLandmarker ────────────────────────────────────────────────────────
  PoseLandmarkerLoader.onProgress((fraction) => {
    setCoach(`Loading… ${Math.round(fraction * 100)}%`);
    renderStatus();
  });

  try {
    poseLandmarker = await PoseLandmarkerLoader.load();
    console.info('[main] PoseLandmarker ready');
    setCoach('Model ready — camera next');
    renderStatus();
  } catch (err) {
    console.error('[main] PoseLandmarkerLoader error:', err);
    setCoach("Couldn't load the pose model. Check your connection and reload.");
    renderStatus();
    return;
  }

  // ── CameraManager ─────────────────────────────────────────────────────────
  setCoach('Tap Allow so the camera can see you.');
  renderStatus();

  try {
    await CameraManager.start();
    console.info('[main] CameraManager state:', CameraManager.state);
  } catch (err) {
    if (CameraManager.state === 'denied') {
      setCoach('Camera access was blocked. Open your browser settings and allow the camera, then reload the page.');
    } else {
      setCoach(`Camera error: ${err.message}`);
    }
    console.error('[main] CameraManager error:', err);
    renderStatus();
    return;
  }

  // ── Register handlers and start loop ─────────────────────────────────────
  PhaseController.setHandlers({
    precheck:    PreCheckHandler,
    calibration: CalibrationEngine,
    counting:    CountingHandler,
  });

  requestAnimationFrame(loop);
  console.info('[main] rAF loop started');

  // Advance to precheck — handler will immediately set a coach message.
  PhaseController.advance('precheck');
}
