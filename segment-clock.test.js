// Feature: exorcism-snack, Property 20: The segment clock never advances while paused
// Validates: Requirements 9.4, 19.2, 19.3, 19.5
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { createClock, start, pause, resume, elapsedMs, remainingMs } from './segment-clock.js';

describe('segment clock', () => {
  it('counts only running time and stops at the duration', () => {
    let c = start(createClock(30000), 1000);
    expect(elapsedMs(c, 6000)).toBe(5000);
    c = pause(c, 6000);
    expect(elapsedMs(c, 60000)).toBe(5000);
    c = resume(c, 60000);
    expect(remainingMs(c, 70000)).toBe(15000);
    expect(remainingMs(c, 999999)).toBe(0);
  });

  it('Property 20: any pause/resume sequence: elapsed = sum of running intervals, flat while paused', () => {
    fc.assert(
      fc.property(
        fc.array(fc.tuple(fc.integer({ min: 0, max: 5000 }), fc.integer({ min: 0, max: 5000 })), { maxLength: 12 }),
        fc.integer({ min: 1000, max: 200000 }),
        (intervals, duration) => {
          let t = 0;
          let c = start(createClock(duration), t);
          let running = 0;
          for (const [run, paused] of intervals) {
            t += run;
            running += run;
            c = pause(c, t);
            const atPause = elapsedMs(c, t);
            t += paused;
            // Never advances while paused.
            expect(elapsedMs(c, t)).toBe(atPause);
            c = resume(c, t);
          }
          expect(elapsedMs(c, t)).toBe(Math.min(duration, running));
        },
      ),
    );
  });
});
