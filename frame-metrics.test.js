import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { computeFrameMetrics } from './frame-metrics.js';
import { RepCounter } from './rep-counter.js';

const BASE = { standingHipKneeDistance: 0.25, standingKneeWidthRatio: 1, standingHipY: 0.4, hipToKneeLength: 0.25, standingTorsoLength: 0.3 };

function pose(hipY, kneeL, kneeR, kneeSpread = 0.2) {
  const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 1 }));
  lm[23] = { x: 0.4, y: hipY, visibility: 1 };
  lm[24] = { x: 0.6, y: hipY, visibility: 1 };
  lm[25] = { x: 0.5 - kneeSpread / 2, y: hipY + kneeL, visibility: 1 };
  lm[26] = { x: 0.5 + kneeSpread / 2, y: hipY + kneeR, visibility: 1 };
  return lm;
}

describe('computeFrameMetrics', () => {
  it('agrees with RepCounter.lastMetrics on depth and knee width', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0.2, max: 0.6, noNaN: true }),
        fc.double({ min: 0.02, max: 0.3, noNaN: true }),
        fc.double({ min: 0.02, max: 0.3, noNaN: true }),
        fc.double({ min: 0.05, max: 0.4, noNaN: true }),
        (hipY, l, r, spread) => {
          const lm = pose(hipY, l, r, spread);
          RepCounter.reset();
          RepCounter.onFrame(lm, BASE, 0);
          const m = computeFrameMetrics(lm, BASE, 1);
          expect(m.depthRatio).toBeCloseTo(RepCounter.lastMetrics.depthRatio, 12);
          expect(m.kneeWidthRatio).toBeCloseTo(RepCounter.lastMetrics.kneeWidthRatio, 12);
          expect(m.leftDepthRatio).toBeCloseTo(RepCounter.lastMetrics.leftDepthRatio, 12);
        },
      ),
    );
  });

  it('returns nulls for an empty pose instead of throwing', () => {
    const m = computeFrameMetrics([], BASE, 1);
    expect(m.depthRatio).toBeNull();
    expect(computeFrameMetrics(null, BASE).depthRatio).toBeNull();
  });

  it('arm extension uses the aspect for x', () => {
    const lm = pose(0.4, 0.25, 0.25);
    lm[11] = { x: 0.4, y: 0.2 };
    lm[15] = { x: 0.1, y: 0.2 };
    expect(computeFrameMetrics(lm, BASE, 2).extL).toBeCloseTo((0.3 * 2) / 0.3);
  });
});
