/**
 * counting-handler.js — Phase handler for the Rep-Counting phase.
 *
 * Wraps RepCounter + FormChecker for the counting phase.
 * Also handles visibility pausing (Requirements 5.5, 5.6).
 *
 * DOM rule: does NOT write to #status-bar directly.
 *   Uses setCoach() from status-bus.js; main.js renders it once per frame.
 *
 * Requirements: 5.5, 5.6
 */

import { VisibilityGuard } from './visibility-guard.js';
import { RepCounter } from './rep-counter.js';
import { FormChecker } from './form-checker.js';
import { PhaseController } from './phase-controller.js';
import { setCoach } from './status-bus.js';
import { MSG } from './messages.js';
import { Config } from './config.js';

export const CountingHandler = {
  /** @type {boolean} True while counting is paused due to low-visibility landmarks. */
  _paused: false,

  /** @type {number} performance.now() when the current pause began. */
  _pauseStartMs: 0,

  /** @type {boolean} True once the current pause has already voided a rep. */
  _aborted: false,

  /**
   * onFrame — called every frame during the counting phase.
   *
   * @param {Array} smoothedLandmarks - EMA-smoothed NormalizedLandmark array
   */
  onFrame(smoothedLandmarks) {
    const timestamp = performance.now();
    const baseline  = PhaseController.baseline;
    if (!baseline) return;

    if (!VisibilityGuard.allVisible(smoothedLandmarks)) {
      if (!this._paused) {
        this._paused = true;
        this._pauseStartMs = timestamp;
        this._aborted = false;
        setCoach(MSG.CANT_SEE_KNEES);
      }
      // Hidden for more than maxPauseMs with a rep in progress: void that rep (once).
      if (!this._aborted && timestamp - this._pauseStartMs > Config.maxPauseMs) {
        this._aborted = true;
        RepCounter.abortCandidate();
      }
      return;
    }

    // Landmarks visible — resume if we were paused.
    if (this._paused) {
      // Frames may have stalled during the gap; check the total gap on resume too.
      if (!this._aborted && timestamp - this._pauseStartMs > Config.maxPauseMs) {
        this._aborted = true;
        RepCounter.abortCandidate();
      }
      this._paused = false;
      setCoach('');
    }

    RepCounter.onFrame(smoothedLandmarks, baseline, timestamp);
  },

  /**
   * reset — resets internal pause state and all counting sub-components.
   * Called when recalibrating or restarting the session.
   */
  reset() {
    this._paused = false;
    this._pauseStartMs = 0;
    this._aborted = false;
    RepCounter.reset();
    FormChecker.reset();
  },
};
