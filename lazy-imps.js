/**
 * lazy-imps.js: imps that appear when the user stops moving (owner, 2026-11-25). Pure, like
 * small-demons.js. Display and HP only; they never change how Units are counted.
 *
 * state = { imps: number, lastSpawnMs: number | null }
 * - step(): while Running, if no Unit for more than LAZY_IMP_AFTER_MS, one imp appears, at most one per
 *   LAZY_IMP_EVERY_MS, at most LAZY_IMP_MAX.
 * - hit(): a counted Unit first knocks out one imp ({ absorbed: true }); only with no imps left does it
 *   reach the demon ({ absorbed: false }).
 * - clear(): Segment end, rest or pause: every imp leaves silently.
 */
import { LAZY_IMP_AFTER_MS, LAZY_IMP_EVERY_MS, LAZY_IMP_MAX } from './snack-constants.js';

export function createLazyImps() {
  return { imps: 0, lastSpawnMs: null };
}

/** @returns {{ state, spawned: boolean }} */
export function stepLazyImps(state, { nowMs, lastUnitMs }) {
  const idle = nowMs - lastUnitMs > LAZY_IMP_AFTER_MS;
  const spacing = state.lastSpawnMs === null || nowMs - state.lastSpawnMs >= LAZY_IMP_EVERY_MS;
  if (idle && spacing && state.imps < LAZY_IMP_MAX) {
    return { state: { imps: state.imps + 1, lastSpawnMs: nowMs }, spawned: true };
  }
  return { state, spawned: false };
}

/** @returns {{ state, absorbed: boolean }} */
export function hitLazyImps(state) {
  if (state.imps > 0) return { state: { ...state, imps: state.imps - 1 }, absorbed: true };
  return { state, absorbed: false };
}

export function clearLazyImps() {
  return createLazyImps();
}
