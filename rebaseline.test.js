// Requirement 27 (batch 22): the player stepped back after Calibration; counting must still work.
//   P-scale          a recorded "stand, squat N times, stand" scaled by 0.6-0.9 counts at least N - 1
//   P-no-false-start a normal-distance sequence, with a 3 s stay at the bottom, never starts a re-baseline
// The tests run the real session runner with the real SquatDetector and RepCounter.
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { createSessionRunner } from './session-runner.js';
import { resolveSegments } from './stop-plan.js';
import { SquatDetector } from './squat-detector.js';
import { SumoDetector } from './sumo-detector.js';
import { createRebaseline, stepRebaseline, frameFeatures, REBASE } from './rebaseline.js';

// The baseline as Calibration measured it at full size (hips 0.5, knees 0.7: 0.2 apart).
const BASE = {
  standingHipKneeDistance: 0.2, hipToKneeLength: 0.2, standingHipY: 0.5,
  standingKneeWidthRatio: 1.5, standingHipWidth: 0.16, standingTorsoLength: null,
};

/** A full-size pose, hips lowered by `drop` (0 standing, 0.12 = bottom), then scaled around the image centre by k. */
function pose(drop, k = 1) {
  const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 1 }));
  const put = (i, x, y) => { lm[i] = { x: 0.5 + k * (x - 0.5), y: 0.5 + k * (y - 0.5), visibility: 1 }; };
  const pair = (l, r, dx, y) => { put(l, 0.5 - dx, y); put(r, 0.5 + dx, y); };
  put(0, 0.5, 0.12 + drop);
  pair(11, 12, 0.1, 0.25 + drop);
  pair(23, 24, 0.08, 0.5 + drop);
  pair(25, 26, 0.12, 0.7);
  pair(27, 28, 0.1, 0.9);
  return lm;
}

/** drop(u): hip drop at u ms after the Segment started, for `squats` repeated squats after `leadMs` of standing. */
function dropAt(u, { leadMs, squats, holdMs, gapMs }) {
  let t = u - leadMs;
  if (t < 0) return 0;
  const cycle = 1000 + holdMs + 1000 + gapMs;
  for (let i = 0; i < squats; i++) {
    if (t < cycle) {
      if (t < 1000) return 0.12 * (t / 1000);
      if (t < 1000 + holdMs) return 0.12;
      if (t < 2000 + holdMs) return 0.12 * (1 - (t - 1000 - holdMs) / 1000);
      return 0;
    }
    t -= cycle;
  }
  return 0;
}

const SQUAT_STOP = { id: 't', intro: 'Hi.', tutorial: false, segments: [{ moveId: 'squat', target: 99 }] };
const SUMO_STOP = { id: 't', intro: 'Hi.', tutorial: false, segments: [{ moveId: 'second', target: 3, seconds: 30 }] };

/** Runs a Stop at 30 fps for `totalMs` after the Segment started. Returns what happened. */
function play(stop, shape, k, totalMs) {
  const runner = createSessionRunner({
    stopId: stop.id, intro: stop.intro, tutorial: false, quick: true,
    plan: resolveSegments(stop, { secondMove: 'sumo-hold' }),
    baseline: BASE,
    detectors: { squats: SquatDetector, 'sumo-hold': SumoDetector },
  });
  const events = [];
  let runStart = null;
  for (let t = 0; t < 120000; t += 33) {
    const drop = runStart === null ? 0 : dropAt(t - runStart, shape);
    const evs = runner.step({ nowMs: t, lm: pose(drop, k), newFrame: true, intents: [] });
    for (const e of evs) {
      events.push(e);
      if (e.type === 'segmentStart') runStart = t;
    }
    if (runStart !== null && t - runStart > totalMs) break;
    if (runner.phase === 'ended') break;
  }
  return {
    units: events.filter((e) => e.type === 'unit').length,
    rebaselines: events.filter((e) => e.type === 'rebaseline'),
  };
}

describe('P-scale: the player stepped back after Calibration', () => {
  it('Property: scaled 0.6-0.9 around the centre, N squats still count at least N - 1', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0.6, max: 0.9, noNaN: true }),
        fc.integer({ min: 4, max: 8 }),
        (k, n) => {
          const shape = { leadMs: 8500, squats: n, holdMs: 0, gapMs: 500 };
          const r = play(SQUAT_STOP, shape, k, 8500 + n * 3500 + 2000);
          expect(r.units).toBeGreaterThanOrEqual(n - 1);
        },
      ),
      { numRuns: 25 },
    );
  });

  it('the control: at the calibrated distance the same squats count exactly, with no re-baseline', () => {
    const r = play(SQUAT_STOP, { leadMs: 1000, squats: 5, holdMs: 0, gapMs: 500 }, 1, 1000 + 5 * 3500);
    expect(r.units).toBe(5);
    expect(r.rebaselines).toEqual([]);
  });

  it('a step back to 0.7: the runner says start, then done with a smaller hip-to-knee distance', () => {
    const r = play(SQUAT_STOP, { leadMs: 8500, squats: 5, holdMs: 0, gapMs: 500 }, 0.7, 8500 + 5 * 3500);
    const start = r.rebaselines.find((e) => e.phase === 'start');
    const done = r.rebaselines.find((e) => e.phase === 'done');
    expect(start).toBeTruthy();
    expect(done).toBeTruthy();
    expect(done.baseline.standingHipKneeDistance).toBeCloseTo(0.2 * 0.7, 2);
    expect(done.atMs - start.atMs).toBeGreaterThanOrEqual(REBASE.SAMPLE_MS - 100);
    expect(r.units).toBeGreaterThanOrEqual(4);
  });
});

describe('P-no-false-start: normal distance never re-baselines', () => {
  it('Property: random squats, with a stay of up to 3 s at the bottom, start no re-baseline and all count', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 5 }),
        fc.integer({ min: 0, max: 3000 }),
        fc.integer({ min: 300, max: 1500 }),
        (n, holdMs, gapMs) => {
          const shape = { leadMs: 1000, squats: n, holdMs, gapMs };
          const r = play(SQUAT_STOP, shape, 1, 1000 + n * (2000 + holdMs + gapMs) + 1500);
          expect(r.rebaselines).toEqual([]);
          expect(r.units).toBe(n);
        },
      ),
      { numRuns: 25 },
    );
  });

  it('a Sumo hold Segment never re-baselines, even when the player stands still far away', () => {
    const r = play(SUMO_STOP, { leadMs: 99999, squats: 0, holdMs: 0, gapMs: 0 }, 0.7, 15000);
    expect(r.rebaselines).toEqual([]);
  });
});

describe('stepRebaseline (the pure rule)', () => {
  const feat = (hipY, dist = 0.2) => ({ hipY, kneeY: hipY + dist, hipW: 0.16, kneeW: 0.24 });
  /** Feeds still frames every 33 ms for ms, returns the last result and the events seen. */
  function still(s, f, fromMs, ms) {
    const events = [];
    let r = { state: s };
    for (let t = fromMs; t <= fromMs + ms; t += 33) {
      r = stepRebaseline(r.state, f, BASE, t);
      if (r.event) events.push({ ...r.event, t });
    }
    return { ...r, events };
  }

  it('standing still with the depth ratio under upThreshold for more than 4 s starts it, 2 s later it is done', () => {
    const r = still(createRebaseline(), feat(0.5, 0.14), 0, 7000); // ratio 0.7
    expect(r.events.map((e) => e.type)).toEqual(['start', 'done']);
    expect(r.events[0].t).toBeGreaterThan(REBASE.STILL_MS);
    expect(r.events[1].baseline.standingHipKneeDistance).toBeCloseTo(0.14, 6);
  });

  it('too close (the depth ratio above 1.3 the whole time) also starts it', () => {
    const r = still(createRebaseline(), feat(0.5, 0.3), 0, 7000); // ratio 1.5
    expect(r.events.map((e) => e.type)).toEqual(['start', 'done']);
    expect(r.events[1].baseline.standingHipKneeDistance).toBeCloseTo(0.3, 6);
  });

  it('a normal standing ratio (about 1.0) never starts it, however long the player stands', () => {
    expect(still(createRebaseline(), feat(0.5, 0.2), 0, 30000).events).toEqual([]);
  });

  it('moving hips reset the watch: 3.9 s still, a step, 3.9 s still never fires', () => {
    let r = still(createRebaseline(), feat(0.5, 0.14), 0, 3900);
    r = still(r.state, feat(0.58, 0.14), 3933, 100); // a squat-sized move
    r = still(r.state, feat(0.58, 0.14), 4100, 3500);
    expect(r.events).toEqual([]);
  });

  it('moving during the 2 s measurement aborts it and no baseline is made', () => {
    let r = still(createRebaseline(), feat(0.5, 0.14), 0, 4200);
    expect(r.sampling).toBe(true);
    r = still(r.state, feat(0.6, 0.14), 4233, 100);
    expect(r.events.some((e) => e.type === 'done')).toBe(false);
    expect(r.sampling).toBe(false);
  });

  it('a pause of more than 500 ms between frames starts the watch again', () => {
    let r = still(createRebaseline(), feat(0.5, 0.14), 0, 3500);
    r = still(r.state, feat(0.5, 0.14), 4500, 1000); // 1 s gap, then 1 s of frames
    expect(r.events).toEqual([]);
  });

  it('impossible poses (knees not below the hips) are ignored', () => {
    expect(still(createRebaseline(), feat(0.5, 0), 0, 10000).events).toEqual([]);
    expect(frameFeatures([])).toBeNull();
  });
});
