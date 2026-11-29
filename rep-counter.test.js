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
