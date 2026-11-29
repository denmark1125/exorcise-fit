// Feature: exorcism-snack, Property 18: One shared flow runs every Stop
// Validates: Requirements 4.3, 4.4, 4.10, 9
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSessionRunner } from './session-runner.js';
import { resolveSegments } from './stop-plan.js';
import { MAP_CONFIG } from './stops.js';
import { INTRO_SLOT_MS, TUTORIAL_PLANNED_MS, REST_MS } from './snack-constants.js';

const DIR = dirname(fileURLToPath(import.meta.url));
const VISIBLE = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 1 }));

/** Synthetic detector: one clean unit every `everyMs` while frames arrive; `missing` follows lm. */
function fakeDetector(id, everyMs = 1000) {
  let count = 0;
  let next = 0;
  return {
    id,
    unitName: { one: 'unit', many: 'units' },
    reset(nowMs) { count = 0; next = nowMs + everyMs; },
    onFrame({ nowMs }) {
      if (everyMs > 0 && nowMs >= next) {
        next = nowMs + everyMs;
        count += 1;
        return [{ type: 'unit', move: id, clean: true, index: count, atMs: nowMs }];
      }
      return [];
    },
    missing: (lm) => (lm && lm.length >= 27 ? null : 'knees'),
    abort() {},
    view: () => ({ count }),
  };
}
const detectors = (everyMs) => ({
  squats: fakeDetector('squats', everyMs),
  'sumo-hold': fakeDetector('sumo-hold', everyMs),
  punch: fakeDetector('punch', everyMs),
  lion: fakeDetector('lion', everyMs),
});

/** Run a runner at 30 fps until it ends or maxMs passes. Returns { events, endMs }. */
function run(runner, { maxMs = 400000, frame = () => VISIBLE, intentsAt = () => [] } = {}) {
  const events = [];
  for (let t = 0; t <= maxMs; t += 33) {
    events.push(...runner.step({ nowMs: t, lm: frame(t), newFrame: true, intents: intentsAt(t) }).map((e) => ({ ...e, t })));
    if (runner.phase === 'ended') return { events, endMs: t };
  }
  return { events, endMs: null };
}

const makeRunner = (stop, everyMs = 1000, extra = {}) =>
  createSessionRunner({
    stopId: stop.id,
    intro: stop.intro,
    tutorial: stop.tutorial,
    plan: resolveSegments(stop, { secondMove: 'sumo-hold', lionEnabled: true }),
    baseline: { standingHipKneeDistance: 0.25 },
    detectors: detectors(everyMs),
    ...extra,
  });

describe('Property 18: one shared flow runs every Stop', () => {
  for (const stop of MAP_CONFIG) {
    it(`${stop.id}: intro, tutorial only when flagged, every Segment in order, finished`, () => {
      const r = makeRunner(stop);
      const { events, endMs } = run(r);
      const types = events.map((e) => e.type);
      expect(types[0]).toBe('intro');
      expect(types.includes('tutorialStep')).toBe(stop.tutorial);
      const starts = events.filter((e) => e.type === 'segmentStart').map((e) => e.moveId);
      expect(starts).toEqual(stop.segments.map((s) => s.moveId));
      expect(events.at(-1)).toMatchObject({ type: 'sessionEnd', reason: 'finished' });
      const sum = r.summary();
      expect(sum.segments.every((s) => s.completed && s.units >= 1)).toBe(true);
      // Run time at one Unit per second: intro + tutorial + per Segment (5.5 s lead-in + target s) + 15 s rests.
      const units = stop.segments.reduce((a, s) => a + s.target, 0);
      const expected = INTRO_SLOT_MS + (stop.tutorial ? TUTORIAL_PLANNED_MS : 0) + stop.segments.length * 5500 + units * 1000
        + REST_MS * (stop.segments.length - 1);
      expect(Math.abs(endMs - expected)).toBeLessThan(1000);
      expect(r.view(endMs).hp).toBe(0);
    });
  }

  it('property: for any Stop config shape, the runner plays the Segments in order and ends', () => {
    fc.assert(
      fc.property(
        fc.array(fc.record({ moveId: fc.constantFrom('squat', 'second'), target: fc.integer({ min: 1, max: 8 }) }), { minLength: 1, maxLength: 4 }),
        fc.boolean(),
        (segments, tutorial) => {
          const stop = { id: 'x', intro: 'Hi.', tutorial, segments };
          const r = makeRunner(stop);
          const { events } = run(r);
          expect(events.filter((e) => e.type === 'segmentStart').map((e) => e.moveId)).toEqual(segments.map((s) => s.moveId));
          expect(events.at(-1).reason).toBe('finished');
        },
      ),
      { numRuns: 25 },
    );
  });

  it('static scan: no source file except stops.js names a Stop id, place or demon', () => {
    const names = MAP_CONFIG.flatMap((s) => [s.id, s.placeName, s.demonName]);
    const offenders = [];
    for (const f of readdirSync(DIR)) {
      if (!f.endsWith('.js') || f.endsWith('.test.js') || f === 'stops.js' || f.includes('vite.config')) continue;
      const text = readFileSync(join(DIR, f), 'utf8');
      for (const n of names) if (text.includes(`'${n}'`) || text.includes(`"${n}"`) || text.includes(`\`${n}\``)) offenders.push(`${f}: ${n}`);
    }
    expect(offenders).toEqual([]);
  });
});

describe('ending early, pause and silence', () => {
  const stop1 = MAP_CONFIG[0];

  it('a Stop tap ends the Session as stopped and keeps the counted Units', () => {
    const r = makeRunner(stop1);
    const tapAt = INTRO_SLOT_MS + TUTORIAL_PLANNED_MS + 5500 + 3500;
    const { events } = run(r, { intentsAt: (t) => (t >= tapAt ? ['stop'] : []) });
    expect(events.at(-1)).toMatchObject({ type: 'sessionEnd', reason: 'tap' });
    expect(r.summary().segments[0]).toMatchObject({ completed: false });
    expect(r.summary().segments[0].units).toBeGreaterThanOrEqual(3);
  });

  it('the Tutorial shows its three steps in order, never evaluates the gesture, and lasts 14 s (Req 10)', () => {
    let gestureCalls = 0;
    const gesture = { create: () => ({}), step: (s) => { gestureCalls += 1; return { state: s, fired: true, holding: false }; } };
    const r = makeRunner(stop1, 1000, { gesture });
    const { events } = run(r, { maxMs: INTRO_SLOT_MS + TUTORIAL_PLANNED_MS - 100 });
    expect(events.filter((e) => e.type === 'tutorialStep').map((e) => e.index)).toEqual([0, 1, 2]);
    expect(gestureCalls).toBe(0);
    expect(r.phase).toBe('tutorial');
    expect(TUTORIAL_PLANNED_MS).toBeLessThanOrEqual(20000);
  });

  it('the Tutorial never feeds the detector (no Units before the first Segment starts)', () => {
    const r = makeRunner(stop1, 33);
    const { events } = run(r, { maxMs: INTRO_SLOT_MS + TUTORIAL_PLANNED_MS + 5000 });
    expect(events.some((e) => e.type === 'unit')).toBe(false);
  });

  it('out of frame over 1 s pauses the clock; 1 s visible + 3 s welcome back resumes; over 60 s ends', () => {
    const start = INTRO_SLOT_MS + TUTORIAL_PLANNED_MS + 5500;
    const r = makeRunner(stop1, 2000);
    const away = (t) => t > start + 3000 && t < start + 18000;
    const { events } = run(r, { frame: (t) => (away(t) ? [] : VISIBLE) });
    const pause = events.find((e) => e.type === 'pause');
    expect(pause.t - (start + 3000)).toBeGreaterThan(1000);
    const resume = events.find((e) => e.type === 'resume');
    expect(resume.t - (start + 18000)).toBeGreaterThanOrEqual(4000);
    expect(events.find((e) => e.type === 'segmentEnd').t).toBeGreaterThan(resume.t);

    const r2 = makeRunner(stop1, 2000);
    const { events: ev2 } = run(r2, { frame: (t) => (t > start + 3000 ? [] : VISIBLE) });
    expect(ev2.at(-1)).toMatchObject({ type: 'sessionEnd', reason: 'auto' });
  });

  it('no silence longer than 5 s while Running', () => {
    const r = makeRunner(stop1, 0); // detector never counts
    const { events } = run(r);
    expect(events.filter((e) => e.type === 'encourage').length).toBeGreaterThan(3); // shorter Segments since 2026-11-27
    const s = events.findIndex((e) => e.type === 'segmentStart');
    const e = events.findIndex((x) => x.type === 'segmentEnd');
    const times = events.slice(s, e + 1).map((x) => x.t);
    for (let i = 1; i < times.length; i++) expect(times[i] - times[i - 1]).toBeLessThanOrEqual(5500 + 33);
  });
});

describe('replays and skipping (boss test 2026-11-28)', () => {
  const stop1 = MAP_CONFIG[0];
  it('a replay (quick): no tutorial, no spoken intro, the first countable squat within 5 s', () => {
    const r = makeRunner(stop1, 1000, { quick: true });
    const { events } = run(r, { maxMs: 8000 });
    expect(events.some((e) => e.type === 'tutorialStep')).toBe(false);
    expect(events.find((e) => e.type === 'intro').text).toBe(null);
    expect(events.find((e) => e.type === 'segmentStart').t).toBeLessThanOrEqual(5000);
  });
  it('the first play keeps the full intro and demonstration; a tap skips straight to the 3-2-1', () => {
    const full = run(makeRunner(stop1, 1000), { maxMs: 6000 }).events;
    expect(full.some((e) => e.type === 'tutorialStep')).toBe(true);
    const r = makeRunner(stop1, 1000);
    const { events } = run(r, { maxMs: 9000, intentsAt: (t) => (t === 2013 ? ['skipIntro'] : []) });
    expect(events.find((e) => e.type === 'segmentStart').t - 2013).toBeLessThanOrEqual(3100);
  });
});

describe('defeat the demon (owner, 2026-11-25)', () => {
  const stop1 = MAP_CONFIG[0];
  const start = INTRO_SLOT_MS + TUTORIAL_PLANNED_MS + 5500;
  const types = (ev, ...t) => ev.filter((e) => t.includes(e.type));

  it('count target: the Segment ends at its 5th hit, then 15 s of rest with nothing counted', () => {
    const r = makeRunner(stop1, 1000);
    const { events } = run(r, { maxMs: start + 5000 + REST_MS - 500 });
    const end0 = events.find((e) => e.type === 'segmentEnd');
    expect(end0.count).toBe(5);
    expect(Math.abs(end0.t - (start + 5000))).toBeLessThan(200);
    expect(events.some((e) => e.type === 'rest')).toBe(true);
    expect(r.phase).toBe('rest');
    expect(events.filter((e) => e.type === 'unit' && e.t > end0.t)).toEqual([]);
    expect(r.view(end0.t + 1000).restLeftS).toBe(REST_MS / 1000 - 1);
    expect(r.view(end0.t).hp).toBe(5);
  });

  it('60 s cap: with no Unit the Segment ends after 60 s of unpaused time, counted as passed', () => {
    const r = makeRunner(stop1, 0);
    const { events } = run(r, { maxMs: start + 41000 });
    const end0 = events.find((e) => e.type === 'segmentEnd');
    expect(Math.abs(end0.t - (start + 40000))).toBeLessThan(100); // 40 s cap since 2026-11-27
    expect(end0.count).toBe(0);
    expect(r.view(end0.t).segmentLeft).toBe(0);
    expect(r.view(end0.t).hp).toBe(5); // only Segment 2 left
  });

  it('taunt: 4 s without a Unit adds 1 HP, at most 3 times per Segment', () => {
    const r = makeRunner(stop1, 0);
    const { events } = run(r, { maxMs: start + 30000 });
    const taunts = types(events, 'taunt');
    expect(Math.abs(taunts[0].t - (start + 4000))).toBeLessThan(100);
    // Taunts and projectile hits share the cap: 3 HP regained in all (fight spectacle, 2026-11-26).
    const regained = types(events, 'taunt', 'projectileHit').filter((e) => e.type === 'taunt' || e.regained);
    expect(regained.length).toBe(3);
    expect(Math.max(...types(events, 'taunt', 'projectileHit').map((e) => e.hp))).toBe(13);
  });

  it('lazy imps: one appears after 6 s idle, at most one per 6 s and 3 in all; the next hits clear them first', () => {
    // Idle for 25 s, then one Unit per second.
    const det = fakeDetector('squats', 1000);
    const idleUntil = start + 25000;
    const lazy = { ...det, onFrame: (f) => (f.nowMs < idleUntil ? [] : det.onFrame(f)) };
    const r = createSessionRunner({
      stopId: 'x', intro: 'Hi.', tutorial: false,
      plan: [{ moveId: 'squat', detectorId: 'squats', target: 5, seconds: 60 }],
      baseline: {}, detectors: { squats: lazy },
    });
    const { events } = run(r, { maxMs: 60000 });
    const spawns = types(events, 'impSpawn');
    expect(spawns.length).toBe(3);
    for (let i = 1; i < spawns.length; i++) expect(spawns[i].t - spawns[i - 1].t).toBeGreaterThanOrEqual(6000);
    const hits = types(events, 'impHit', 'demonHit').map((e) => e.type);
    expect(hits.slice(0, 3)).toEqual(['impHit', 'impHit', 'impHit']);
    expect(hits[3]).toBe('demonHit');
  });
});
