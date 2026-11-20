// Requirements 3.10, 3.11, 3.13, 5.1-5.4, 5.6, 5.10: map progress rules (example tests).
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { finishSession } from './snack-data.js';
import { defaultSettings, localDateKey } from './demon-time.js';
import {
  canStart,
  emptyProgress,
  lockedHint,
  mapCleared,
  nextStopId,
  primaryAction,
  reduceProgress,
  unlockedIds,
} from './map-progress.js';
import { MAP_CONFIG } from './stops.js';

const clear = (p, stopId, dateKey = '2026-11-20') => reduceProgress(p, { type: 'cleared', stopId, dateKey }, MAP_CONFIG);

describe('canStart and unlockedIds', () => {
  it('fresh progress: only Stop 1 can start', () => {
    const p = emptyProgress();
    expect(unlockedIds(p, MAP_CONFIG)).toEqual(['stop-1']);
    expect(canStart(p, 'stop-1', MAP_CONFIG)).toBe(true);
    expect(canStart(p, 'stop-2', MAP_CONFIG)).toBe(false);
    expect(canStart(p, 'stop-3', MAP_CONFIG)).toBe(false);
  });

  it('clearing Stop 1 unlocks Stop 2 at once, Stop 3 stays locked', () => {
    const p = clear(emptyProgress(), 'stop-1');
    expect(canStart(p, 'stop-2', MAP_CONFIG)).toBe(true);
    expect(canStart(p, 'stop-3', MAP_CONFIG)).toBe(false);
  });

  it('an unknown Stop cannot start', () => {
    expect(canStart(emptyProgress(), 'stop-9', MAP_CONFIG)).toBe(false);
  });

  it('locked hint names the previous Stop; startable Stops have none', () => {
    const p = clear(emptyProgress(), 'stop-1');
    expect(lockedHint(p, 'stop-3', MAP_CONFIG)).toBe('Clear Stop 2 to unlock.');
    expect(lockedHint(emptyProgress(), 'stop-2', MAP_CONFIG)).toBe('Clear Stop 1 to unlock.');
    expect(lockedHint(p, 'stop-2', MAP_CONFIG)).toBeNull();
  });
});

describe('reduceProgress', () => {
  it('first clear stores the date', () => {
    const p = clear(emptyProgress(), 'stop-1', '2026-11-20');
    expect(p).toEqual({ cleared: { 'stop-1': '2026-11-20' } });
  });

  it('a replay never overwrites the date', () => {
    const p1 = clear(emptyProgress(), 'stop-1', '2026-11-20');
    const p2 = clear(p1, 'stop-1', '2026-12-01');
    expect(p2.cleared['stop-1']).toBe('2026-11-20');
  });

  it('notCleared changes nothing', () => {
    const p = emptyProgress();
    expect(reduceProgress(p, { type: 'notCleared', stopId: 'stop-1' }, MAP_CONFIG)).toEqual(emptyProgress());
  });

  it('a locked Stop cannot be cleared when the map is given', () => {
    expect(clear(emptyProgress(), 'stop-2')).toEqual(emptyProgress());
  });

  it('does not mutate its input', () => {
    const p = emptyProgress();
    clear(p, 'stop-1');
    expect(p).toEqual({ cleared: {} });
  });
});

describe('mapCleared', () => {
  it('is true only when every Stop has a first clear', () => {
    let p = emptyProgress();
    expect(mapCleared(p, MAP_CONFIG)).toBe(false);
    p = clear(clear(p, 'stop-1'), 'stop-2');
    expect(mapCleared(p, MAP_CONFIG)).toBe(false);
    p = clear(p, 'stop-3');
    expect(mapCleared(p, MAP_CONFIG)).toBe(true);
  });

  it('ignores stored ids that are not in the map', () => {
    expect(mapCleared({ cleared: { 'stop-1': '2026-11-20', 'stop-2': '2026-11-20', 'stop-3': '2026-11-20' } }, MAP_CONFIG)).toBe(true);
    expect(mapCleared({ cleared: { 'stop-9': '2026-11-20' } }, MAP_CONFIG)).toBe(false);
  });
});

describe('primaryAction', () => {
  it('no clear: Start: Stop 1', () => {
    expect(primaryAction(emptyProgress(), MAP_CONFIG)).toEqual({ kind: 'start', stopId: 'stop-1', label: 'Start: Stop 1' });
  });

  it('Stop 1 cleared: Continue: Stop 2; then Continue: Stop 3', () => {
    let p = clear(emptyProgress(), 'stop-1');
    expect(primaryAction(p, MAP_CONFIG)).toEqual({ kind: 'continue', stopId: 'stop-2', label: 'Continue: Stop 2' });
    p = clear(p, 'stop-2');
    expect(primaryAction(p, MAP_CONFIG).label).toBe('Continue: Stop 3');
    expect(nextStopId(p, MAP_CONFIG)).toBe('stop-3');
  });

  it('Map cleared: Replay a Stop, no fixed Stop', () => {
    let p = emptyProgress();
    for (const s of MAP_CONFIG) p = clear(p, s.id);
    expect(primaryAction(p, MAP_CONFIG)).toEqual({ kind: 'replay', stopId: null, label: 'Replay a Stop' });
  });
});

// ---------------------------------------------------------------------------------------------
// Properties 13 and 14: random sequences of Session outcomes.
// ---------------------------------------------------------------------------------------------
const IDS = MAP_CONFIG.map((s) => s.id);
const stopIdArb = fc.constantFrom(...IDS, 'stop-9'); // includes an id that is not in the map
const dateArb = fc
  .tuple(fc.integer({ min: 2026, max: 2030 }), fc.integer({ min: 1, max: 12 }), fc.integer({ min: 1, max: 28 }))
  .map(([y, m, d]) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
const eventArb = fc.record({
  outcome: fc.constantFrom('cleared', 'notCleared'),
  stopId: stopIdArb,
  dateKey: dateArb,
});
const eventsArb = fc.array(eventArb, { minLength: 0, maxLength: 40 });
const toEvent = (e) => (e.outcome === 'cleared' ? { type: 'cleared', stopId: e.stopId, dateKey: e.dateKey } : { type: 'notCleared', stopId: e.stopId });
const isSubset = (a, b) => [...a].every((x) => b.has(x));

describe('Property 13: unlocking is monotonic and immediate', () => {
  // Feature: exorcism-snack, Property 13: Unlocking is monotonic and immediate
  // **Validates: Requirements 5.1, 5.6**
  it('unlocked and cleared sets never shrink; unlocked = Stop 1 + cleared + successors of cleared; N+1 opens in the same call', () => {
    fc.assert(
      fc.property(eventsArb, (events) => {
        let p = emptyProgress();
        const modelCleared = new Set(); // reference model: a clear counts only on a Stop that was unlocked
        for (const e of events) {
          const unlockedBefore = new Set(unlockedIds(p, MAP_CONFIG));
          const clearedBefore = new Set(Object.keys(p.cleared));
          const wasUnlocked = unlockedBefore.has(e.stopId);
          p = reduceProgress(p, toEvent(e), MAP_CONFIG);
          if (e.outcome === 'cleared' && wasUnlocked) modelCleared.add(e.stopId);

          const unlockedAfter = new Set(unlockedIds(p, MAP_CONFIG));
          const clearedAfter = new Set(Object.keys(p.cleared));
          expect(isSubset(unlockedBefore, unlockedAfter)).toBe(true);
          expect(isSubset(clearedBefore, clearedAfter)).toBe(true);
          expect(unlockedAfter.has(IDS[0])).toBe(true);
          // a cleared Stop is never locked
          for (const id of clearedAfter) if (IDS.includes(id)) expect(unlockedAfter.has(id)).toBe(true);
          // no Stop looks unlocked or cleared without a real clear before it
          expect(clearedAfter).toEqual(modelCleared);
          const expectedUnlocked = new Set([IDS[0]]);
          IDS.forEach((id, i) => {
            if (modelCleared.has(id)) {
              expectedUnlocked.add(id);
              if (i + 1 < IDS.length) expectedUnlocked.add(IDS[i + 1]);
            }
          });
          expect(unlockedAfter).toEqual(expectedUnlocked);
          // immediate unlock
          const i = IDS.indexOf(e.stopId);
          if (e.outcome === 'cleared' && wasUnlocked && i >= 0 && i + 1 < IDS.length) {
            expect(canStart(p, IDS[i + 1], MAP_CONFIG)).toBe(true);
          }
        }
      }),
      { numRuns: 200 },
    );
  });
});

describe('Property 14: a Stamp is granted at most once per Stop and only on a clear', () => {
  // Feature: exorcism-snack, Property 14: A Stamp is granted at most once per Stop and only on a clear
  // **Validates: Requirements 5.2, 5.3, 5.4, 5.10**
  const segArb = fc.record({ units: fc.integer({ min: 0, max: 4 }), completed: fc.boolean() });
  const sessionArb = fc.record({
    stopIdx: fc.integer({ min: 0, max: IDS.length - 1 }),
    // Often a full, clean run so clears actually happen; otherwise random (including missing Segments).
    segments: fc.oneof(
      { weight: 2, arbitrary: fc.constant(null) },
      { weight: 3, arbitrary: fc.array(segArb, { minLength: 0, maxLength: 4 }) },
    ),
    dayOffset: fc.integer({ min: 0, max: 400 }),
  });
  const BASE_MS = new Date(2026, 10, 20, 10, 0, 0).getTime();

  it('reducer: a date appears only after a cleared event for that Stop and never changes', () => {
    fc.assert(
      fc.property(eventsArb, (events) => {
        let p = emptyProgress();
        const everCleared = new Set(); // Stops that received a cleared event
        const firstDate = {}; // date of the first accepted clear
        for (const e of events) {
          const before = p;
          p = reduceProgress(p, toEvent(e), MAP_CONFIG);
          if (e.outcome === 'notCleared') {
            expect(p).toEqual(before); // no state change, no date
          } else {
            everCleared.add(e.stopId);
          }
          for (const [id, date] of Object.entries(before.cleared)) expect(p.cleared[id]).toBe(date); // never changes
          for (const id of Object.keys(p.cleared)) {
            expect(everCleared.has(id)).toBe(true);
            if (!(id in firstDate)) firstDate[id] = p.cleared[id];
            expect(p.cleared[id]).toBe(firstDate[id]);
          }
        }
      }),
      { numRuns: 200 },
    );
  });

  it('finishSession: firstClear is true exactly once per Stop, only on a clear; notCleared adds no date', () => {
    fc.assert(
      fc.property(fc.array(sessionArb, { minLength: 0, maxLength: 30 }), (sessions) => {
        let d = {
          hasRecord: true,
          settings: defaultSettings(),
          demon: { size: 4, updatedAtMs: BASE_MS },
          lastMoved: null,
          progress: emptyProgress(),
          sessions: [],
        };
        const firstClears = {};
        const dates = {};
        for (const s of sessions) {
          const stop = MAP_CONFIG[s.stopIdx];
          const segments =
            s.segments ?? stop.segments.map((seg) => ({ moveId: seg.moveId, units: 3, completed: true }));
          const startedAtMs = BASE_MS + s.dayOffset * 86400000;
          // Independent oracle: cleared only when every planned Segment ended and counted >= 1 Unit.
          const oracleCleared = stop.segments.every((_, i) => segments[i]?.completed === true && segments[i].units >= 1);
          const wasUnlocked = canStart(d.progress, stop.id, MAP_CONFIG);
          const wasCleared = stop.id in d.progress.cleared;
          const before = d.progress;
          const r = finishSession(d, stop, { segments, startedAtMs }, startedAtMs, MAP_CONFIG);
          d = r.data;

          expect(r.outcome).toBe(oracleCleared ? 'cleared' : 'notCleared');
          expect(r.firstClear).toBe(oracleCleared && wasUnlocked && !wasCleared);
          expect(r.alreadyEarned).toBe(oracleCleared && wasCleared);
          if (r.firstClear) {
            firstClears[stop.id] = (firstClears[stop.id] ?? 0) + 1;
            expect(d.progress.cleared[stop.id]).toBe(localDateKey(startedAtMs));
          }
          if (!oracleCleared) expect(d.progress).toEqual(before); // notCleared adds no date
          for (const [id, date] of Object.entries(before.cleared)) expect(d.progress.cleared[id]).toBe(date);
          for (const id of Object.keys(d.progress.cleared)) {
            if (!(id in dates)) dates[id] = d.progress.cleared[id];
            expect(d.progress.cleared[id]).toBe(dates[id]);
            expect(firstClears[id]).toBe(1); // a date exists only after exactly one firstClear
          }
        }
        for (const n of Object.values(firstClears)) expect(n).toBe(1);
      }),
      { numRuns: 200 },
    );
  });
});

describe('Property 16: the Map is cleared exactly when all Stops have a first clear', () => {
  // Feature: exorcism-snack, Property 16: The Map is cleared exactly when all Stops have a first clear
  // **Validates: Requirements 22.1, 22.3**
  it('mapCleared is true iff every Stop id has a cleared entry (extra ids ignored)', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 5 }),
        fc.array(fc.boolean(), { minLength: 5, maxLength: 5 }),
        fc.array(fc.string({ minLength: 1, maxLength: 6 }), { maxLength: 3 }),
        (n, flags, extras) => {
          const map = Array.from({ length: n }, (_, i) => ({ id: `s-${i + 1}` }));
          const cleared = {};
          map.forEach((s, i) => {
            if (flags[i]) cleared[s.id] = '2026-11-20';
          });
          for (const e of extras) if (!map.some((s) => s.id === e)) cleared[`x-${e}`] = '2026-11-20';
          const expected = map.every((s, i) => flags[i]);
          expect(mapCleared({ cleared }, map)).toBe(expected);
        },
      ),
      { numRuns: 200 },
    );
  });
});
