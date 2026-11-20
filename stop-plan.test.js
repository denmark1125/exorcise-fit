// Task 6.1: resolveSegments, plannedTotalMs, validateMap. **Validates: Requirements 4.2, 4.5, 4.6, 4.8, 4.9, 4.10, 26.7**
import { describe, it, expect } from 'vitest';
import { MAP_CONFIG, FALLBACK_MAP } from './stops.js';
import { resolveSegments, plannedTotalMs, validateMap, chooseMap } from './stop-plan.js';
import { ART } from './art-manifest.js';

const [stop1, stop2, stop3] = MAP_CONFIG;
const clone = (x) => JSON.parse(JSON.stringify(x));
const problemsOf = (mutate) => {
  const map = clone(MAP_CONFIG);
  mutate(map);
  return validateMap(map, ART).problems;
};

describe('resolveSegments', () => {
  it('lion on: squat, second, lion', () => {
    const r = resolveSegments(stop3, { secondMove: 'sumo-hold', lionEnabled: true });
    expect(r.map((s) => s.detectorId)).toEqual(['squats', 'sumo-hold', 'lion']);
  });
  it('lion off: squat, second, squat, three 30 s Segments, no lion left', () => {
    const r = resolveSegments(stop3, { secondMove: 'sumo-hold', lionEnabled: false });
    expect(r.map((s) => s.moveId)).toEqual(['squat', 'second', 'squat']);
    expect(r.map((s) => s.seconds)).toEqual([30, 30, 30]);
    expect(r.some((s) => s.moveId === 'lion' || s.detectorId === 'lion')).toBe(false);
  });
  it('second resolves from the given move, default sumo-hold', () => {
    expect(resolveSegments(stop2, { secondMove: 'punch', lionEnabled: true })[1].detectorId).toBe('punch');
    expect(resolveSegments(stop2)[1].detectorId).toBe('sumo-hold');
  });
});

describe('plannedTotalMs', () => {
  it('Stop 1 = 14 + 60 + 8 s', () => expect(plannedTotalMs(stop1)).toBe(82000));
  it('Stop 2 = 90 + 8 s', () => expect(plannedTotalMs(stop2)).toBe(98000));
  it('Stop 3 = 106 s with lion on and off', () => {
    expect(plannedTotalMs(stop3, { lionEnabled: true })).toBe(106000);
    expect(plannedTotalMs(stop3, { lionEnabled: false })).toBe(106000);
  });
});

describe('validateMap reports each failure type', () => {
  it('unknown move id', () => expect(problemsOf((m) => (m[0].segments[0].moveId = 'jump')).join()).toMatch(/unknown move id/));
  it('non-positive seconds', () => expect(problemsOf((m) => (m[0].segments[0].seconds = 0)).join()).toMatch(/positive/));
  it('no segments', () => expect(problemsOf((m) => (m[0].segments = [])).join()).toMatch(/no Segments/));
  it('unknown art key', () => expect(problemsOf((m) => (m[1].art.demon = 'nope')).join()).toMatch(/unknown demon art key/));
  it('missing art key', () => expect(problemsOf((m) => delete m[1].art.stamp).join()).toMatch(/missing stamp art key/));
  it('marker out of range', () => {
    expect(problemsOf((m) => (m[0].marker.cx = 1.2)).join()).toMatch(/coordinate/);
    expect(problemsOf((m) => (m[0].marker.r = 0.6)).join()).toMatch(/radius/);
  });
  it('duplicate id', () => expect(problemsOf((m) => (m[1].id = 'stop-1')).join()).toMatch(/duplicate id/));
  it('bad colour', () => expect(problemsOf((m) => (m[0].colour = 'purple')).join()).toMatch(/colour/));
  it('intro over 10 words', () =>
    expect(problemsOf((m) => (m[0].intro = 'a b c d e f g h i j k')).join()).toMatch(/intro/));
  it('lion Segment without replacement', () =>
    expect(problemsOf((m) => delete m[2].segments[2].replaceWhenLionOff).join()).toMatch(/replaceWhenLionOff/));
  it('total outside target +/- 30 s', () =>
    expect(problemsOf((m) => (m[1].segments[1].seconds = 100)).join()).toMatch(/planned total/));
  it('total checked with lion off too', () => {
    const p = problemsOf((m) => (m[2].segments[2].replaceWhenLionOff = 'second'));
    expect(p).toEqual([]); // same seconds, still in the window
    const q = problemsOf((m) => (m[2].segments[2].seconds = 1));
    expect(q.join()).toMatch(/lion on/);
    expect(q.join()).toMatch(/lion off/);
  });
  it('empty map', () => expect(validateMap([], ART).ok).toBe(false));
});

describe('fallback (Req 26.7)', () => {
  it('invalid config falls back to FALLBACK_MAP', () => {
    const bad = clone(MAP_CONFIG);
    bad[0].segments[0].moveId = 'jump';
    expect(chooseMap(bad, FALLBACK_MAP, ART)).toBe(FALLBACK_MAP);
  });
  it('valid config is kept', () => expect(chooseMap(MAP_CONFIG, FALLBACK_MAP, ART)).toBe(MAP_CONFIG));
});
