/**
 * duo-calibration.js: a standing calibration per Duet player (palanquin-duet Requirement 3.1). Pure.
 * Visible and standing still for 1.5 s (boss's test 2026-11-29); the frames of that still window
 * give the same baseline fields the squat counter reads (as CalibrationEngine does for one player).
 */
export const DUO_STILL_MS = 1500;
const STILL_MOVE = 0.03; // hip midpoint may move this much (normalised) and still count as still
export function createDuoCalib() {
  return { since: null, anchorY: null, frames: [], baseline: null };
}
/** visible = this player is a real person in view (duo.js isPerson). Returns the new state; `baseline` is set when done. */
export function stepDuoCalib(s, lm, visible, nowMs) {
  if (s.baseline) return s;
  if (!visible || !lm) return createDuoCalib();
  const hipY = (lm[23].y + lm[24].y) / 2;
  const kneeY = (lm[25].y + lm[26].y) / 2;
  if (s.since === null || Math.abs(hipY - s.anchorY) > STILL_MOVE) {
    return { ...createDuoCalib(), since: nowMs, anchorY: hipY };
  }
  const hipW = Math.abs(lm[23].x - lm[24].x);
  const frames = [...s.frames, { dist: kneeY - hipY, ratio: hipW > 0 ? Math.abs(lm[25].x - lm[26].x) / hipW : 0, hipY, hipW }];
  if (nowMs - s.since < DUO_STILL_MS) return { ...s, frames };
  const mean = (k) => frames.reduce((a, f) => a + f[k], 0) / frames.length;
  const d = mean('dist');
  if (!(d > 0)) return createDuoCalib();
  return {
    ...s,
    frames,
    baseline: {
      standingHipKneeDistance: d, hipToKneeLength: d, standingKneeWidthRatio: mean('ratio'),
      standingHipY: mean('hipY'), standingHipWidth: mean('hipW'), standingTorsoLength: null,
    },
  };
}
