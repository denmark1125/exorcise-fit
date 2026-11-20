// Requirements 5, 20, 21.4, 21.5, 22: session classification and bookkeeping (example tests).
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { classifySession, finishSession } from './snack-data.js';
import { emptyProgress, reduceProgress } from './map-progress.js';
import { defaultSettings } from './demon-time.js';
import { MAP_CONFIG } from './stops.js';
import { SESSION_SUMMARY_CAP } from './storage.js';

const [STOP1, STOP2, STOP3] = MAP_CONFIG;
const NOW = new Date(2026, 10, 20, 10, 0, 0).getTime(); // Fri 20 Nov 2026, 10:00 local
const done = (units) => ({ units, completed: true });

function data(over = {}) {
  return {
    hasRecord: true,
    settings: defaultSettings(),
    demon: { size: 4, updatedAtMs: NOW }, // updated at NOW so growth adds nothing
    lastMoved: { atMs: NOW - 3600000 },
    progress: emptyProgress(),
    sessions: [],
    ...over,
  };
}
const progressOf = (...ids) => ({ cleared: Object.fromEntries(ids.map((id) => [id, '2026-11-01'])) });

describe('classifySession', () => {
  it('cleared: every Segment completed with at least 1 Unit', () => {
    expect(classifySession(STOP1, [done(5), done(3)])).toEqual({ outcome: 'cleared', kind: 'cleared', countedSegments: 2 });
  });

  it('segmentMissed: all Segments completed but one has 0 Units', () => {
    expect(classifySession(STOP1, [done(5), done(0)])).toEqual({ outcome: 'notCleared', kind: 'segmentMissed', countedSegments: 1 });
  });

  it('stopped: second Segment never started', () => {
    expect(classifySession(STOP2, [done(4)])).toEqual({ outcome: 'notCleared', kind: 'stopped', countedSegments: 1 });
  });

  it('stopped: a Segment that did not run to the end, even with Units', () => {
    expect(classifySession(STOP1, [done(5), { units: 2, completed: false }]).outcome).toBe('notCleared');
  });

  it('no results at all is stopped with nothing counted', () => {
    expect(classifySession(STOP3, [])).toEqual({ outcome: 'notCleared', kind: 'stopped', countedSegments: 0 });
  });
});

describe('finishSession', () => {
  it('stopped Stop 2 after 1 Unit: not cleared, no stamp, demon -1, Last-moved updated', () => {
    const r = finishSession(data({ progress: progressOf('stop-1') }), STOP2, { segments: [{ units: 1, completed: false }] }, NOW);
    expect(r.outcome).toBe('notCleared');
    expect(r.kind).toBe('stopped');
    expect(r.data.progress).toEqual(progressOf('stop-1'));
    expect(r.firstClear).toBe(false);
    expect(r.nextUnlocked).toBeNull();
    expect(r.data.demon.size).toBe(3);
    expect(r.data.lastMoved).toEqual({ atMs: NOW });
    expect(r.data.sessions).toHaveLength(1);
    expect(r.data.sessions[0]).toMatchObject({ stopId: 'stop-2', units: [1, 0], outcome: 'stopped' });
  });

  it('0-Unit Session changes neither size nor Last-moved, but is recorded', () => {
    const d = data();
    const r = finishSession(d, STOP1, { segments: [] }, NOW);
    expect(r.data.demon).toEqual(d.demon);
    expect(r.data.lastMoved).toEqual(d.lastMoved);
    expect(r.shrinkSteps).toBe(0);
    expect(r.data.sessions).toHaveLength(1);
  });

  it('a clear shrinks 3 in total, not more, and stamps with the Session start date', () => {
    const start = new Date(2026, 10, 19, 23, 59, 0).getTime();
    const r = finishSession(data({ progress: progressOf('stop-1', 'stop-2') }), STOP3, { startedAtMs: start, segments: [done(5), done(4), done(6)] }, NOW);
    expect(r.outcome).toBe('cleared');
    expect(r.data.demon.size).toBe(1);
    expect(r.data.progress.cleared['stop-3']).toBe('2026-11-19');
  });

  it('a clear of the 2-Segment Stop 1 still shrinks 3', () => {
    const r = finishSession(data(), STOP1, { segments: [done(5), done(5)] }, NOW);
    expect(r.shrinkSteps).toBe(3);
    expect(r.data.demon.size).toBe(1);
  });

  it('size never goes below 0', () => {
    const r = finishSession(data({ demon: { size: 1, updatedAtMs: NOW } }), STOP1, { segments: [done(5), done(5)] }, NOW);
    expect(r.data.demon.size).toBe(0);
  });

  it('segmentMissed shrinks only for Segments with a Unit and records no clear', () => {
    const r = finishSession(data(), STOP1, { segments: [done(5), done(0)] }, NOW);
    expect(r.kind).toBe('segmentMissed');
    expect(r.data.demon.size).toBe(3);
    expect(r.data.progress).toEqual(emptyProgress());
    expect(r.firstClear).toBe(false);
  });

  it('first clear of Stop 1 stamps and unlocks Stop 2', () => {
    const r = finishSession(data(), STOP1, { segments: [done(5), done(5)] }, NOW);
    expect(r).toMatchObject({ firstClear: true, alreadyEarned: false, nextUnlocked: 'stop-2', mapClearedNow: false });
    expect(r.data.progress.cleared['stop-1']).toBe('2026-11-20');
  });

  it('replay of a cleared Stop: no new stamp, date unchanged, demon still shrinks', () => {
    const d = data({ progress: progressOf('stop-1') });
    const r = finishSession(d, STOP1, { segments: [done(5), done(5)] }, NOW);
    expect(r).toMatchObject({ firstClear: false, alreadyEarned: true, nextUnlocked: null, mapClearedNow: false });
    expect(r.data.progress.cleared['stop-1']).toBe('2026-11-01');
    expect(r.data.demon.size).toBe(1);
  });

  it('clearing Stop 3 after 1 and 2 sets mapClearedNow; a replay afterwards does not', () => {
    const d = data({ progress: progressOf('stop-1', 'stop-2') });
    const r = finishSession(d, STOP3, { segments: [done(5), done(5), done(5)] }, NOW);
    expect(r).toMatchObject({ firstClear: true, nextUnlocked: null, mapClearedNow: true });
    const again = finishSession(r.data, STOP3, { segments: [done(5), done(5), done(5)] }, NOW);
    expect(again.mapClearedNow).toBe(false);
  });

  it('growth since the last update is applied before the shrink', () => {
    const monday9 = new Date(2026, 10, 23, 9, 0, 0).getTime();
    const monday12 = new Date(2026, 10, 23, 12, 0, 0).getTime(); // 3 work hours
    const r = finishSession(data({ demon: { size: 5, updatedAtMs: monday9 } }), STOP1, { segments: [done(5), done(5)] }, monday12);
    expect(r.data.demon).toEqual({ size: 2, updatedAtMs: monday12 }); // 5 (capped) - 3
  });

  it('keeps the 30 most recent summaries', () => {
    let d = data();
    for (let i = 0; i < SESSION_SUMMARY_CAP + 2; i++) d = finishSession(d, STOP1, { segments: [done(i + 1)] }, NOW).data;
    expect(d.sessions).toHaveLength(SESSION_SUMMARY_CAP);
    expect(d.sessions.at(-1).units[0]).toBe(SESSION_SUMMARY_CAP + 2);
  });

  it('does not change its input', () => {
    const d = data();
    const copy = JSON.parse(JSON.stringify(d));
    finishSession(d, STOP1, { segments: [done(5), done(5)] }, NOW);
    expect(d).toEqual(copy);
  });

  it('summary carries Second-move Units, form errors and converted count', () => {
    const r = finishSession(
      data({ progress: progressOf('stop-1') }),
      STOP2,
      { segments: [done(6), { moveId: 'second', units: 3, completed: true }], formErrors: { knees: 1, shallow: 2 }, converted: 2 },
      NOW,
    );
    expect(r.data.sessions[0]).toEqual({
      date: '2026-11-20',
      stopId: 'stop-2',
      units: [6, 3],
      formErrors: { knees: 1, shallow: 2 },
      converted: 2,
      outcome: 'cleared',
      second: 3,
    });
  });
});

// ---- Property tests ----
const segResult = fc.record({ units: fc.integer({ min: 0, max: 6 }), completed: fc.boolean() });
const resultsFor = (stop) =>
  fc.array(segResult, { minLength: 0, maxLength: stop.segments.length });
const stopAndResults = fc
  .constantFrom(...MAP_CONFIG)
  .chain((stop) => resultsFor(stop).map((segments) => ({ stop, segments })));

describe('Property 49: a Stop is cleared only when every Segment counted a Unit', () => {
  // Feature: exorcism-snack, Property 49: A Stop is cleared only when every Segment counted a Unit
  // **Validates: Requirements 5.2, 5.4, 5.10, 20.1, 20.3, 20.11, 20.12**
  it('classifies cleared / segmentMissed / stopped by the oracle, and only a clear stamps', () => {
    fc.assert(
      fc.property(stopAndResults, ({ stop, segments }) => {
        const planned = stop.segments.map((_, i) => segments[i] ?? { units: 0, completed: false });
        const allDone = planned.every((s) => s.completed);
        const allUnits = planned.every((s) => s.units >= 1);
        const c = classifySession(stop, segments);
        expect(c.kind).toBe(allDone && allUnits ? 'cleared' : allDone ? 'segmentMissed' : 'stopped');
        expect(c.outcome).toBe(c.kind === 'cleared' ? 'cleared' : 'notCleared');
        expect(c.countedSegments).toBe(planned.filter((s) => s.units >= 1).length);
        const p = reduceProgress(progressOf(...MAP_CONFIG.slice(0, MAP_CONFIG.indexOf(stop)).map((s) => s.id)), {
          type: c.outcome,
          stopId: stop.id,
          dateKey: '2026-11-20',
        }, MAP_CONFIG);
        expect(stop.id in p.cleared).toBe(c.kind === 'cleared' || false);
      }),
      { numRuns: 200 },
    );
  });
  it('Stop 2 with 12 squats and 0 second-move Units is segmentMissed', () => {
    expect(classifySession(STOP2, [done(12), done(0)]).kind).toBe('segmentMissed');
  });
});

describe('Property 17: session bookkeeping for cleared and not-cleared Sessions', () => {
  // Feature: exorcism-snack, Property 17: Session bookkeeping for cleared and not-cleared Sessions
  // **Validates: Requirements 5.4, 20.1, 20.3, 20.11, 21.4**
  it('Last-moved, size, summary cap and progress follow the rules', () => {
    fc.assert(
      fc.property(
        stopAndResults,
        fc.integer({ min: 0, max: 5 }),
        fc.integer({ min: 0, max: 40 }),
        ({ stop, segments }, size, nSummaries) => {
          const old = Array.from({ length: nSummaries }, (_, i) => ({
            date: '2026-10-01', stopId: 'stop-1', units: [i], formErrors: { knees: 0, shallow: 0 },
            converted: 0, outcome: 'cleared', second: 0,
          }));
          const d = data({ demon: { size, updatedAtMs: NOW }, sessions: old.slice(-SESSION_SUMMARY_CAP) });
          const planned = stop.segments.map((_, i) => segments[i] ?? { units: 0, completed: false });
          const total = planned.reduce((s, x) => s + x.units, 0);
          const cleared = planned.every((s) => s.completed && s.units >= 1);
          const counted = planned.filter((s) => s.units >= 1).length;
          const r = finishSession(d, stop, { segments, startedAtMs: NOW }, NOW, MAP_CONFIG);
          if (total >= 1) {
            expect(r.data.lastMoved).toEqual({ atMs: NOW });
            expect(r.data.demon.size).toBe(Math.max(0, size - (cleared ? 3 : counted)));
          } else {
            expect(r.data.demon).toEqual(d.demon);
            expect(r.data.lastMoved).toEqual(d.lastMoved);
          }
          expect(r.data.sessions.length).toBe(Math.min(SESSION_SUMMARY_CAP, d.sessions.length + 1));
          expect(r.data.sessions[r.data.sessions.length - 1].stopId).toBe(stop.id);
          if (!cleared) {
            expect(r.data.progress).toEqual(d.progress);
            expect(r.firstClear).toBe(false);
            expect(r.nextUnlocked).toBeNull();
          }
        },
      ),
      { numRuns: 200 },
    );
  });
});
