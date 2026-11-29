/**
 * squat-detector.js: the squat MoveDetector. Wraps the unchanged RepCounter.
 *
 * Interface (shared by all move detectors, see design "Segment engine"):
 *   reset(nowMs, baseline, durationMs), onFrame(frame) -> MoveEvent[], missing(lm), abort(), view()
 *
 * It reads RepCounter.repCount for new reps and watches the coach text for the edges
 * GO_LOWER (shallow) and KNEES_OUT (knees). It never calls setCoach() itself.
 *
 * Requirements: 1.1, 11.1, 11.6 (squat rules are Squat_Counter_Spec's, not re-specified here)
 */
import { RepCounter } from './rep-counter.js';
import { VisibilityGuard } from './visibility-guard.js';
import { getCoach } from './status-bus.js';
import { MSG } from './messages.js';

export const SquatDetector = {
  id: 'squats',
  unitName: Object.freeze({ one: 'squat', many: 'squats' }),
  _count: 0,
  _lastText: '',

  /** Valid-rep records of earlier Segments of this Stop (RepCounter.reset() wipes them per Segment). */
  _kept: [],

  /** A new Stop starts: forget the previous Stop's records. */
  beginStop() {
    this._kept = [];
    RepCounter.reset();
  },

  /** All valid-rep records of this Stop so far: earlier Segments plus the current one. */
  stopReps() {
    return [...this._kept, ...RepCounter.repList];
  },

  reset() {
    this._kept = [...this._kept, ...RepCounter.repList];
    RepCounter.reset();
    this._count = 0;
    this._lastText = getCoach();
    this._shallowSaid = false; // "Go a little lower" at most once per Segment (boss's test 2026-11-30)
  },

  /** @param {{ lm:Array, baseline:object, nowMs:number }} frame */
  onFrame(frame) {
    const events = [];
    RepCounter.onFrame(frame.lm, frame.baseline, frame.nowMs);
    const text = getCoach();
    if (text !== this._lastText) {
      if (text === MSG.GO_LOWER.text && !this._shallowSaid) {
        this._shallowSaid = true;
        events.push({ type: 'formError', move: 'squat', kind: 'shallow', atMs: frame.nowMs });
      }
      if (text === MSG.KNEES_OUT.text) events.push({ type: 'formError', move: 'squat', kind: 'knees', atMs: frame.nowMs });
      this._lastText = text;
    }
    while (this._count < RepCounter.repCount) {
      this._count += 1;
      const tag = RepCounter.repList[this._count - 1]?.formTag;
      const deep = RepCounter.repList[this._count - 1]?.deep !== false;
      events.push({ type: 'unit', move: 'squat', clean: tag === 'Good', deep, index: this._count, atMs: frame.nowMs });
    }
    return events;
  },

  /** What the pause logic must wait for: 'knees' when hips or knees are not clearly visible. */
  missing(lm) {
    return VisibilityGuard.allVisible(lm) ? null : 'knees';
  },

  abort() {
    RepCounter.abortCandidate();
  },

  view() {
    return { count: this._count };
  },
};
