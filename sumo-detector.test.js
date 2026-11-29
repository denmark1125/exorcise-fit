// Validates: Requirements 13.10 to 13.15
import { describe, it, expect } from 'vitest';
import { createSumoDetector } from './sumo-detector.js';
import { createSessionRunner } from './session-runner.js';

const D = 0.25;
const BASE = { standingHipKneeDistance: D, standingKneeWidthRatio: 1, standingHipY: 0.4, hipToKneeLength: D };

/** Hips at 0.4; each knee at hip + ratio * D; knee spread 0.2 = normal, 0.1 = caving in. */
function lm(left, right = left, spread = 0.2) {
  const a = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 1 }));
  a[23] = { x: 0.4, y: 0.4, visibility: 1 };
  a[24] = { x: 0.6, y: 0.4, visibility: 1 };
  a[25] = { x: 0.5 - spread / 2, y: 0.4 + left * D, visibility: 1 };
  a[26] = { x: 0.5 + spread / 2, y: 0.4 + right * D, visibility: 1 };
  return a;
}

function feed(det, ms, frame, t0 = 0) {
  const ev = [];
  for (let t = t0; t <= t0 + ms; t += 33) ev.push(...det.onFrame({ lm: frame(t), baseline: BASE, nowMs: t }).map((e) => ({ ...e, t })));
  return ev;
}

describe('Sumo hold', () => {
  it('a low, level hold counts one clean Unit per 3 s and shows the hold seconds left', () => {
    const d = createSumoDetector();
    d.reset(0, BASE, 45000);
    const ev = feed(d, 9100, () => lm(0.7));
    expect(ev.filter((e) => e.type === 'unit').length).toBe(3);
    expect(ev.every((e) => e.type !== 'unit' || e.clean)).toBe(true);
    expect(d.view().holdSecondsLeft).toBe(36);
  });

  it('standing at or above the Low stance threshold adds no hold time; after 1 s: Sink down', () => {
    const d = createSumoDetector();
    d.reset(0, BASE, 45000);
    const ev = feed(d, 1500, () => lm(0.8));
    expect(ev.filter((e) => e.type === 'unit')).toEqual([]);
    const sh = ev.filter((e) => e.type === 'formError' && e.kind === 'shallow');
    expect(sh.length).toBe(1);
    expect(sh[0].t).toBeGreaterThan(1000);
    expect(d.view().holdSecondsLeft).toBe(45);
  });

  it('"Sink down" at most once per Segment, even when standing for 20 s; again after reset (2026-11-28)', () => {
    const d = createSumoDetector();
    d.reset(0, BASE, 30000);
    const sh = feed(d, 20000, () => lm(0.8)).filter((e) => e.type === 'formError' && e.kind === 'shallow');
    expect(sh.length).toBe(1);
    d.reset(30000, BASE, 30000);
    const again = feed(d, 2000, () => lm(0.8)).filter((e) => e.type === 'formError' && e.kind === 'shallow');
    expect(again.length).toBe(1);
  });
  it('a leg lift (sides differ by more than 0.15) breaks the hold; the 3 s restart', () => {
    const d = createSumoDetector();
    d.reset(0, BASE, 45000);
    let ev = feed(d, 2500, () => lm(0.7));
    ev = ev.concat(feed(d, 300, () => lm(0.7, 0.5), 2533));
    ev = ev.concat(feed(d, 2500, () => lm(0.7), 2866));
    expect(ev.filter((e) => e.type === 'unit')).toEqual([]);
  });

  it('knees caving in while low: one knees error, and that Unit is not clean', () => {
    const d = createSumoDetector();
    d.reset(0, BASE, 45000);
    const ev = feed(d, 3100, (t) => lm(0.7, 0.7, t > 500 && t < 1000 ? 0.1 : 0.2));
    expect(ev.filter((e) => e.type === 'formError' && e.kind === 'knees').length).toBe(1);
    expect(ev.find((e) => e.type === 'unit').clean).toBe(false);
  });

  it('the Segment speaks 20, 10 and 5 seconds left, only marks below its length', () => {
    const run = (seconds) => {
      const d = createSumoDetector();
      const r = createSessionRunner({
        stopId: 'x', intro: 'Hi.', tutorial: false,
        plan: [{ moveId: 'second', detectorId: 'sumo-hold', seconds }],
        baseline: BASE, detectors: { 'sumo-hold': d },
      });
      const ev = [];
      for (let t = 0; r.phase !== 'ended' && t < 100000; t += 33) ev.push(...r.step({ nowMs: t, lm: lm(0.7), newFrame: true }));
      return ev.filter((e) => e.type === 'secondsLeft').map((e) => e.n);
    };
    expect(run(30)).toEqual([20, 10, 5]);
    expect(run(15)).toEqual([10, 5]);
  });
});
