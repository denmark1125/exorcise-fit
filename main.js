/**
 * main.js — ES-module entry point for the ExorciseFit Squat Counter.
 *
 * Two modes (exorcism-snack Requirement 1):
 *   default        the Temple Fair Map snack (SnackApp)
 *   ?mode=squat    the step-1 squat counter, unchanged: Loading → Pre-Check → Calibration → Rep-Counting
 *   ?debug=1       shows the Debug panel in snack mode
 *
 * Rendering rule:
 *   DisplayLayer.render(state) is the ONLY code that writes #status-bar,
 *   #rep-count, #coach-message, #rep-list and #debug-panel. main.js builds the
 *   state with buildState() and calls render once per rAF frame (and for the
 *   pre-loop status messages). Handlers only call setCoach().
 */
import { Config } from './config.js';
import { PoseLandmarkerLoader, LITE_MODEL_ASSET_PATH } from './pose-landmarker-loader.js';
import { CameraManager } from './camera-manager.js';
import { EMASmoother } from './ema-smoother.js';
import { PhaseController } from './phase-controller.js';
import { PreCheckHandler } from './pre-check-handler.js';
import { CalibrationEngine } from './calibration-engine.js';
import { RepCounter } from './rep-counter.js';
import { CountingHandler } from './counting-handler.js';
import { setCoach, getCoach, getCoachDistance } from './status-bus.js';
import { MSG } from './messages.js';
import { DisplayLayer, setLowFx } from './display-layer.js';
import { FormChecker } from './form-checker.js';
import { createSnackApp } from './snack-app.js';
import { SquatDetector } from './squat-detector.js';
import { SumoDetector } from './sumo-detector.js';
import { Storage } from './storage.js';
import { ART } from './art-manifest.js';
import { createAudio } from './audio-director.js';
import { browserVoice } from './voice.js';
import { browserClipVoice } from './voice-clips.js';
import { browserTone } from './tone.js';
import { createSfx, loadLocalSfx } from './sfx.js';
import { createMusic, setPlaybackSession } from './music.js';
import { GestureDetector } from './gesture-detector.js';
import { SmallDemons } from './small-demons.js';
import { computeFrameMetrics } from './frame-metrics.js';
import { browserArtLoader } from './art-loader.js';
import { shape, mapArtKeys, stopArtKeys, duetArtKeys } from './snack-art.js';
import { DUET_NODE } from './stops.js';
import { renderMapScreen } from './map-screen.js';
import { SNACK_SCREENS } from './snack-screens.js';
import { renderDuet, renderDuetResults } from './duo-screen.js';
// Baloo 2 (SIL Open Font License 1.1), bundled by Vite from node_modules: no external font request.
import '@fontsource/baloo-2/latin-500.css';
import '@fontsource/baloo-2/latin-700.css';
import '@fontsource/baloo-2/latin-800.css';
import './snack.css';
import { ART_START_WAIT_MS, TONE_MASTER_GAIN } from './snack-constants.js';

const artLoader = browserArtLoader();

const params = new URLSearchParams(location.search);
const IS_IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
// iPhone starts on the lite model (boss's test 2026-11-27); ?model=full keeps the full one.
PoseLandmarkerLoader.preferLite = (IS_IOS || params.get('perf') === 'low') && params.get('model') !== 'full';
const mode = params.get('mode') === 'squat' ? 'squat' : 'snack';
const debug = params.get('debug') === '1';
/** @type {ReturnType<typeof createSnackApp> | null} */
let snack = null;
let music = null; // background music (music.js), created with the audio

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
  if (snack) {
    const vm = snack.viewModel(performance.now());
    return {
      phase: PhaseController.currentPhase,
      repCount: 0,
      coachMessage: vm.coach.text,
      coachDistance: vm.coach.distance,
      repList: [],
      landmarks: lastLandmarks,
      loadProgress,
      snack: vm,
      debugValues: { metrics: RepCounter.lastMetrics, paused: false, fps: renderFps, detectHz: fps,
        people: vm.duet ? { detected: vm.duet.detected, counted: vm.duet.counted, why: vm.duet.guide?.why } : null,
        music: debug && music ? music.status() : null },
    };
  }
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

// Phones (boss's iPhone test 2026-11-27): detection at most 20 times a second on a 256 px copy of the
// frame, rendering on every animation frame regardless. ?perf=low forces this on a desktop.
const LOW_PERF = IS_IOS || params.get('perf') === 'low';
const DETECT_MIN_INTERVAL_MS = 50;
const DETECT_SIZE = 256;
let lastDetectMs = -Infinity;
let detectCanvas = null;
let renderFps = 0;
let lastRafMs = null;
let lowFpsSince = null;
function detectSource() {
  if (!LOW_PERF || !video.videoWidth) return video;
  const scale = DETECT_SIZE / Math.max(video.videoWidth, video.videoHeight);
  const w = Math.round(video.videoWidth * scale);
  const h = Math.round(video.videoHeight * scale);
  detectCanvas ??= document.createElement('canvas');
  if (detectCanvas.width !== w || detectCanvas.height !== h) { detectCanvas.width = w; detectCanvas.height = h; }
  detectCanvas.getContext('2d').drawImage(video, 0, 0, w, h);
  return detectCanvas;
}
/** Screen frame rate; 3 s under 40 fps switches off speed lines and the zoom punch. */
function watchRenderFps(now) {
  if (lastRafMs !== null && now > lastRafMs) renderFps = renderFps === 0 ? 1000 / (now - lastRafMs) : renderFps * 0.95 + (1000 / (now - lastRafMs)) * 0.05;
  lastRafMs = now;
  if (renderFps >= 40) { lowFpsSince = null; return; }
  lowFpsSince ??= now;
  if (now - lowFpsSince >= 3000) setLowFx(true);
}

function loop() {
  requestAnimationFrame(loop);
  const now0 = performance.now();
  watchRenderFps(now0);

  // Snack timers run on every rAF, even when the camera delivered no new frame.
  if (snack) snack.tick(now0);
  DisplayLayer.render(buildState());

  // Skip inference until model and camera are both ready.
  if (!poseLandmarker || !video || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
    return;
  }
  if (now0 - lastDetectMs < DETECT_MIN_INTERVAL_MS) return; // at most 20 detections a second

  // MediaPipe requires a strictly increasing timestamp.
  const videoTime = video.currentTime;
  if (videoTime === lastVideoTime) return;
  lastVideoTime = videoTime;
  lastDetectMs = now0;

  // 1. Pose detection.
  const result = poseLandmarker.detectForVideo(detectSource(), performance.now());

  // 2. Extract raw landmarks (first pose only).
  const rawLandmarks = result?.landmarks?.[0] ?? [];

  // 3. EMA smoothing.
  const smoothedLandmarks = EMASmoother.smooth(rawLandmarks);
  lastLandmarks = smoothedLandmarks;
  updateFps(performance.now());
  if (video.videoWidth && video.videoHeight) PhaseController.aspect = video.videoWidth / video.videoHeight;

  // 4. Route to active phase handler (snack mode: SnackApp routes it).
  if (snack && snack.wantsTwoPoses()) {
    // Palanquin Duet: every pose of the frame; duo-mode.js smooths each player itself.
    snack.onPoseFrames(result?.landmarks ?? [], performance.now());
    watchDuetFps(performance.now());
  } else if (snack) snack.onPoseFrame(smoothedLandmarks, performance.now());
  else PhaseController.onFrame(smoothedLandmarks);
}

// ─── Palanquin Duet: two poses and the lite fallback (palanquin-duet Requirement 2) ──
let numPoses = 1;
let lowFpsSinceMs = null;
let usingLite = false;

/** numPoses 2 only while the Duet runs; back to 1 afterwards. */
function setNumPoses(n) {
  if (!poseLandmarker || numPoses === n) return;
  numPoses = n;
  poseLandmarker.setOptions({ numPoses: n }).catch((err) => console.warn('[main] setOptions numPoses', err));
}

/** Under 20 fps for 3 s in the Duet: switch to the lite model for the rest of the visit. */
function watchDuetFps(now) {
  if (usingLite || !poseLandmarker || fps === 0) return;
  if (fps >= 15) { // detection is capped at 20 a second, so the switch now waits for under 15
    lowFpsSinceMs = null;
    return;
  }
  lowFpsSinceMs ??= now;
  if (now - lowFpsSinceMs >= 3000) {
    usingLite = true;
    console.info('[main] Duet under 20 fps for 3 s: switching to pose_landmarker_lite');
    poseLandmarker.setOptions({ baseOptions: { modelAssetPath: LITE_MODEL_ASSET_PATH } })
      .catch((err) => console.warn('[main] setOptions lite', err));
  }
}

// ─── Startup ──────────────────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', () => {
  if (mode === 'snack') {
    initSnackMode();
    return;
  }
  setCoach(MSG.STARTING_UP);
  DisplayLayer.render(buildState());

  init().catch((err) => {
    console.error('[main] Uncaught init error:', err);
    setCoach(MSG.START_ERROR);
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
      setCoach(MSG.CAMERA_ERROR);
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

// ─── Snack mode ───────────────────────────────────────────────────────────────
function resetPipeline() {
  EMASmoother.reset();
  PreCheckHandler.reset();
  CalibrationEngine.reset();
  RepCounter.reset();
  FormChecker.reset();
  PhaseController.reset();
  lastVideoTime = -1;
}

function initSnackMode() {
  PoseLandmarkerLoader.onProgress((fraction) => {
    loadProgress = fraction < 1 ? fraction : null;
  });
  PhaseController.setHandlers({ precheck: PreCheckHandler, calibration: CalibrationEngine });
  snack = createSnackApp({
    storage: Storage,
    camera: CameraManager,
    loader: PoseLandmarkerLoader,
    phase: PhaseController,
    resetPipeline,
    detectors: { squats: SquatDetector, 'sumo-hold': SumoDetector },
    art: {
      preloadMap(map) {
        const { first, rest } = mapArtKeys(map);
        artLoader.preload(first);
        const idle = window.requestIdleCallback ?? ((fn) => setTimeout(fn, 500));
        idle(() => artLoader.preload(rest));
      },
      preloadStop: (stop) => artLoader.preload(stopArtKeys(stop)),
      whenStopReady: (stop) => artLoader.whenReady(stopArtKeys(stop), ART_START_WAIT_MS),
      preloadDuet: () => artLoader.preload(duetArtKeys(DUET_NODE)),
      whenDuetReady: () => artLoader.whenReady(duetArtKeys(DUET_NODE), ART_START_WAIT_MS),
    },
    // Batch 20: while the result screen shows, the next Stop's art is decoded in idle time and its music
    // track is downloaded a moment later (the coach's clips are queued by snack-app.js).
    prefetch: (plan) => {
      const idle = window.requestIdleCallback ?? ((fn) => setTimeout(fn, 500));
      idle(() => artLoader.preload(plan.art));
      if (plan.music) setTimeout(() => music?.warm(plan.music), 1500);
    },
    gesture: GestureDetector,
    smallDemons: SmallDemons,
    depthRatio: (lm) => computeFrameMetrics(lm, PhaseController.baseline, PhaseController.aspect).depthRatio ?? 0,
    // The coach's recorded voice; browser speech only steps in when no clip can be loaded at all.
    audio: (() => {
      const tone = browserTone();
      // Batch 13 v3: recorded instruments (synth fallback) and the music, on the same AudioContext.
      const sfx = createSfx({ getCtx: () => tone.context, load: loadLocalSfx, gain: TONE_MASTER_GAIN });
      music = createMusic({ getCtx: () => tone.context, makeAudio: () => new Audio(), audioSession: typeof navigator !== 'undefined' ? navigator.audioSession : undefined });
      const voice = browserClipVoice({
        fallback: browserVoice(() => snack?.intent('voiceSilent')),
        onDuck: (on) => { tone.duck(on); music.duck(on); }, // effects 80%, music 35% while the coach speaks
      });
      return createAudio({ voice, tone, sfx, musicPlaying: () => music.playing });
    })(),
    music: { // late-bound: the audio factory above creates it
      get playing() { return music.playing; }, get track() { return music.track; },
      onGesture: () => music.onGesture(), recover: (t) => music.recover(t),
      unlock: () => music.unlock(), prepare: (id) => music.prepare(id), start: (id) => music.start(id),
      loopMap: () => music.loopMap(), pause: () => music.pause(), resume: () => music.resume(),
      setRest: (on) => music.setRest(on), stop: (j) => music.stop(j), clock: () => music.clock(), follow: (p) => music.follow(p),
      ensurePlaying: (id) => music.ensurePlaying(id), status: () => music.status(),
    },
    onModel: (model) => { poseLandmarker = model; },
    setNumPoses,
    mono: () => performance.now(),
    wall: () => Date.now(),
    debug,
  });
  // Art shows only once decoded; until then (or when it fails) the screen uses plain fallbacks.
  DisplayLayer.setSnackArt({
    url: (key) => (Config.artEnabled !== 0 && artLoader.status(key) === 'ready' ? ART[key].src : null),
    shape,
  });
  DisplayLayer.setSnackRenderers({ ...SNACK_SCREENS, 'fair-map': renderMapScreen, duet: renderDuet, 'duet-results': renderDuetResults });
  snack.mount();
  DisplayLayer.bindControls((name, arg) => snack.intent(name, arg));
  // iOS: the first tap or key unlocks audio (AudioContext resume, music elements), then the map
  // ambience starts on the next tick. The listeners remove themselves after that first gesture.
  const firstGesture = () => {
    // iOS: audio plays with the silent switch on only if the session type is set before the context starts.
    setPlaybackSession(typeof navigator !== 'undefined' ? navigator.audioSession : undefined);
    snack.audioGesture();
    for (const t of ['pointerdown', 'touchend', 'keydown']) document.removeEventListener(t, firstGesture, true);
  };
  for (const t of ['pointerdown', 'touchend', 'keydown']) document.addEventListener(t, firstGesture, true);
  // Every later tap: wake an interrupted AudioContext and retry a refused music play() (batch 18 fix 3).
  for (const t of ['pointerdown', 'touchend']) document.addEventListener(t, () => music?.onGesture(), true);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') snack.intent('hidden');
  });
  requestAnimationFrame(loop);
}
