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

export const CountingHandler = {
  /** @type {boolean} True while counting is paused due to low-visibility landmarks. */
  _paused: false,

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
        setCoach("I can't see your knees — step back a little.");
      }
      return;
    }

    // Landmarks visible — resume if we were paused.
    if (this._paused) {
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
    RepCounter.reset();
    FormChecker.reset();
  },
};
