/**
 * rep-counter.test.js — Tests for RepCounter.
 *
 * Property 5: Leg-lift guard exclusion        (task 9.4)
 * Property 6: Hip-descent exclusion + message (task 9.5)
 * Plus deterministic controls, so the properties cannot pass vacuously:
 *   - a clean squat IS counted
 *   - a shallow rep shows "Go a little lower." (Descending → Idle path)
 *   - a too-fast rep with weak hip travel stays silent (only-(d) rule)
 *
 * Every squat is a FULL sequence that reaches the validation step:
 *   standing → mid-descent → bottom → mid-ascent → standing
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import * as fc from 'fast-check';

vi.mock('./status-bus.js', () => {
  let _msg = '';
  return {
    setCoach: vi.fn((msg) => { _msg = typeof msg === 'string' ? msg : msg.text; }),
    getCoach: () => _msg,
  };
});

import { RepCounter } from './rep-counter.js';
import { FormChecker } from './form-checker.js';
import { Config } from './config.js';
import { setCoach } from './status-bus.js';

// ─── Fixtures ────────────────────────────────────────────────────────────────

const STANDING_HIP_Y = 0.4;
const STANDING_DIST = 0.25;            // knee y - hip y while standing
const BASELINE = {
  standingHipKneeDistance: STANDING_DIST,
  standingKneeWidthRatio: 1.0,
  standingHipY: STANDING_HIP_Y,
  hipToKneeLength: STANDING_DIST,
};
const MIN_DESCENT = Config.hipDescentThreshold * BASELINE.hipToKneeLength; // 0.0625

/** Build a 27-landmark array. Knee y = hip y + depthRatio * standing distance. */
function landmarks({ hipY, leftRatio, rightRatio }) {
  const lm = Array.from({ length: 27 }, () => ({ x: 0.5, y: 0.5, visibility: 1 }));
  lm[23] = { x: 0.4, y: hipY, visibility: 1 };
  lm[24] = { x: 0.6, y: hipY, visibility: 1 };
  lm[25] = { x: 0.4, y: hipY + leftRatio * STANDING_DIST, visibility: 1 };
  lm[26] = { x: 0.6, y: hipY + rightRatio * STANDING_DIST, visibility: 1 };
  return lm;
}

const lowerCalls = () =>
  vi.mocked(setCoach).mock.calls.filter(([m]) => (m?.text ?? m) === 'Go a little lower.').length;

/**
 * Feed one full squat. Returns the "Go a little lower." call count after each
 * of the 5 frames, so tests can prove WHEN the message appeared.
 *
 * rep start = frame 2 (first frame below upThreshold); rep end = frame 5.
 */
function runSquat({
  durationMs = 800,
  hipDescent = MIN_DESCENT + 0.01,
  divergence = 0,
  bottomRatio = 0.5,
} = {}) {
  const t0 = 1000;
  const frames = [
    // 1. standing (ratio 1.0)
    { hipY: STANDING_HIP_Y, l: 1.0, r: 1.0, ts: t0 },
    // 2. mid-descent (0.75: below up 0.88, above down 0.60) → rep starts here
    { hipY: STANDING_HIP_Y + hipDescent * 0.5, l: 0.75, r: 0.75, ts: t0 + 100 },
    // 3. bottom
    {
      hipY: STANDING_HIP_Y + hipDescent,
      l: bottomRatio + divergence / 2,
      r: bottomRatio - divergence / 2,
      ts: t0 + 100 + durationMs / 2,
    },
    // 4. mid-ascent (back above downThreshold)
    { hipY: STANDING_HIP_Y + hipDescent * 0.5, l: 0.75, r: 0.75, ts: t0 + 100 + (durationMs * 3) / 4 },
    // 5. standing again → validation happens here
    { hipY: STANDING_HIP_Y, l: 1.0, r: 1.0, ts: t0 + 100 + durationMs },
  ];

  const counts = [];
  for (const f of frames) {
    RepCounter.onFrame(landmarks({ hipY: f.hipY, leftRatio: f.l, rightRatio: f.r }), BASELINE, f.ts);
    counts.push(lowerCalls());
  }
  return counts;
}

beforeEach(() => {
  RepCounter.reset();
  FormChecker.reset();
  vi.mocked(setCoach).mockClear();
});

// ─── Controls (guard against vacuous passes) ─────────────────────────────────

describe('controls', () => {
  it('counts a clean squat exactly once, tagged Good, with no "Go a little lower."', () => {
    const counts = runSquat();
    expect(RepCounter.repCount).toBe(1);
    expect(RepCounter.repList[0].formTag).toBe('Good');
    expect(counts[4]).toBe(0);
  });

  it('shallow rep (never below downThreshold) is not counted and shows "Go a little lower." once, after returning to standing', () => {
    const counts = runSquat({ bottomRatio: 0.75 });
    expect(RepCounter.repCount).toBe(0);
    expect(counts.slice(0, 4)).toEqual([0, 0, 0, 0]);
    expect(counts[4]).toBe(1);
  });

  it('too-fast rep with weak hip travel stays silent (message only when (d) is the only failure)', () => {
    const counts = runSquat({ durationMs: 300, hipDescent: 0.01 });
    expect(RepCounter.repCount).toBe(0);
    expect(counts[4]).toBe(0);
  });

  it('a clean squat after a failed one clears the stale message', () => {
    runSquat({ bottomRatio: 0.75 });                 // shows "Go a little lower."
    runSquat();                                      // new rep starts → message cleared
    const last = vi.mocked(setCoach).mock.calls.at(-1)[0]?.text ?? '';
    expect(last).not.toBe('Go a little lower.');
    expect(RepCounter.repCount).toBe(1);
  });
});

// ─── Property 5 ──────────────────────────────────────────────────────────────

describe('Property 5: Leg-lift guard exclusion', () => {
  it('never counts a rep when left/right divergence exceeds legLiftDivergence, and stays silent', () => {
    // Feature: squat-counter, Property 5: Leg-lift guard exclusion
    fc.assert(
      fc.property(
        fc.float({ min: Math.fround(Config.legLiftDivergence + 0.001), max: Math.fround(0.6), noNaN: true }),
        fc.integer({ min: 700, max: 2000 }),
        (divergence, durationMs) => {
          RepCounter.reset();
          FormChecker.reset();
          vi.mocked(setCoach).mockClear();

          // Everything else is valid (depth, duration, hip travel).
          runSquat({ divergence, durationMs });

          return RepCounter.repCount === 0 && lowerCalls() === 0;
        }
      ),
      { numRuns: 100 }
    );
  });
});

// ─── Property 6 ──────────────────────────────────────────────────────────────

describe('Property 6: Hip-descent exclusion with message', () => {
  it('never counts a rep with too little hip travel; "Go a little lower." appears exactly once, only after returning to standing', () => {
    // Feature: squat-counter, Property 6: Hip-descent exclusion with message
    fc.assert(
      fc.property(
        fc.float({ min: Math.fround(0), max: Math.fround(MIN_DESCENT - 0.0001), noNaN: true }),
        fc.integer({ min: 700, max: 2000 }),
        (hipDescent, durationMs) => {
          RepCounter.reset();
          FormChecker.reset();
          vi.mocked(setCoach).mockClear();

          // Everything else is valid (depth, duration, no divergence).
          const counts = runSquat({ hipDescent, durationMs });

          const neverDuringDescent = counts.slice(0, 4).every((c) => c === 0);
          const exactlyOnceAtEnd = counts[4] === 1;
          return RepCounter.repCount === 0 && neverDuringDescent && exactlyOnceAtEnd;
        }
      ),
      { numRuns: 100 }
    );
  });
});

describe('P2 — Left-right mirror symmetry (batch 18, rep-insights spec)', () => {
  it('Property: recording left↔right swapped landmarks gives the same asymmetry', () => {
    fc.assert(
      fc.property(
        fc.array(fc.double({ min: 0, max: 0.4, noNaN: true }), { minLength: 1, maxLength: 20 }),
        (deltas) => {
          // Run one frame per delta with left deeper than right, then mirrored.
          const run = (flip) => {
            RepCounter.reset(); FormChecker.reset(); vi.mocked(setCoach).mockClear();
            deltas.forEach((delta, i) => {
              const leftRatio  = flip ? 0.6 + delta : 0.6;
              const rightRatio = flip ? 0.6 : 0.6 + delta;
              RepCounter.onFrame(landmarks({ hipY: 0.4, leftRatio, rightRatio }), BASELINE, 1000 + i * 60);
            });
            return RepCounter.repList.map((r) => r.asymmetry);
          };
          const orig = run(false);
          const mirr = run(true);
          expect(orig).toEqual(mirr); // |left−right| = |right−left|
        },
      ),
      { numRuns: 20 },
    );
  });
});
describe('P6 — Insight record fields do not change repCount (rep-insights spec)', () => {
  it('after a valid squat the new record fields carry finite values and repCount is unchanged by reading them', () => {
    RepCounter.reset();
    FormChecker.reset();
    vi.mocked(setCoach).mockClear();
    runSquat({ hipDescent: MIN_DESCENT + 0.01, durationMs: 700 });
    expect(RepCounter.repCount).toBe(1);
    const entry = RepCounter.repList[0];
    expect(Number.isFinite(entry.depth)).toBe(true);
    expect(entry.depth).toBeGreaterThan(0);
    expect(Number.isFinite(entry.downMs)).toBe(true);
    expect(entry.downMs).toBeGreaterThanOrEqual(0);
    expect(Number.isFinite(entry.upMs)).toBe(true);
    expect(entry.upMs).toBeGreaterThanOrEqual(0);
    expect(Number.isFinite(entry.asymmetry)).toBe(true);
    expect(entry.asymmetry).toBeGreaterThanOrEqual(0);
    expect(RepCounter.repCount).toBe(1);
  });

  it('Property: same frame sequence with recordInsights true vs false gives identical repCount, repNumber, timestampMs, formTag', () => {
    // RepCounter.recordInsights = false skips the depth/downMs/upMs/asymmetry push;
    // the core fields (repCount, repNumber, timestampMs, formTag) must be identical.
    fc.assert(
      fc.property(
        fc.array(fc.double({ min: 0, max: 1.5, noNaN: true }), { minLength: 10, maxLength: 80 }),
        (ratios) => {
          const run = (record) => {
            RepCounter.reset(); FormChecker.reset(); vi.mocked(setCoach).mockClear();
            RepCounter.recordInsights = record;
            ratios.forEach((r, i) => RepCounter.onFrame(landmarks({ hipY: 0.4, leftRatio: r, rightRatio: r }), BASELINE, 1000 + i * 50));
            RepCounter.recordInsights = true; // restore
            return { count: RepCounter.repCount, list: RepCounter.repList.map(({ repNumber, timestampMs, formTag }) => ({ repNumber, timestampMs, formTag })) };
          };
          const withIns = run(true);
          const withOut = run(false);
          expect(withOut.count).toBe(withIns.count);
          expect(withOut.list).toEqual(withIns.list);
        },
      ),
      { numRuns: 15 },
    );
  });
});

describe('Tempo at the lowest point (batch 18 fix 2)', () => {
  const ratioOf = (f) => { // the same arithmetic the counter uses
    const lm = landmarks({ hipY: f.hipY, leftRatio: f.r, rightRatio: f.r });
    return ((lm[25].y + lm[26].y) / 2 - (lm[23].y + lm[24].y) / 2) / STANDING_DIST;
  };
  const frame = (r, ts) => ({ r, ts, hipY: STANDING_HIP_Y + (1 - r) * 0.15 });

  it('Property: downMs + upMs is the whole rep, and the lowest time is the first frame of the minimum depth', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            depth: fc.double({ min: 0.3, max: 0.55, noNaN: true }),
            down: fc.integer({ min: 3, max: 7 }),
            hold: fc.integer({ min: 0, max: 5 }),
            up: fc.integer({ min: 3, max: 7 }),
            dt: fc.integer({ min: 120, max: 200 }),
          }),
          { minLength: 1, maxLength: 4 },
        ),
        (squats) => {
          RepCounter.reset(); FormChecker.reset();
          const frames = [];
          let ts = 1000;
          const push = (r, dt) => { ts += dt; frames.push(frame(r, ts)); };
          push(1.0, 100); push(1.0, 100);
          for (const q of squats) {
            for (let i = 1; i <= q.down; i++) push(i === q.down ? q.depth : 1 - ((1 - q.depth) * i) / q.down, q.dt);
            for (let i = 0; i < q.hold; i++) push(q.depth, q.dt);
            for (let i = 1; i <= q.up; i++) push(q.depth + ((1 - q.depth) * i) / q.up + (i === q.up ? 0.02 : 0), q.dt);
            push(1.0, q.dt); push(1.0, q.dt);
          }
          frames.forEach((f) => RepCounter.onFrame(landmarks({ hipY: f.hipY, leftRatio: f.r, rightRatio: f.r }), BASELINE, f.ts));
          expect(RepCounter.repCount).toBeGreaterThanOrEqual(1);
          for (const rec of RepCounter.repList) {
            const start = rec.timestampMs - (rec.downMs + rec.upMs);
            const inRep = frames.filter((f) => f.ts >= start && f.ts <= rec.timestampMs);
            const minRatio = Math.min(...inRep.map(ratioOf));
            const firstMin = inRep.find((f) => Math.abs(ratioOf(f) - minRatio) < 1e-12);
            expect(rec.lowestTimestampMs).toBe(firstMin.ts);
            expect(rec.downMs).toBe(firstMin.ts - start);
            expect(rec.upMs).toBe(rec.timestampMs - firstMin.ts);
            expect(rec.downMs + rec.upMs).toBe(rec.timestampMs - start);
            expect(rec.depth).toBeCloseTo(minRatio, 10);
          }
        },
      ),
      { numRuns: 60 },
    );
  });

  it('a squat with a long hold at the bottom: down time stops at the first lowest frame (the old code gave 0.3 s down for the crossing frame)', () => {
    RepCounter.reset(); FormChecker.reset();
    // down 0.4 s to the lowest point, then 1.5 s held at the same depth, then 0.4 s up
    const seq = [[1.0, 1000], [0.75, 1100], [0.55, 1300], [0.5, 1400], [0.5, 1900], [0.5, 2400], [0.5, 2900], [0.7, 3100], [0.95, 3300], [1.0, 3400]];
    seq.forEach(([r, ts]) => { const f = frame(r, ts); RepCounter.onFrame(landmarks({ hipY: f.hipY, leftRatio: r, rightRatio: r }), BASELINE, ts); });
    expect(RepCounter.repCount).toBe(1);
    const rec = RepCounter.repList[0];
    expect(rec.lowestTimestampMs).toBe(1400); // the first frame at the minimum depth
    expect(rec.downMs).toBe(300);
    expect(rec.upMs).toBe(1900); // lowest frame (1400) → standing again (3300)
  });
});
