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

    // ── idle → countdown ──────────────────────────────────────────────────
    if (this._phase === 'idle') {
      this._phase = 'countdown';
      this._startMs = now;
      this._lastDisplayedSecond = 5;
      setCoach('Get ready… 5');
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
        setCoach('Hold still…');
        return;
      }

      const secondsRemaining = Math.ceil((COUNTDOWN_DURATION_MS - elapsed) / 1000);
      if (secondsRemaining !== this._lastDisplayedSecond) {
        this._lastDisplayedSecond = secondsRemaining;
        setCoach(`Get ready… ${secondsRemaining}`);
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
    const hip23  = lm[23], hip24  = lm[24];
    const knee25 = lm[25], knee26 = lm[26];

    const hipY   = (hip23.y  + hip24.y)  / 2;
    const kneeY  = (knee25.y + knee26.y) / 2;
    const hipKneeDist = kneeY - hipY;   // positive: knees below hips in normalised coords

    const hipWidth   = Math.abs(hip23.x  - hip24.x);
    const kneeWidth  = Math.abs(knee25.x - knee26.x);
    const kneeWidthRatio = hipWidth > 0 ? kneeWidth / hipWidth : 0;

    return {
      hipKneeDist,
      kneeWidthRatio,
      hipY,
      allVisible: VisibilityGuard.allVisible(lm),
    };
  },

  _finalize() {
    const frames = this._frames;
    if (frames.length === 0) { this._restartPreCheck(); return; }

    const lowVisFraction = frames.filter(f => !f.allVisible).length / frames.length;
    if (lowVisFraction > 0.5) { this._restartPreCheck(); return; }

    let sumDist = 0, sumRatio = 0, sumHipY = 0;
    for (const f of frames) {
      sumDist  += f.hipKneeDist;
      sumRatio += f.kneeWidthRatio;
      sumHipY  += f.hipY;
    }
    const n = frames.length;
    const baseline = {
      standingHipKneeDistance: sumDist  / n,
      standingKneeWidthRatio:  sumRatio / n,
      standingHipY:            sumHipY  / n,
      hipToKneeLength:         sumDist  / n,
    };

    console.info('[CalibrationEngine] baseline:', baseline);
    PhaseController.setBaseline(baseline);
    setCoach('Calibration done! Starting…');
    PhaseController.advance('counting');
  },

  _restartPreCheck() {
    console.warn('[CalibrationEngine] Low visibility — restarting Pre-Check');
    setCoach("Couldn't get a clear reading — step back a little and we'll try again.");
    this.reset();
    PreCheckHandler.reset();
    PhaseController.advance('precheck');
  },
};
