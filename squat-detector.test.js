import { describe, it, expect, beforeEach } from 'vitest';
import { SquatDetector } from './squat-detector.js';
import { RepCounter } from './rep-counter.js';
import { setCoach } from './status-bus.js';

const D = 0.25;
const BASE = { standingHipKneeDistance: D, standingKneeWidthRatio: 1, standingHipY: 0.4, hipToKneeLength: D };

function lm(hipY, ratio, kneeSpread = 0.2) {
  const a = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 1 }));
  a[23] = { x: 0.4, y: hipY, visibility: 1 };
  a[24] = { x: 0.6, y: hipY, visibility: 1 };
  a[25] = { x: 0.5 - kneeSpread / 2, y: hipY + ratio * D, visibility: 1 };
  a[26] = { x: 0.5 + kneeSpread / 2, y: hipY + ratio * D, visibility: 1 };
  return a;
}

/** One full squat; kneeSpread at the bottom (0.1 = knees in). Returns all events. */
function squat(t0, { bottomSpread = 0.2, deep = true } = {}) {
  const frames = [
    [lm(0.4, 1.0), 0],
    [lm(0.43, 0.8, bottomSpread), 200],
    [lm(0.5, deep === true ? 0.5 : deep === 'half' ? 0.7 : 0.8, bottomSpread), 400],
    [lm(0.43, 0.8), 700],
    [lm(0.4, 1.0), 900],
  ];
  return frames.flatMap(([l, dt]) => SquatDetector.onFrame({ lm: l, baseline: BASE, nowMs: t0 + dt }));
}

describe('SquatDetector wraps the unchanged RepCounter', () => {
  beforeEach(() => {
    setCoach('');
    SquatDetector.reset();
  });

  it('a good squat is one clean unit and the count matches RepCounter', () => {
    const ev = squat(1000);
    expect(ev.filter((e) => e.type === 'unit')).toEqual([
      expect.objectContaining({ type: 'unit', move: 'squat', clean: true, index: 1 }),
    ]);
    expect(SquatDetector.view().count).toBe(RepCounter.repCount);
  });

  it('knees caving in gives one knees formError and an unclean unit', () => {
    const ev = squat(1000, { bottomSpread: 0.1 });
    expect(ev.filter((e) => e.type === 'formError' && e.kind === 'knees').length).toBe(1);
    expect(ev.find((e) => e.type === 'unit').clean).toBe(false);
  });

  it('a shallow attempt is a shallow formError and no unit', () => {
    const ev = squat(1000, { deep: false });
    expect(ev.filter((e) => e.type === 'unit')).toEqual([]);
    expect(ev.filter((e) => e.type === 'formError' && e.kind === 'shallow').length).toBe(1);
  });

  it('a half squat (depth 0.7) counts but is not deep (no Perfect); a full squat is deep (boss test 2026-11-30)', () => {
    const half = squat(1000, { deep: 'half' }).filter((e) => e.type === 'unit');
    expect(half).toHaveLength(1);
    expect(half[0].deep).toBe(false);
    const full = squat(3000).filter((e) => e.type === 'unit');
    expect(full[0].deep).toBe(true);
  });

  it('"Go a little lower" at most once per Segment', () => {
    let n = 0;
    for (let i = 0; i < 4; i++) n += squat(1000 + i * 2000, { deep: false }).filter((e) => e.kind === 'shallow').length;
    expect(n).toBe(1);
    SquatDetector.reset();
    expect(squat(20000, { deep: false }).filter((e) => e.kind === 'shallow')).toHaveLength(1);
  });

  it('several squats: unit count always equals RepCounter.repCount; reset() starts at 0', () => {
    let units = 0;
    for (let i = 0; i < 4; i++) units += squat(1000 + i * 2000).filter((e) => e.type === 'unit').length;
    expect(units).toBe(4);
    expect(RepCounter.repCount).toBe(4);
    SquatDetector.reset();
    expect(SquatDetector.view().count).toBe(0);
  });

  it('missing() asks for knees when the pose is gone', () => {
    expect(SquatDetector.missing([])).toBe('knees');
    expect(SquatDetector.missing(lm(0.4, 1))).toBeNull();
  });
});
