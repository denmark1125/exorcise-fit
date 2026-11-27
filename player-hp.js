/**
 * player-hp.js: the Apprentice's health (boss decision, 2026-11-29). Pure; time is passed in.
 *
 * 5 HP. −1 when a demon projectile lands (a Counter blocks it); −1 when the player has not moved for
 * 8 s, and again every 8 s after that. Back to full at the end of every rest; +1 after 3 Perfect reps
 * in a row. At 0 the Apprentice is knocked out ("K.O."): the Stop is not cleared, nothing is blamed,
 * and "Try again" restarts it. HP always stays between 0 and 5.
 */
export const PLAYER_HP_MAX = 5;
export const IDLE_HIT_MS = 12000; // was 8 s; boss's iPhone test 2026-11-30 (rests never count: see hpTick)
export const PERFECT_HEAL_RUN = 3;

const clamp = (n) => Math.max(0, Math.min(PLAYER_HP_MAX, n));

export function createPlayerHp(nowMs) {
  return { hp: PLAYER_HP_MAX, lastMoveMs: nowMs, lastIdleHitMs: nowMs, perfectRun: 0 };
}

/** A counted rep. perfect = on the drum. Returns { state, healed }. */
export function hpOnRep(s, nowMs, perfect) {
  if (s.hp <= 0) return { state: s, healed: false };
  const run = perfect ? s.perfectRun + 1 : 0;
  if (run >= PERFECT_HEAL_RUN) {
    return { state: { ...s, lastMoveMs: nowMs, lastIdleHitMs: nowMs, perfectRun: 0, hp: clamp(s.hp + 1) }, healed: s.hp < PLAYER_HP_MAX };
  }
  return { state: { ...s, lastMoveMs: nowMs, lastIdleHitMs: nowMs, perfectRun: run }, healed: false };
}

/**
 * A projectile that was not countered. active = a Segment is running AND the body is in view;
 * otherwise nothing happens (boss's test 2026-11-29: no HP is ever lost while paused or out of frame).
 */
export function hpOnProjectile(s, active = true) {
  if (!active || s.hp <= 0) return { state: s, hit: false, ko: false };
  const hp = clamp(s.hp - 1);
  return { state: { ...s, hp }, hit: true, ko: hp === 0 };
}

/**
 * Every tick. active = a Segment is running AND the body is in view. While not active the 8 s idle
 * timer does not run (it starts again from now), so pausing, positioning, resting or stepping out of
 * frame never costs HP. While active: no move for 8 s → the demon strikes (then every 8 s).
 */
export function hpTick(s, nowMs, active) {
  if (!active) return { state: hpResetIdle(s, nowMs), hit: false, ko: false };
  if (s.hp <= 0) return { state: s, hit: false, ko: false };
  if (nowMs - s.lastMoveMs >= IDLE_HIT_MS && nowMs - s.lastIdleHitMs >= IDLE_HIT_MS) {
    const hp = clamp(s.hp - 1);
    return { state: { ...s, hp, lastIdleHitMs: nowMs }, hit: true, ko: hp === 0 };
  }
  return { state: s, hit: false, ko: false };
}

/** Pause, rest or a new Segment: the idle timer starts again from now (no hit for pausing). */
export function hpResetIdle(s, nowMs) {
  return { ...s, lastMoveMs: nowMs, lastIdleHitMs: nowMs };
}

/** The end of every rest: full HP. */
export function hpRestEnd(s, nowMs) {
  return { ...s, hp: PLAYER_HP_MAX, perfectRun: 0, lastMoveMs: nowMs, lastIdleHitMs: nowMs };
}
