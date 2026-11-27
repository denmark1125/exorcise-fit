// Task 6.1: the shipped Map config is valid data. **Validates: Requirements 4.1, 4.2, 4.4, 4.8, 24.6**
import { describe, it, expect } from 'vitest';
import { MAP_CONFIG, FALLBACK_MAP } from './stops.js';
import { validateMap } from './stop-plan.js';
import { ART } from './art-manifest.js';

describe('shipped map', () => {
  it('validates against the art manifest', () => {
    expect(validateMap(MAP_CONFIG, ART)).toEqual({ ok: true, problems: [] });
  });
  it('has three Stops in order with the required place and demon names', () => {
    expect(MAP_CONFIG.map((s) => [s.placeName, s.demonName])).toEqual([
      ['Temple Plaza', 'Sitting Demon'],
      ['Troupe Ground', 'Phone-Scroll Demon'],
      ['Lion Dance Stage', 'Night-Owl Boss'],
    ]);
    expect(MAP_CONFIG.map((s) => s.tutorial)).toEqual([true, false, false]);
  });
  it('uses the marker positions from the requirements', () => {
    expect(MAP_CONFIG.map((s) => s.marker)).toEqual([
      { cx: 0.511, cy: 0.574, r: 0.061 },
      { cx: 0.461, cy: 0.359, r: 0.057 },
      { cx: 0.649, cy: 0.151, r: 0.056 },
    ]);
  });
  it('only Stop 3 has a lion Segment, and it carries the squat replacement', () => {
    const lions = MAP_CONFIG.flatMap((s) => s.segments.filter((g) => g.moveId === 'lion'));
    expect(lions).toEqual([{ moveId: 'lion', target: 4, replaceWhenLionOff: 'squat', seconds: 23 }]);
    expect(MAP_CONFIG[2].segments.at(-1).moveId).toBe('lion');
  });
  it('fallback map is Stop 1 alone and is itself valid', () => {
    expect(FALLBACK_MAP).toHaveLength(1);
    expect(FALLBACK_MAP[0].id).toBe('stop-1');
    expect(validateMap(FALLBACK_MAP, ART).ok).toBe(true);
  });
});
