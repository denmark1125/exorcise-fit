/**
 * calibration-engine.js — Phase handler for the Calibration phase.
 *
 * Phase flow: idle → countdown (5 s) → sampling (2 s) → done
 *
 * DOM rule: does NOT write to #status-bar directly.
 *   Uses setCoach() from status-bus.js; main.js renders it once per frame.
 *
 * The incoming landmarks are already EMA-smoothed by EMASmoother in main.js.
 *
 * Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6
 */

import { Config } from './config.js';
import { VisibilityGuard } from './visibility-guard.js';
import { PhaseController } from './phase-controller.js';
import { PreCheckHandler } from './pre-check-handler.js';
import { setCoach } from './status-bus.js';
import { MSG, getReady } from './messages.js';

const COUNTDOWN_DURATION_MS = 5000;
const SAMPLING_DURATION_MS  = 2000;

export const CalibrationEngine = {
  /** @type {"idle" | "countdown" | "sampling" | "done"} */
  _phase: 'idle',

  /** @type {number | null} */
  _startMs: null,

  /** @type {Array<{ hipKneeDist: number, kneeWidthRatio: number, hipY: number, allVisible: boolean }>} */
  _frames: [],

  /** Last countdown second shown — avoids redundant setCoach calls. */
  _lastDisplayedSecond: null,

  reset() {
    this._phase = 'idle';
    this._startMs = null;
    this._frames = [];
    this._lastDisplayedSecond = null;
  },

  onFrame(smoothedLandmarks) {
    const now = performance.now();

    // Batch 22 (Requirement 27): the shoulders, hips and knees must be in view for the whole
    // countdown and sample. A frame without them throws the attempt away: no baseline, wait until
    // the body is back in view, then a fresh 5-second countdown.
    const bodyInView = VisibilityGuard.shoulderToKnee(smoothedLandmarks);
    if (!bodyInView) {
      if (this._phase !== 'done') {
        this._phase = 'idle';
        this._startMs = null;
        this._frames = [];
        this._lastDisplayedSecond = null;
        setCoach(MSG.STEP_BACK_SHOULDERS);
      }
      return;
    }

    // ── idle → countdown ──────────────────────────────────────────────────
    if (this._phase === 'idle') {
      this._phase = 'countdown';
      this._startMs = now;
      this._lastDisplayedSecond = 5;
      setCoach(getReady(5));
      return;
    }

    // ── countdown ─────────────────────────────────────────────────────────
    if (this._phase === 'countdown') {
      const elapsed = now - this._startMs;

      if (elapsed >= COUNTDOWN_DURATION_MS) {
        this._phase = 'sampling';
        this._startMs = now;
        this._frames = [];
        this._lastDisplayedSecond = null;
        setCoach(MSG.HOLD_STILL);
        return;
      }

      const secondsRemaining = Math.ceil((COUNTDOWN_DURATION_MS - elapsed) / 1000);
      if (secondsRemaining !== this._lastDisplayedSecond) {
        this._lastDisplayedSecond = secondsRemaining;
        setCoach(getReady(secondsRemaining));
      }
      return;
    }

    // ── sampling ──────────────────────────────────────────────────────────
    if (this._phase === 'sampling') {
      const elapsed = now - this._startMs;
      this._frames.push(this._measureFrame(smoothedLandmarks));

      if (elapsed >= SAMPLING_DURATION_MS) {
        this._phase = 'done';
        this._finalize();
      }
      return;
    }

    // 'done' — no further action.
  },

  _measureFrame(lm) {
    // No pose detected: count as a low-visibility frame, excluded from baseline.
    if (!lm || lm.length < 27) {
      return { hipKneeDist: 0, kneeWidthRatio: 0, hipY: 0, allVisible: false, hasPose: false };
    }
    const hip23  = lm[23], hip24  = lm[24];
    const knee25 = lm[25], knee26 = lm[26];

    const hipY   = (hip23.y  + hip24.y)  / 2;
    const kneeY  = (knee25.y + knee26.y) / 2;
    const hipKneeDist = kneeY - hipY;   // positive: knees below hips in normalised coords

    const hipWidth   = Math.abs(hip23.x  - hip24.x);
    const kneeWidth  = Math.abs(knee25.x - knee26.x);
    const kneeWidthRatio = hipWidth > 0 ? kneeWidth / hipWidth : 0;

    // Torso length: only when shoulders and hips are all visible enough.
    let torsoLength = null;
    const sh11 = lm[11], sh12 = lm[12];
    const vis = (p) => !!p && typeof p.visibility === 'number' && p.visibility >= Config.visibilityMin;
    if (vis(sh11) && vis(sh12) && vis(hip23) && vis(hip24)) {
      const aspect = PhaseController.aspect ?? 1;
      const dx = ((sh11.x + sh12.x) / 2 - (hip23.x + hip24.x) / 2) * aspect;
      const dy = (sh11.y + sh12.y) / 2 - hipY;
      torsoLength = Math.hypot(dx, dy);
    }

    return {
      hipKneeDist,
      kneeWidthRatio,
      hipY,
      hipWidth,
      torsoLength,
      allVisible: VisibilityGuard.allVisible(lm),
      hasPose: true,
    };
  },

  _finalize() {
    const frames = this._frames;
    if (frames.length === 0) { this._restartPreCheck(); return; }

    const lowVisFraction = frames.filter(f => !f.allVisible).length / frames.length;
    if (lowVisFraction > 0.5) { this._restartPreCheck(); return; }

    let sumDist = 0, sumRatio = 0, sumHipY = 0;
    let n = 0;
    let sumHipWidth = 0, sumTorso = 0, torsoN = 0;
    for (const f of frames) {
      if (f.hasPose === false) continue;   // no-pose frames excluded from baseline
      sumDist  += f.hipKneeDist;
      sumRatio += f.kneeWidthRatio;
      sumHipY  += f.hipY;
      sumHipWidth += f.hipWidth;
      if (f.torsoLength !== null) { sumTorso += f.torsoLength; torsoN++; }
      n++;
    }
    if (n === 0) { this._restartPreCheck(); return; }
    const baseline = {
      standingHipKneeDistance: sumDist  / n,
      standingKneeWidthRatio:  sumRatio / n,
      standingHipY:            sumHipY  / n,
      hipToKneeLength:         sumDist  / n,
      standingHipWidth:        sumHipWidth / n,
      // null when torso-valid frames are not more than half of the window (never restarts Pre-Check)
      standingTorsoLength:     torsoN > frames.length / 2 ? sumTorso / torsoN : null,
    };

    console.info('[CalibrationEngine] baseline:', baseline);
    PhaseController.setBaseline(baseline);
    setCoach(MSG.CALIBRATION_DONE);
    PhaseController.advance('counting');
  },

  _restartPreCheck() {
    console.warn('[CalibrationEngine] Low visibility — restarting Pre-Check');
    setCoach(MSG.CALIBRATION_RETRY);
    this.reset();
    PreCheckHandler.reset();
    PhaseController.advance('precheck');
  },
};
