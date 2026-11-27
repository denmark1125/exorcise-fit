/**
 * duo.js: pure rules of the Palanquin Duet (.kiro/specs/palanquin-duet). No DOM, no clock reads.
 */
export const SYNC_WINDOW_MS = 800;
export const DUET_SYNC_GOAL = 10;
export const DUET_ROUND_SYNCS = 5; // round 1 ends at 5, round 2 at 10
export const DUET_ROUND_MAX_MS = 90000;
export const DUET_REST_MS = 10000;
export const DUET_SYNC_DAMAGE = 2;
export const DUET_REGEN_CAP = 3; // per round, shared rule with the Stops
export const PALANQUIN_MAX_TILT = 15;

const hipX = (lm) => (lm && lm[23] && lm[24] ? (lm[23].x + lm[24].x) / 2 : null);

/**
 * Left and right players from this frame's poses (Requirement 2.2).
 * prev = { leftX, rightX } (either may be null). Returns { left, right, leftX, rightX } (poses or null).
 * With previous positions, the assignment with the smaller total distance wins, so a shuffled pose
 * order or two people briefly crossing does not swap who controls which Apprentice.
 */
export function assignPlayers(poses, prev = { leftX: null, rightX: null }) {
  const list = (poses ?? []).map((lm) => ({ lm, x: hipX(lm) })).filter((p) => p.x !== null).slice(0, 2);
  const out = (l, r) => ({ left: l?.lm ?? null, right: r?.lm ?? null, leftX: l?.x ?? prev.leftX ?? null, rightX: r?.x ?? prev.rightX ?? null });
  if (list.length === 0) return out(null, null);
  const hasPrev = prev && prev.leftX !== null && prev.leftX !== undefined && prev.rightX !== null && prev.rightX !== undefined;
  if (list.length === 1) {
    const p = list[0];
    if (!hasPrev) return p.x < 0.5 ? out(p, null) : out(null, p);
    return Math.abs(p.x - prev.leftX) <= Math.abs(p.x - prev.rightX) ? out(p, null) : out(null, p);
  }
  const [a, b] = list;
  if (!hasPrev) return a.x <= b.x ? out(a, b) : out(b, a);
  const keep = Math.abs(a.x - prev.leftX) + Math.abs(b.x - prev.rightX);
  const swap = Math.abs(b.x - prev.leftX) + Math.abs(a.x - prev.rightX);
  return keep <= swap ? out(a, b) : out(b, a);
}

/** Sync judgement (Requirement 6). state = { pending: null | { side, atMs } } */
export function createSync() {
  return { pending: null };
}

/** A valid squat by one side. A matching rep of the other side within 0.8 s is a sync lift. */
export function syncRep(state, side, atMs) {
  const p = state.pending;
  if (p && p.side !== side && atMs - p.atMs <= SYNC_WINDOW_MS) {
    return { state: { pending: null }, events: [{ type: 'sync', atMs }] };
  }
  // Anything else: the older pending rep (if any) was a solo lift; this one waits for a partner.
  const events = p ? [{ type: 'solo', side: p.side, atMs }] : [];
  return { state: { pending: { side, atMs } }, events };
}

/** Time passes: a pending rep older than 0.8 s becomes a solo lift. */
export function syncTick(state, nowMs) {
  const p = state.pending;
  if (p && nowMs - p.atMs > SYNC_WINDOW_MS) return { state: { pending: null }, events: [{ type: 'solo', side: p.side, atMs: nowMs }] };
  return { state, events: [] };
}

/** Palanquin height and tilt from the two depths (0..1). Positive = clockwise = right end down. */
export function palanquinPose(dL, dR) {
  const l = Number.isFinite(dL) ? dL : 0;
  const r = Number.isFinite(dR) ? dR : 0;
  const tilt = Math.max(-PALANQUIN_MAX_TILT, Math.min(PALANQUIN_MAX_TILT, (l - r) * PALANQUIN_MAX_TILT));
  return { lift: (l + r) / 2, tiltDeg: tilt };
}

/** Duet state (Requirement 7). */
export function createDuet() {
  return {
    phase: 'position', phaseStartMs: 0, roundStartMs: 0, round: 1,
    hpMax: DUET_SYNC_GOAL * DUET_SYNC_DAMAGE, hp: DUET_SYNC_GOAL * DUET_SYNC_DAMAGE,
    syncs: 0, streak: 0, bestStreak: 0, regen: 0, reps: { left: 0, right: 0 }, steps: 0,
  };
}

/**
 * One duet event: { type: 'start' | 'rep' | 'sync' | 'solo' | 'tick', side?, atMs }.
 * Returns { state, out: [...] } with out events 'syncHit', 'soloTilt', 'roundEnd', 'rest', 'restEnd', 'done'.
 */
export function duetStep(s, e) {
  const out = [];
  let st = s;
  const at = e.atMs;
  if (e.type === 'start' && st.phase === 'position') {
    st = { ...st, phase: 'play', phaseStartMs: at, roundStartMs: at };
    return { state: st, out: [{ type: 'roundStart', round: 1, atMs: at }] };
  }
  if (st.phase === 'play') {
    if (e.type === 'rep') st = { ...st, reps: { ...st.reps, [e.side]: st.reps[e.side] + 1 } };
    if (e.type === 'sync') {
      const syncs = st.syncs + 1;
      const streak = st.streak + 1;
      st = { ...st, syncs, streak, bestStreak: Math.max(st.bestStreak, streak), steps: st.steps + 1,
        hp: Math.max(0, st.hp - DUET_SYNC_DAMAGE) };
      out.push({ type: 'syncHit', syncs, streak, hp: st.hp, atMs: at });
    }
    if (e.type === 'solo') {
      const regained = st.regen < DUET_REGEN_CAP;
      st = { ...st, streak: 0, regen: st.regen + (regained ? 1 : 0), hp: Math.min(st.hpMax, st.hp + (regained ? 1 : 0)) };
      out.push({ type: 'soloTilt', side: e.side, regained, hp: st.hp, atMs: at });
    }
    const roundGoal = st.round * DUET_ROUND_SYNCS;
    const timedOut = at - st.roundStartMs >= DUET_ROUND_MAX_MS;
    if (st.syncs >= roundGoal || timedOut) {
      if (st.round === 1) {
        st = { ...st, phase: 'rest', phaseStartMs: at };
        out.push({ type: 'rest', atMs: at });
      } else {
        st = { ...st, phase: 'done', phaseStartMs: at };
        out.push({ type: 'done', atMs: at });
      }
    }
  } else if (st.phase === 'rest' && at - st.phaseStartMs >= DUET_REST_MS) {
    st = { ...st, phase: 'play', round: 2, regen: 0, phaseStartMs: at, roundStartMs: at };
    out.push({ type: 'restEnd', atMs: at }, { type: 'roundStart', round: 2, atMs: at });
  }
  return { state: st, out };
}

/** Result numbers (Requirement 8): sync lifts, longest streak, sync rate in %. */
export function duetStats(s) {
  const total = s.reps.left + s.reps.right;
  return {
    syncs: s.syncs,
    bestStreak: s.bestStreak,
    syncRate: total > 0 ? Math.min(100, Math.round(((s.syncs * 2) / total) * 100)) : 0,
  };
}
