import { describe, it, expect } from 'vitest';
import { createPolicy, decide, nextQueued } from './voice-policy.js';

const rem = (key) => ({ text: key, priority: 'critical', reminder: true, key });

describe('voice policy (Requirement 16 criteria 5, 6)', () => {
  it('the same reminder at most once per 8 s', () => {
    let s = createPolicy();
    let r = decide(s, rem('knees'), 0, false);
    expect(r.action).toBe('speak');
    r = decide(r.state, rem('knees'), 7999, false);
    expect(r.action).toBe('drop');
    r = decide(r.state, rem('knees'), 8000, false);
    expect(r.action).toBe('speak');
  });

  it('any two reminders at least 4 s apart', () => {
    let r = decide(createPolicy(), rem('knees'), 0, false);
    expect(decide(r.state, rem('shallow'), 3999, false).action).toBe('drop');
    expect(decide(r.state, rem('shallow'), 4000, false).action).toBe('speak');
  });

  it('critical cancels the playing line; normal queues, at most 3, stale skipped', () => {
    let s = createPolicy();
    expect(decide(s, { text: 'Three.', priority: 'critical' }, 0, true).action).toBe('cancel-then-speak');
    for (let i = 0; i < 5; i++) s = decide(s, { text: `n${i}`, priority: 'normal' }, i * 100, true).state;
    expect(s.queue.map((q) => q.line.text)).toEqual(['n2', 'n3', 'n4']);
    const r = nextQueued(s, 4300); // n2 queued at 200 is 4100 ms old → stale
    expect(r.line.text).toBe('n3');
  });
});
