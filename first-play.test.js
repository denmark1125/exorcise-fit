// Batch 22 fix 2: the owner's video of a first-time player (2026-11-29 13:41), run A and run B.
// Each block names the cause it checks: (a) shoulders off screen pass the gate, (b) a replay keeps the
// old baseline, (c) a player who keeps moving never triggers the hip-still re-baseline.
import { describe, it, expect, beforeEach } from 'vitest';
import * as fc from 'fast-check';
import { VisibilityGuard } from './visibility-guard.js';
import { createSessionRunner } from './session-runner.js';
import { resolveSegments } from './stop-plan.js';
import { SquatDetector } from './squat-detector.js';
import { createSnackApp } from './snack-app.js';
import { createStorage } from './storage.js';
import { setCoach } from './status-bus.js';

/** A body with all landmarks seen (visibility 0.9, as MediaPipe reports even for off-screen parts). */
function body({ shoulderY = 0.25 } = {}) {
  const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.9 }));
  const pair = (l, r, dx, y) => { lm[l] = { x: 0.5 - dx, y, visibility: 0.9 }; lm[r] = { x: 0.5 + dx, y, visibility: 0.9 }; };
  pair(11, 12, 0.1, shoulderY);
  pair(23, 24, 0.08, 0.5);
  pair(25, 26, 0.12, 0.7);
  pair(27, 28, 0.1, 0.9);
  return lm;
}

describe('(a) the shoulder-to-knee gate and off-screen landmarks', () => {
  it('run A: shoulders above the top of the frame (y < 0) with visibility 0.9 are NOT in view', () => {
    expect(VisibilityGuard.shoulderToKnee(body({ shoulderY: -0.08 }))).toBe(false);
  });

  it('Property: any of the 6 points outside the frame (with a small margin) fails the gate, inside passes', () => {
    fc.assert(fc.property(
      fc.constantFrom(11, 12, 23, 24, 25, 26),
      fc.constantFrom(['y', -0.05], ['y', 1.05], ['x', -0.03], ['x', 1.03], ['y', 0.005]),
      (idx, [axis, v]) => {
        const lm = body();
        lm[idx] = { ...lm[idx], [axis]: v };
        expect(VisibilityGuard.shoulderToKnee(lm)).toBe(false);
      },
    ));
    expect(VisibilityGuard.shoulderToKnee(body())).toBe(true);
  });
});

// The real runner, SquatDetector and RepCounter. The baseline was measured at full size (hip-to-knee 0.2).
const BASE = { standingHipKneeDistance: 0.2, hipToKneeLength: 0.2, standingHipY: 0.5, standingKneeWidthRatio: 1.5, standingHipWidth: 0.16 };
function pose(drop, k) {
  const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 1 }));
  const put = (i, x, y) => { lm[i] = { x: 0.5 + k * (x - 0.5), y: 0.5 + k * (y - 0.5), visibility: 1 }; };
  for (const [l, r, dx, y] of [[11, 12, 0.1, 0.25 + drop], [23, 24, 0.08, 0.5 + drop], [25, 26, 0.12, 0.7], [27, 28, 0.1, 0.9]]) { put(l, 0.5 - dx, y); put(r, 0.5 + dx, y); }
  return lm;
}
/** Squatting without a pause: 1 s down, 1 s up, again, from the first frame of the Segment. */
const nonStop = (u, periodMs) => { const c = u % periodMs; const h = periodMs / 2; return 0.12 * (c < h ? c / h : 1 - (c - h) / h); };

function playMoving(k, periodMs, seconds) {
  const stop = { id: 't', intro: 'Hi.', tutorial: false, segments: [{ moveId: 'squat', target: 99 }] };
  const runner = createSessionRunner({ stopId: 't', intro: 'Hi.', tutorial: false, quick: true, plan: resolveSegments(stop), baseline: BASE, detectors: { squats: SquatDetector } });
  let start = null;
  let units = 0;
  const rebase = [];
  for (let t = 0; t < 200000; t += 33) {
    const evs = runner.step({ nowMs: t, lm: pose(start === null ? 0 : nonStop(t - start, periodMs), k), newFrame: true, intents: [] });
    for (const e of evs) {
      if (e.type === 'segmentStart') start = t;
      if (e.type === 'unit') units += 1;
      if (e.type === 'rebaseline') rebase.push(e);
    }
    if (start !== null && t - start > seconds * 1000) break;
  }
  return { units, rebase, squats: Math.floor((seconds * 1000) / periodMs) };
}

describe('(c) run B: a player who keeps squatting at a distance the baseline does not fit', () => {
  it('30 s of non-stop squats at 0.75 of the Calibration size: they count (the old code counted 0)', () => {
    const r = playMoving(0.75, 2000, 30);
    expect(r.rebase.some((e) => e.phase === 'done')).toBe(true);
    expect(r.units).toBeGreaterThanOrEqual(r.squats - 5); // about 6 s of watching, then the rest count
  });

  it('Property: scale 0.6-0.85, pace 1.6-3 s per squat, never still: at least half of the squats count', () => {
    fc.assert(fc.property(fc.double({ min: 0.6, max: 0.85, noNaN: true }), fc.integer({ min: 1600, max: 3000 }), (k, period) => {
      const r = playMoving(k, period, 30);
      expect(r.units).toBeGreaterThanOrEqual(Math.floor(r.squats / 2));
    }), { numRuns: 15 });
  });

  it('at the right distance the same non-stop squats all count and never re-baseline', () => {
    const r = playMoving(1, 2000, 30);
    expect(r.rebase).toEqual([]);
    expect(r.units).toBeGreaterThanOrEqual(r.squats - 1);
  });
});

describe('(b) a replay from the map uses the new Calibration, not the old one', () => {
  beforeEach(() => setCoach(''));
  it('close Calibration → Stop 1 → map → normal Calibration → Stop 1: the detector gets the new baseline', async () => {
    const baselines = [{ ...BASE, standingHipKneeDistance: 0.3, hipToKneeLength: 0.3 }, BASE];
    let calibrations = 0;
    const phase = {
      currentPhase: 'loading', baseline: null,
      advance(p) { this.currentPhase = p; },
      reset() { this.currentPhase = 'loading'; this.baseline = null; }, // as PhaseController.reset()
      setBaseline(b) { this.baseline = b; },
      onFrame() {
        if (this.currentPhase === 'precheck') this.currentPhase = 'calibration';
        else if (this.currentPhase === 'calibration') { this.baseline = baselines[Math.min(calibrations++, 1)]; this.currentPhase = 'counting'; }
      },
    };
    const seen = [];
    const det = { id: 'squats', unitName: { one: 'squat', many: 'squats' }, reset() {}, missing: () => null, abort() {}, view: () => ({ count: 0 }),
      onFrame({ baseline }) { seen.push(baseline.standingHipKneeDistance); return []; } };
    const m = new Map();
    const storage = createStorage({ getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }, { clock: () => 1.8e12 });
    let t = 0;
    const app = createSnackApp({
      storage, camera: { streaming: false, state: 'granted', get isStreaming() { return this.streaming; }, start() { this.streaming = true; return Promise.resolve(); }, stop() { this.streaming = false; } },
      loader: { load: () => Promise.resolve({}) }, phase, resetPipeline: () => phase.reset(), navLanguage: 'en-US', howto: false,
      detectors: { squats: det }, audio: { unlock() {}, say() {}, cues() {}, cancel() {}, isAvailable: () => true }, mono: () => t, wall: () => 1.8e12 + t,
    });
    app.mount();
    const flush = () => new Promise((r) => setTimeout(r, 0));
    const run = async (ms) => { const end = t + ms; for (; t <= end; t += 33) { app.onPoseFrame(body(), t); app.tick(t); if (t % 990 === 0) await Promise.resolve(); } };
    app.intent('primary'); await flush(); await flush();
    await run(45000);
    expect(seen.length).toBeGreaterThan(0);
    // run A starts with the close baseline (0.3); the still re-baseline then measures about 0.2
    expect(seen[0]).toBe(0.3);
    app.intent('stop'); // ends the Stop
    await run(500);
    if (app.state.screen === 'results') app.intent('secondary');
    if (app.state.screen !== 'fair-map') app.intent('primary');
    expect(app.state.screen).toBe('fair-map');
    seen.length = 0;
    app.intent('primary'); await flush(); await flush();
    await run(45000);
    expect(seen.length).toBeGreaterThan(0);
    // run B: from its first frame the detector gets exactly the new Calibration object (0.2), not run A's
    // close baseline (0.3) nor run A's re-measured one (0.19999…)
    expect(seen[0]).toBe(0.2);
    expect(seen.every((d) => d === 0.2)).toBe(true);
  });
});
