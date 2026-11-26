import { describe, it, expect } from 'vitest';
import { addQi, qiFull, createAttack, stepAttack, repAgainstAttack, bossPhase, comboRank, WINDUP_MS } from './fight.js';

describe('Qi meter', () => {
  it('rep +1, Perfect +2, Counter +2, full at 8 and capped there', () => {
    let qi = 0;
    qi = addQi(qi, 'rep');
    qi = addQi(qi, 'perfect');
    qi = addQi(qi, 'counter');
    expect(qi).toBe(5);
    expect(qiFull(qi)).toBe(false);
    qi = addQi(addQi(qi, 'perfect'), 'perfect');
    expect(qi).toBe(8);
    expect(qiFull(qi)).toBe(true);
  });
});

describe('wind-up and Counter', () => {
  it('wind-up after 8 s; a rep inside it is a Counter; otherwise it throws after 1.5 s', () => {
    let a = createAttack(0);
    expect(stepAttack(a, 7999).event).toBeNull();
    let r = stepAttack(a, 8000);
    expect(r.event).toBe('windup');
    a = r.state;
    const c = repAgainstAttack(a, 8700);
    expect(c.counter).toBe(true);
    expect(c.state.windupSinceMs).toBeNull();
    expect(repAgainstAttack(c.state, 9000).counter).toBe(false);
    r = stepAttack(a, 8000 + WINDUP_MS);
    expect(r.event).toBe('throw');
    expect(r.state.nextAtMs).toBe(8000 + WINDUP_MS + 8000);
  });
});

describe('boss phase and combo rank', () => {
  it('phase 2 at half HP, only for the boss', () => {
    expect(bossPhase(8, 15, true)).toBe(1);
    expect(bossPhase(7, 15, true)).toBe(2);
    expect(bossPhase(0, 15, false)).toBe(1);
  });
  it('ranks', () => {
    expect([2, 3, 5, 8, 12].map(comboRank)).toEqual(['', 'Good', 'Great', 'Awesome', 'Legend!']);
  });
});
