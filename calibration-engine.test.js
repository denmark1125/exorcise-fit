/**
 * calibration-engine.test.js — empty-landmark frames during sampling (task 3.2, Req 2.4).
 *
 * Time comes from performance.now(), so the test drives that clock.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as fc from 'fast-check';

vi.mock('./status-bus.js', () => {
  let _msg = '';
  return {
    setCoach: vi.fn((msg) => { _msg = typeof msg === 'string' ? msg : msg.text; }),
    getCoach: () => _msg,
  };
});

import { CalibrationEngine } from './calibration-engine.js';
import { PhaseController } from './phase-controller.js';
import { PreCheckHandler } from './pre-check-handler.js';
import { MSG } from './messages.js';
import { setCoach } from './status-bus.js';

let now = 0;

/** Valid 27-landmark pose; hip/knee geometry varies with `i` so means are non-trivial. */
function pose(i) {
  const a = Array.from({ length: 27 }, () => ({ x: 0.5, y: 0.5, visibility: 1 }));
  const hipY = 0.4 + 0.01 * i;
  const kneeY = hipY + 0.2 + 0.005 * i;
  a[23] = { x: 0.4, y: hipY, visibility: 1 };
  a[24] = { x: 0.6, y: hipY, visibility: 1 };
  a[25] = { x: 0.4 - 0.01 * i, y: kneeY, visibility: 1 };
  a[26] = { x: 0.6 + 0.01 * i, y: kneeY, visibility: 1 };
  return a;
}

function expectedMeans(indices) {
  let d = 0, r = 0, y = 0;
  for (const i of indices) {
    const p = pose(i);
    const hipY = (p[23].y + p[24].y) / 2;
    const kneeY = (p[25].y + p[26].y) / 2;
    d += kneeY - hipY;
    r += Math.abs(p[25].x - p[26].x) / Math.abs(p[23].x - p[24].x);
    y += hipY;
  }
  const n = indices.length;
  return { dist: d / n, ratio: r / n, hipY: y / n };
}

const SAMPLE_COUNT = 20;
const indicesAll = Array.from({ length: SAMPLE_COUNT }, (_, i) => i);

/**
 * Run countdown (5 s) then sampling (2 s, 20 frames at 100 ms).
 * `sampleFn(i)` returns the landmarks for sampling frame i.
 */
function run(sampleFn) {
  now = 0;
  CalibrationEngine.onFrame(pose(0));         // idle → countdown
  for (let t = 1000; t <= 4900; t += 1000) {
    now = t;
    CalibrationEngine.onFrame(pose(0));
  }
  now = 5000;
  CalibrationEngine.onFrame(pose(0));         // countdown → sampling
  for (let i = 0; i < SAMPLE_COUNT; i++) {
    now = 5100 + i * 100;                      // last frame at 7000 → finalize
    CalibrationEngine.onFrame(sampleFn(i));
  }
}

beforeEach(() => {
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  vi.spyOn(console, 'info').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  CalibrationEngine.reset();
  PreCheckHandler.reset();
  PhaseController.currentPhase = 'calibration';
  PhaseController.baseline = null;
  setCoach('');
  vi.mocked(setCoach).mockClear();
});

afterEach(() => {
  vi.restoreAllMocks();
  CalibrationEngine.reset();
  PreCheckHandler.reset();
  PhaseController.currentPhase = 'loading';
  PhaseController.baseline = null;
});

describe('CalibrationEngine empty-landmark frames', () => {
  // Batch 22 (Requirement 27, Decision 26): a frame without the shoulders-to-knees throws the attempt
  // away inside Calibration (a fresh countdown); it no longer restarts Pre-Check at the end.
  it('whole sampling window empty: no throw, no baseline, asks to step back, still in Calibration', () => {
    expect(() => run(() => [])).not.toThrow();
    expect(PhaseController.currentPhase).toBe('calibration');
    expect(PhaseController.baseline).toBeNull();
    expect(vi.mocked(setCoach)).toHaveBeenCalledWith(MSG.STEP_BACK_SHOULDERS);
  });

  it('more than half of the window empty: still no baseline', () => {
    run((i) => (i < 12 ? [] : pose(i)));
    expect(PhaseController.currentPhase).toBe('calibration');
    expect(PhaseController.baseline).toBeNull();
  });

  it('even a few empty frames in the sample: the attempt is thrown away, no baseline', () => {
    run((i) => (i % 4 === 0 ? [] : pose(i))); // 5 of 20 empty
    expect(PhaseController.currentPhase).toBe('calibration');
    expect(PhaseController.baseline).toBeNull();
  });

  it('positive control: full valid window gives the plain mean baseline', () => {
    run((i) => pose(i));
    expect(PhaseController.currentPhase).toBe('counting');
    const exp = expectedMeans(indicesAll);
    const b = PhaseController.baseline;
    expect(b.standingHipKneeDistance).toBeCloseTo(exp.dist, 10);
    expect(b.standingKneeWidthRatio).toBeCloseTo(exp.ratio, 10);
    expect(b.standingHipY).toBeCloseTo(exp.hipY, 10);
    expect(b.hipToKneeLength).toBeCloseTo(exp.dist, 10);
  });
});

describe('CalibrationEngine torso and hip width baseline (task 3.3, Req 1.1, 1.2)', () => {
  /** pose(i) with shoulders placed above the hips; torso varies with i. */
  function poseWithShoulders(i, shoulderVis = 1) {
    const p = pose(i);
    const hipY = p[23].y;
    p[11] = { x: 0.35 + 0.002 * i, y: hipY - 0.3 - 0.004 * i, visibility: shoulderVis };
    p[12] = { x: 0.65 + 0.002 * i, y: hipY - 0.3 - 0.004 * i, visibility: shoulderVis };
    return p;
  }

  function expectedTorso(indices) {
    let s = 0;
    for (const i of indices) {
      const p = poseWithShoulders(i);
      const sm = { x: (p[11].x + p[12].x) / 2, y: (p[11].y + p[12].y) / 2 };
      const hm = { x: (p[23].x + p[24].x) / 2, y: (p[23].y + p[24].y) / 2 };
      s += Math.hypot(sm.x - hm.x, sm.y - hm.y);
    }
    return s / indices.length;
  }

  it('records the mean torso length and the mean hip width', () => {
    run((i) => poseWithShoulders(i));
    expect(PhaseController.currentPhase).toBe('counting');
    const b = PhaseController.baseline;
    expect(b.standingTorsoLength).toBeCloseTo(expectedTorso(indicesAll), 10);
    expect(b.standingHipWidth).toBeCloseTo(0.2, 10);
  });

  it('shoulders not visible (Requirement 27): no baseline, the coach asks to step back', () => {
    run((i) => poseWithShoulders(i, 0.1));
    expect(PhaseController.currentPhase).toBe('calibration');
    expect(PhaseController.baseline).toBeNull();
    expect(vi.mocked(setCoach)).toHaveBeenCalledWith(MSG.STEP_BACK_SHOULDERS);
  });

  it('the ankles are optional: shoulders to knees in view is enough', () => {
    run((i) => poseWithShoulders(i).slice(0, 27)); // no ankle landmarks at all
    expect(PhaseController.currentPhase).toBe('counting');
    expect(PhaseController.baseline).not.toBeNull();
  });
});

describe('P-calibration-gate (Requirement 27): an out-of-view frame never yields a baseline', () => {
  /** A full pose with one landmark's visibility set low. */
  const withHidden = (i, idx) => { const p = pose(i); p[idx] = { ...p[idx], visibility: 0.1 }; return p; };

  it('Property: any shoulder, hip or knee below the threshold in any countdown or sample frame: no baseline', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(11, 12, 23, 24, 25, 26),
        fc.integer({ min: 1, max: 30 }), // which frame after the first one is hidden: 9 countdown, the switch frame, 20 sample
        (idx, badFrame) => {
          CalibrationEngine.reset();
          PhaseController.currentPhase = 'calibration';
          PhaseController.baseline = null;
          now = 0;
          CalibrationEngine.onFrame(pose(0));
          let k = 1;
          for (let t = 500; t <= 4900; t += 500) { now = t; CalibrationEngine.onFrame(k++ === badFrame ? withHidden(0, idx) : pose(0)); }
          now = 5000;
          CalibrationEngine.onFrame(k++ === badFrame ? withHidden(0, idx) : pose(0));
          for (let i = 0; i < SAMPLE_COUNT; i++) {
            now = 5100 + i * 100;
            CalibrationEngine.onFrame(k++ === badFrame ? withHidden(i, idx) : pose(i));
          }
          now = 7100;
          CalibrationEngine.onFrame(pose(0));
          expect(PhaseController.baseline).toBeNull();
          expect(PhaseController.currentPhase).not.toBe('counting');
        },
      ),
      { numRuns: 60 },
    );
  });

  it('after the body is back in view, a fresh 5-second countdown runs and then a baseline is made', () => {
    now = 0;
    CalibrationEngine.onFrame(pose(0)); // countdown starts
    now = 2000;
    CalibrationEngine.onFrame(withHidden(0, 11)); // a shoulder leaves: attempt thrown away
    expect(PhaseController.baseline).toBeNull();
    now = 2100;
    CalibrationEngine.onFrame(pose(0)); // back: new countdown from 2100
    now = 6900;
    CalibrationEngine.onFrame(pose(0));
    expect(CalibrationEngine._phase).toBe('countdown'); // 5 s have not passed since the restart
    now = 7100;
    CalibrationEngine.onFrame(pose(0)); // countdown over: sampling
    for (let i = 0; i < SAMPLE_COUNT + 1; i++) { now = 7200 + i * 100; CalibrationEngine.onFrame(pose(i)); }
    expect(PhaseController.currentPhase).toBe('counting');
    expect(PhaseController.baseline).not.toBeNull();
  });
});
