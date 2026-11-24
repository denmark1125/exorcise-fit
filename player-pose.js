/**
 * player-pose.js: pure helpers for the on-screen Apprentice and the hit effects (UI mockup v2).
 * Display only: nothing here counts Units or changes a game rule.
 */
import { Config } from './config.js';

export const BLEND_ALPHA = 0.25; // smoothing per pose frame
export const COMBO_RESET_MS = 4000;

/**
 * Squat depth as 0..1: depth ratio at the Up threshold (0.88, standing) -> 0,
 * at the Down threshold (0.60, bottom) -> 1, clamped. Junk input -> 0.
 */
export function depthToBlend(depthRatio, up = Config.upThreshold, down = Config.downThreshold) {
  if (typeof depthRatio !== 'number' || !Number.isFinite(depthRatio) || !(up > down)) return 0;
  return Math.min(1, Math.max(0, (up - depthRatio) / (up - down)));
}

/** Exponential smoothing toward the new value. */
export function smoothBlend(prev, next, alpha = BLEND_ALPHA) {
  if (typeof prev !== 'number' || !Number.isFinite(prev)) return next;
  return prev + alpha * (next - prev);
}

/** Combo: grows by one per counted Unit, back to 0 after COMBO_RESET_MS without a new one. */
export function createCombo() {
  return { count: 0, lastMs: null };
}

export function comboHit(state, nowMs) {
  const alive = state.lastMs !== null && nowMs - state.lastMs < COMBO_RESET_MS;
  return { count: alive ? state.count + 1 : 1, lastMs: nowMs };
}

export function comboValue(state, nowMs) {
  return state.lastMs !== null && nowMs - state.lastMs < COMBO_RESET_MS ? state.count : 0;
}
