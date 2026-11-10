import { Config } from './config.js';

/**
 * VisibilityGuard — pure utility that checks whether the four key pose
 * landmarks (hips 23/24, knees 25/26) are all sufficiently visible.
 *
 * No state is held here; every call is side-effect-free.
 */
export const VisibilityGuard = {
  /**
   * Returns true iff landmarks at indices 23, 24, 25, and 26 all have
   * a visibility score >= threshold.
   *
   * @param {Array}  landmarks  - Array of NormalizedLandmark objects (must have length >= 27).
   * @param {number} [threshold] - Minimum visibility score (0–1). Defaults to Config.visibilityMin.
   * @returns {boolean}
   */
  allVisible(landmarks, threshold = Config.visibilityMin) {
    // Guard: array must contain index 26
    if (!landmarks || landmarks.length < 27) return false;

    const INDICES = [23, 24, 25, 26];
    return INDICES.every(i => (landmarks[i].visibility ?? 0) >= threshold);
  },
};
