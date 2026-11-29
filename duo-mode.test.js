// The Duet adapter with the real RepCounter (palanquin-duet Requirements 3.1, 4.1, 6, 11).
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { createDuoMode } from './duo-mode.js';
import { isPerson, realPeople, samePerson, positionGuide } from './duo.js';
import { duoGuideLine } from './duo-screen.js';
import { MSG } from './messages.js';

const D = 0.25; // standing hip-to-knee distance
const FLOOR = 0.4 + 2 * D; // ankles stay on the floor

/** One person at hip-centre x; depth ratio r (1 = standing); jit(i) adds noise per landmark. */
function person(x, r = 1, hipY = 0.4, jit = () => 0, vis = 1) {
  const at = (px, py, i) => ({ x: px + jit(i * 2), y: py + jit(i * 2 + 1), visibility: vis });
  const lm = Array.from({ length: 33 }, (_, i) => at(x, hipY - 0.15, i));
  lm[0] = at(x, hipY - 0.3, 0);
  lm[23] = at(x - 0.04, hipY, 23);
  lm[24] = at(x + 0.04, hipY, 24);
  lm[25] = at(x - 0.04, hipY + r * D, 25);
  lm[26] = at(x + 0.04, hipY + r * D, 26);
  lm[27] = at(x - 0.04, FLOOR, 27);
  lm[28] = at(x + 0.04, FLOOR, 28);
  return lm;
}
/** Depth and hip height during one squat that starts at t0 (counted when standing again, ~0.9 s). */
function squatAt(t, t0) {
  const k = t - t0;
  if (k < 0 || k > 1000) return { r: 1, hipY: 0.4 };
  if (k < 300) return { r: 0.8, hipY: 0.43 };
  if (k < 600) return { r: 0.5, hipY: 0.5 };
  if (k < 900) return { r: 0.8, hipY: 0.43 };
  return { r: 1, hipY: 0.4 };
}
const poseAt = (starts, t) => starts.reduce((s, t0) => (t - t0 >= 0 && t - t0 <= 1000 ? squatAt(t, t0) : s), { r: 1, hipY: 0.4 });
/** Small deterministic noise source: amp × [-1, 1]. */
function noise(seed, amp) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return ((s / 2 ** 32) * 2 - 1) * amp;
  };
}
/** Feed frames every 33 ms; frame(t) returns that frame's poses. */
function feed(frame, untilMs) {
  const m = createDuoMode();
  const out = [];
  for (let t = 0; t <= untilMs; t += 33) out.push(...m.onPoses(frame(t), t), ...m.tick(t));
  return { m, out };
}
function run(leftStarts, rightStarts, untilMs) {
  return feed((t) => {
    const L = poseAt(leftStarts, t);
    const R = poseAt(rightStarts, t);
    // MediaPipe may return the two people in any order.
    return t % 66 ? [person(0.3, L.r, L.hipY), person(0.7, R.r, R.hipY)] : [person(0.7, R.r, R.hipY), person(0.3, L.r, L.hipY)];
  }, untilMs);
}
const START = 6000; // 1.5 s still + 3 s countdown + smoothing, with margin
/** Head and shoulders (0–12) above the top of the frame, as with a low phone (boss's video 2026-11-28). */
const headOut = (lm) => lm.map((p, i) => (i <= 12 ? { ...p, y: -0.1, visibility: 0.9 } : p));

describe('standing up with heads out of frame, and short losses (boss test 2026-11-28)', () => {
  it('two players with heads above the frame: no card, squats together still count', () => {
    const left = [START, START + 2500];
    const right = [START + 200, START + 2700];
    const { m, out } = feed((t) => {
      const L = poseAt(left, t);
      const R = poseAt(right, t);
      return [headOut(person(0.3, L.r, L.hipY)), headOut(person(0.7, R.r, R.hipY))];
    }, START + 5000);
    expect(out.some((e) => e.type === 'roundStart')).toBe(true);
    expect(m.view(START + 5000).needTwo).toBe(false);
    expect(m.view(START + 5000).syncs).toBe(2);
  });
  it('one player lost: no card within 2 s, the card after 3 s', () => {
    const m = createDuoMode();
    let t = 0;
    for (; t <= START; t += 33) m.onPoses([person(0.3), person(0.7)], t);
    const lostAt = t;
    let cardAt1 = null;
    for (; t <= lostAt + 3000; t += 33) {
      m.onPoses([person(0.3)], t);
      if (cardAt1 === null && t >= lostAt + 1000) cardAt1 = m.view(t).needTwo;
    }
    expect(cardAt1).toBe(false);
    expect(m.view(t).needTwo).toBe(true);
  });
});

describe('duo-mode with two real squat counters', () => {
  it('both players stand still, 3-2-1, then squats 0.3 s apart are a sync lift; 1.5 s apart are two solo lifts', () => {
    const { m, out } = run([START, START + 4000], [START + 300, START + 5500], START + 9000);
    expect(out.filter((e) => e.type === 'countdown').map((e) => e.n)).toEqual([3, 2, 1]);
    expect(out.some((e) => e.type === 'roundStart')).toBe(true);
    const v = m.view(START + 9000);
    expect(v.syncs).toBe(1);
    expect(out.filter((e) => e.type === 'soloTilt').length).toBe(2);
    expect(out.filter((e) => e.type === 'unit').length).toBe(4);
    expect(v.hp).toBe(20 - 2 + 2);
  });

  it('squats before the 3-2-1 has finished never count', () => {
    const { out } = run([1000, 2600], [1000, 2600], 5500);
    expect(out.some((e) => e.type === 'unit' || e.type === 'syncHit')).toBe(false);
  });

  it('with only one person in view the Duet does not start and asks for two players', () => {
    const m = createDuoMode();
    for (let t = 0; t <= 6000; t += 33) m.onPoses([person(0.3)], t);
    expect(m.phase).toBe('position');
    expect(m.view(6000).needTwo).toBe(true);
    expect(m.view(6000).countdown).toBe(null);
  });
});

describe('who counts as a person (boss test 2026-11-29)', () => {
  it('hips, knees and ankles need visibility 0.5 and the body at least 18% of the frame tall (2026-11-27)', () => {
    expect(isPerson(person(0.5))).toBe(true);
    expect(isPerson(person(0.5, 1, 0.4, () => 0, 0.55))).toBe(true);
    expect(isPerson(person(0.5, 1, 0.4, () => 0, 0.45))).toBe(false);
    const tiny = person(0.5).map((p) => ({ ...p, y: 0.5 + (p.y - 0.5) * 0.2 }));
    expect(isPerson(tiny)).toBe(false);
  });
  it('position guide: green / step back / not seen per side, and "step apart" when two merge into one', () => {
    const cut = (lm) => lm.map((p, i) => (i === 27 || i === 28 ? { ...p, visibility: 0.1 } : p));
    // Mirrored screen: camera x 0.7 is the screen's left player.
    expect(positionGuide([person(0.3), person(0.7)])).toMatchObject({ left: 'ok', right: 'ok', tooClose: false, headCut: false });
    expect(positionGuide([person(0.3), cut(person(0.7))])).toMatchObject({ left: 'back', right: 'ok', tooClose: false });
    expect(positionGuide([cut(person(0.3))])).toMatchObject({ left: 'none', right: 'back', tooClose: false });
    expect(positionGuide([])).toMatchObject({ left: 'none', right: 'none', tooClose: false });
    expect(positionGuide([headOut(person(0.3))]).headCut).toBe(true);
    expect(duoGuideLine({ guide: { left: 'ok', right: 'none', tooClose: false, headCut: true }, needTwo: true })).toBe(MSG.DUO_HEAD_CUT);
    expect(positionGuide([person(0.5), person(0.56)]).tooClose).toBe(true);
    expect(duoGuideLine({ guide: { left: 'back', right: 'ok', tooClose: false }, needTwo: true })).toBe(MSG.DUO_LEFT_BACK);
    expect(duoGuideLine({ guide: { left: 'ok', right: 'back', tooClose: false }, needTwo: true })).toBe(MSG.DUO_RIGHT_BACK);
    expect(duoGuideLine({ guide: { left: 'ok', right: 'ok', tooClose: true }, needTwo: true })).toBe(MSG.DUO_SPLIT);
    expect(duoGuideLine({ guide: { left: 'none', right: 'none', tooClose: false }, needTwo: true })).toBe(MSG.DUO_NEED_TWO);
  });
  it('two skeletons closer than 15% of the width, or overlapping, are the same person', () => {
    expect(samePerson(person(0.5), person(0.6))).toBe(true);
    expect(samePerson(person(0.3), person(0.7))).toBe(false);
    expect(realPeople([person(0.5), person(0.51)]).length).toBe(1);
    expect(realPeople([person(0.3), person(0.7)]).length).toBe(2);
  });
});

describe('Property: nobody gets a sync lift for nothing (boss test 2026-11-29)', () => {
  const squatTimes = fc.array(fc.integer({ min: 0, max: 40 }), { minLength: 1, maxLength: 12 })
    .map((gaps) => gaps.reduce((acc, g) => [...acc, (acc.length ? acc[acc.length - 1] : 2000) + 1500 + g * 50], []))
    .map((ts) => ts.filter((t) => t < 59000));

  it('one person detected twice (copied skeleton, shared jitter, squatting or not) for 60 s: 0 sync lifts', () => {
    fc.assert(
      fc.property(fc.double({ min: 0.25, max: 0.75, noNaN: true }), fc.double({ min: 0, max: 0.02, noNaN: true }),
        fc.integer({ min: 1, max: 1e9 }), squatTimes, (x, dx, seed, starts) => {
          const rnd = noise(seed, 0.01);
          const { m, out } = feed((t) => {
            const jit = Array.from({ length: 66 }, rnd);
            const p = poseAt(starts, t);
            return [person(x, p.r, p.hipY, (i) => jit[i]), person(x + dx, p.r, p.hipY, (i) => jit[i])];
          }, 60000);
          expect(out.some((e) => e.type === 'syncHit')).toBe(false);
          expect(m.view(60000).syncs).toBe(0);
        }),
      { numRuns: 12 },
    );
  });

  it('two people standing still with ±3% random jitter for 60 s: 0 sync lifts', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 1e9 }), fc.integer({ min: 1, max: 1e9 }), (seedL, seedR) => {
        const rl = noise(seedL, 0.03);
        const rr = noise(seedR, 0.03);
        const { m, out } = feed(() => [person(0.3, 1, 0.4, () => rl()), person(0.7, 1, 0.4, () => rr())], 60000);
        expect(out.some((e) => e.type === 'syncHit' || e.type === 'unit')).toBe(false);
        expect(m.view(60000).syncs).toBe(0);
      }),
      { numRuns: 12 },
    );
  });

  it('two people who really squat together (within 0.3 s) get every sync lift', () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 0, max: 20 }), { minLength: 1, maxLength: 5 }),
        fc.array(fc.integer({ min: -300, max: 300 }), { minLength: 5, maxLength: 5 }), fc.integer({ min: 1, max: 1e9 }),
        (gaps, offsets, seed) => {
          const left = gaps.reduce((acc, g) => [...acc, (acc.length ? acc[acc.length - 1] + 1600 : START) + g * 50], []);
          const right = left.map((t, i) => t + offsets[i]);
          const rnd = noise(seed, 0.005);
          const end = Math.max(...left, ...right) + 2000;
          const { m } = feed((t) => {
            const L = poseAt(left, t);
            const R = poseAt(right, t);
            return [person(0.3, L.r, L.hipY, () => rnd()), person(0.7, R.r, R.hipY, () => rnd())];
          }, end);
          expect(m.view(end).syncs).toBe(left.length);
        }),
      { numRuns: 20 },
    );
  });
});

describe('shoulders to knees for each player (Requirement 27, batch 22)', () => {
  /** Shoulders (11, 12) not seen: a player too close to the phone, only waist to knees in the frame. */
  const noShoulders = (lm) => lm.map((p, i) => (i === 11 || i === 12 ? { ...p, visibility: 0.1 } : p));

  it('both players with shoulders in view: the countdown starts', () => {
    const { out } = feed(() => [person(0.3), person(0.7)], 6000);
    expect(out.some((e) => e.type === 'countdown')).toBe(true);
  });

  it('one player without shoulders: no countdown, no start, and the guide sends that side one step back', () => {
    const { m, out } = feed(() => [noShoulders(person(0.3)), person(0.7)], 6000);
    expect(out.some((e) => e.type === 'countdown' || e.type === 'start')).toBe(false);
    const v = m.view(6000);
    expect(v.needTwo).toBe(true);
    // The screen is mirrored: the person at the smaller camera x stands on the screen's right.
    expect(positionGuide([noShoulders(person(0.3)), person(0.7)])).toMatchObject({ right: 'back', left: 'ok' });
    expect(duoGuideLine(v)).toBe(MSG.DUO_RIGHT_BACK);
  });

  it('the other player without shoulders: the same, for the left side', () => {
    const { out } = feed(() => [person(0.3), noShoulders(person(0.7))], 6000);
    expect(out.some((e) => e.type === 'countdown' || e.type === 'start')).toBe(false);
    expect(positionGuide([person(0.3), noShoulders(person(0.7))])).toMatchObject({ left: 'back', right: 'ok' });
  });

  it('Property: whichever shoulder, whichever player, the calibration never starts', () => {
    fc.assert(fc.property(fc.constantFrom(11, 12), fc.constantFrom(0.3, 0.7), (idx, x) => {
      const hide = (lm) => lm.map((p, i) => (i === idx ? { ...p, visibility: 0.1 } : p));
      const { out } = feed(() => [x === 0.3 ? hide(person(0.3)) : person(0.3), x === 0.7 ? hide(person(0.7)) : person(0.7)], 5000);
      expect(out.some((e) => e.type === 'countdown' || e.type === 'start')).toBe(false);
    }), { numRuns: 12 });
  });
});
