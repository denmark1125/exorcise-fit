import { describe, it, expect } from 'vitest';
import { createLazyImps, stepLazyImps, hitLazyImps, clearLazyImps } from './lazy-imps.js';

describe('lazy imps (pure)', () => {
  it('appear after more than 6 s idle, one per 6 s, at most 3; hits clear them first; clear() empties', () => {
    let s = createLazyImps();
    let r = stepLazyImps(s, { nowMs: 6000, lastUnitMs: 0 });
    expect(r.spawned).toBe(false); // exactly 6 s is not "more than"
    r = stepLazyImps(s, { nowMs: 6001, lastUnitMs: 0 });
    expect(r.spawned).toBe(true);
    s = r.state;
    expect(stepLazyImps(s, { nowMs: 9000, lastUnitMs: 0 }).spawned).toBe(false);
    for (const t of [12001, 18001, 24001]) s = stepLazyImps(s, { nowMs: t, lastUnitMs: 0 }).state;
    expect(s.imps).toBe(3);
    let h = hitLazyImps(s);
    expect(h).toMatchObject({ absorbed: true, state: { imps: 2 } });
    h = hitLazyImps(hitLazyImps(h.state).state);
    expect(h.state.imps).toBe(0);
    expect(hitLazyImps(h.state).absorbed).toBe(false);
    expect(clearLazyImps().imps).toBe(0);
  });
});
