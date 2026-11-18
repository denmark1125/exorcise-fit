/**
 * main.js — ES-module entry point for the ExorciseFit Squat Counter.
 *
 * Pipeline: Loading → Pre-Check → Calibration → Rep-Counting.
 *
 * Rendering rule:
 *   DisplayLayer.render(state) is the ONLY code that writes #status-bar,
 *   #rep-count, #coach-message, #rep-list and #debug-panel. main.js builds the
 *   state with buildState() and calls render once per rAF frame (and for the
 *   pre-loop status messages). Handlers only call setCoach().
 */
import { Config } from './config.js';
import { PoseLandmarkerLoader } from './pose-landmarker-loader.js';
import { CameraManager } from './camera-manager.js';
import { EMASmoother } from './ema-smoother.js';
import { PhaseController } from './phase-controller.js';
import { PreCheckHandler } from './pre-check-handler.js';
import { CalibrationEngine } from './calibration-engine.js';
import { RepCounter } from './rep-counter.js';
import { CountingHandler } from './counting-handler.js';
import { setCoach, getCoach, getCoachDistance } from './status-bus.js';
import { MSG, cameraError, initError } from './messages.js';
import { DisplayLayer } from './display-layer.js';

// ─── DOM refs ─────────────────────────────────────────────────────────────────
const video = document.getElementById('video');

// ─── Render state ─────────────────────────────────────────────────────────────
/** Latest smoothed landmarks; [] when no pose. Redrawn on the overlay every frame. */
let lastLandmarks = [];
/** Model download fraction 0..1 while loading; null when no load is in progress. */
let loadProgress = null;
/** Smoothed frames-per-second between processed frames, refreshed ~every 500 ms. */
let fps = 0;
let _fpsRaw = 0;
let _lastInferTime = null;
let _lastFpsUpdate = 0;

function updateFps(now) {
  if (_lastInferTime !== null) {
    const dt = now - _lastInferTime;
    if (dt > 0) {
      const inst = 1000 / dt;
      _fpsRaw = _fpsRaw === 0 ? inst : _fpsRaw * 0.9 + inst * 0.1;
    }
  }
  _lastInferTime = now;
  if (now - _lastFpsUpdate >= 500) {
    fps = _fpsRaw;
    _lastFpsUpdate = now;
  }
}

/** Coach text shown on screen. While the model downloads it is fixed (Req 1.5). */
function coachDistance() {
  if (loadProgress !== null && loadProgress < 1) return MSG.LOADING.distance;
  return getCoachDistance();
}
function coachText() {
  if (loadProgress !== null && loadProgress < 1) return MSG.LOADING.text;
  return getCoach();
}

function buildState() {
  return {
    phase: PhaseController.currentPhase,
    repCount: RepCounter.repCount,
    coachMessage: coachText(),
    coachDistance: coachDistance(),
    repList: RepCounter.repList,
    landmarks: lastLandmarks,
    loadProgress,
    debugValues: {
      metrics: RepCounter.lastMetrics,
      paused: CountingHandler._paused,
      fps,
    },
  };
}

// ─── requestAnimationFrame loop ───────────────────────────────────────────────

/** @type {import('@mediapipe/tasks-vision').PoseLandmarker | null} */
let poseLandmarker = null;

/** Tracks the last video timestamp to avoid re-running inference on the same frame. */
let lastVideoTime = -1;

function loop() {
  requestAnimationFrame(loop);

  DisplayLayer.render(buildState());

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
  lastLandmarks = smoothedLandmarks;
  updateFps(performance.now());

  // 4. Route to active phase handler.
  PhaseController.onFrame(smoothedLandmarks);
}

// ─── Startup ──────────────────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', () => {
  setCoach(MSG.STARTING_UP);
  DisplayLayer.render(buildState());

  init().catch((err) => {
    console.error('[main] Uncaught init error:', err);
    setCoach(initError(err));
    DisplayLayer.render(buildState());
  });
});

// ─── init ─────────────────────────────────────────────────────────────────────

async function init() {
  console.info('[main] Config:', Config);

  // ── PoseLandmarker ────────────────────────────────────────────────────────
  PoseLandmarkerLoader.onProgress((fraction) => {
    loadProgress = fraction;
    DisplayLayer.render(buildState());
  });

  try {
    poseLandmarker = await PoseLandmarkerLoader.load();
    loadProgress = null;
    console.info('[main] PoseLandmarker ready');
    setCoach(MSG.MODEL_READY);
    DisplayLayer.render(buildState());
  } catch (err) {
    loadProgress = null;
    console.error('[main] PoseLandmarkerLoader error:', err);
    setCoach(MSG.MODEL_FAILED);
    DisplayLayer.render(buildState());
    return;
  }

  // ── CameraManager ─────────────────────────────────────────────────────────
  setCoach(MSG.TAP_ALLOW);
  DisplayLayer.render(buildState());

  try {
    await CameraManager.start();
    console.info('[main] CameraManager state:', CameraManager.state);
  } catch (err) {
    if (CameraManager.state === 'denied') {
      setCoach(MSG.CAMERA_BLOCKED);
    } else {
      setCoach(cameraError(err.message));
    }
    console.error('[main] CameraManager error:', err);
    DisplayLayer.render(buildState());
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
