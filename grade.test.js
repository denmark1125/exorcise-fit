// Batch 14: rating stamps, the best grade on the map, the night-market map, the aura drum.
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { stopGrade, betterGrade, GRADES } from './grade.js';
import { createStorage, KEY_PROGRESS } from './storage.js';
import { renderMapScreen } from './map-screen.js';
import { MSG } from './messages.js';
import { SFX_FOR } from './sfx.js';
import { cuesFor } from './audio-director.js';

describe('rating stamp S / A / B / C', () => {
  it('examples', () => {
    expect(stopGrade({ perfect: 7, reps: 10, bestCombo: 9 })).toBe('S');
    expect(stopGrade({ perfect: 4, reps: 10, bestCombo: 2 })).toBe('A');
    expect(stopGrade({ perfect: 2, reps: 10, bestCombo: 1 })).toBe('B');
    expect(stopGrade({ perfect: 0, reps: 3, bestCombo: 1 })).toBe('C');
    expect(stopGrade({})).toBe('C');
  });
  it('Property: always one of S/A/B/C; more Perfects never lower the grade', () => {
    fc.assert(fc.property(fc.integer({ min: 0, max: 30 }), fc.integer({ min: 0, max: 30 }), fc.integer({ min: 0, max: 30 }), (p, extra, combo) => {
      const reps = p + extra;
      const g = stopGrade({ perfect: p, reps, bestCombo: combo });
      expect(GRADES).toContain(g);
      if (extra > 0) expect(GRADES.indexOf(stopGrade({ perfect: p + 1, reps, bestCombo: combo }))).toBeLessThanOrEqual(GRADES.indexOf(g));
    }));
  });
  it('every grade line is encouraging, C included', () => {
    expect(MSG.GRADE_C.text).toBe('Moving is winning!');
    for (const g of GRADES) expect(MSG[`GRADE_${g}`].text.length).toBeGreaterThan(0);
  });
  it('best grade: the better one is kept and stored in exfit.progress', () => {
    expect(betterGrade('B', 'S')).toBe('S');
    expect(betterGrade('A', 'C')).toBe('A');
    expect(betterGrade(null, 'C')).toBe('C');
    const mem = new Map();
    const st = createStorage({ getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: (k) => mem.delete(k) }, { clock: () => 0 });
    st.save(KEY_PROGRESS, { cleared: {}, best: [['stop-1', 'A'], ['stop-2', 'Z']] });
    expect(st.load().progress.best).toEqual([['stop-1', 'A']]);
  });
});

describe('map: best grade on each node and the night-market lights', () => {
  const ctx = { stage: { w: 390, h: 844 }, img: () => '<img>', shape: () => null };
  const stop = (id, grade) => ({ id, number: 1, label: 'Stop', state: 'cleared', marker: { cx: 0.5, cy: 0.5, r: 0.05 }, stampKey: 's', grade });
  const base = { stops: [stop('stop-1', 'S')], demonKey: 'd', demonName: 'D', demonScale: 1, timeText: '', primary: { label: 'Go' }, moved: { hidden: true }, settings: { daysOff: [] } };
  it('the Duet node after a clear: gold frame and the best sync rate (batch 15)', () => {
    const duet = { label: 'Palanquin Duet', marker: { cx: 0.3, cy: 0.5, r: 0.05 }, palanquinKey: 'p' };
    const html = renderMapScreen({ fairMap: { ...base, duet: { ...duet, cleared: true, bestRate: 80 } } }, ctx).html;
    expect(html).toContain('map-marker duet cleared');
    expect(html).toContain('best 80%');
    expect(renderMapScreen({ fairMap: { ...base, duet } }, ctx).html).not.toContain('duet cleared');
  });
  it('the Duet best is kept in exfit.progress', () => {
    const mem = new Map();
    const st = createStorage({ getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: (k) => mem.delete(k) }, { clock: () => 0 });
    st.save(KEY_PROGRESS, { cleared: { duet: '2026-12-04' }, duet: { rate: 80, syncs: 10 } });
    expect(st.load().progress).toMatchObject({ cleared: { duet: '2026-12-04' }, duet: { rate: 80, syncs: 10 } });
  });
  it('a node with a grade shows its letter', () => {
    expect(renderMapScreen({ fairMap: base }, ctx).html).toContain('node-grade g-S');
  });
  it('after the first full clear the map lights up', () => {
    expect(renderMapScreen({ fairMap: { ...base, nightMarket: true } }, ctx).html).toContain('night-market');
    expect(renderMapScreen({ fairMap: base }, ctx).html).not.toContain('night-market');
  });
});

describe('golden aura drum', () => {
  it('combo 8+: drum_big at 40% (recorded only)', () => {
    expect(SFX_FOR.auraBeat).toEqual([['drum_big', 0.4]]);
    expect(cuesFor({ type: 'auraBeat' }, {}).tone).toBe('auraBeat');
  });
});
