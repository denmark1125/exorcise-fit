/**
 * duo-mode.js: the Palanquin Duet adapter (palanquin-duet design "Modules").
 * Two independent squat counters (RepCounter instances), per-player smoothing and calibration, and the
 * pure rules of duo.js. No DOM, no audio: snack-app.js turns the events into screen and sound.
 */
import { RepCounter } from './rep-counter.js';
import { EMASmoother } from './ema-smoother.js';
import { VisibilityGuard } from './visibility-guard.js';
import { computeFrameMetrics } from './frame-metrics.js';
import { playerDepthTarget, smoothBlend } from './player-pose.js';
import { realPeople, isPerson, positionGuide, assignPlayers, createSync, syncRep, syncTick, palanquinPose, createDuet, duetStep, duetStats } from './duo.js';
import { createDuoCalib, stepDuoCalib } from './duo-calibration.js';

const SIDES = ['left', 'right'];
export const COUNTDOWN_MS = 3000; // 3, 2, 1 after both players stood still for 1.5 s
export const LOST_GRACE_MS = 2000; // after the start, a player missing this long brings the "two players" card back

function createPlayer() {
  const counter = Object.create(RepCounter);
  counter.reset();
  const smoother = Object.create(EMASmoother);
  smoother._state = new Map();
  return { counter, smoother, calib: createDuoCalib(), baseline: null, lm: null, visible: false, blend: 0, count: 0 };
}

export function createDuoMode() {
  let players = { left: createPlayer(), right: createPlayer() };
  let prev = { leftX: null, rightX: null };
  let sync = createSync();
  let duet = createDuet();
  let lastFrameMs = 0;
  let detected = 0; // poses MediaPipe returned this frame
  let counted = 0; // real, different people among them
  let countdownAt = null;
  let countdownN = 3;
  let guide = { left: 'none', right: 'none', tooClose: false };

  function reset() {
    players = { left: createPlayer(), right: createPlayer() };
    prev = { leftX: null, rightX: null };
    sync = createSync();
    duet = createDuet();
    countdownAt = null;
  }

  /** Apply one duet event and collect the outputs. */
  function apply(e, out) {
    const r = duetStep(duet, e);
    duet = r.state;
    out.push(...r.out);
  }

  /** One pose frame with all detected poses (raw MediaPipe landmarks). Returns output events. */
  function onPoses(poses, nowMs) {
    const out = [];
    lastFrameMs = nowMs;
    detected = (poses ?? []).length;
    guide = positionGuide(poses);
    // Only real people, and one person detected twice counts once (boss's test 2026-11-29).
    const people = realPeople(poses);
    counted = people.length;
    const a = assignPlayers(people, prev);
    prev = { leftX: a.leftX, rightX: a.rightX };
    for (const side of SIDES) {
      const p = players[side];
      const raw = a[side];
      // Lost for a moment after the start: keep the last position for up to 2 s (no card, no stop).
      const started = duet.phase !== 'position';
      p.lm = raw ? p.smoother.smooth(raw) : started && nowMs - (p.lastSeenMs ?? -Infinity) <= LOST_GRACE_MS ? p.lm : null;
      // Requirement 27: before the start each player needs shoulders to knees in view for the standing calibration.
      p.visible = !!raw && isPerson(p.lm) && VisibilityGuard.allVisible(p.lm)
        // Visibility only, not "inside the frame": the Duet must keep working with the phone low and the
        // heads above the frame (boss's test 2026-12-01). Open question for the owner (batch 22 fix 2).
        && (duet.phase !== 'position' || VisibilityGuard.shoulderToKnee(p.lm, undefined, { inFrame: false }));
      if (p.visible) p.lastSeenMs = nowMs;
    }
    if (duet.phase === 'position') {
      const both = counted === 2 && players.left.visible && players.right.visible;
      for (const side of SIDES) {
        const p = players[side];
        p.calib = both ? stepDuoCalib(p.calib, p.lm, p.visible, nowMs) : createDuoCalib();
        p.baseline = p.calib.baseline;
      }
      if (!both) {
        countdownAt = null; // someone left: stand still again, then a fresh 3-2-1
        return out;
      }
      if (players.left.baseline && players.right.baseline) {
        if (countdownAt === null) {
          countdownAt = nowMs;
          countdownN = 3;
          out.push({ type: 'countdown', n: 3, atMs: nowMs });
        }
        const n = 3 - Math.floor((nowMs - countdownAt) / 1000);
        if (n < countdownN && n >= 1) {
          countdownN = n;
          out.push({ type: 'countdown', n, atMs: nowMs });
        }
        if (nowMs - countdownAt >= COUNTDOWN_MS) {
          countdownAt = null;
          // Nothing before the start counts: fresh counters for both players.
          for (const side of SIDES) players[side].counter.reset();
          apply({ type: 'start', atMs: nowMs }, out);
        }
      }
      return out;
    }
    const counting = duet.phase === 'play';
    for (const side of SIDES) {
      const p = players[side];
      const depth = p.visible && p.baseline ? computeFrameMetrics(p.lm, p.baseline, 1).depthRatio : null;
      p.blend = smoothBlend(p.blend, playerDepthTarget({ phase: counting ? 'running' : 'rest', visible: p.visible, depthRatio: depth }));
      if (!counting || !p.visible || !p.baseline) continue;
      const before = p.counter.repCount;
      p.counter.onFrame(p.lm, p.baseline, nowMs); // Squat_Counter_Spec Req 4, one counter per player
      if (p.counter.repCount > before) {
        p.count = p.counter.repCount;
        apply({ type: 'rep', side, atMs: nowMs }, out);
        out.push({ type: 'unit', side, index: p.count, atMs: nowMs });
        const r = syncRep(sync, side, nowMs);
        sync = r.state;
        for (const ev of r.events) apply(ev, out);
      }
    }
    return out;
  }

  /** Every rAF tick: the sync window, rounds, rest. */
  function tick(nowMs) {
    const out = [];
    if (duet.phase === 'play') {
      const r = syncTick(sync, nowMs);
      sync = r.state;
      for (const ev of r.events) apply(ev, out);
    } else if (duet.phase === 'rest') {
      for (const side of SIDES) players[side].blend = smoothBlend(players[side].blend, 0);
    }
    if (duet.phase === 'play' || duet.phase === 'rest') apply({ type: 'tick', atMs: nowMs }, out);
    return out;
  }

  function view(nowMs) {
    const pal = palanquinPose(players.left.blend, players.right.blend);
    const started = duet.phase !== 'position';
    const inView = SIDES.filter((s) => players[s].visible || (started && nowMs - (players[s].lastSeenMs ?? -Infinity) <= LOST_GRACE_MS)).length;
    return {
      phase: duet.phase,
      round: duet.round,
      hp: duet.hp,
      hpMax: duet.hpMax,
      syncs: duet.syncs,
      streak: duet.streak,
      steps: duet.steps,
      restLeftS: duet.phase === 'rest' ? Math.max(0, Math.ceil((10000 - (nowMs - duet.phaseStartMs)) / 1000)) : null,
      roundLeftS: duet.phase === 'play' ? Math.max(0, Math.ceil((90000 - (nowMs - duet.roundStartMs)) / 1000)) : null,
      blendL: players.left.blend,
      blendR: players.right.blend,
      activeL: duet.phase === 'play' && players.left.visible,
      activeR: duet.phase === 'play' && players.right.visible,
      lift: pal.lift,
      tiltDeg: pal.tiltDeg,
      needTwo: inView < 2 && duet.phase !== 'done',
      inView,
      detected,
      counted,
      guide,
      countdown: duet.phase === 'position' && countdownAt !== null ? Math.max(1, 3 - Math.floor((nowMs - countdownAt) / 1000)) : null,
      stats: duetStats(duet),
      landmarks: [players.left.lm, players.right.lm],
      stale: nowMs - lastFrameMs > 1500,
    };
  }

  return { reset, onPoses, tick, view, get phase() { return duet.phase; } };
}
