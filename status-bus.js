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
/** @type {'far'|'near'} */
let _coachDistance = 'far';
/**
 * setCoach — store a new coach message.
 * Accepts a messages.js entry {text, distance} or a plain string (treated as
 * 'far'). Does NOT touch the DOM.
 *
 * @param {string | {text: string, distance: 'far'|'near'}} msg
 */
export function setCoach(msg) {
  if (typeof msg === 'string') {
    _coachMessage = msg;
    _coachDistance = 'far';
  } else {
    _coachMessage = msg?.text ?? '';
    _coachDistance = msg?.distance === 'near' ? 'near' : 'far';
  }
}
/**
 * getCoach — retrieve the current coach message text.
 *
 * @returns {string}
 */
export function getCoach() {
  return _coachMessage;
}
/**
 * getCoachDistance — 'far' (read from 2 m) or 'near' (read at the phone).
 *
 * @returns {'far'|'near'}
 */
export function getCoachDistance() {
  return _coachDistance;
}
