/**
 * form-checker.js — Tracks knees-caving-in events during the lowering phase
 * of a candidate rep and provides a per-rep form tag.
 *
 * DOM rule: does NOT write to #status-bar directly.
 *   Uses setCoach() from status-bus.js; main.js renders it once per frame.
 *
 * Requirements: 5.1, 5.3, 5.4
 */

import { Config } from './config.js';
import { setCoach } from './status-bus.js';
import { MSG } from './messages.js';

export const FormChecker = {
  /** @type {boolean} True if a knees-caving-in event occurred during the current rep. */
  _cavedIn: false,

  /**
   * onFrame — called by RepCounter on every frame.
   * Only performs the knee-width check during the lowering (descending) phase.
   *
   * @param {Array}  smoothedLandmarks  - EMA-smoothed NormalizedLandmark array (length >= 27)
   * @param {object} baseline           - CalibrationBaseline
   * @param {object} repState           - current RepState (see rep-counter.js)
   */
  onFrame(smoothedLandmarks, baseline, repState) {
    // Only check during the descending (lowering) phase.
    if (repState.phase !== 'descending') return;

    const hip23  = smoothedLandmarks[23];
    const hip24  = smoothedLandmarks[24];
    const knee25 = smoothedLandmarks[25];
    const knee26 = smoothedLandmarks[26];

    // Guard: skip if any landmark is missing.
    if (!hip23 || !hip24 || !knee25 || !knee26) return;

    const hipWidth  = Math.abs(hip23.x - hip24.x);
    // Guard: avoid divide-by-zero when hips are obscured or very close.
    if (hipWidth <= 0) return;

    const kneeWidth      = Math.abs(knee25.x - knee26.x);
    const kneeWidthRatio = kneeWidth / hipWidth;

    if (kneeWidthRatio < Config.kneeWidthThreshold * baseline.standingKneeWidthRatio) {
      this._cavedIn = true;
      setCoach(MSG.KNEES_OUT);
    }
  },

  /**
   * getRepTag — returns the form tag for the completed rep.
   * Call this before reset() when a rep finalises.
   *
   * @returns {"Good" | "Knees caved in"}
   */
  getRepTag() {
    return this._cavedIn ? 'Knees caved in' : 'Good';
  },

  /**
   * reset — clears state for the next candidate rep.
   * Called by RepCounter at the start of each new candidate rep.
   */
  reset() {
    this._cavedIn = false;
  },
};
