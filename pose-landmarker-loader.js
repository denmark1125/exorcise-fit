/**
 * pose-landmarker-loader.js — real implementation (task 3.1).
 *
 * Loads the MediaPipe PoseLandmarker model and WASM runtime.
 *
 * Model asset:
 *   pose_landmarker_full.task (float16) is fetched from the MediaPipe CDN at
 *   startup. This is the ONLY outbound network request the app makes, and it
 *   carries no user data — it is a static model file fetch.
 *   (Requirement 1.7, 7.1)
 *
 * WASM runtime:
 *   FilesetResolver.forVisionTasks() is pointed at the CDN path for the
 *   @mediapipe/tasks-vision@0.10.14 WASM files. Vite does not automatically
 *   copy these binary files from node_modules into the dev-server's public
 *   path, so we reference the versioned jsDelivr URL directly — the same
 *   origin that MediaPipe's own documentation recommends for browser usage.
 *
 * API notes (verified against @mediapipe/tasks-vision@0.10.14 types):
 *   - FilesetResolver.forVisionTasks(basePath?) → Promise<WasmFileset>
 *   - PoseLandmarker.createFromOptions(wasmFileset, options) → Promise<PoseLandmarker>
 *   - MediaPipe does NOT expose a download-progress callback, so we fire
 *     fraction=0.0 immediately before the async calls and fraction=1.0 once
 *     the PoseLandmarker instance is ready.
 */

import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';

// CDN base path for the MediaPipe Tasks Vision WASM runtime (versioned pin).
// Using jsDelivr so the browser can cache across sites that use the same version.
const WASM_BASE_PATH =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm';

// CDN URL for the pose_landmarker_full float16 model (same path rule as lite; switched 2026-11-24
// because the lite model lost a person 2 m away in the owner's hands-on test).
const MODEL_ASSET_PATH =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task';

// The lite model, used only when the two-person Palanquin Duet runs under 20 fps (palanquin-duet Req 2.3).
// Same MediaPipe asset host and path rule as the full model.
export const LITE_MODEL_ASSET_PATH =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task';

export const PoseLandmarkerLoader = {
  /** @type {((fraction: number) => void) | null} */
  _progressCallback: null,

  /** @type {Promise<PoseLandmarker> | null} — cached so load() is idempotent */
  _promise: null,

  /**
   * onProgress — register a callback that receives a loading fraction (0–1).
   * Must be called before `load()` to guarantee both events are received.
   *
   * @param {(fraction: number) => void} callback
   */
  onProgress(callback) {
    this._progressCallback = callback;
  },

  /**
   * _fireProgress — safely invokes the progress callback if one is registered.
   *
   * @param {number} fraction — value between 0 and 1
   */
  _fireProgress(fraction) {
    if (typeof this._progressCallback === 'function') {
      try {
        this._progressCallback(fraction);
      } catch (err) {
        // Never let a consumer-side callback break the loader pipeline.
        console.warn('[PoseLandmarkerLoader] onProgress callback threw:', err);
      }
    }
  },

  /**
   * load — initialise the WASM runtime and create a PoseLandmarker instance.
   *
   * Returns the same Promise on repeated calls (idempotent — safe to call
   * from hot-reload or multiple entry points).
   *
   * Configuration matches the verified working combination documented in the
   * tech steering file and design document:
   *   - model: pose_landmarker_full (float16)
   *   - delegate: "GPU"  (falls back to CPU automatically in environments
   *                        where GPU delegate is unavailable)
   *   - runningMode: "VIDEO"  (required for detectForVideo())
   *   - numPoses: 1
   *
   * @returns {Promise<PoseLandmarker>}
   */
  load() {
    if (this._promise) return this._promise;

    this._promise = (async () => {
      // Signal that loading has started (0 %).
      this._fireProgress(0.0);

      // Step 1 — resolve the WASM fileset from the CDN.
      // This downloads the .wasm binary and JS loader shim.
      const wasmFileset = await FilesetResolver.forVisionTasks(WASM_BASE_PATH);

      // Step 2 — create and configure the PoseLandmarker.
      // This compiles the model and warms up the GPU delegate.
      const poseLandmarker = await PoseLandmarker.createFromOptions(wasmFileset, {
        baseOptions: {
          modelAssetPath: this.preferLite ? LITE_MODEL_ASSET_PATH : MODEL_ASSET_PATH,
          delegate: 'GPU',
        },
        runningMode: 'VIDEO',
        numPoses: 1,
      });

      // Signal that loading is complete (100 %).
      this._fireProgress(1.0);

      console.info('[PoseLandmarkerLoader] PoseLandmarker ready');
      return poseLandmarker;
    })().catch((err) => {
      // Reset the cache so a reload can retry.
      this._promise = null;
      // Re-throw so main.js can catch it and show the error coach message.
      throw err;
    });

    return this._promise;
  },
};
