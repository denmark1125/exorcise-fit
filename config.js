/**
 * config.js — shared mutable configuration singleton.
 *
 * All threshold values are read at call-time by each component so that
 * changes made via the Debug panel take effect immediately without a reload.
 *
 * Threshold semantics:
 *   emaAlpha              — EMA smoothing factor (0 < alpha < 1); higher = more responsive
 *   downThreshold         — depth ratio below which the user is considered at squat bottom
 *   upThreshold           — depth ratio above which the user is considered standing
 *   minRepDurationMs      — minimum elapsed time (ms) for a candidate rep to be valid
 *   legLiftDivergence     — max allowed left/right depth-ratio divergence before leg-lift guard fires
 *   hipDescentThreshold   — min hip downward travel as a fraction of standing hip-to-knee length
 *   kneeWidthThreshold    — fraction of standing knee-width ratio below which knees-caving-in fires
 *   visibilityMin         — minimum landmark visibility score (0–1) to treat a landmark as visible
 *   maxPauseMs            — max time (ms) landmarks may be hidden mid-rep before the rep is voided
 */
export const Config = {
  // EMA smoother
  emaAlpha: 0.35,

  // Rep depth detection
  // Boss's iPhone test 2026-11-30 (only 8 reps counted in 2 min): a half squat (about 120° at the knee)
  // now counts; the old depth (0.60) is "deep" and needed for a Perfect.
  downThreshold: 0.75,
  deepThreshold: 0.60,
  upThreshold: 0.88,

  // Rep validity (both knees together and the minimum time stay; only the depth was relaxed)
  minRepDurationMs: 500,
  legLiftDivergence: 0.15,
  hipDescentThreshold: 0.15,

  // Form checking
  kneeWidthThreshold: 0.95,

  // Landmark visibility
  visibilityMin: 0.5,

  // Longest time (ms) hips/knees may be out of view mid-rep before the rep is voided.
  // A gap of exactly maxPauseMs is still tolerated; only longer gaps abort.
  maxPauseMs: 1000,
  // Low stance: depth ratio below this counts as low (Sumo hold, punches, lion steps; exorcism-snack Glossary).
  lowStanceThreshold: 0.80,
  // Snack mode: 1 shows the finished art, 0 shows plain colours (compare FPS, exorcism-snack Req 24.15).
  artEnabled: 1,
};
