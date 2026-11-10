/**
 * pose-landmarker-loader.js — stub for task 1.1.
 *
 * Full implementation is task 3.1.
 *
 * Model asset:
 *   pose_landmarker_lite.task (float16) will be loaded from the MediaPipe CDN:
 *   https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task
 *
 *   This is the only outbound network request the app makes at startup.
 *   It carries no user data — it is a static model file fetch (Requirement 1.7, 7.1).
 */

// Placeholder — replaced in task 3.1
export const PoseLandmarkerLoader = {
  /** @type {((fraction: number) => void) | null} */
  _progressCallback: null,

  /**
   * onProgress — register a callback that receives a fraction (0–1).
   * @param {(fraction: number) => void} callback
   */
  onProgress(callback) {
    this._progressCallback = callback;
  },

  /**
   * load — returns a Promise that will resolve to a PoseLandmarker instance.
   * Currently a stub; replaced in task 3.1.
   * @returns {Promise<null>}
   */
  load() {
    return new Promise((_resolve, reject) => {
      reject(new Error('PoseLandmarkerLoader not yet implemented (task 3.1)'));
    });
  },
};
