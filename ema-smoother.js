/**
 * ema-smoother.js — per-landmark exponential moving average filter.
 *
 * Applies EMA to each landmark's x, y, and visibility independently:
 *   smoothed = alpha * raw + (1 − alpha) * prev
 *
 * alpha is read from Config at call time so changes via the Debug panel
 * take effect immediately without a reload.
 *
 * Requirements: 3.3, 4.1
 */

import { Config } from './config.js';

export const EMASmoother = {
  /**
   * @private
   * Map<number, { x: number, y: number, visibility: number }>
   * Keyed by landmark index; holds the previous smoothed values.
   */
  _state: new Map(),

  /**
   * smooth — apply EMA to a raw landmarks array and return a new smoothed array.
   *
   * On the very first frame (no prior state for a given index), the raw value
   * is used as-is and stored as the initial state.  This means the first frame's
   * output equals its input — no history yet, so no smoothing occurs yet.
   *
   * @param {Array<{ x: number, y: number, visibility: number }>} rawLandmarks
   * @returns {Array<{ x: number, y: number, visibility: number }>}
   */
  smooth(rawLandmarks) {
    const alpha = Config.emaAlpha;
    const oneMinusAlpha = 1 - alpha;

    return rawLandmarks.map((raw, index) => {
      const prev = this._state.get(index);

      let sx, sy, sv;

      if (prev === undefined) {
        // First frame: initialise state from raw values, no smoothing applied.
        sx = raw.x;
        sy = raw.y;
        sv = raw.visibility ?? 0;
      } else {
        // Subsequent frames: apply EMA formula.
        sx = alpha * raw.x          + oneMinusAlpha * prev.x;
        sy = alpha * raw.y          + oneMinusAlpha * prev.y;
        sv = alpha * (raw.visibility ?? 0) + oneMinusAlpha * prev.visibility;
      }

      // Store current smoothed values for the next frame.
      this._state.set(index, { x: sx, y: sy, visibility: sv });

      // Return a new object — do not mutate the input.
      return { ...raw, x: sx, y: sy, visibility: sv };
    });
  },

  /**
   * reset — clear all stored EMA state.
   * Call this when re-entering a phase (e.g. returning to Pre-Check after
   * a failed calibration) so stale history from the previous phase does not
   * bleed into the new one.
   */
  reset() {
    this._state.clear();
  },
};
