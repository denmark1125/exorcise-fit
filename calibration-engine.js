/**
 * calibration-engine.js — Phase handler for the Calibration phase.
 *
 * Phase flow:
 *   idle → countdown (5 s) → sampling (2 s) → done
 *
 * On completion, computes the CalibrationBaseline and either:
 *   (a) advances to "counting" on success, or
 *   (b) restarts "precheck" if too many frames had low-visibility landmarks.
 *
 * The incoming landmarks are already EMA-smoothed by EMASmoother in main.js;
 * CalibrationEngine does NOT apply a second EMA pass.
 *
 * Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6
 */

import { Config } from './config.js';
import { VisibilityGuard } from './visibility-guard.js';
import { PhaseController } from './phase-controller.js';
import { PreCheckHandler } from './pre-check-handler.js';

/** Duration of the countdown phase in milliseconds. */
const COUNTDOWN_DURATION_MS = 5000;

/** Duration of the sampling window in milliseconds. */
const SAMPLING_DURATION_MS = 2000;

/** @type {HTMLElement | null} */
const statusBar = document.getElementById('status-bar');

/**
 * Write a message to #status-bar.
 * This is the primary output channel until DisplayLayer is wired (task 12).
 *
 * @param {string} message
 */
function writeStatus(message) {
  if (statusBar) statusBar.textContent = message;
}

export const CalibrationEngine = {
  /**
   * @type {"idle" | "countdown" | "sampling" | "done"}
   */
  _phase: 'idle',

  /**
   * Timestamp (ms) when the current sub-phase started.
   * @type {number | null}
   */
  _startMs: null,

  /**
   * Per-frame data collected during the sampling window.
   * Each entry: { hipKneeDist, kneeWidthRatio, hipY, allVisible }
   * @type {Array<{ hipKneeDist: number, kneeWidthRatio: number, hipY: number, allVisible: boolean }>}
   */
  _frames: [],

  /**
   * The last countdown second displayed, used to avoid redundant writes to #status-bar.
   * @type {number | null}
   */
  _lastDisplayedSecond: null,

  // ─── Public API ────────────────────────────────────────────────────────────

  /**
   * reset — clear all state so the engine is ready for a fresh entry into calibration.
   * Called when re-entering the calibration phase (e.g. after a failed attempt).
   */
  reset() {
    this._phase = 'idle';
    this._startMs = null;
    this._frames = [];
    this._lastDisplayedSecond = null;
  },

  /**
   * onFrame — driven by PhaseController on every rAF frame while in the
   * "calibration" phase. Landmarks are already EMA-smoothed.
   *
   * @param {Array<{ x: number, y: number, visibility: number }>} smoothedLandmarks
   */
  onFrame(smoothedLandmarks) {
    const now = performance.now();

    // ── Transition from idle to countdown on the very first call ──────────────
    if (this._phase === 'idle') {
      this._phase = 'countdown';
      this._startMs = now;
      this._lastDisplayedSecond = null;
      // Show "Get ready… 5" immediately on the first frame.
      writeStatus('Get ready… 5');
      this._lastDisplayedSecond = 5;
      return;
    }

    // ── Countdown phase (5 seconds) ───────────────────────────────────────────
    if (this._phase === 'countdown') {
      const elapsed = now - this._startMs;

      if (elapsed >= COUNTDOWN_DURATION_MS) {
        // Countdown complete — start sampling.
        this._phase = 'sampling';
        this._startMs = now;
        this._frames = [];
        this._lastDisplayedSecond = null;
        writeStatus('Hold still…');
        return;
      }

      // Compute the second label: 5 → 4 → 3 → 2 → 1
      // secondsRemaining rounds up so that "5" shows from 0 ms and "1" shows at ~4 s.
      const secondsRemaining = Math.ceil((COUNTDOWN_DURATION_MS - elapsed) / 1000);

      if (secondsRemaining !== this._lastDisplayedSecond) {
        writeStatus(`Get ready… ${secondsRemaining}`);
        this._lastDisplayedSecond = secondsRemaining;
      }

      return;
    }

    // ── Sampling phase (2 seconds) ────────────────────────────────────────────
    if (this._phase === 'sampling') {
      const elapsed = now - this._startMs;

      // Collect this frame's measurements.
      const frame = this._measureFrame(smoothedLandmarks);
      this._frames.push(frame);

      if (elapsed >= SAMPLING_DURATION_MS) {
        // Sampling window complete — compute baseline and validate.
        this._phase = 'done';
        this._finalize();
      }

      return;
    }

    // 'done' — no further action; PhaseController will stop routing frames here.
  },

  // ─── Private helpers ───────────────────────────────────────────────────────

  /**
   * _measureFrame — extract per-frame metrics from smoothed landmarks.
   * Landmarks 23/24 = hips, 25/26 = knees.
   *
   * In normalised coordinates, y increases downward, so:
   *   hipKneeDist = kneeY − hipY  (positive when knees are below hips)
   *
   * @param {Array<{ x: number, y: number, visibility: number }>} lm
   * @returns {{ hipKneeDist: number, kneeWidthRatio: number, hipY: number, allVisible: boolean }}
   */
  _measureFrame(lm) {
    const hip23 = lm[23];
    const hip24 = lm[24];
    const knee25 = lm[25];
    const knee26 = lm[26];

    // Midpoints
    const hipY  = (hip23.y  + hip24.y)  / 2;
    const kneeY = (knee25.y + knee26.y) / 2;

    // Vertical hip-to-knee distance (normalised coords, positive downward)
    const hipKneeDist = kneeY - hipY;

    // Knee width relative to hip width
    const hipWidth  = Math.abs(hip23.x  - hip24.x);
    const kneeWidth = Math.abs(knee25.x - knee26.x);
    // Guard against division by zero if the user is facing perfectly sideways.
    const kneeWidthRatio = hipWidth > 0 ? kneeWidth / hipWidth : 0;

    // Visibility check using VisibilityGuard
    const allVisible = VisibilityGuard.allVisible(lm);

    return { hipKneeDist, kneeWidthRatio, hipY, allVisible };
  },

  /**
   * _finalize — called after the sampling window closes.
   * Validates visibility, computes the baseline, and advances the phase.
   */
  _finalize() {
    const frames = this._frames;
    const totalFrames = frames.length;

    if (totalFrames === 0) {
      // No frames at all (should not happen, but guard anyway).
      this._restartPreCheck();
      return;
    }

    // Count how many frames had any required landmark below the visibility threshold.
    const lowVisFrames = frames.filter(f => !f.allVisible).length;
    const lowVisFraction = lowVisFrames / totalFrames;

    // Requirement 3.5: if more than half the frames had low-visibility landmarks, restart.
    if (lowVisFraction > 0.5) {
      this._restartPreCheck();
      return;
    }

    // Compute arithmetic means across all collected frames.
    let sumHipKneeDist   = 0;
    let sumKneeWidthRatio = 0;
    let sumHipY           = 0;

    for (const f of frames) {
      sumHipKneeDist    += f.hipKneeDist;
      sumKneeWidthRatio += f.kneeWidthRatio;
      sumHipY           += f.hipY;
    }

    const standingHipKneeDistance = sumHipKneeDist   / totalFrames;
    const standingKneeWidthRatio  = sumKneeWidthRatio / totalFrames;
    const standingHipY            = sumHipY           / totalFrames;

    /** @type {import('./phase-controller.js').CalibrationBaseline} */
    const baseline = {
      standingHipKneeDistance,
      standingKneeWidthRatio,
      standingHipY,
      hipToKneeLength: standingHipKneeDistance, // alias used by RepCounter
    };

    console.info('[CalibrationEngine] baseline:', baseline);

    // Store baseline and advance to counting.
    PhaseController.setBaseline(baseline);
    PhaseController.advance('counting');
    writeStatus('Calibration done! Starting…');
  },

  /**
   * _restartPreCheck — called when the sampling window had too many low-visibility frames.
   * Resets this engine, resets PreCheckHandler, and returns to the precheck phase.
   */
  _restartPreCheck() {
    console.warn('[CalibrationEngine] Low visibility — restarting Pre-Check');
    writeStatus("Couldn't get a clear reading — step back a little and we'll try again.");
    this.reset();
    PreCheckHandler.reset();
    PhaseController.advance('precheck');
  },
};
