/**
 * sumo-detector.js: the Sumo squat hold MoveDetector (Requirement 13 criteria 10 to 15).
 *
 * Hold time grows only on frames with depth ratio below Config.lowStanceThreshold, the leg-lift guard
 * (left and right depth ratios within Config.legLiftDivergence) and hips and knees visible. Every
 * uninterrupted 3 s of hold is one Unit, clean when no form error happened inside it.
 * Too high for more than 1 s: formError shallow ("Sink down a little."), repeated every 8 s.
 * Knees caving in while low (rising edge): formError knees ("Knees out!").
 * Uses hips (23, 24) and knees (25, 26) only; never shoulders or wrists.
 */
import { Config } from './config.js';
import { computeFrameMetrics } from './frame-metrics.js';
import { VisibilityGuard } from './visibility-guard.js';
import { SUMO_UNIT_MS, SUMO_SHALLOW_AFTER_MS, SUMO_SHALLOW_REPEAT_MS } from './snack-constants.js';

export function createSumoDetector() {
  let s = null;
  const fresh = (nowMs, durationMs) => ({
    durationMs,
    lastMs: nowMs,
    holdMs: 0,
    intervalMs: 0,
    count: 0,
    dirty: false,
    highSinceMs: null,
    lastShallowMs: -Infinity,
    kneesIn: false,
  });

  return {
    id: 'sumo-hold',
    unitName: Object.freeze({ one: 'hold', many: 'holds' }),
    secondsLeftCalls: true,

    reset(nowMs, baseline, durationMs) {
      s = fresh(nowMs, durationMs);
    },

    /** @param {{ lm:Array, baseline:object, nowMs:number }} frame */
    onFrame({ lm, baseline, nowMs }) {
      if (!s) s = fresh(nowMs, 0);
      const events = [];
      const dt = Math.max(0, Math.min(nowMs - s.lastMs, 250)); // a long gap is not hold time
      s.lastMs = nowMs;
      const m = computeFrameMetrics(lm, baseline, 1);
      if (m.depthRatio === null) return events;
      const low = m.depthRatio < Config.lowStanceThreshold;
      const level = m.legDivergence <= Config.legLiftDivergence;

      // Knees caving in while low (Squat_Counter_Spec Req 5.1 rule), once per caving-in.
      const caved =
        low && m.kneeWidthRatio !== null && m.kneeWidthRatio < Config.kneeWidthThreshold * baseline.standingKneeWidthRatio;
      if (caved && !s.kneesIn) {
        events.push({ type: 'formError', move: 'sumo-hold', kind: 'knees', atMs: nowMs });
        s.dirty = true;
      }
      s.kneesIn = caved;

      if (low && level) {
        s.highSinceMs = null;
        s.holdMs += dt;
        s.intervalMs += dt;
        while (s.intervalMs >= SUMO_UNIT_MS) {
          s.intervalMs -= SUMO_UNIT_MS;
          s.count += 1;
          events.push({ type: 'unit', move: 'sumo-hold', clean: !s.dirty, index: s.count, atMs: nowMs });
          s.dirty = false;
        }
      } else {
        s.intervalMs = 0; // the 3 s must be uninterrupted
        if (!low) {
          if (s.highSinceMs === null) s.highSinceMs = nowMs;
          // At most once per Segment, as for squats (2026-11-27 rule; it repeated here until 2026-11-28).
          if (nowMs - s.highSinceMs > SUMO_SHALLOW_AFTER_MS && s.lastShallowMs === -Infinity) {
            s.lastShallowMs = nowMs;
            s.dirty = true;
            events.push({ type: 'formError', move: 'sumo-hold', kind: 'shallow', atMs: nowMs });
          }
        }
      }
      return events;
    },

    missing(lm) {
      return VisibilityGuard.allVisible(lm) ? null : 'knees';
    },

    abort() {
      if (s) s.intervalMs = 0;
    },

    view() {
      if (!s) return { count: 0, holdSecondsLeft: 0 };
      return {
        count: s.count,
        holdSecondsLeft: Math.max(0, Math.ceil((s.durationMs - s.holdMs) / 1000)),
        holdFraction: Math.min(1, s.intervalMs / SUMO_UNIT_MS), // the charge ring (display only)
      };
    },
  };
}

export const SumoDetector = createSumoDetector();
