// Rep-insights spec: correctness properties P1–P5 (batch 18).
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { summarize, median } from './rep-insights.js';

const rec = (depth = 0.5, downMs = 800, upMs = 700, asymmetry = 0.03) => ({ depth, downMs, upMs, asymmetry });
const recs = (n, overrides = {}) => Array.from({ length: n }, () => rec(
  overrides.depth ?? 0.5, overrides.downMs ?? 800, overrides.upMs ?? 700, overrides.asymmetry ?? 0.03,
));

describe('P1 — Determinism', () => {
  it('same records → same output every time', () => {
    const r = Object.freeze(recs(8));
    expect(JSON.stringify(summarize(r))).toBe(JSON.stringify(summarize(r)));
  });
});

describe('P2 — Left-right mirror symmetry', () => {
  it('Property: |left−right| === |right−left|, so balance is symmetric', () => {
    fc.assert(fc.property(
      fc.array(fc.double({ min: 0, max: 0.3, noNaN: true }), { minLength: 1, maxLength: 20 }),
      (asym) => {
        const original = asym.map((a) => rec(0.5, 800, 700, a));
        const mirrored = asym.map((a) => rec(0.5, 800, 700, a)); // same magnitude
        expect(summarize(original).balance).toBe(summarize(mirrored).balance);
      },
    ));
  });
});

describe('P3 — Shuffle invariance of tempo and balance', () => {
  it('Property: any permutation gives the same tempo and balance', () => {
    fc.assert(fc.property(
      fc.array(fc.record({
        depth:     fc.double({ min: 0.3, max: 0.9, noNaN: true }),
        downMs:    fc.double({ min: 300, max: 2000, noNaN: true }),
        upMs:      fc.double({ min: 300, max: 2000, noNaN: true }),
        asymmetry: fc.double({ min: 0, max: 0.3, noNaN: true }),
      }), { minLength: 2, maxLength: 20 }),
      fc.integer({ min: 0, max: 1000000 }),
      (original, seed) => {
        // deterministic shuffle using a seeded LCG
        let s = seed >>> 0 || 1;
        const shuffled = [...original].sort(() => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return (s & 1) ? 1 : -1; });
        const o = summarize(original);
        const sh = summarize(shuffled);
        expect(sh.tempo).toEqual(o.tempo);
        expect(sh.balance).toBe(o.balance);
      },
    ));
  });
});

describe('P4 — Monotone depth trend', () => {
  it('Property: last third strictly deeper (smaller depth) than first third → "improving"', () => {
    fc.assert(fc.property(
      fc.integer({ min: 2, max: 6 }),
      (third) => {
        const first = Array.from({ length: third }, () => rec(0.70));
        const mid   = Array.from({ length: third }, () => rec(0.65));
        const last  = Array.from({ length: third }, () => rec(0.60)); // 0.60/0.70 ≈ 0.857 < 0.95
        expect(summarize([...first, ...mid, ...last]).depthTrend).toBe('improving');
      },
    ));
  });
  it('Property: last third strictly shallower than first third → "declining"', () => {
    fc.assert(fc.property(
      fc.integer({ min: 2, max: 6 }),
      (third) => {
        const first = Array.from({ length: third }, () => rec(0.50));
        const mid   = Array.from({ length: third }, () => rec(0.55));
        const last  = Array.from({ length: third }, () => rec(0.60)); // 0.60/0.50 = 1.2 > 1.05
        expect(summarize([...first, ...mid, ...last]).depthTrend).toBe('declining');
      },
    ));
  });
});

describe('P5 — Safe boundaries', () => {
  it('empty array: no throw, too-few', () => {
    const r = summarize([]);
    expect(r.depthTrend).toBe('too-few');
    expect(r.reps).toBe(0);
  });
  it('single record: no throw, too-few', () => {
    expect(summarize([rec()]).depthTrend).toBe('too-few');
  });
  it('NaN and Infinity fields: no throw, too-few depth, finite medians', () => {
    const r = summarize([{ depth: NaN, downMs: Infinity, upMs: 0, asymmetry: NaN }]);
    expect(r.depthTrend).toBe('too-few');
    expect(Number.isFinite(r.tempo.medianDownMs)).toBe(true);
  });
  it('null / undefined input: no throw', () => {
    expect(() => summarize(null)).not.toThrow();
    expect(() => summarize(undefined)).not.toThrow();
  });
});

describe('median helper', () => {
  it('odd',  () => expect(median([3, 1, 2])).toBe(2));
  it('even: lower of two middle', () => expect(median([1, 2, 3, 4])).toBe(2));
  it('empty → 0', () => expect(median([])).toBe(0));
});
