/**
 * pre-check-handler.js — Phase handler for the Pre-Check phase.
 *
 * Responsibility:
 *   Confirm that all four key pose landmarks (hips 23/24, knees 25/26) are
 *   continuously high-visibility for at least 1 second, then signal
 *   PhaseController to advance to "calibration".
 *
 * Requirements: 2.1, 2.2, 2.3, 2.4
 */

import { VisibilityGuard } from './visibility-guard.js';
import { PhaseController } from './phase-controller.js';

/** Minimum continuous high-visibility duration before advancing (ms). */
const REQUIRED_VISIBLE_MS = 1000;

/** @type {HTMLElement | null} */
const statusBar = document.getElementById('status-bar');

/**
 * Write a coach message to #status-bar.
 * This is the primary output channel until DisplayLayer is wired (task 12).
 *
 * @param {string} message
 */
function writeCoach(message) {
  if (statusBar) statusBar.textContent = message;
}

export const PreCheckHandler = {
  /**
   * Timestamp (from performance.now()) of the first frame in the current
   * unbroken run of all-visible landmarks. Null means visibility was lost
   * or we haven't seen any visible frame yet.
   *
   * @type {number | null}
   */
  visibleSince: null,

  /**
   * onFrame — called by PhaseController on every rAF frame while in the
   * "precheck" phase.
   *
   * @param {Array<{ x: number, y: number, visibility: number }>} smoothedLandmarks
   */
  onFrame(smoothedLandmarks) {
    const allVisible = VisibilityGuard.allVisible(smoothedLandmarks);

    if (!allVisible) {
      // Reset the continuous-visibility timer whenever any landmark is lost.
      this.visibleSince = null;
      writeCoach("I can't see your knees — step back a little.");
      return;
    }

    // All four landmarks are high-visibility.
    const now = performance.now();

    if (this.visibleSince === null) {
      // First frame of a new unbroken visible run — start the timer.
      this.visibleSince = now;
    }

    const elapsed = now - this.visibleSince;

    if (elapsed >= REQUIRED_VISIBLE_MS) {
      // 1 continuous second of full visibility — advance to calibration.
      // Reset state before handing off so re-entry is clean.
      this.visibleSince = null;
      PhaseController.advance('calibration');
    } else {
      // Still within the 1-second wait window.
      writeCoach('Step back until your whole body is in the frame.');
    }
  },

  /**
   * reset — clears the visibility timer.
   * Called when re-entering the Pre-Check phase (e.g. after a failed calibration).
   */
  reset() {
    this.visibleSince = null;
  },
};
