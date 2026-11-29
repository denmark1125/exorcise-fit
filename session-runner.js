/**
 * session-runner.js: ONE shared flow for every Stop (Requirements 4.3, 9, 19).
 *
 *   Intro -> Tutorial (only when the Stop config says so) -> for each resolved Segment:
 *   Announce -> Countdown 3, 2, 1 -> Go -> Running (Out-of-frame pause, Stop request) -> Segment end
 *   -> Finished, or Stopped at any point.
 *
 * Pure apart from the injected detectors: no DOM, no audio, no setCoach(), no clock reads.
 * step() returns the events of one rAF tick; the caller (snack-app.js) turns them into sound and text.
 * The Stop id is only copied into the summary; nothing here reads it to change behaviour.
 */
import { Config } from './config.js';
import { computeFrameMetrics } from './frame-metrics.js';
import * as Clock from './segment-clock.js';
import { createRebaseline, stepRebaseline, frameFeatures } from './rebaseline.js';
import {
  INTRO_SLOT_MS,
  SEGMENT_SCHEDULE,
  SILENCE_LIMIT_MS,
  RESUME_VISIBLE_MS,
  RESUME_COUNTDOWN_MS,
  OUT_OF_FRAME_END_MS,
  STOP_REQUEST_WINDOW_MS,
  TUTORIAL_STEPS,
  SECONDS_LEFT_MARKS,
  REST_MS,
  TAUNT_AFTER_MS,
  TAUNT_MAX_PER_SEGMENT,
  LAST_CALL_HP,
} from './snack-constants.js';
import { createLazyImps, stepLazyImps, hitLazyImps, clearLazyImps } from './lazy-imps.js';
import {
  QI_FULL, QI_GAIN, SPECIAL_DAMAGE, ATTACK_EVERY_MS, ATTACK_EVERY_PHASE2_MS,
  addQi, qiFull, createAttack, stepAttack, repAgainstAttack, bossPhase,
} from './fight.js';

const S = SEGMENT_SCHEDULE;
const LEAD_IN_MS = S.announceMs + 3 * S.countdownStepMs; // "Go" comes here, and the clock starts

/**
 * @param {object} opts
 *   stopId, intro (spoken line), tutorial (boolean), plan (resolveSegments() result), baseline,
 *   detectors: { [detectorId]: MoveDetector },
 *   gesture: optional { create(), step(state, { lm, depthRatio, nowMs }) -> { state, fired, holding } },
 *   startedAtMs: wall-clock ms of the Session start (for the Stamp date)
 */
export function createSessionRunner(opts) {
  const { stopId, intro, tutorial, plan, detectors, gesture = null, startedAtMs = 0, boss = false, quick = false } = opts;
  // The standing baseline can be re-measured during a squat Segment when the player changes distance (Requirement 27).
  let baseline = opts.baseline;
  const QUICK_INTRO_MS = 1000;
  // The special move fires on the next Sumo hold once Qi is full; a Stop without Sumo fires it on the next rep.
  const planHasSumo = plan.some((p) => p.detectorId === 'sumo-hold');
  const tally = plan.map((p) => ({
    moveId: p.moveId,
    detectorId: p.detectorId,
    units: 0,
    formErrors: { knees: 0, shallow: 0 },
    kneesTagged: 0,
    completed: false,
  }));

  const st = {
    phase: 'idle', // idle | intro | tutorial | announce | running | outOfFrame | resuming | stopRequest | ended
    phaseStartMs: 0,
    segmentIndex: -1,
    tutorialStepIndex: -1,
    countdownSent: 0, // how many of 3, 2, 1, go were emitted in this lead-in
    clock: null,
    lastEventMs: 0,
    encourageIndex: 0,
    missingSinceMs: null,
    missingKind: null,
    pausedSinceMs: null,
    visibleSinceMs: null,
    stopRequestSinceMs: null,
    gesture: gesture ? gesture.create() : null,
    holding: false,
    leftSent: [],
    endReason: null,
    // Defeat the demon: rem[i] = hits still needed in Segment i (its target, plus taunt regen).
    rem: plan.map((p) => (Number.isInteger(p.target) && p.target > 0 ? p.target : 0)),
    lastUnitMs: 0,
    lastTauntMs: -Infinity,
    taunts: 0, // HP the demon regained this Segment (taunts and projectile hits share the cap of 3)
    // Fight spectacle (game feel v3 section 8): Qi, the demon's attacks, boss phase 2.
    qi: 0,
    attack: null,
    activeMs: 0, // unpaused Segment time, for the workout report
    phase2: false,
    imps: createLazyImps(),
    lastThreeSaid: false,
    rb: createRebaseline(), // watches whether the baseline still matches the player's distance (Requirement 27)
  };
  const hpMax = st.rem.reduce((a, b) => a + b, 0);
  const hp = () => st.rem.reduce((a, b) => a + b, 0);
  const hasTarget = (i) => Number.isInteger(plan[i]?.target) && plan[i].target > 0;

  const detectorFor = (i) => detectors[plan[i].detectorId];

  /** Imps leave silently (Segment end, rest, pause, Stop request). */
  function clearImps() {
    st.imps = clearLazyImps();
  }

  /**
   * A counted Unit is a hit: it first knocks out a lazy imp, then takes 1 HP from the demon.
   * Display and HP only; the Unit itself is counted as before.
   */
  function applyHits(events, nowMs, out) {
    const i = st.segmentIndex;
    for (const e of events) {
      if (e.type !== 'unit') continue;
      st.lastUnitMs = nowMs;
      if (!hasTarget(i)) continue;
      if (st.attack) {
        const c = repAgainstAttack(st.attack, nowMs, attackEvery());
        st.attack = c.state;
        if (c.counter) {
          st.qi = addQi(st.qi, 'counter');
          out.push({ type: 'counter', atMs: nowMs });
        }
      }
      // Special move "Lion Burst": Qi full and the right moment (next Sumo hold, or next rep without Sumo).
      const specialNow = qiFull(st.qi) && (!planHasSumo || plan[i].detectorId === 'sumo-hold');
      if (specialNow) {
        st.qi = 0;
        clearImps();
        st.rem[i] = Math.max(0, st.rem[i] - SPECIAL_DAMAGE);
        out.push({ type: 'special', hp: hp(), atMs: nowMs });
        checkPhase(nowMs, out);
        continue;
      }
      st.qi = addQi(st.qi, 'rep');
      const r = hitLazyImps(st.imps);
      st.imps = r.state;
      if (r.absorbed) {
        out.push({ type: 'impHit', imps: st.imps.imps, atMs: nowMs });
        continue;
      }
      if (st.rem[i] > 0) st.rem[i] -= 1;
      out.push({ type: 'demonHit', hp: hp(), atMs: nowMs });
      if (hp() === LAST_CALL_HP && !st.lastThreeSaid) {
        st.lastThreeSaid = true;
        out.push({ type: 'lastThree', atMs: nowMs });
      }
      checkPhase(nowMs, out);
    }
  }

  const attackEvery = () => (st.phase2 ? ATTACK_EVERY_PHASE2_MS : ATTACK_EVERY_MS);

  /** Boss phase 2 at half HP (the boss Stop only). */
  function checkPhase(nowMs, out) {
    if (!st.phase2 && bossPhase(hp(), hpMax, boss) === 2 && hp() > 0) {
      st.phase2 = true;
      out.push({ type: 'phase2', atMs: nowMs });
    }
  }

  /** Extra Qi for a Perfect rep (the rhythm is judged by the caller; feedback only). */
  function bonusQi(kind) {
    if (kind === 'perfect') st.qi = Math.min(QI_FULL, st.qi + (QI_GAIN.perfect - QI_GAIN.rep));
  }

  function setPhase(phase, nowMs) {
    st.phase = phase;
    st.phaseStartMs = nowMs;
  }

  function end(reason, nowMs, out) {
    if (st.phase === 'ended') return;
    if (st.clock) {
      st.clock = Clock.pause(st.clock, nowMs);
      if (!tally[st.segmentIndex]?.completed) st.activeMs += Clock.elapsedMs(st.clock, nowMs);
    }
    st.endReason = reason;
    setPhase('ended', nowMs);
    out.push({ type: 'sessionEnd', reason, atMs: nowMs });
  }

  function beginSegment(i, nowMs, out) {
    st.segmentIndex = i;
    st.countdownSent = 0;
    st.clock = null;
    setPhase('announce', nowMs);
    const prev = i > 0 ? { moveId: plan[i - 1].moveId, count: tally[i - 1].units, unitName: detectorFor(i - 1).unitName } : null;
    out.push({ type: 'segmentAnnounce', index: i, moveId: plan[i].moveId, detectorId: plan[i].detectorId, prev, first: i === 0, atMs: nowMs });
  }

  function finishSegment(nowMs, out) {
    const i = st.segmentIndex;
    tally[i].completed = true;
    if (st.clock) st.activeMs += Clock.elapsedMs(st.clock, nowMs); // exercise time, rests not included
    st.rem[i] = 0; // target hit, or the 60 s cap: either way the Segment is passed
    clearImps();
    out.push({ type: 'segmentEnd', index: i, moveId: plan[i].moveId, count: tally[i].units, unitName: detectorFor(i).unitName, atMs: nowMs });
    if (i + 1 < plan.length) {
      // Rest between Segments: nothing is counted and no imp appears.
      setPhase('rest', nowMs);
      out.push({ type: 'rest', index: i, atMs: nowMs });
    } else end('finished', nowMs, out);
  }

  function recordMoveEvents(events) {
    const t = tally[st.segmentIndex];
    for (const e of events) {
      if (e.type === 'unit') {
        t.units += 1;
        if (!e.clean) t.kneesTagged += 1;
      } else if (e.type === 'formError') {
        if (e.kind === 'knees') t.formErrors.knees += 1;
        else t.formErrors.shallow += 1;
      }
    }
  }

  function stepGesture(lm, nowMs) {
    if (!gesture) return false;
    const depthRatio = computeFrameMetrics(lm, baseline, 1).depthRatio ?? 0;
    const r = gesture.step(st.gesture, { lm, depthRatio, nowMs });
    st.gesture = r.state;
    st.holding = r.holding;
    return r.fired;
  }

  /** One rAF tick. input = { nowMs, lm, newFrame, intents: string[] } */
  function step({ nowMs, lm = [], newFrame = false, intents = [] }) {
    const out = [];
    if (st.phase === 'ended') return out;

    if (intents.includes('stop')) {
      end('tap', nowMs, out);
      return out;
    }
    if (intents.includes('hidden')) {
      end('hidden', nowMs, out);
      return out;
    }
    if (intents.includes('ko')) {
      end('ko', nowMs, out); // the Apprentice was knocked out (player HP 0)
      return out;
    }
    // A tap during the intro or the demonstration skips straight to the 3-2-1 (2026-11-28).
    if (intents.includes('skipIntro') && (st.phase === 'intro' || st.phase === 'tutorial')) {
      if (st.phase === 'tutorial') out.push({ type: 'tutorialEnd', atMs: nowMs });
      st.tutorialStepIndex = -1;
      st.skipped = true;
      beginSegment(0, nowMs, out);
      return out;
    }

    const since = nowMs - st.phaseStartMs;
    switch (st.phase) {
      case 'idle':
        setPhase('intro', nowMs);
        out.push({ type: 'intro', text: quick ? null : intro, quick, atMs: nowMs }); // a replay has no spoken intro
        break;

      case 'intro':
        // A replayed Stop (quick): 1 s VS, no demonstration (boss's test 2026-11-28).
        if (since >= (quick ? QUICK_INTRO_MS : INTRO_SLOT_MS)) {
          if (tutorial && !quick) {
            setPhase('tutorial', nowMs);
            st.tutorialStepIndex = 0;
            out.push({ type: 'tutorialStep', index: 0, atMs: nowMs });
          } else {
            beginSegment(0, nowMs, out);
          }
        }
        break;

      case 'tutorial': {
        // No detector, no gesture: the stop gesture is only explained here (Requirement 10.5).
        let acc = 0;
        let idx = TUTORIAL_STEPS.length;
        for (let k = 0; k < TUTORIAL_STEPS.length; k++) {
          acc += TUTORIAL_STEPS[k].ms;
          if (since < acc) { idx = k; break; }
        }
        if (idx >= TUTORIAL_STEPS.length) {
          out.push({ type: 'tutorialEnd', atMs: nowMs });
          st.tutorialStepIndex = -1;
          beginSegment(0, nowMs, out);
        } else if (idx !== st.tutorialStepIndex) {
          st.tutorialStepIndex = idx;
          out.push({ type: 'tutorialStep', index: idx, atMs: nowMs });
        }
        break;
      }

      case 'rest':
        if (since >= REST_MS) beginSegment(st.segmentIndex + 1, nowMs, out);
        break;

      case 'announce': {
        // Quick start (replay or skipped intro): straight into 3, 2, 1 for the first Segment.
        const ann = (quick || st.skipped) && st.segmentIndex === 0 ? 0 : S.announceMs;
        const marks = [ann, ann + S.countdownStepMs, ann + 2 * S.countdownStepMs, ann + 3 * S.countdownStepMs];
        while (st.countdownSent < marks.length && since >= marks[st.countdownSent]) {
          const n = 3 - st.countdownSent; // 3, 2, 1, then 0 = go
          st.countdownSent += 1;
          out.push({ type: 'countdown', n, atMs: nowMs });
        }
        if (st.countdownSent === marks.length) {
          const seg = plan[st.segmentIndex];
          detectorFor(st.segmentIndex).reset(nowMs, baseline, seg.seconds * 1000);
          st.clock = Clock.start(Clock.createClock(seg.seconds * 1000), nowMs);
          st.missingSinceMs = null;
          st.leftSent = [];
          st.lastUnitMs = nowMs;
          st.lastTauntMs = -Infinity;
          st.taunts = 0;
          st.attack = hasTarget(st.segmentIndex) ? createAttack(nowMs, attackEvery()) : null;
          clearImps();
          if (st.gesture && gesture) st.gesture = gesture.create();
          st.rb = createRebaseline();
          setPhase('running', nowMs);
          out.push({ type: 'segmentStart', index: st.segmentIndex, moveId: seg.moveId, atMs: nowMs });
        }
        break;
      }

      case 'running': {
        const det = detectorFor(st.segmentIndex);
        if (newFrame) {
          const missing = det.missing(lm);
          if (missing === null) {
            st.missingSinceMs = null;
            // Requirement 27: a still player whose depth ratio never gets back near 1.0 has moved since
            // Calibration. Squat Segments only (a Sumo hold stands still on purpose). Counting waits
            // while the new baseline is measured; a rep in progress is voided.
            let sampling = false;
            if (plan[st.segmentIndex].detectorId === 'squats') {
              const r = stepRebaseline(st.rb, frameFeatures(lm), baseline, nowMs);
              st.rb = r.state;
              sampling = r.sampling;
              if (r.event?.type === 'start') {
                det.abort();
                out.push({ type: 'rebaseline', phase: 'start', atMs: nowMs });
              } else if (r.event?.type === 'done') {
                baseline = r.event.baseline;
                out.push({ type: 'rebaseline', phase: 'done', baseline, atMs: nowMs });
              } else if (r.event?.type === 'abort') {
                out.push({ type: 'rebaseline', phase: 'abort', atMs: nowMs });
              }
            }
            const events = sampling ? [] : det.onFrame({ lm, baseline, nowMs, aspect: 1 });
            recordMoveEvents(events);
            out.push(...events);
            applyHits(events, nowMs, out);
            if (hasTarget(st.segmentIndex) && st.rem[st.segmentIndex] === 0) {
              finishSegment(nowMs, out); // target hit: the Segment is done
              break;
            }
            if (stepGesture(lm, nowMs)) {
              clearImps();
              st.clock = Clock.pause(st.clock, nowMs);
              st.stopRequestSinceMs = nowMs;
              setPhase('stopRequest', nowMs);
              out.push({ type: 'stopRequest', atMs: nowMs });
              break;
            }
          } else {
            if (st.missingSinceMs === null) st.missingSinceMs = nowMs;
            if (nowMs - st.missingSinceMs > Config.maxPauseMs) {
              det.abort();
              clearImps();
              st.clock = Clock.pause(st.clock, nowMs);
              st.missingKind = missing;
              st.pausedSinceMs = nowMs;
              st.visibleSinceMs = null;
              setPhase('outOfFrame', nowMs);
              out.push({ type: 'pause', kind: missing, atMs: nowMs });
              break;
            }
          }
        }
        if (Clock.remainingMs(st.clock, nowMs) <= 0) {
          finishSegment(nowMs, out);
          break;
        }
        // Segment seconds left at 20, 10 and 5, for moves that ask for it (Sumo hold, Req 13.15).
        if (det.secondsLeftCalls) {
          const left = Clock.remainingMs(st.clock, nowMs) / 1000;
          const seconds = plan[st.segmentIndex].seconds;
          for (const n of SECONDS_LEFT_MARKS) {
            if (n < seconds && left <= n && !st.leftSent.includes(n)) {
              st.leftSent.push(n);
              out.push({ type: 'secondsLeft', n, atMs: nowMs });
            }
          }
        }
        if (hasTarget(st.segmentIndex)) {
          // 4 s without a Unit: the demon taunts and gains 1 HP, at most 3 times per Segment.
          const idle = nowMs - st.lastUnitMs;
          if (idle >= TAUNT_AFTER_MS && nowMs - st.lastTauntMs >= TAUNT_AFTER_MS && st.taunts < TAUNT_MAX_PER_SEGMENT) {
            st.taunts += 1;
            st.lastTauntMs = nowMs;
            st.rem[st.segmentIndex] += 1;
            out.push({ type: 'taunt', hp: hp(), atMs: nowMs });
          }
          // The demon attacks: wind-up, then a projectile unless the player countered with a rep.
          if (st.attack) {
            const a = stepAttack(st.attack, nowMs, attackEvery());
            st.attack = a.state;
            if (a.event === 'windup') out.push({ type: 'windup', atMs: nowMs });
            if (a.event === 'throw') {
              const regained = st.taunts < TAUNT_MAX_PER_SEGMENT;
              if (regained) {
                st.taunts += 1;
                st.rem[st.segmentIndex] += 1;
              }
              out.push({ type: 'projectileHit', hp: hp(), regained, atMs: nowMs });
            }
          }
          // Over 6 s without a Unit: a lazy imp appears at the edge.
          const r = stepLazyImps(st.imps, { nowMs, lastUnitMs: st.lastUnitMs });
          st.imps = r.state;
          if (r.spawned) out.push({ type: 'impSpawn', imps: st.imps.imps, atMs: nowMs });
        }
        if (out.length === 0 && nowMs - st.lastEventMs >= SILENCE_LIMIT_MS) {
          out.push({ type: 'encourage', n: st.encourageIndex++ % 2, atMs: nowMs });
        }
        break;
      }

      case 'outOfFrame':
      case 'resuming': {
        if (nowMs - st.pausedSinceMs > OUT_OF_FRAME_END_MS) {
          end('auto', nowMs, out);
          break;
        }
        if (newFrame) {
          const visible = detectorFor(st.segmentIndex).missing(lm) === null;
          if (!visible) {
            st.visibleSinceMs = null;
            if (st.phase === 'resuming') setPhase('outOfFrame', nowMs);
          } else if (st.phase === 'outOfFrame') {
            if (st.visibleSinceMs === null) st.visibleSinceMs = nowMs;
            if (nowMs - st.visibleSinceMs >= RESUME_VISIBLE_MS) {
              setPhase('resuming', nowMs);
              out.push({ type: 'resumeCountdown', atMs: nowMs });
            }
          }
        }
        if (st.phase === 'resuming' && nowMs - st.phaseStartMs >= RESUME_COUNTDOWN_MS) {
          st.clock = Clock.resume(st.clock, nowMs);
          st.missingSinceMs = null;
          if (st.attack) st.attack = createAttack(nowMs, attackEvery()); // no attack lands right after a pause
          setPhase('running', nowMs);
          out.push({ type: 'resume', atMs: nowMs });
        }
        break;
      }

      case 'stopRequest': {
        if (nowMs - st.stopRequestSinceMs > STOP_REQUEST_WINDOW_MS) {
          st.clock = Clock.resume(st.clock, nowMs);
          if (st.attack) st.attack = createAttack(nowMs, attackEvery());
          setPhase('running', nowMs);
          out.push({ type: 'stopRequestExpired', atMs: nowMs });
          break;
        }
        if (newFrame && stepGesture(lm, nowMs)) end('gesture', nowMs, out);
        break;
      }

      default:
        break;
    }
    if (out.length > 0) st.lastEventMs = nowMs;
    return out;
  }

  /** Read-only view for the screen. */
  function view(nowMs) {
    const i = st.segmentIndex;
    const det = i >= 0 ? detectorFor(i) : null;
    return {
      phase: st.phase,
      segmentIndex: i,
      moveId: i >= 0 ? plan[i].moveId : null,
      detectorId: i >= 0 ? plan[i].detectorId : null,
      count: det ? det.view().count : 0,
      holdSecondsLeft: det ? det.view().holdSecondsLeft ?? null : null,
      holdFraction: det ? det.view().holdFraction ?? null : null,
      timeLeftS: st.clock ? Math.ceil(Clock.remainingMs(st.clock, nowMs) / 1000) : i >= 0 ? plan[i].seconds : 0,
      countdownN: st.phase === 'announce' ? 4 - st.countdownSent : null,
      hp: hp(),
      hpMax,
      imps: st.imps.imps,
      restLeftS: st.phase === 'rest' ? Math.max(0, Math.ceil((REST_MS - (nowMs - st.phaseStartMs)) / 1000)) : null,
      target: i >= 0 ? plan[i].target ?? null : null,
      segmentLeft: i >= 0 ? st.rem[i] : 0,
      qi: st.qi,
      qiMax: QI_FULL,
      windup: st.phase === 'running' && !!st.attack && st.attack.windupSinceMs !== null,
      windupElapsedMs: st.phase === 'running' && st.attack?.windupSinceMs != null ? nowMs - st.attack.windupSinceMs : null,
      phase2: st.phase2,
      tutorialStepIndex: st.tutorialStepIndex,
      missingKind: st.missingKind,
      holding: st.holding,
    };
  }

  /** What snack-data.finishSession() and the result screen need. */
  function summary() {
    const squat = tally.filter((t) => t.detectorId === 'squats');
    return {
      stopId,
      startedAtMs,
      endReason: st.endReason,
      segments: tally.map((t) => ({ moveId: t.moveId, units: t.units, completed: t.completed })),
      formErrors: {
        knees: tally.reduce((a, t) => a + t.kneesTagged, 0),
        shallow: tally.reduce((a, t) => a + t.formErrors.shallow, 0),
      },
      squatTally: squat.length
        ? {
            n: squat.reduce((a, t) => a + t.units, 0),
            k: squat.reduce((a, t) => a + t.kneesTagged, 0),
            s: squat.reduce((a, t) => a + t.formErrors.shallow, 0),
          }
        : null,
      totalUnits: tally.reduce((a, t) => a + t.units, 0),
      activeMs: st.activeMs,
      squats: tally.filter((t) => t.detectorId === 'squats').reduce((a, t) => a + t.units, 0),
      sumoHolds: tally.filter((t) => t.detectorId === 'sumo-hold').reduce((a, t) => a + t.units, 0),
      tally: tally.map((t) => ({ ...t, formErrors: { ...t.formErrors } })),
    };
  }

  return { step, view, summary, bonusQi, get phase() { return st.phase; } };
}
