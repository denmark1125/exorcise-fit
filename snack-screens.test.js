// snack-screens.test.js: the insight lines of the workout report (batch 18 fix 2).
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { insightLines } from './snack-screens.js';
import { summarize } from './rep-insights.js';

const rec = (depth) => ({ depth, downMs: 1200, upMs: 900, asymmetry: 0.02 });
const reps = (first, last) => [...Array(3).fill(first), ...Array(3).fill(last)].map(rec);

describe('insight lines', () => {
  it('a deeper second half (smaller depth ratio) shows a "+" percentage', () => {
    const html = insightLines(summarize(reps(0.7, 0.62)));
    expect(html).toContain('Getting deeper! +');
    expect(html).not.toContain('Getting deeper! -');
  });

  it('a shallower second half shows the decline with a "-" percentage', () => {
    const html = insightLines(summarize(reps(0.55, 0.62)));
    expect(html).toContain('Shallower toward the end -');
  });

  it('Property: deeper → "+", shallower → "-" for any depths that change by more than 8%', () => {
    fc.assert(fc.property(
      fc.double({ min: 0.4, max: 0.7, noNaN: true }),
      fc.double({ min: 0.08, max: 0.3, noNaN: true }),
      fc.boolean(),
      (base, change, deeper) => {
        const last = deeper ? base * (1 - change) : base * (1 + change);
        const html = insightLines(summarize(reps(base, last)));
        expect(html).toContain(deeper ? 'Getting deeper! +' : 'Shallower toward the end -');
      },
    ));
  });

  it('the tempo line says Down and Up with the lowest-point times: "Down 1.2s · Up 0.9s"', () => {
    expect(insightLines(summarize(reps(0.6, 0.6)))).toContain('Down 1.2s · Up 0.9s');
  });
});
