/**
 * calibration-engine.test.js — empty-landmark frames during sampling (task 3.2, Req 2.4).
 *
 * Time comes from performance.now(), so the test drives that clock.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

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
  it('whole sampling window empty: no throw, back to precheck with retry message', () => {
    expect(() => run(() => [])).not.toThrow();
    expect(PhaseController.currentPhase).toBe('precheck');
    expect(PhaseController.baseline).toBeNull();
    expect(vi.mocked(setCoach)).toHaveBeenCalledWith(MSG.CALIBRATION_RETRY);
  });

  it('more than half of the window empty: restarts Pre-Check', () => {
    run((i) => (i < 12 ? [] : pose(i)));
    expect(PhaseController.currentPhase).toBe('precheck');
    expect(PhaseController.baseline).toBeNull();
    expect(vi.mocked(setCoach)).toHaveBeenCalledWith(MSG.CALIBRATION_RETRY);
  });

  it('less than half empty: succeeds, baseline is the mean of valid frames only', () => {
    const valid = indicesAll.filter((i) => i % 4 !== 0); // 5 of 20 empty
    run((i) => (i % 4 === 0 ? [] : pose(i)));
    expect(PhaseController.currentPhase).toBe('counting');
    const exp = expectedMeans(valid);
    const b = PhaseController.baseline;
    expect(b.standingHipKneeDistance).toBeCloseTo(exp.dist, 10);
    expect(b.hipToKneeLength).toBeCloseTo(exp.dist, 10);
    expect(b.standingKneeWidthRatio).toBeCloseTo(exp.ratio, 10);
    expect(b.standingHipY).toBeCloseTo(exp.hipY, 10);
    // Guard against averaging in zeroed frames.
    const diluted = expectedMeans(indicesAll);
    expect(Math.abs(b.standingHipY - diluted.hipY)).toBeGreaterThan(0);
    expect(b.standingHipY).toBeGreaterThan(0.4);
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

  it('shoulders not visible: torso is null and calibration still succeeds', () => {
    run((i) => poseWithShoulders(i, 0.1));
    expect(PhaseController.currentPhase).toBe('counting');
    expect(PhaseController.baseline.standingTorsoLength).toBeNull();
    expect(PhaseController.baseline.standingHipWidth).toBeCloseTo(0.2, 10);
    expect(vi.mocked(setCoach)).not.toHaveBeenCalledWith(MSG.CALIBRATION_RETRY);
  });

  it('torso is the mean over only the frames whose shoulders are visible (more than half)', () => {
    const valid = indicesAll.filter((i) => i % 4 !== 0); // 15 of 20
    run((i) => poseWithShoulders(i, i % 4 === 0 ? 0.1 : 1));
    expect(PhaseController.currentPhase).toBe('counting');
    expect(PhaseController.baseline.standingTorsoLength).toBeCloseTo(expectedTorso(valid), 10);
  });

  it('existing fields are identical with and without shoulders', () => {
    run((i) => poseWithShoulders(i));
    const withSh = { ...PhaseController.baseline };
    CalibrationEngine.reset();
    PhaseController.currentPhase = 'calibration';
    PhaseController.baseline = null;
    run((i) => poseWithShoulders(i, 0));
    const without = PhaseController.baseline;
    for (const k of ['standingHipKneeDistance', 'standingKneeWidthRatio', 'standingHipY', 'hipToKneeLength']) {
      expect(without[k]).toBe(withSh[k]);
    }
  });
});
