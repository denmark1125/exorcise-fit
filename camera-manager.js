/**
 * camera-manager.js — Manages front-camera access and stream lifecycle.
 *
 * Responsibilities:
 *   - Request getUserMedia with { facingMode: "user" }
 *   - Attach the stream to <video id="video"> and start playback
 *   - Expose a `state` property reflecting permission status
 *   - Release the stream on page hide / unload (Requirement 7.4)
 *
 * State values:
 *   "pending"  — start() not yet called
 *   "granted"  — stream is live and attached to the video element
 *   "denied"   — user blocked camera access (NotAllowedError)
 *   "error"    — any other failure
 */

export const CameraManager = (() => {
  /** @type {"pending" | "granted" | "denied" | "error"} */
  let _state = 'pending';

  /** @type {MediaStream | null} */
  let _stream = null;

  /** @type {HTMLVideoElement | null} */
  const _video = document.getElementById('video');

  // ── Lifecycle helpers ───────────────────────────────────────────────────

  /**
   * stop — stops all tracks on the active stream and detaches it from the
   * video element. Safe to call even when no stream is active.
   */
  function stop() {
    if (_stream) {
      _stream.getTracks().forEach((track) => track.stop());
      _stream = null;
    }
    if (_video) {
      _video.srcObject = null;
    }
  }

  // Release the stream automatically when the page is hidden or closed
  // (Requirement 7.4 — camera must stop if the user closes/reloads the page).
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      stop();
    }
  });
  window.addEventListener('beforeunload', stop);
  window.addEventListener('pagehide', stop);

  // ── Public interface ────────────────────────────────────────────────────

  /**
   * start — requests front-camera permission and attaches the stream.
   *
   * State transitions:
   *   pending → granted   on success
   *   pending → denied    if the user blocks access (NotAllowedError)
   *   pending → error     on any other failure
   *
   * @returns {Promise<void>} resolves when the video is playing; rejects on
   *   denied/error so callers can surface coach messages.
   */
  async function start() {
    // State is already "pending" at module load; nothing to set here before
    // the await — callers may check state between construction and start().

    try {
      _stream = await navigator.mediaDevices.getUserMedia({
        // 1280x720 so a person 2 m away is big enough for the pose model (hands-on test 2026-11-24).
        video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false, // Requirement 7.2 — no microphone access
      });

      if (!_video) {
        throw new Error('No <video id="video"> element found in DOM.');
      }

      _video.srcObject = _stream;
      await _video.play();

      _state = 'granted';
    } catch (err) {
      _stream = null;
      if (_video) {
        _video.srcObject = null;
      }

      // NotAllowedError covers both "user denied" and "system denied" cases
      // across browsers (Chrome, Firefox, Safari).
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        _state = 'denied';
      } else {
        _state = 'error';
      }

      // Re-throw so main.js can display the appropriate coach message.
      throw err;
    }
  }

  return {
    /** Current permission / stream state. */
    get state() {
      return _state;
    },

    /** True while a camera stream is alive (state stays 'granted' after stop()). */
    get isStreaming() {
      return _stream !== null;
    },
    start,
    stop,
  };
})();
