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
 *   PoseLandmarkerLoader   — MediaPipe model loader stub        (task 3.1)
 *   CameraManager          — getUserMedia + stream lifecycle    (task 2.1)
 *   EMASmoother            — per-landmark EMA filter            (task 4.1)
 *   PhaseController        — phase routing + advancement        (task 5.3)
 */

import { Config } from './config.js';                             // task 1.1
import { PoseLandmarkerLoader } from './pose-landmarker-loader.js'; // stub → task 3.1

// ─── DOM refs ────────────────────────────────────────────────────────────────

const statusBar = document.getElementById('status-bar');

// ─── Minimal status helper (used before DisplayLayer is wired) ────────────────

/**
 * setStatus — writes phase + optional detail to #status-bar.
 * Large text visible from 2 m without opening DevTools.
 *
 * @param {string} phase   - current phase name
 * @param {string} [detail] - optional coach message or error
 */
function setStatus(phase, detail) {
  statusBar.textContent = detail ? `${phase}\n${detail}` : phase;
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

  let poseLandmarker = null;
  try {
    poseLandmarker = await PoseLandmarkerLoader.load();
    console.info('[main] PoseLandmarker ready');
    setStatus('loading', 'Model ready — camera next');
  } catch (err) {
    // PoseLandmarkerLoader is still a stub; log and continue so the scaffolding
    // can be tested end-to-end without the real model.
    console.warn('[main] PoseLandmarkerLoader stub error (expected until task 3.1):', err.message);
    setStatus('loading', 'Pose model stub — awaiting task 3.1');
  }

  // ── Placeholder: remaining components will be wired in subsequent tasks. ──
  //
  // task 2.1  → CameraManager.start()
  // task 4.1  → EMASmoother
  // task 5.3  → PhaseController + rAF loop
  //
  // For now, update the status bar to confirm init() ran successfully.
  setStatus('loading', 'Init complete — components wired in later tasks');
}
