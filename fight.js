/**
 * fight.js: pure rules of the fighting-game spectacle (game feel v3 section 8, owner 2026-11-26).
 * None of this changes how Units are counted or when a Stop is cleared; the player never loses.
 */
export const QI_FULL = 8;
export const QI_GAIN = Object.freeze({ rep: 1, perfect: 2, counter: 2 });
export const SPECIAL_DAMAGE = 3;
export const ATTACK_EVERY_MS = 8000;
export const ATTACK_EVERY_PHASE2_MS = 5000;
// 2026-11-28 (boss's video IMG_7293): the wind-up shows "3, 2, 1, Squat!" (0.8 s each), then 2 s to squat.
export const WINDUP_STEP_MS = 800;
export const WINDUP_MS = 4400;
/** The wind-up countdown number: 3, 2, 1, then 0 = "Squat!". */
export const windupCount = (elapsedMs) => Math.max(0, 3 - Math.floor(Math.max(0, elapsedMs) / WINDUP_STEP_MS));

/** Qi: +1 per counted rep, +2 for a Perfect or a Counter, capped at 8 (full). */
export function addQi(qi, kind) {
  return Math.min(QI_FULL, qi + (QI_GAIN[kind] ?? 0));
}

export const qiFull = (qi) => qi >= QI_FULL;

/**
 * Demon attacks: every `everyMs` the demon winds up for WINDUP_MS. A rep during the wind-up is a
 * Counter (the attack is cancelled); a wind-up that runs out throws the projectile.
 * state = { nextAtMs, windupSinceMs: number | null }
 */
export function createAttack(nowMs, everyMs = ATTACK_EVERY_MS) {
  return { nextAtMs: nowMs + everyMs, windupSinceMs: null };
}

/** @returns {{ state, event: null | 'windup' | 'throw' }} */
export function stepAttack(state, nowMs, everyMs = ATTACK_EVERY_MS) {
  if (state.windupSinceMs === null) {
    if (nowMs >= state.nextAtMs) return { state: { ...state, windupSinceMs: nowMs }, event: 'windup' };
    return { state, event: null };
  }
  if (nowMs - state.windupSinceMs >= WINDUP_MS) {
    return { state: { nextAtMs: nowMs + everyMs, windupSinceMs: null }, event: 'throw' };
  }
  return { state, event: null };
}

/** A counted rep: during a wind-up it is a Counter and cancels the attack. */
export function repAgainstAttack(state, nowMs, everyMs = ATTACK_EVERY_MS) {
  if (state.windupSinceMs === null) return { state, counter: false };
  return { state: { nextAtMs: nowMs + everyMs, windupSinceMs: null }, counter: true };
}

/** Boss phase: 2 once the boss is at or below half its HP, else 1. Only the boss Stop has phase 2. */
export function bossPhase(hp, hpMax, isBoss) {
  if (!isBoss || !(hpMax > 0)) return 1;
  return hp <= hpMax / 2 ? 2 : 1;
}

/** Combo rank text: 3 Good, 5 Great, 8 Awesome, 12 Legend!. */
export function comboRank(combo) {
  if (combo >= 12) return 'Legend!';
  if (combo >= 8) return 'Awesome';
  if (combo >= 5) return 'Great';
  if (combo >= 3) return 'Good';
  return '';
}
