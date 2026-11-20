import { describe, it, expect, afterEach } from 'vitest';
import fc from 'fast-check';
import {
  workElapsedMs,
  applyGrowth,
  shrink,
  workStatus,
  formatElapsed,
  localDateKey,
  entryView,
  mapTimeText,
  validateSettings,
  defaultSettings,
} from './demon-time.js';
import {
  DEMON_MAX_STEPS,
  DEFAULT_WORK_START_MIN,
  DEFAULT_WORK_END_MIN,
  DEFAULT_DAYS_OFF,
  MINUTES_PER_STEP,
  JUST_MOVED_SHRINK_STEPS,
  SEGMENT_SHRINK_STEPS,
  FINISHED_SESSION_SHRINK_TOTAL,
} from './snack-constants.js';

const H = 3600000;
// Local wall-clock time. 2026-03-02 is a Monday, 2026-03-07 Saturday, 2026-03-08 Sunday.
const at = (y, m, d, h = 0, min = 0) => new Date(y, m - 1, d, h, min).getTime();
const S = defaultSettings();

describe('constants and defaults', () => {
  it('has the required default values', () => {
    expect(DEFAULT_WORK_START_MIN).toBe(540);
    expect(DEFAULT_WORK_END_MIN).toBe(1080);
    expect([...DEFAULT_DAYS_OFF]).toEqual([0, 6]);
    expect(MINUTES_PER_STEP).toBe(60);
    expect(DEMON_MAX_STEPS).toBe(5);
    expect(JUST_MOVED_SHRINK_STEPS).toBe(1);
    expect(SEGMENT_SHRINK_STEPS).toBe(1);
    expect(FINISHED_SESSION_SHRINK_TOTAL).toBe(3);
    expect(S).toEqual({ workStartMin: 540, workEndMin: 1080, daysOff: [0, 6] });
  });
  it('runs in the fixed test time zone', () => {
    expect(new Date(2026, 2, 2, 12).getTimezoneOffset()).toBe(-480);
  });
});

describe('workElapsedMs', () => {
  it('counts only the part inside work hours on one day', () => {
    expect(workElapsedMs(at(2026, 3, 2, 8), at(2026, 3, 2, 10), S)).toBe(1 * H);
    expect(workElapsedMs(at(2026, 3, 2, 17), at(2026, 3, 2, 20), S)).toBe(1 * H);
  });
  it('counts nothing at night (span over midnight)', () => {
    expect(workElapsedMs(at(2026, 3, 2, 19), at(2026, 3, 3, 8), S)).toBe(0);
    expect(workElapsedMs(at(2026, 3, 2, 17), at(2026, 3, 3, 10), S)).toBe(2 * H);
  });
  it('skips days off (span over a weekend)', () => {
    // Friday 17:00 to Monday 10:00: Friday 1 h + Monday 1 h.
    expect(workElapsedMs(at(2026, 3, 6, 17), at(2026, 3, 9, 10), S)).toBe(2 * H);
    expect(workElapsedMs(at(2026, 3, 7, 9), at(2026, 3, 8, 18), S)).toBe(0);
  });
  it('sums several full days', () => {
    expect(workElapsedMs(at(2026, 3, 2, 0), at(2026, 3, 7, 0), S)).toBe(5 * 9 * H);
  });
  it('is 0 when to <= from, and additive over a split', () => {
    const a = at(2026, 3, 2, 10);
    const c = at(2026, 3, 5, 15);
    const b = at(2026, 3, 3, 12);
    expect(workElapsedMs(c, a, S)).toBe(0);
    expect(workElapsedMs(a, a, S)).toBe(0);
    expect(workElapsedMs(a, c, S)).toBe(workElapsedMs(a, b, S) + workElapsedMs(b, c, S));
  });
  it('follows custom settings and treats 1440 as the next midnight', () => {
    const late = { workStartMin: 1260, workEndMin: 1440, daysOff: [] };
    expect(workElapsedMs(at(2026, 3, 2, 20), at(2026, 3, 3, 1), late)).toBe(3 * H);
    expect(workElapsedMs(at(2026, 3, 6, 9), at(2026, 3, 6, 12), { ...S, daysOff: [5] })).toBe(0);
  });
});

describe('applyGrowth', () => {
  it('adds 1 step per 60 work minutes (decimals allowed)', () => {
    const d = { size: 0, updatedAtMs: at(2026, 3, 2, 9) };
    expect(applyGrowth(d, at(2026, 3, 2, 11), S)).toEqual({ size: 2, updatedAtMs: at(2026, 3, 2, 11) });
    expect(applyGrowth(d, at(2026, 3, 2, 9, 30), S).size).toBeCloseTo(0.5);
  });
  it('does not grow outside work hours or on days off, but moves the update time', () => {
    const d = { size: 1, updatedAtMs: at(2026, 3, 2, 19) };
    expect(applyGrowth(d, at(2026, 3, 3, 8), S)).toEqual({ size: 1, updatedAtMs: at(2026, 3, 3, 8) });
    const w = { size: 1, updatedAtMs: at(2026, 3, 7, 10) };
    expect(applyGrowth(w, at(2026, 3, 8, 15), S).size).toBe(1);
  });
  it('clamps to 5', () => {
    const d = { size: 4, updatedAtMs: at(2026, 3, 2, 9) };
    expect(applyGrowth(d, at(2026, 3, 6, 18), S).size).toBe(5);
  });
  it('adds no growth and resets the update time when the clock moved backwards', () => {
    const d = { size: 2, updatedAtMs: at(2026, 3, 4, 15) };
    const now = at(2026, 3, 2, 10);
    expect(applyGrowth(d, now, S)).toEqual({ size: 2, updatedAtMs: now });
  });
  it('recomputing from the stored time gives the same result as one step', () => {
    const d = { size: 0, updatedAtMs: at(2026, 3, 2, 9) };
    const mid = applyGrowth(d, at(2026, 3, 2, 13), S);
    const end = applyGrowth(mid, at(2026, 3, 3, 12), S);
    expect(end.size).toBeCloseTo(applyGrowth(d, at(2026, 3, 3, 12), S).size);
  });
});

describe('shrink', () => {
  it('subtracts and clamps to 0..5, keeping the update time', () => {
    expect(shrink({ size: 3, updatedAtMs: 7 }, 1)).toEqual({ size: 2, updatedAtMs: 7 });
    expect(shrink({ size: 1, updatedAtMs: 7 }, 3).size).toBe(0);
    expect(shrink({ size: 9, updatedAtMs: 7 }, 0).size).toBe(5);
  });
});

describe('workStatus, formatElapsed, localDateKey', () => {
  it('classifies the time of day', () => {
    expect(workStatus(at(2026, 3, 2, 9), S)).toBe('working');
    expect(workStatus(at(2026, 3, 2, 17, 59), S)).toBe('working');
    expect(workStatus(at(2026, 3, 2, 18), S)).toBe('outside-hours');
    expect(workStatus(at(2026, 3, 2, 8, 59), S)).toBe('outside-hours');
    expect(workStatus(at(2026, 3, 7, 12), S)).toBe('day-off');
  });
  it('formats hours and minutes', () => {
    expect(formatElapsed(0)).toEqual({ hours: 0, minutes: 0 });
    expect(formatElapsed(2 * H + 5 * 60000 + 59000)).toEqual({ hours: 2, minutes: 5 });
  });
  it('gives the local calendar date', () => {
    expect(localDateKey(at(2026, 3, 2, 23, 59))).toBe('2026-03-02');
    expect(localDateKey(at(2026, 12, 1, 0, 0))).toBe('2026-12-01');
  });
});

describe('entryView and mapTimeText', () => {
  const base = { hasRecord: true, settings: S, demon: { size: 0, updatedAtMs: at(2026, 3, 2, 9) }, lastMoved: { atMs: at(2026, 3, 2, 9) } };
  it('shows the welcome text on first visit at size 0', () => {
    const v = entryView({ ...base, hasRecord: false, lastMoved: null }, at(2026, 3, 2, 12));
    expect(v).toMatchObject({ kind: 'welcome', size: 0, scale: 1 });
    expect(mapTimeText(v)).toBe('Welcome! Your demon starts small.');
  });
  it('keeps the welcome text when there is a record but no Last-moved time', () => {
    const v = entryView({ ...base, lastMoved: null }, at(2026, 3, 2, 11));
    expect(v.kind).toBe('welcome');
    expect(v.size).toBe(2);
  });
  it('shows the time line during work hours', () => {
    const v = entryView(base, at(2026, 3, 2, 11, 5));
    expect(v).toMatchObject({ kind: 'time', hours: 2, minutes: 5 });
    expect(v.scale).toBeCloseTo(1 + 0.2 * v.size);
    expect(mapTimeText(v)).toBe('Time since you last moved with us: 2 h 05 min (work hours only)');
  });
  it('shows the resting text outside work hours', () => {
    const v = entryView(base, at(2026, 3, 2, 20));
    expect(v.kind).toBe('resting');
    expect(mapTimeText(v)).toBe('The demon is resting. It only grows during your work hours.');
  });
  it('shows the day off text on a day off', () => {
    const v = entryView(base, at(2026, 3, 7, 12));
    expect(v.kind).toBe('day-off');
    expect(mapTimeText(v)).toBe('Day off. The demon is resting.');
  });
  it('shows 0 h 00 min when Last-moved is in the future', () => {
    const v = entryView({ ...base, lastMoved: { atMs: at(2026, 3, 3, 9) } }, at(2026, 3, 2, 11));
    expect(v).toMatchObject({ kind: 'time', hours: 0, minutes: 0 });
  });
});

describe('validateSettings', () => {
  it('accepts a valid change and sorts days off', () => {
    const r = validateSettings(S, { workStartMin: 510, workEndMin: 1050, daysOff: [6, 0, 6] });
    expect(r).toMatchObject({ ok: true, error: null, settings: { workStartMin: 510, workEndMin: 1050, daysOff: [0, 6] } });
  });
  it('rejects end <= start, keeps previous values and gives the near message', () => {
    for (const change of [{ workEndMin: 540 }, { workEndMin: 480 }]) {
      const r = validateSettings(S, change);
      expect(r.ok).toBe(false);
      expect(r.error).toBe('end-not-after-start');
      expect(r.message).toBe('The end time must be later than the start time.');
      expect(r.settings).toBe(S);
    }
  });
  it('rejects times that are not 30-minute steps or out of range, and bad days', () => {
    for (const change of [{ workStartMin: 545 }, { workEndMin: 1500 }, { workStartMin: -30 }, { workStartMin: 1.5 }, { daysOff: [7] }, { daysOff: 'x' }]) {
      const r = validateSettings(S, change);
      expect(r).toMatchObject({ ok: false, error: 'invalid' });
      expect(r.settings).toBe(S);
    }
  });
});

describe('DST', () => {
  const original = process.env.TZ;
  afterEach(() => {
    process.env.TZ = original;
  });
  const noDays = { workStartMin: 0, workEndMin: 360, daysOff: [] };
  const inZone = (tz) => {
    process.env.TZ = tz;
    return new Date(2026, 0, 15, 12).getTimezoneOffset() === 300; // New York winter
  };
  it('measures real elapsed time across a spring-forward and a fall-back day (America/New_York)', () => {
    expect(inZone('America/New_York')).toBe(true); // the zone switch must really take effect
    // 2026-03-08 spring forward at 02:00: window 00:00-06:00 is 5 h real time.
    expect(workElapsedMs(at(2026, 3, 8, 0), at(2026, 3, 8, 12), noDays)).toBe(5 * H);
    // 2026-11-01 fall back at 02:00: window 00:00-06:00 is 7 h real time.
    expect(workElapsedMs(at(2026, 11, 1, 0), at(2026, 11, 1, 12), noDays)).toBe(7 * H);
    // Ordinary 09:00-18:00 hours stay 9 h on both days.
    const day = { workStartMin: 540, workEndMin: 1080, daysOff: [] };
    expect(workElapsedMs(at(2026, 3, 8, 0), at(2026, 3, 9, 0), day)).toBe(9 * H);
    expect(workElapsedMs(at(2026, 11, 1, 0), at(2026, 11, 2, 0), day)).toBe(9 * H);
    expect(localDateKey(at(2026, 3, 8, 23, 30))).toBe('2026-03-08');
  });
});

// Generators for the properties below. Settings follow the valid rules (30-minute steps, end after start).
const arbSettings = fc
  .tuple(fc.integer({ min: 0, max: 47 }), fc.integer({ min: 1, max: 48 }), fc.subarray([0, 1, 2, 3, 4, 5, 6]))
  .filter(([s, e]) => e > s)
  .map(([s, e, daysOff]) => ({ workStartMin: s * 30, workEndMin: e * 30, daysOff }));
const SPAN_MS = 28 * 86400000;
const ORIGIN = new Date(2026, 0, 1).getTime();
// Three timestamps a <= b <= c within four weeks.
const arbTimes = fc
  .tuple(fc.integer({ min: 0, max: SPAN_MS }), fc.integer({ min: 0, max: SPAN_MS }), fc.integer({ min: 0, max: SPAN_MS }))
  .map((t) => t.sort((x, y) => x - y).map((x) => ORIGIN + x));

// Feature: exorcism-snack, Property 1: Work-hours elapsed time is contained and additive
// **Validates: Requirements 6.6, 6.7, 6.8**
describe('Property 1: Work-hours elapsed time is contained and additive', () => {
  it('is additive over a split and between 0 and the real elapsed time', () => {
    fc.assert(
      fc.property(arbSettings, arbTimes, (settings, [a, b, c]) => {
        const whole = workElapsedMs(a, c, settings);
        expect(whole).toBe(workElapsedMs(a, b, settings) + workElapsedMs(b, c, settings));
        expect(whole).toBeGreaterThanOrEqual(0);
        expect(whole).toBeLessThanOrEqual(c - a);
      }),
      { numRuns: 200 },
    );
  });

  it('is 0 when every day in the span is a day off', () => {
    fc.assert(
      fc.property(arbSettings, arbTimes, (settings, [a, , c]) => {
        expect(workElapsedMs(a, c, { ...settings, daysOff: [0, 1, 2, 3, 4, 5, 6] })).toBe(0);
      }),
      { numRuns: 100 },
    );
  });

  it('adds nothing for time before the window or after it on the same day', () => {
    fc.assert(
      fc.property(
        arbSettings,
        fc.integer({ min: 0, max: 27 }),
        fc.boolean(),
        fc.integer({ min: 0, max: 1439 }),
        fc.integer({ min: 0, max: 1439 }),
        (settings, day, before, m1, m2) => {
          const lo = before ? 0 : settings.workEndMin;
          const hi = before ? settings.workStartMin : 1440;
          fc.pre(hi > lo);
          const x = lo + (m1 % (hi - lo));
          const y = lo + (m2 % (hi - lo));
          const dayStart = new Date(2026, 0, 1 + day).getTime();
          const from = dayStart + Math.min(x, y) * 60000;
          const to = dayStart + Math.max(x, y) * 60000;
          expect(workElapsedMs(from, to, settings)).toBe(0);
        },
      ),
      { numRuns: 200 },
    );
  });

  it('size added by applyGrowth equals work elapsed hours before the cap', () => {
    fc.assert(
      fc.property(arbSettings, arbTimes, (settings, [a, , c]) => {
        const grown = applyGrowth({ size: 0, updatedAtMs: a }, c, settings).size;
        const expected = Math.min(5, workElapsedMs(a, c, settings) / H);
        expect(grown).toBeCloseTo(expected, 9);
      }),
      { numRuns: 100 },
    );
  });
});

// Feature: exorcism-snack, Property 3: A clock that moves backwards adds no growth
// **Validates: Requirements 6.9**
describe('Property 3: A clock that moves backwards adds no growth', () => {
  it('leaves the size unchanged and sets updatedAtMs to now when updatedAtMs > nowMs', () => {
    fc.assert(
      fc.property(
        arbSettings,
        fc.double({ min: 0, max: 5, noNaN: true }),
        fc.integer({ min: 0, max: SPAN_MS }),
        fc.integer({ min: 1, max: SPAN_MS }),
        (settings, size, now, gap) => {
          const nowMs = ORIGIN + now;
          const r = applyGrowth({ size, updatedAtMs: nowMs + gap }, nowMs, settings);
          expect(r).toEqual({ size, updatedAtMs: nowMs });
        },
      ),
      { numRuns: 200 },
    );
  });

  it('workElapsedMs is 0 whenever toMs <= fromMs', () => {
    fc.assert(
      fc.property(arbSettings, arbTimes, (settings, [a, , c]) => {
        expect(workElapsedMs(c, a, settings)).toBe(0);
      }),
      { numRuns: 100 },
    );
  });
});
