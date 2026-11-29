/**
 * rep-counter.js — Rep-counting state machine with validity criteria.
 * Note: `lastMetrics` is read by the debug panel.
 *
 * State machine (from design.md):
 *   Idle → Descending  (depthRatio drops below upThreshold)
 *   Descending → AtBottom  (depthRatio drops below downThreshold)
 *   Descending → Idle  (depthRatio rises above upThreshold without reaching downThreshold
 *                       → "Go a little lower")
 *   AtBottom → Ascending  (depthRatio rises above downThreshold)
 *   Ascending → Idle  (depthRatio rises above upThreshold → validate & record)
 *
 * Validity criteria (all must be true):
 *   (a) minDepthRatio < downThreshold        — reached squat depth
 *   (b) elapsed >= minRepDurationMs          — took at least 0.6 s
 *   (c) maxLegDivergence <= legLiftDivergence — both legs moved together
 *   (d) (maxHipY - standingHipY) >= hipDescentThreshold * hipToKneeLength
 *       — hips actually descended (larger y = lower in normalised coords)
 *
 * DOM rule: does NOT write to #status-bar directly.
 *   Uses setCoach() from status-bus.js; main.js renders it once per frame.
 *
 * Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 5.1, 5.2, 5.3, 5.4
 */

import { Config } from './config.js';
import { FormChecker } from './form-checker.js';
import { setCoach } from './status-bus.js';
import { MSG } from './messages.js';

/**
 * @typedef {"idle" | "descending" | "atBottom" | "ascending"} RepPhase
 */

/**
 * @typedef {object} RepState
 * @property {RepPhase} phase
 * @property {number|null} startTimestampMs  — when depth ratio first crossed below upThreshold
 * @property {number} minDepthRatio          — lowest depth ratio seen during this rep
 * @property {number} maxLegDivergence       — max |leftDepthRatio - rightDepthRatio| seen
 * @property {number} maxHipY               — largest (most downward) hipMidY seen during this rep
 * @property {boolean} kneesCavedIn
 */

/** @typedef {{ repNumber: number, timestampMs: number, formTag: "Good" | "Knees caved in" }} RepResult */

export const RepCounter = {
  /** @type {number} */
  repCount: 0,

  /** @type {RepResult[]} */
  repList: [],

  /** Set false to skip the insight fields (depth/downMs/upMs/asymmetry); core repCount is unchanged (batch 18 P6). */
  recordInsights: true,

  /** @type {{depthRatio:number, kneeWidthRatio:number|null, leftDepthRatio:number, rightDepthRatio:number}|null} */
  lastMetrics: null,

  /** @type {RepState} */
  _state: {
    phase:            'idle',
    startTimestampMs: null,
    minDepthRatio:    Infinity,
    maxLegDivergence: 0,
    maxHipY:          -Infinity,
    kneesCavedIn:     false,
  },

  /**
   * After abortCandidate(), no new candidate may start until the user has been
   * seen standing (depthRatio > upThreshold) again.
   * @type {boolean}
   */
  _needsStanding: false,

  /**
   * abortCandidate — voids the rep in progress (if any) without counting it,
   * without a coach message. Requires the user to be seen standing before the
   * next candidate can start.
   */
  abortCandidate() {
    const s = this._state;
    if (s.phase === 'idle') return;
    s.phase            = 'idle';
    s.startTimestampMs = null;
    s.minDepthRatio    = Infinity;
    s.maxLegDivergence = 0;
    s.maxHipY          = -Infinity;
    s.kneesCavedIn     = false;
    this._needsStanding = true;
    FormChecker.reset();
  },

  /**
   * onFrame — main entry point, called every frame during the counting phase.
   *
   * @param {Array}  smoothedLandmarks - EMA-smoothed NormalizedLandmark array (length >= 27)
   * @param {object} baseline          - CalibrationBaseline
   * @param {number} timestamp         - performance.now() value from the caller
   */
  onFrame(smoothedLandmarks, baseline, timestamp) {
    // ── Per-frame measurements ──────────────────────────────────────────────
    const lm = smoothedLandmarks;

    const hipMidY   = (lm[23].y + lm[24].y) / 2;
    const kneeMidY  = (lm[25].y + lm[26].y) / 2;
    const hipKneeDist = kneeMidY - hipMidY;  // positive: knees below hips

    const depthRatio = hipKneeDist / baseline.standingHipKneeDistance;

    // Per-side depth ratios for the leg-lift guard.
    const leftDepthRatio  = (lm[25].y - lm[23].y) / baseline.standingHipKneeDistance;
    const rightDepthRatio = (lm[26].y - lm[24].y) / baseline.standingHipKneeDistance;
    const legDivergence   = Math.abs(leftDepthRatio - rightDepthRatio);

    // Expose per-frame metrics for the debug panel (read-only; no logic depends on it).
    const hipWidth = Math.abs(lm[23].x - lm[24].x);
    this.lastMetrics = {
      depthRatio,
      kneeWidthRatio: hipWidth > 0 ? Math.abs(lm[25].x - lm[26].x) / hipWidth : null,
      leftDepthRatio,
      rightDepthRatio,
    };

    const s = this._state;

    // ── State machine ───────────────────────────────────────────────────────
    switch (s.phase) {

      case 'idle': {
        if (this._needsStanding) {
          if (depthRatio > Config.upThreshold) this._needsStanding = false;
          break;
        }
        if (depthRatio < Config.upThreshold) {
          // Transition: Idle → Descending
          s.phase            = 'descending';
          s.startTimestampMs = timestamp;
          s.minDepthRatio    = depthRatio;
          s.lowestTimestampMs = timestamp;
          s.maxLegDivergence = legDivergence;
          s.maxHipY          = hipMidY;
          s.kneesCavedIn     = false;
          FormChecker.reset();
          // Clear any stale message from the previous attempt so the user is
          // never left wondering whether "Go a little lower" applies to this rep.
          setCoach('');
        }
        break;
      }

      case 'descending': {
        // Track per-frame stats. The lowest point's time is where the squat turns from down to up (batch 18 fix 2).
        if (depthRatio < s.minDepthRatio) s.lowestTimestampMs = timestamp;
        s.minDepthRatio    = Math.min(s.minDepthRatio,    depthRatio);
        s.maxLegDivergence = Math.max(s.maxLegDivergence, legDivergence);
        s.maxHipY          = Math.max(s.maxHipY,          hipMidY);

        // Let FormChecker observe this frame.
        FormChecker.onFrame(lm, baseline, s);

        if (depthRatio < Config.downThreshold) {
          // Transition: Descending → AtBottom
          s.phase = 'atBottom';
        } else if (depthRatio > Config.upThreshold) {
          // Transition: Descending → Idle (never reached downThreshold)
          s.phase = 'idle';
          setCoach(MSG.GO_LOWER);
        }
        break;
      }

      case 'atBottom': {
        // Keep tracking stats even at bottom.
        if (depthRatio < s.minDepthRatio) s.lowestTimestampMs = timestamp;
        s.minDepthRatio    = Math.min(s.minDepthRatio,    depthRatio);
        s.maxLegDivergence = Math.max(s.maxLegDivergence, legDivergence);
        s.maxHipY          = Math.max(s.maxHipY,          hipMidY);

        FormChecker.onFrame(lm, baseline, s);

        if (depthRatio > Config.upThreshold) {
          // Straight back to standing in one frame (fast rep or a slow frame at 20 detections/s).
          this._validateAndRecord(timestamp, baseline);
          s.phase = 'idle';
        } else if (depthRatio > Config.downThreshold) {
          // Transition: AtBottom → Ascending
          s.phase = 'ascending';
        }
        break;
      }

      case 'ascending': {
        s.minDepthRatio    = Math.min(s.minDepthRatio,    depthRatio);
        s.maxLegDivergence = Math.max(s.maxLegDivergence, legDivergence);
        s.maxHipY          = Math.max(s.maxHipY,          hipMidY);

        FormChecker.onFrame(lm, baseline, s);

        if (depthRatio > Config.upThreshold) {
          // Transition: Ascending → Idle — validate and record.
          this._validateAndRecord(timestamp, baseline);
          s.phase = 'idle';
        }
        break;
      }
    }
  },

  /**
   * _validateAndRecord — evaluates the four validity criteria.
   * Called on the Ascending → Idle transition.
   *
   * @param {number} endTimestampMs
   * @param {object} baseline
   */
  _validateAndRecord(endTimestampMs, baseline) {
    const s = this._state;

    const durationMs = endTimestampMs - (s.startTimestampMs ?? endTimestampMs);

    const aDepth    = s.minDepthRatio    <  Config.downThreshold;
    const bDuration = durationMs         >= Config.minRepDurationMs;
    const cLegLift  = s.maxLegDivergence <= Config.legLiftDivergence;
    const dHipDescent = (s.maxHipY - baseline.standingHipY)
                        >= Config.hipDescentThreshold * baseline.hipToKneeLength;

    if (aDepth && bDuration && cLegLift && dHipDescent) {
      // ── Valid rep ────────────────────────────────────────────────────────
      this.repCount += 1;
      const formTag = FormChecker.getRepTag();
      FormChecker.reset();
      this.repList.push({
        repNumber:   this.repCount,
        timestampMs: endTimestampMs,
        formTag,
        deep: s.minDepthRatio < Config.deepThreshold, // a Perfect needs the full depth
        // Batch 18 rep-insights fields (Requirements 1.1); no validity logic is changed.
        ...(this.recordInsights ? {
          depth:     s.minDepthRatio,
          // downMs: start of the descent → lowest point; upMs: lowest point → standing again.
          downMs:    s.lowestTimestampMs != null ? s.lowestTimestampMs - s.startTimestampMs : 0,
          upMs:      s.lowestTimestampMs != null ? endTimestampMs - s.lowestTimestampMs : 0,
          lowestTimestampMs: s.lowestTimestampMs ?? null,
          asymmetry: s.maxLegDivergence,
        } : {}),
      });
    } else {
      // ── Invalid rep — determine what feedback to show ────────────────────
      FormChecker.reset();

      // Requirement 4.5: "Go a little lower" only when (d) is the ONLY failed
      // criterion. Any other failure (leg lift, too fast, not deep enough)
      // is discarded silently.
      if (aDepth && bDuration && cLegLift && !dHipDescent) {
        setCoach(MSG.GO_LOWER);
      }
    }
  },

  /**
   * reset — resets all counters and state.
   * Call when recalibrating or restarting the session.
   */
  reset() {
    this.repCount = 0;
    this.repList  = [];
    this.lastMetrics = null;
    this._needsStanding = false;
    this._state = {
      phase:               'idle',
      startTimestampMs:    null,
      lowestTimestampMs:   null, // batch 18 fix 2: time of the lowest depth, for downMs / upMs
      minDepthRatio:       Infinity,
      maxLegDivergence:    0,
      maxHipY:             -Infinity,
      kneesCavedIn:        false,
    };
    FormChecker.reset();
  },
};
