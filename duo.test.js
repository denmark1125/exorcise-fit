// Feature: palanquin-duet. Validates: Requirements 2.2, 5.1, 6.1, 6.2, 7.1, 8.1, 10.1
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import {
  assignPlayers, createSync, syncRep, syncTick, palanquinPose, createDuet, duetStep, duetStats,
  SYNC_WINDOW_MS, DUET_ROUND_MAX_MS, DUET_REST_MS,
} from './duo.js';

const pose = (x) => {
  const lm = Array.from({ length: 33 }, () => ({ x, y: 0.5, visibility: 1 }));
  lm[23] = { x: x - 0.03, y: 0.5, visibility: 1 };
  lm[24] = { x: x + 0.03, y: 0.5, visibility: 1 };
  return lm;
};

/** Feed reps (side, time) in time order with ticks in between; return the sync and solo counts. */
function judge(reps, { ticks = true } = {}) {
  let s = createSync();
  const ev = [];
  for (const r of [...reps].sort((a, b) => a.t - b.t)) {
    let x = ticks ? syncTick(s, r.t) : { state: s, events: [] };
    s = x.state;
    ev.push(...x.events);
    x = syncRep(s, r.side, r.t);
    s = x.state;
    ev.push(...x.events);
  }
  const x = syncTick(s, 1e12);
  ev.push(...x.events);
  return { sync: ev.filter((e) => e.type === 'sync').length, solo: ev.filter((e) => e.type === 'solo').length };
}

describe('Property: sync lift only within 0.8 s (Requirement 6)', () => {
  it('two reps of different sides count as a sync lift exactly when at most 0.8 s apart', () => {
    fc.assert(fc.property(fc.integer({ min: 0, max: 100000 }), fc.integer({ min: 0, max: 3000 }), fc.boolean(), (t, gap, leftFirst) => {
      const [a, b] = leftFirst ? ['left', 'right'] : ['right', 'left'];
      // With a tick every frame, and with no tick in between (a slow frame): the same answer.
      for (const ticks of [true, false]) {
        const r = judge([{ side: a, t }, { side: b, t: t + gap }], { ticks });
        if (gap <= SYNC_WINDOW_MS) expect(r).toEqual({ sync: 1, solo: 0 });
        else expect(r).toEqual({ sync: 0, solo: 2 });
      }
    }));
  });

  it('reps of only one player never give a sync lift (a solo lift is never progress)', () => {
    fc.assert(fc.property(fc.array(fc.integer({ min: 0, max: 60000 }), { minLength: 1, maxLength: 20 }), fc.constantFrom('left', 'right'), (times, side) => {
      const r = judge(times.map((t) => ({ side, t })));
      expect(r.sync).toBe(0);
      expect(r.solo).toBe(times.length);
    }));
  });

  it('every rep ends up in exactly one sync (as one of its two reps) or one solo', () => {
    fc.assert(fc.property(fc.array(fc.record({ side: fc.constantFrom('left', 'right'), t: fc.integer({ min: 0, max: 30000 }) }), { maxLength: 30 }), (reps) => {
      const r = judge(reps);
      expect(r.sync * 2 + r.solo).toBe(reps.length);
    }));
  });
});

describe('Property: left/right matching is stable (Requirement 2.2)', () => {
  it('two players moving smoothly keep their sides whatever order the poses come in', () => {
    fc.assert(fc.property(
      fc.array(fc.tuple(fc.double({ min: -0.02, max: 0.02, noNaN: true }), fc.double({ min: -0.02, max: 0.02, noNaN: true }), fc.boolean()), { minLength: 1, maxLength: 60 }),
      (steps) => {
        let a = 0.3; // the person who started on the left
        let b = 0.7;
        let prev = assignPlayers([pose(a), pose(b)]);
        for (const [da, db, swapped] of steps) {
          a = Math.min(0.48, Math.max(0.05, a + da));
          b = Math.min(0.95, Math.max(0.52, b + db));
          const poses = swapped ? [pose(b), pose(a)] : [pose(a), pose(b)];
          prev = assignPlayers(poses, prev);
          expect(prev.leftX).toBeCloseTo(a, 9);
          expect(prev.rightX).toBeCloseTo(b, 9);
        }
      },
    ));
  });

  it('one person alone goes to the nearer previous side', () => {
    const prev = { leftX: 0.3, rightX: 0.7 };
    expect(assignPlayers([pose(0.66)], prev).right).not.toBeNull();
    expect(assignPlayers([pose(0.66)], prev).left).toBeNull();
  });
});

describe('palanquin and duet rounds', () => {
  it('height is the mean depth; tilt is (left - right) × 15°, capped, leaning to the shallow side', () => {
    expect(palanquinPose(1, 0)).toEqual({ lift: 0.5, tiltDeg: 15 });
    expect(palanquinPose(0.2, 0.6).tiltDeg).toBeCloseTo(-6);
    expect(palanquinPose(NaN, 0.4)).toEqual({ lift: 0.2, tiltDeg: -6 });
  });

  it('10 sync lifts: rest after the 5th, done at the 10th; solo lifts regain at most 3 per round', () => {
    let s = createDuet();
    const step = (e) => { const r = duetStep(s, e); s = r.state; return r.out; };
    step({ type: 'start', atMs: 0 });
    for (let i = 0; i < 5; i++) step({ type: 'solo', side: 'left', atMs: 100 + i });
    expect(s.regen).toBe(3); // at most 3 HP regained per round (HP is already full here, so it stays 20)
    expect(s.hp).toBe(20);
    expect(s.streak).toBe(0);
    for (let i = 0; i < 5; i++) { step({ type: 'rep', side: 'left', atMs: 1000 * i }); step({ type: 'rep', side: 'right', atMs: 1000 * i }); step({ type: 'sync', atMs: 1000 * i }); }
    expect(s.phase).toBe('rest');
    step({ type: 'tick', atMs: 4000 + DUET_REST_MS });
    expect(s.phase).toBe('play');
    for (let i = 0; i < 5; i++) step({ type: 'sync', atMs: 20000 + i });
    expect(s.phase).toBe('done');
    expect(s.hp).toBe(0);
    expect(duetStats(s)).toEqual({ syncs: 10, bestStreak: 10, syncRate: 100 });
  });

  it('a round ends after 90 s at most', () => {
    let s = duetStep(createDuet(), { type: 'start', atMs: 0 }).state;
    s = duetStep(s, { type: 'tick', atMs: DUET_ROUND_MAX_MS }).state;
    expect(s.phase).toBe('rest');
  });
});
