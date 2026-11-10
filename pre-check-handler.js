/**
 * pre-check-handler.js — Phase handler for the Pre-Check phase.
 *
 * DOM rule: does NOT write to #status-bar directly.
 *   Uses setCoach() from status-bus.js; main.js renders it once per frame.
 *
 * Requirements: 2.1, 2.2, 2.3, 2.4
 */

import { VisibilityGuard } from './visibility-guard.js';
import { PhaseController } from './phase-controller.js';
import { setCoach } from './status-bus.js';

/** Minimum continuous high-visibility duration before advancing (ms). */
const REQUIRED_VISIBLE_MS = 1000;

export const PreCheckHandler = {
  /** @type {number | null} */
  visibleSince: null,

  onFrame(smoothedLandmarks) {
    const allVisible = VisibilityGuard.allVisible(smoothedLandmarks);

    if (!allVisible) {
      this.visibleSince = null;
      setCoach("I can't see your knees — step back a little.");
      return;
    }

    const now = performance.now();
    if (this.visibleSince === null) {
      this.visibleSince = now;
    }

    const elapsed = now - this.visibleSince;

    if (elapsed >= REQUIRED_VISIBLE_MS) {
      this.visibleSince = null;
      PhaseController.advance('calibration');
      // CalibrationEngine will set its own coach message on first onFrame call.
    } else {
      setCoach('Step back until your whole body is in the frame.');
    }
  },

  reset() {
    this.visibleSince = null;
  },
};
