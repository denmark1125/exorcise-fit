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
// Who counts as a person (boss's iPhone test 2026-11-29: one still person was "two players in sync").
// Lowered 2026-11-30 (0.6 → 0.5, 25% → 18%): at 3–4 m two people were often not seen at all.
export const PERSON_MIN_VISIBILITY = 0.5; // hips, knees and ankles
export const PERSON_MIN_HEIGHT = 0.18; // body box height, fraction of the frame
export const SAME_PERSON_HIP_DX = 0.15; // hip midpoints closer than this = the same person twice
export const SAME_PERSON_OVERLAP = 0.5; // boxes overlapping more than this = the same person twice
const LEG_POINTS = [23, 24, 25, 26, 27, 28];
/**
 * Body box (normalised) from the landmarks that are seen, clamped to the frame, or null.
 * 2026-12-01: a head or shoulders above the frame (phone low) no longer stretch the box; only
 * the seen part inside the frame counts. points = which landmarks (default all).
 */
export function bodyBox(lm, points = null) {
  if (!lm || lm.length < 29) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const i of points ?? lm.keys()) {
    const p = lm[i];
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y) || (p.visibility ?? 1) < PERSON_MIN_VISIBILITY) continue;
    const x = Math.min(1, Math.max(0, p.x));
    const y = Math.min(1, Math.max(0, p.y));
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  return x1 > x0 && y1 > y0 ? { x0, y0, x1, y1 } : null;
}
/** Head (nose to shoulders) out of the frame or not seen: the players should step back or tilt the phone. */
export function headCut(lm) {
  return [0, 11, 12].some((i) => !lm?.[i] || (lm[i].visibility ?? 0) < PERSON_MIN_VISIBILITY || lm[i].y < 0);
}
/** A pose is a person only with clear hips, knees and ankles and a body at least 25% of the frame tall. */
export function isPerson(lm) {
  const box = bodyBox(lm);
  if (!box || box.y1 - box.y0 < PERSON_MIN_HEIGHT) return false;
  return LEG_POINTS.every((i) => (lm[i].visibility ?? 0) >= PERSON_MIN_VISIBILITY);
}
/**
 * Position guidance (2026-11-30). Each side as the players see it on the mirrored screen:
 * 'ok' (seen), 'back' (a body but the legs are cut off: one step back), 'none' (nobody there).
 * tooClose: two real bodies merged into one because they stand too close together.
 * Returns { left, right, tooClose }.
 */
export function positionGuide(poses) {
  const bodies = (poses ?? []).filter((lm) => hipX(lm) !== null && (lm[23].visibility ?? 0) >= PERSON_MIN_VISIBILITY);
  const legsSeen = (lm) => LEG_POINTS.every((i) => (lm[i]?.visibility ?? 0) >= PERSON_MIN_VISIBILITY);
  // Batch 22 (Requirement 27): a player whose shoulders are cut off is guided one step back, like a cut-off leg.
  const shouldersSeen = (lm) => [11, 12].every((i) => (lm[i]?.visibility ?? 0) >= PERSON_MIN_VISIBILITY);
  const status = (lm) => (isPerson(lm) ? (shouldersSeen(lm) ? 'ok' : 'back') : legsSeen(lm) ? 'none' : 'back');
  const okCount = bodies.filter(isPerson).length;
  const tooClose = okCount >= 2 && realPeople(bodies).length < okCount;
  const out = { left: 'none', right: 'none', tooClose, headCut: bodies.some(headCut) };
  // Debug panel: why each body is or is not a player (ok / legs not seen / too short / same person).
  out.why = bodies.map((lm) => (!legsSeen(lm) ? 'legs' : !isPerson(lm) ? 'short' : 'ok'));
  if (tooClose) out.why.push('dup');
  // Mirrored screen: a larger camera x is on the screen's left.
  const sorted = [...bodies].sort((a, b) => hipX(b) - hipX(a)).slice(0, 2);
  if (sorted.length === 2 && !tooClose) {
    out.left = status(sorted[0]);
    out.right = status(sorted[1]);
  } else if (sorted.length >= 1) {
    const lm = sorted[0];
    out[hipX(lm) >= 0.5 ? 'left' : 'right'] = status(lm);
  }
  return out;
}
/** Overlap area divided by the smaller box's area (0..1). */
export function boxOverlap(a, b) {
  const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
  const h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
  if (w <= 0 || h <= 0) return 0;
  const area = (q) => (q.x1 - q.x0) * (q.y1 - q.y0);
  return (w * h) / Math.min(area(a), area(b));
}
/** Two skeletons this close are one person detected twice. */
export function samePerson(a, b) {
  const dx = Math.abs(hipX(a) - hipX(b));
  // Overlap of the leg boxes (hips, knees, ankles): arms and heads of people side by side do not merge them.
  const la = bodyBox(a, LEG_POINTS);
  const lb = bodyBox(b, LEG_POINTS);
  return dx < SAME_PERSON_HIP_DX || (!!la && !!lb && boxOverlap(la, lb) > SAME_PERSON_OVERLAP);
}
/**
 * The real people of one frame: poses that pass isPerson(), with duplicates of the same person
 * removed (the taller box is kept). Returns at most 2 poses.
 */
export function realPeople(poses) {
  const people = (poses ?? []).filter(isPerson)
    .sort((a, b) => (bodyBox(b).y1 - bodyBox(b).y0) - (bodyBox(a).y1 - bodyBox(a).y0));
  const kept = [];
  for (const p of people) if (!kept.some((k) => samePerson(k, p))) kept.push(p);
  return kept.slice(0, 2);
}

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
