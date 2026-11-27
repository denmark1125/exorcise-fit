// The Duet adapter with the real RepCounter (palanquin-duet Requirements 3.1, 4.1, 6).
import { describe, it, expect } from 'vitest';
import { createDuoMode } from './duo-mode.js';

const D = 0.25;
/** One person at hip-centre x; depth ratio r (1 = standing). */
function person(x, r = 1, hipY = 0.4) {
  const lm = Array.from({ length: 33 }, () => ({ x, y: 0.5, visibility: 1 }));
  lm[23] = { x: x - 0.04, y: hipY, visibility: 1 };
  lm[24] = { x: x + 0.04, y: hipY, visibility: 1 };
  lm[25] = { x: x - 0.04, y: hipY + r * D, visibility: 1 };
  lm[26] = { x: x + 0.04, y: hipY + r * D, visibility: 1 };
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

function run(leftStarts, rightStarts, untilMs) {
  const m = createDuoMode();
  const out = [];
  for (let t = 0; t <= untilMs; t += 33) {
    const L = leftStarts.reduce((s, t0) => (t - t0 >= 0 && t - t0 <= 1000 ? squatAt(t, t0) : s), { r: 1, hipY: 0.4 });
    const R = rightStarts.reduce((s, t0) => (t - t0 >= 0 && t - t0 <= 1000 ? squatAt(t, t0) : s), { r: 1, hipY: 0.4 });
    // MediaPipe may return the two people in any order.
    const poses = t % 66 ? [person(0.3, L.r, L.hipY), person(0.7, R.r, R.hipY)] : [person(0.7, R.r, R.hipY), person(0.3, L.r, L.hipY)];
    out.push(...m.onPoses(poses, t), ...m.tick(t));
  }
  return { m, out };
}

describe('duo-mode with two real squat counters', () => {
  it('both players calibrate, then squats 0.3 s apart are a sync lift; 1.5 s apart are two solo lifts', () => {
    const start = 3000; // after 1 s still + 1 s sample (+ smoothing)
    const { m, out } = run([start, start + 4000], [start + 300, start + 5500], start + 9000);
    expect(out.some((e) => e.type === 'roundStart')).toBe(true);
    const v = m.view(start + 9000);
    expect(v.syncs).toBe(1);
    expect(out.filter((e) => e.type === 'soloTilt').length).toBe(2);
    expect(out.filter((e) => e.type === 'unit').length).toBe(4);
    expect(v.hp).toBe(20 - 2 + 2);
  });

  it('with only one person in view the Duet does not start and asks for two players', () => {
    const m = createDuoMode();
    for (let t = 0; t <= 4000; t += 33) m.onPoses([person(0.3)], t);
    expect(m.phase).toBe('position');
    expect(m.view(4000).needTwo).toBe(true);
  });
});
