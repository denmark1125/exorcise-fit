/**
 * phase-controller.js — linear phase routing for the squat counter pipeline.
 *
 * Phase flow:
 *   loading → precheck → calibration → counting
 *
 * DOM rule: PhaseController does NOT write to #status-bar.
 *   It calls setCoach() from status-bus.js when advancing phases.
 *   main.js's rAF loop is the single writer to #status-bar.
 *
 * Requirements: 2.1, 3.6, 4.2
 */

import { setCoach } from './status-bus.js';

export const PhaseController = {
  /** @type {"loading" | "precheck" | "calibration" | "counting"} */
  currentPhase: 'loading',

  /**
   * @type {{ precheck: object|null, calibration: object|null, counting: object|null }}
   */
  _handlers: {
    precheck:    null,
    calibration: null,
    counting:    null,
  },

  /** CalibrationBaseline — null until CalibrationEngine calls setBaseline(). */
  baseline: null,
  /** Video width / height. main.js sets it each frame; CalibrationEngine reads it. */
  aspect: 1,
  /** Back to the start of the pipeline (used by the snack app between Stops). */
  reset() {
    this.currentPhase = 'loading';
    this.baseline = null;
    setCoach('');
  },

  // ─── Public API ────────────────────────────────────────────────────────────

  setHandlers(handlers) {
    if (handlers.precheck)    this._handlers.precheck    = handlers.precheck;
    if (handlers.calibration) this._handlers.calibration = handlers.calibration;
    if (handlers.counting)    this._handlers.counting    = handlers.counting;
  },

  setBaseline(baseline) {
    this.baseline = baseline;
    console.info('[PhaseController] baseline set:', baseline);
  },

  onFrame(smoothedLandmarks) {
    const handler = this._handlers[this.currentPhase];
    if (handler && typeof handler.onFrame === 'function') {
      handler.onFrame(smoothedLandmarks);
    }
  },

  /**
   * advance — transition to a new phase.
   * Clears the coach message so the incoming handler's first message is clean.
   *
   * @param {"loading" | "precheck" | "calibration" | "counting"} nextPhase
   */
  advance(nextPhase) {
    const prevPhase = this.currentPhase;
    this.currentPhase = nextPhase;
    console.info(`[PhaseController] ${prevPhase} → ${nextPhase}`);
    // Clear coach message on phase transition; the new handler will set its own.
    setCoach('');
  },
};
