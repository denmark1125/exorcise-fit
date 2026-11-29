// Task 6.1: resolveSegments, plannedTotalMs, validateMap. **Validates: Requirements 4.2, 4.5, 4.6, 4.8, 4.9, 4.10, 26.7**
import { describe, it, expect } from 'vitest';
import { MAP_CONFIG, FALLBACK_MAP } from './stops.js';
import { resolveSegments, plannedTotalMs, validateMap, chooseMap, stopHp } from './stop-plan.js';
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
  it('lion off: squat, second, squat with the same targets, no lion left', () => {
    const r = resolveSegments(stop3, { secondMove: 'sumo-hold', lionEnabled: false });
    expect(r.map((s) => s.moveId)).toEqual(['squat', 'second', 'squat']);
    expect(r.map((s) => s.target)).toEqual([4, 3, 4]);
    expect(r.some((s) => s.moveId === 'lion' || s.detectorId === 'lion')).toBe(false);
  });
  it('second resolves from the given move, default sumo-hold', () => {
    expect(resolveSegments(stop2, { secondMove: 'punch', lionEnabled: true })[1].detectorId).toBe('punch');
    expect(resolveSegments(stop2)[1].detectorId).toBe('sumo-hold');
  });
});

describe('count targets and the 60 s cap (owner, 2026-11-25)', () => {
  it('targets (boss test 2026-11-27): Stop 1 5+5, Stop 2 5+3, Stop 3 4+3+4; the demon HP is their sum', () => {
    expect(MAP_CONFIG.map((s) => s.segments.map((g) => g.target))).toEqual([[5, 5], [5, 3], [4, 3, 4]]);
    expect(MAP_CONFIG.map(stopHp)).toEqual([10, 8, 11]);
  });
  it('Segment caps: 40 s by default; Stop 3 20 / 30 / 20 s, and its Sumo hold is still there with room for every charge', () => {
    expect(resolveSegments(stop1).map((g) => g.seconds)).toEqual([40, 40]);
    const r = resolveSegments(stop3);
    expect(r.map((g) => g.seconds)).toEqual([20, 30, 20]);
    expect(r[1].detectorId).toBe('sumo-hold');
    expect(r[1].seconds * 1000).toBeGreaterThanOrEqual(r[1].target * 3000 + 9000);
  });
  it('longest run: every Stop at most 90 s of Segments and rests (plus the Stop 1 tutorial)', () => {
    expect(plannedTotalMs(stop1)).toBe(14000 + 80000 + 10000);
    for (const s of MAP_CONFIG) expect(plannedTotalMs(s) - (s.tutorial ? 14000 : 0)).toBeLessThanOrEqual(90000);
  });
});

describe('validateMap reports each failure type', () => {
  it('unknown move id', () => expect(problemsOf((m) => (m[0].segments[0].moveId = 'jump')).join()).toMatch(/unknown move id/));
  it('target not a positive whole number', () => {
    expect(problemsOf((m) => (m[0].segments[0].target = 0)).join()).toMatch(/target/);
    expect(problemsOf((m) => (m[0].segments[0].target = 2.5)).join()).toMatch(/target/);
    expect(problemsOf((m) => delete m[0].segments[0].target).join()).toMatch(/target/);
  });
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
  it('the old targetSeconds field is rejected', () =>
    expect(problemsOf((m) => (m[1].targetSeconds = 90)).join()).toMatch(/targetSeconds/));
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
