// The Apprentice's HP (boss decision, 2026-11-29).
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { createPlayerHp, hpOnRep, hpOnProjectile, hpTick, hpRestEnd, hpResetIdle, PLAYER_HP_MAX, IDLE_HIT_MS } from './player-hp.js';
import { createAttack, stepAttack, repAgainstAttack, WINDUP_MS } from './fight.js';

describe('Property: HP always stays between 0 and 5', () => {
  it('any sequence of reps, Perfects, projectiles, ticks and rests', () => {
    const op = fc.oneof(
      fc.record({ k: fc.constant('rep'), dt: fc.integer({ min: 0, max: 20000 }), perfect: fc.boolean() }),
      fc.record({ k: fc.constant('proj'), dt: fc.integer({ min: 0, max: 20000 }) }),
      fc.record({ k: fc.constant('tick'), dt: fc.integer({ min: 0, max: 20000 }), running: fc.boolean() }),
      fc.record({ k: fc.constant('rest'), dt: fc.integer({ min: 0, max: 20000 }) }),
      fc.record({ k: fc.constant('pause'), dt: fc.integer({ min: 0, max: 20000 }) }),
    );
    fc.assert(fc.property(fc.array(op, { maxLength: 80 }), (ops) => {
      let t = 0;
      let s = createPlayerHp(0);
      for (const o of ops) {
        t += o.dt;
        if (o.k === 'rep') s = hpOnRep(s, t, o.perfect).state;
        else if (o.k === 'proj') s = hpOnProjectile(s).state;
        else if (o.k === 'tick') s = hpTick(s, t, o.running).state;
        else if (o.k === 'rest') s = hpRestEnd(s, t);
        else s = hpResetIdle(s, t);
        expect(s.hp).toBeGreaterThanOrEqual(0);
        expect(s.hp).toBeLessThanOrEqual(PLAYER_HP_MAX);
      }
    }));
  });
});

describe('no HP lost while not active (boss test 2026-11-29)', () => {
  it('60 s with no body in view: ticks and projectiles change nothing; the 8 s idle timer starts again on return', () => {
    let s = createPlayerHp(0);
    for (let t = 0; t <= 60000; t += 33) {
      s = hpTick(s, t, false).state;
      if (t % 5000 === 0) s = hpOnProjectile(s, false).state;
    }
    expect(s.hp).toBe(PLAYER_HP_MAX);
    expect(hpTick(s, 60000 + IDLE_HIT_MS - 100, true).hit).toBe(false);
    expect(hpTick(s, 60000 + IDLE_HIT_MS + 100, true).hit).toBe(true);
  });
});

describe('moving keeps you standing', () => {
  it('a rep at least every 4 s, countering every wind-up, never loses HP', () => {
    fc.assert(fc.property(fc.array(fc.integer({ min: 300, max: 4000 }), { minLength: 5, maxLength: 60 }), (gaps) => {
      let s = createPlayerHp(0);
      let a = createAttack(0);
      let t = 0;
      let nextRep = gaps[0];
      let g = 1;
      const end = gaps.reduce((x, y) => x + y, 0);
      for (; t <= end; t += 50) {
        const r = stepAttack(a, t);
        a = r.state;
        if (r.event === 'throw') s = hpOnProjectile(s).state;
        // The player squats inside every wind-up (a Counter), and otherwise at most 4 s apart.
        const inWindup = a.windupSinceMs !== null && t - a.windupSinceMs >= WINDUP_MS / 2;
        if (t >= nextRep || inWindup) {
          a = repAgainstAttack(a, t).state;
          s = hpOnRep(s, t, false).state;
          nextRep = t + gaps[g++ % gaps.length];
        }
        s = hpTick(s, t, true).state;
      }
      expect(s.hp).toBe(PLAYER_HP_MAX);
    }));
  });

  it('standing still: −1 after 8 s and every 8 s; 3 Perfects in a row heal 1; a rest refills', () => {
    let s = createPlayerHp(0);
    s = hpTick(s, IDLE_HIT_MS - 1, true).state;
    expect(s.hp).toBe(5);
    s = hpTick(s, IDLE_HIT_MS, true).state;
    s = hpTick(s, IDLE_HIT_MS * 2, true).state;
    expect(s.hp).toBe(3);
    for (let i = 0; i < 3; i++) s = hpOnRep(s, 20000 + i, true).state;
    expect(s.hp).toBe(4);
    for (let i = 0; i < 4; i++) s = hpOnProjectile(s).state;
    expect(s.hp).toBe(0);
    expect(hpOnRep(s, 30000, true).state.hp).toBe(0); // after K.O. nothing changes
    expect(hpRestEnd(s, 40000).hp).toBe(5);
  });
});
