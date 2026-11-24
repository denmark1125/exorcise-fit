/**
 * moves.js: which move the 'second' and 'lion' Segments run (Requirements 1.3, 4.6, 13.8, 14.1).
 *
 * chooseSecondMove() is the only reader of SECOND_MOVE. It returns 'punch' only when the constant says
 * 'punch' AND calibration recorded a torso length; otherwise 'sumo-hold', which needs hips and knees only.
 */
import { SECOND_MOVE, LION_ENABLED } from './snack-constants.js';

export function chooseSecondMove(constant = SECOND_MOVE, baseline = null) {
  const torso = baseline?.standingTorsoLength;
  if (typeof torso !== 'number' || !Number.isFinite(torso) || torso <= 0) return 'sumo-hold';
  return constant === 'punch' ? 'punch' : 'sumo-hold';
}

export function lionEnabled(constant = LION_ENABLED) {
  return constant === 'enabled';
}
