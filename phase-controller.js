/**
 * phase-controller.js — linear phase routing for the squat counter pipeline.
 *
 * Phase flow:
 *   loading → precheck → calibration → counting
 *
 * Phase handlers (PreCheckHandler, CalibrationEngine, RepCounter, FormChecker)
 * are registered via setHandlers() once their modules are created. Until then,
 * onFrame() is a safe no-op.
 *
 * Requirements: 2.1, 3.6, 4.2
 */

/** @type {HTMLElement | null} */
const statusBar = document.getElementById('status-bar');

/**
 * Write the current phase (and optional detail) to #status-bar.
 * This is a temporary substitute for DisplayLayer (task 12).
 *
 * @param {string} phase
 * @param {string} [detail]
 */
function writeStatus(phase, detail) {
  if (!statusBar) return;
  statusBar.textContent = detail ? `${phase}\n${detail}` : phase;
}

export const PhaseController = {
  /**
   * @type {"loading" | "precheck" | "calibration" | "counting"}
   */
  currentPhase: 'loading',

  /**
   * Registered phase handlers. Each value must expose an `onFrame(landmarks)` method.
   * Populated by setHandlers(); until then, every slot is null.
   *
   * @type {{ precheck: object|null, calibration: object|null, counting: object|null }}
   */
  _handlers: {
    precheck: null,
    calibration: null,
    counting: null,
  },

  /**
   * CalibrationBaseline — null until CalibrationEngine calls setBaseline().
   * Passed to RepCounter and FormChecker by CalibrationEngine / task 7.
   *
   * @type {object | null}
   */
  baseline: null,

  // ─── Public API ────────────────────────────────────────────────────────────

  /**
   * Register handlers for the three non-loading phases.
   * Each handler must expose an `onFrame(smoothedLandmarks)` method.
   *
   * @param {{ precheck?: object, calibration?: object, counting?: object }} handlers
   */
  setHandlers(handlers) {
    if (handlers.precheck)    this._handlers.precheck    = handlers.precheck;
    if (handlers.calibration) this._handlers.calibration = handlers.calibration;
    if (handlers.counting)    this._handlers.counting    = handlers.counting;
  },

  /**
   * Called by CalibrationEngine on success (task 7.2).
   * Stores the baseline so RepCounter and FormChecker can read it.
   *
   * @param {object} baseline — CalibrationBaseline as defined in design.md
   */
  setBaseline(baseline) {
    this.baseline = baseline;
    console.info('[PhaseController] baseline set:', baseline);
  },

  /**
   * onFrame — route each smoothed-landmark frame to the active phase handler.
   * No-ops silently if no handler is registered for the current phase.
   *
   * @param {Array<{ x: number, y: number, visibility: number }>} smoothedLandmarks
   */
  onFrame(smoothedLandmarks) {
    const handler = this._handlers[this.currentPhase];
    if (handler && typeof handler.onFrame === 'function') {
      handler.onFrame(smoothedLandmarks);
    }
  },

  /**
   * advance — transition to a new phase and update #status-bar.
   * Logs the transition to console for developer visibility.
   *
   * @param {"loading" | "precheck" | "calibration" | "counting"} nextPhase
   */
  advance(nextPhase) {
    const prevPhase = this.currentPhase;
    this.currentPhase = nextPhase;
    console.info(`[PhaseController] ${prevPhase} → ${nextPhase}`);
    writeStatus(nextPhase);
  },
};
