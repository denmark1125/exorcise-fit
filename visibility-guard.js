import { Config } from './config.js';

/**
 * VisibilityGuard — pure utility that checks whether the four key pose
 * landmarks (hips 23/24, knees 25/26) are all sufficiently visible.
 *
 * No state is held here; every call is side-effect-free.
 */
/** How far inside the image edge a landmark must be to count as in the frame (normalised). */
export const FRAME_MARGIN = 0.01;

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

  /**
   * Shoulders (11, 12), hips (23, 24) and knees (25, 26) all visible: the body Pre-Check and
   * Calibration need (batch 22). Ankles are not required.
   */
  shoulderToKnee(landmarks, threshold = Config.visibilityMin, { inFrame = true } = {}) {
    if (!landmarks || landmarks.length < 27) return false;
    if (!inFrame) return [11, 12, 23, 24, 25, 26].every((i) => (landmarks[i]?.visibility ?? 0) >= threshold);
    // Batch 22 fix 2: MediaPipe still returns points for body parts outside the image, often with
    // visibility above 0.5 (the owner's video: shoulders above the frame passed). Each point must
    // also lie inside the frame, with a small margin.
    const M = FRAME_MARGIN;
    return [11, 12, 23, 24, 25, 26].every((i) => {
      const p = landmarks[i];
      return !!p && (p.visibility ?? 0) >= threshold && p.x >= M && p.x <= 1 - M && p.y >= M && p.y <= 1 - M;
    });
  },

  /** Both ankles (27, 28) visible; only used for a one-time hint. */
  anklesVisible(landmarks, threshold = Config.visibilityMin) {
    if (!landmarks || landmarks.length < 29) return false;
    return [27, 28].every((i) => (landmarks[i]?.visibility ?? 0) >= threshold);
  },
};
