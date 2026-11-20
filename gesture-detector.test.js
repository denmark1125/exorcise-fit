// Feature: exorcism-snack, Property 31: The Raise-hands gesture never fires at or below the Up threshold
// Validates: Requirements 19.5, 19.6, 19.12, 19.13, 19.14, 19.15
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { GestureDetector, createGesture, step } from './gesture-detector.js';
import { createSessionRunner } from './session-runner.js';
import { Config } from './config.js';

/** Hands above the nose, hips and knees placed for a given depth ratio (standing distance 0.25). */
function pose(depthRatio, handsUp = true) {
  const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.9 }));
  lm[0] = { x: 0.5, y: 0.2, visibility: 0.9 };
  lm[15] = { x: 0.4, y: handsUp ? 0.1 : 0.5, visibility: 0.9 };
  lm[16] = { x: 0.6, y: handsUp ? 0.1 : 0.5, visibility: 0.9 };
  lm[23] = { x: 0.4, y: 0.5, visibility: 0.9 };
  lm[24] = { x: 0.6, y: 0.5, visibility: 0.9 };
  lm[25] = { x: 0.4, y: 0.5 + 0.25 * depthRatio, visibility: 0.9 };
  lm[26] = { x: 0.6, y: 0.5 + 0.25 * depthRatio, visibility: 0.9 };
  return lm;
}

const still = {
  id: 'squats', unitName: { one: 'squat', many: 'squats' },
  reset() {}, onFrame: () => [], missing: () => null, abort() {}, view: () => ({ count: 0 }),
};

/** A runner already in Running at t = 0 (no tutorial, the 5.5 s lead-in skipped by stepping). */
function runningRunner() {
  const r = createSessionRunner({
    stopId: 'x', intro: 'Hi.', tutorial: false,
    plan: [{ moveId: 'squat', detectorId: 'squats', seconds: 60 }],
    baseline: { standingHipKneeDistance: 0.25 },
    detectors: { squats: still }, gesture: GestureDetector,
  });
  let t = 0;
  for (; r.phase !== 'running'; t += 33) r.step({ nowMs: t, lm: pose(1, false), newFrame: true });
  return { r, t };
}

function feed(r, t0, depth, ms) {
  const events = [];
  for (let t = t0; t <= t0 + ms; t += 33) events.push(...r.step({ nowMs: t, lm: pose(depth), newFrame: true }).map((e) => ({ ...e, t: t - t0 })));
  return events;
}

describe('Raise-hands only while standing', () => {
  it('negative: Low stance (0.70), wrists above the nose for 2.5 s: no Stop request', () => {
    const { r, t } = runningRunner();
    const ev = feed(r, t, 0.7, 2500);
    expect(ev.some((e) => e.type === 'stopRequest')).toBe(false);
    expect(r.phase).toBe('running');
  });

  it('positive control: standing (0.95) for 1 s enters the Stop request, not before 0.9 s', () => {
    const { r, t } = runningRunner();
    const ev = feed(r, t, 0.95, 1100);
    const sr = ev.find((e) => e.type === 'stopRequest');
    expect(sr).toBeDefined();
    expect(sr.t).toBeGreaterThanOrEqual(900);
    expect(r.phase).toBe('stopRequest');
  });

  it('boundary: exactly the Up threshold does not fire; just above does', () => {
    const run = (depth) => {
      let s = createGesture();
      let fired = false;
      for (let t = 0; t <= 1500; t += 33) {
        const out = step(s, { lm: pose(depth), depthRatio: depth, nowMs: t });
        s = out.state;
        fired = fired || out.fired;
      }
      return fired;
    };
    expect(run(Config.upThreshold)).toBe(false);
    expect(run(Config.upThreshold + 0.001)).toBe(true);
  });

  it('property: any stream with every depth ratio <= Up threshold never fires', () => {
    fc.assert(
      fc.property(fc.array(fc.double({ min: 0, max: Config.upThreshold, noNaN: true }), { minLength: 40, maxLength: 200 }), (depths) => {
        // At least 40 frames (1.3 s), longer than the 1 s hold, so the property is not vacuous.
        let s = createGesture();
        depths.forEach((d, i) => {
          const out = step(s, { lm: pose(d), depthRatio: d, nowMs: i * 33 });
          s = out.state;
          expect(out.fired).toBe(false);
        });
      }),
    );
  });

  it('two gestures within 5 s end the Session; hands held up do not count twice', () => {
    const { r, t } = runningRunner();
    let ev = feed(r, t, 0.95, 3000); // one long hold: fires once, then stays disarmed
    expect(ev.filter((e) => e.type === 'stopRequest').length).toBe(1);
    expect(ev.some((e) => e.type === 'sessionEnd')).toBe(false);
    for (let k = t + 3033; k <= t + 3700; k += 33) r.step({ nowMs: k, lm: pose(0.95, false), newFrame: true });
    ev = feed(r, t + 3733, 0.95, 1100);
    expect(ev.at(-1)).toMatchObject({ type: 'sessionEnd', reason: 'gesture' });
  });

  it('the Stop request expires after 5 s without a second gesture and the Segment goes on', () => {
    const { r, t } = runningRunner();
    feed(r, t, 0.95, 1100);
    const ev = [];
    for (let k = t + 1133; k <= t + 7000; k += 33) ev.push(...r.step({ nowMs: k, lm: pose(1, false), newFrame: true }));
    expect(ev.some((e) => e.type === 'stopRequestExpired')).toBe(true);
    expect(r.phase).toBe('running');
  });
});
