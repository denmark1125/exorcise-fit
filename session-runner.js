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
} from './snack-constants.js';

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
  const { stopId, intro, tutorial, plan, baseline, detectors, gesture = null, startedAtMs = 0 } = opts;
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
  };

  const detectorFor = (i) => detectors[plan[i].detectorId];

  function setPhase(phase, nowMs) {
    st.phase = phase;
    st.phaseStartMs = nowMs;
  }

  function end(reason, nowMs, out) {
    if (st.phase === 'ended') return;
    if (st.clock) st.clock = Clock.pause(st.clock, nowMs);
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
    out.push({ type: 'segmentEnd', index: i, moveId: plan[i].moveId, count: tally[i].units, unitName: detectorFor(i).unitName, atMs: nowMs });
    if (i + 1 < plan.length) beginSegment(i + 1, nowMs, out);
    else end('finished', nowMs, out);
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

    const since = nowMs - st.phaseStartMs;
    switch (st.phase) {
      case 'idle':
        setPhase('intro', nowMs);
        out.push({ type: 'intro', text: intro, atMs: nowMs });
        break;

      case 'intro':
        if (since >= INTRO_SLOT_MS) {
          if (tutorial) {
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

      case 'announce': {
        const marks = [S.announceMs, S.announceMs + S.countdownStepMs, S.announceMs + 2 * S.countdownStepMs, LEAD_IN_MS];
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
          if (st.gesture && gesture) st.gesture = gesture.create();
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
            const events = det.onFrame({ lm, baseline, nowMs, aspect: 1 });
            recordMoveEvents(events);
            out.push(...events);
            if (stepGesture(lm, nowMs)) {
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
          setPhase('running', nowMs);
          out.push({ type: 'resume', atMs: nowMs });
        }
        break;
      }

      case 'stopRequest': {
        if (nowMs - st.stopRequestSinceMs > STOP_REQUEST_WINDOW_MS) {
          st.clock = Clock.resume(st.clock, nowMs);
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
      tally: tally.map((t) => ({ ...t, formErrors: { ...t.formErrors } })),
    };
  }

  return { step, view, summary, get phase() { return st.phase; } };
}
