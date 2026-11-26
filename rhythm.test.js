import { describe, it, expect } from 'vitest';
import { createBeat, judgeRep, adaptPace, beatCue, BEAT_MIN_MS, BEAT_MAX_MS } from './rhythm.js';

describe('Perfect or Good', () => {
  it('within ±0.6 s of a drum hit is Perfect, otherwise Good (never a miss)', () => {
    const b = createBeat(0, 3000);
    expect(judgeRep(b, 3000)).toBe('perfect');
    expect(judgeRep(b, 3600)).toBe('perfect');
    expect(judgeRep(b, 5400)).toBe('perfect');
    expect(judgeRep(b, 3601)).toBe('good');
    expect(judgeRep(b, 4500)).toBe('good');
    expect(beatCue(b, 500)).toBe('Down');
    expect(beatCue(b, 2000)).toBe('Up');
  });
});

describe('adaptive pace', () => {
  const reps = (beat, times) => times.reduce((b, t) => adaptPace(b, t), beat);
  it('3 slow reps slow the beat by 0.3 s; 3 fast reps speed it up by 0.2 s', () => {
    expect(reps(createBeat(0, 3000), [0, 3500, 7000, 10500]).periodMs).toBe(3300);
    expect(reps(createBeat(0, 3000), [0, 2500, 5000, 7500]).periodMs).toBe(2800);
  });
  it('mixed reps keep the beat; the limits are 2.4 s and 4.0 s', () => {
    expect(reps(createBeat(0, 3000), [0, 3500, 6000, 9500]).periodMs).toBe(3000);
    expect(reps(createBeat(0, 3900), [0, 5000, 10000, 15000]).periodMs).toBe(BEAT_MAX_MS);
    expect(reps(createBeat(0, 2500), [0, 1000, 2000, 3000]).periodMs).toBe(BEAT_MIN_MS);
  });
});
