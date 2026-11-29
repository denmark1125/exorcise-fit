/**
 * pre-check-handler.js — Phase handler for the Pre-Check phase.
 *
 * DOM rule: does NOT write to #status-bar directly.
 *   Uses setCoach() from status-bus.js; main.js renders it once per frame.
 *
 * Batch 22 (Requirement 27): the body is accepted only when the shoulders, hips and knees are all
 * in view (ankles optional). If the ankles are missing a hint shows once, without delaying anything.
 *
 * Requirements: 2.1, 2.2, 2.3, 2.4
 */
import { VisibilityGuard } from './visibility-guard.js';
import { PhaseController } from './phase-controller.js';
import { setCoach } from './status-bus.js';
import { MSG } from './messages.js';

/** Minimum continuous high-visibility duration before advancing (ms). */
const REQUIRED_VISIBLE_MS = 1000;

/** The ankles hint is shown once per page load. */
let anklesHinted = false;

export const PreCheckHandler = {
  /** @type {number | null} */
  visibleSince: null,

  onFrame(smoothedLandmarks) {
    if (!VisibilityGuard.allVisible(smoothedLandmarks)) {
      // Hips or knees missing: the existing message.
      this.visibleSince = null;
      setCoach(MSG.CANT_SEE_KNEES);
      return;
    }
    if (!VisibilityGuard.shoulderToKnee(smoothedLandmarks)) {
      // Hips and knees are there but a shoulder is cut off: step back so shoulders and knees both fit.
      this.visibleSince = null;
      setCoach(MSG.STEP_BACK_SHOULDERS);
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
      // The ankles hint takes the place of the 1-second hold message, once per page load (it never blocks).
      if (this.visibleSince === now && !anklesHinted && !VisibilityGuard.anklesVisible(smoothedLandmarks)) {
        anklesHinted = true;
        this._hintThisHold = true;
      }
      if (this._hintThisHold) setCoach(MSG.ANKLES_HINT);
      else setCoach(MSG.STEP_BACK);
    }
  },

  /** True while the one-time ankles hint is on screen during this 1-second hold. */
  _hintThisHold: false,

  reset() {
    this.visibleSince = null;
    this._hintThisHold = false;
  },
};
