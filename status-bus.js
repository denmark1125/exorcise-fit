/**
 * status-bus.js — Single source of truth for the #status-bar coach message.
 *
 * Problem this solves:
 *   main.js's rAF loop previously called setStatus(phase) on every frame,
 *   overwriting any coach message written by phase handlers (PreCheckHandler,
 *   CalibrationEngine, etc.) because the loop runs after the handlers.
 *
 * Solution:
 *   Handlers call setCoach(msg) to store the latest message.
 *   main.js's loop calls getCoach() to read it, then renders
 *   "#phase\nmessage" once per frame — but only when the combined string
 *   has actually changed, to avoid unnecessary DOM writes.
 */

/** @type {string} */
let _coachMessage = '';

/**
 * setCoach — store a new coach message.
 * Called by PreCheckHandler, CalibrationEngine, PhaseController, etc.
 * Does NOT touch the DOM.
 *
 * @param {string} msg
 */
export function setCoach(msg) {
  _coachMessage = msg;
}

/**
 * getCoach — retrieve the current coach message.
 * Called by main.js's rAF loop to compose the #status-bar text.
 *
 * @returns {string}
 */
export function getCoach() {
  return _coachMessage;
}
