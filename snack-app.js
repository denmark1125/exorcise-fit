/**
 * snack-app.js: the Temple Fair Map snack (Requirements 1, 3, 8, 9, 19, 20, 21, 22, 23).
 *
 * Owns the top-level screen: fair-map -> starting -> precheck -> calibration -> session -> results
 * (-> map-cleared) -> fair-map. It never writes the DOM: DisplayLayer renders viewModel(), and button
 * taps arrive here as intents. Every dependency is injected, so the flow is tested without a browser.
 *
 * The existing PreCheckHandler and CalibrationEngine run unchanged through PhaseController; when the
 * phase becomes 'counting' this module starts a SessionRunner instead of the step-1 CountingHandler.
 */
import {
  MSG, getRoundFight, getResultsSentence, getStoppedAck, getConverted, getSegmentResult, getStopLabel,
  getRestBanner, getUnitLabel, getMapTimeText, getPrimaryLabel, getLockHint, getCountdown,
} from './messages.js';
import { getLang, setLang, detectLang } from './i18n.js';
import { stopClipIds } from './voice-clips.js';
import { nextStopPlan } from './preload-plan.js';
import { createDuoMode } from './duo-mode.js';
import { beatFromMusic, TRACK_FOR_STOP, MAP_TRACK } from './music.js';
import { summarize } from './rep-insights.js';
import { stopGrade, betterGrade, AURA_COMBO } from './grade.js';
import { BEAT_DEFAULT_MS } from './rhythm.js';
import { duoGuideLine } from './duo-screen.js';
import { DUET_NODE } from './stops.js';
import { DUET_SYNC_GOAL } from './duo.js';
import { localStop } from './stop-text.js';
import { KEY_LANG, KEY_TODAY, KEY_MOVED } from './storage.js';
import { setCoach, getCoach, getCoachDistance } from './status-bus.js';
import { createSessionRunner } from './session-runner.js';
import { resolveSegments, chooseMap } from './stop-plan.js';
import { MAP_CONFIG, FALLBACK_MAP } from './stops.js';
import { ART } from './art-manifest.js';
import { finishSession } from './snack-data.js';
import { entryView, mapTimeText, applyGrowth, shrink, validateSettings, localDateKey } from './demon-time.js';
import { canStart, isCleared, lockedHint, primaryAction, unlockedIds, mapCleared } from './map-progress.js';
import { chooseSecondMove, lionEnabled } from './moves.js';
import { playerDepthTarget, smoothBlend, createCombo, comboHit, comboValue } from './player-pose.js';
import { createBeat, beatPhase, beatCue, judgeRep, adaptPace } from './rhythm.js';
/** Half-cycle index: even = the "Down" drum (cycle start), odd = the "Up" drum (bottom of the cycle). */
const halfBeatIndex = (beat, nowMs) => Math.floor(((nowMs - beat.startMs) / beat.periodMs) * 2);

/** Slow-motion finish after the last hit, before the result screen (game feel v3). */
const FINISHER_MS = 1600;
/** K.O.: 0.6 s of slow motion, then "K.O.!" for a moment before the result card. */
const KO_MS = 2000;
/** "I got up and moved": hidden for 30 min after a Stop, at most 3 a day. */
const MOVED_HIDE_AFTER_STOP_MS = 30 * 60000;
const MOVED_PER_DAY = 3;
import { createPlayerHp, hpOnRep, hpOnProjectile, hpTick, hpResetIdle, hpRestEnd, PLAYER_HP_MAX } from './player-hp.js';
const POSE_FRESH_MS = 500; // a pose frame older than this means the body is not in view
const SHALLOW_SHOW_MS = 2000; // the shallow imp's bubble hides after 2 s
/** How long a cue ("Knees out!", "Counter!") holds the banner before it goes back to "Down"/"Up". */
const CUE_SHOW_MS = 1500;
import { comboRank, windupCount } from './fight.js';
import { SECOND_MOVE, LION_ENABLED } from './snack-constants.js';
import { KEY_DEMON, KEY_LAST_MOVED, KEY_PROGRESS, KEY_SESSIONS, KEY_SETTINGS } from './storage.js';
import {
  JUST_MOVED_SHRINK_STEPS,
  RESULTS_IDLE_MS,
  TUTORIAL_STEPS,
  DEMON_SCALE_BASE,
  DEMON_SCALE_PER_STEP,
} from './snack-constants.js';

/** On-screen move name and default cue per detector (Requirement 18 criterion 9). */
const MOVE_TEXT = Object.freeze({ squats: MSG.MOVE_SQUATS, 'sumo-hold': MSG.MOVE_SUMO });
const DEFAULT_CUE = Object.freeze({ squats: MSG.CUE_SQUATS, 'sumo-hold': MSG.CUE_SUMO });

/** The on-screen cue for an event: a catalogue entry, or null to leave the cue as it is. */
export function cueFor(event) {
  switch (event.type) {
    case 'formError':
      if (event.kind === 'knees') return MSG.KNEES_OUT;
      return event.move === 'sumo-hold' ? MSG.SINK_DOWN : MSG.GO_LOWER;
    case 'pause':
      return MSG.PAUSED;
    case 'resumeCountdown':
      return MSG.RESUME;
    case 'stopRequest':
      return MSG.STOP_REQUEST;
    case 'taunt':
      return MSG.TAUNT;
    case 'counter':
      return MSG.COUNTER;
    case 'phase2':
      return MSG.PHASE_TWO;
    case 'lastThree':
      return MSG.LAST_THREE;
    case 'encourage':
      return event.n === 0 ? MSG.KEEP_GOING : MSG.YOU_GOT_THIS;
    case 'demonConvert':
      return MSG.CONVERTED;
    default:
      return null;
  }
}

/** Events after which the cue goes back to the move's default cue. */
const CLEARS_CUE = new Set(['segmentStart', 'resume', 'stopRequestExpired', 'segmentAnnounce', 'rest']);

/** Audio that does nothing: used until voice and tones are wired, and in tests. */
export const SILENT_AUDIO = Object.freeze({
  unlock() {},
  say() {},
  cues() {},
  cancel() {},
  isAvailable: () => true,
});

/**
 * Plays a Stop's plan with the detectors we have. A move without a detector yet runs as squats, so
 * every Stop stays playable while the other moves are being built (tasks 13 and 14).
 */
/**
 * The Duet result title follows the same rule as its stamp (batch 23): "Great carrying!" only when the
 * goal was reached; otherwise "Almost! Squat together again." with the not-cleared line under it.
 */
export function duetResultTitle(v) {
  const done = v?.phase === 'done' && (v?.syncs ?? 0) >= DUET_SYNC_GOAL;
  return done ? { title: MSG.DUO_DONE, subtitle: null } : { title: MSG.DUO_NOT_DONE, subtitle: MSG.NOT_CLEARED_YET };
}

export function playablePlan(stop, detectors, opts) {
  return resolveSegments(stop, opts).map((p) => (detectors[p.detectorId] ? p : { ...p, detectorId: 'squats' }));
}

/** The first-match sentence of Requirement 21 criterion 2 for a Session summary. */
export function resultSentence(summary) {
  if (summary.squatTally) {
    const { n, k, s } = summary.squatTally;
    return getResultsSentence(n, k, s, 'reps');
  }
  return getResultsSentence(summary.totalUnits, summary.formErrors.knees, summary.formErrors.shallow, 'moves');
}

const RULE_D = getResultsSentence(0, 0, 0);

/**
 * The Stop result view model and its spoken lines (Requirements 20, 21; design "Stop result").
 * fin = finishSession() result; summary = SessionRunner summary.
 */
export function buildResults({ stop, map, fin, summary, unitName, demonBefore, demonAfter }) {
  const progress = fin.data.progress;
  const sentence = resultSentence(summary);
  const lines = [];
  const info = [];
  const spoken = [];
  let caseKind = fin.kind;
  if (summary.endReason === 'auto') spoken.push(MSG.AUTO_STOP.spoken);
  if (summary.endReason === 'error') spoken.push(MSG.RUNTIME_ERROR.spoken);

  if (fin.kind === 'cleared') {
    lines.push(sentence);
    spoken.push(sentence);
  } else if (fin.totalUnits === 0) {
    caseKind = 'stopped';
    lines.push(MSG.STOPPED_ZERO.text);
    spoken.push(MSG.STOPPED_ZERO.spoken);
  } else if (fin.kind === 'segmentMissed') {
    lines.push(MSG.NOT_CLEARED_ACK.text);
    spoken.push(MSG.NOT_CLEARED_ACK.spoken);
    if (sentence !== RULE_D) {
      lines.push(sentence);
      spoken.push(sentence);
    }
  } else {
    lines.push(sentence);
    info.push(MSG.NOT_CLEARED_YET.text);
    spoken.push(getStoppedAck(fin.totalUnits, unitName));
  }

  let stampState = 'none';
  if (fin.kind === 'cleared') stampState = fin.firstClear ? 'new' : 'have';
  else if (isCleared(progress, stop.id)) stampState = 'owned';
  const stampText =
    stampState === 'new' ? MSG.STAMP_NEW.text : stampState === 'have' ? MSG.STAMP_HAVE.text : stampState === 'none' ? MSG.NO_STAMP.text : '';
  if (stampState === 'new') spoken.push(MSG.STAMP_NEW.spoken);

  const i = map.findIndex((s) => s.id === stop.id);
  const next = map[i + 1];
  const nextOpen = fin.kind === 'cleared' && next && unlockedIds(progress, map).includes(next.id) ? next.id : null;
  if (fin.nextUnlocked) {
    info.unshift(MSG.NEXT_UNLOCKED.text);
    spoken.push(MSG.NEXT_UNLOCKED.spoken);
  }
  if (summary.converted > 0) info.push(getConverted(summary.converted));

  return {
    caseKind,
    lines,
    info,
    spoken,
    stampState,
    stampText,
    stampKey: stop.art.stamp,
    demonKey: stop.art.demon,
    backgroundKey: stop.art.background,
    sittingKey: map[0].art?.demon,
    sittingName: localStop(map[0]).demonName,
    stopDemonState: fin.kind === 'cleared' ? 'defeated' : 'pushedBack',
    sittingBefore: DEMON_SCALE_BASE + DEMON_SCALE_PER_STEP * demonBefore,
    sittingAfter: DEMON_SCALE_BASE + DEMON_SCALE_PER_STEP * demonAfter,
    nextStopId: nextOpen,
    primary: nextOpen ? 'next-stop' : 'back',
    primaryLabel: nextOpen ? MSG.BTN_NEXT_STOP.text : MSG.BTN_BACK_TO_MAP.text,
    secondaryLabel: nextOpen ? MSG.BTN_BACK_TO_MAP.text : null,
    mapClearedNext: fin.mapClearedNow,
    segmentLines: summary.segments.map((s, k) => getSegmentResult(s.units, summary.unitNames?.[k] ?? unitName)),
    // The three stats of the result screen (mockup v1): Units, demon size change, time.
    stats: {
      units: fin.totalUnits ?? 0,
      unitLabel: getUnitLabel(fin.totalUnits, unitName),
      demonDelta: Math.round((demonAfter - demonBefore) * 10) / 10,
      durationMs: summary.durationMs ?? 0,
    },
  };
}

/**
 * @param deps {
 *   storage, camera: { start(), stop(), isStreaming, state }, loader: { load() },
 *   phase: PhaseController, precheck, calibration, resetPipeline(),
 *   detectors: { [detectorId]: MoveDetector }, gesture?, smallDemons?, audio?, art?,
 *   mono(): performance clock, wall(): Date.now(), secondMove?, lionEnabled?, debug? }
 */
export function createSnackApp(deps) {
  const audio = deps.audio ?? SILENT_AUDIO;
  const mono = deps.mono;
  const wall = deps.wall;
  const map = chooseMap(MAP_CONFIG, FALLBACK_MAP, ART);

  const app = {
    screen: 'fair-map',
    data: null,
    stop: null,
    runner: null,
    results: null,
    notice: null,
    noticeSinceMs: 0,
    picker: false,
    settingsOpen: false,
    settingsError: null,
    lm: [],
    newFrame: false,
    intents: [],
    resultsSinceMs: 0,
    lastPhase: null,
    lastPrompt: '',
    smallDemons: [],
    converted: 0,
    blend: 0,
    combo: createCombo(),
    pipHidden: false,
    tauntCount: 0,
    fx: { counter: 0, projectile: 0, special: 0, heal: 0, playerHit: 0 },
    report: { perfect: 0, bestCombo: 0, counters: 0 },
    php: null,
    koUntil: 0,
    gestureState: null,
    resultsGesture: false,
    cue: null,
    popCount: 0,
    loading: null,
  };

  const persist = (key, value) => deps.storage.save(key, value);

  function setNotice(entry) {
    app.notice = entry;
    app.noticeSinceMs = mono();
  }

  function mount() {
    app.data = deps.storage.load();
    // Language: the saved choice, else the browser language (zh… → 中文).
    const nav = deps.navLanguage ?? (typeof navigator !== 'undefined' ? navigator.language : undefined);
    setLang(app.data.lang ?? detectLang(nav));
    app.screen = 'fair-map';
    if (deps.storage.consumeUnavailableNotice?.()) setNotice(MSG.STORAGE_UNAVAILABLE);
    if (!audio.isAvailable()) setNotice(MSG.VOICE_UNAVAILABLE);
    // Warm the first coach clips (Pre-Check lines); if none can load at all, speech takes over.
    audio.preload?.(['session_start', 'step_back', 'cant_see_knees', 'hold_still', 'calib_retry', 'calib_done']);
    // The pose model preloads while the map is shown; a failure is reported only when a Stop starts.
    app.loading = Promise.resolve()
      .then(() => deps.loader.load())
      .catch(() => null);
    deps.art?.preloadMap?.(map);
  }

  // ── Start (Requirement 8): unlock audio, speak, then ask for the camera, all inside the tap ──
  function handleStartTap(stopId, { fromGesture = false } = {}) {
    if (!['fair-map', 'results', 'map-cleared', 'howto'].includes(app.screen)) return false;
    const stop = map.find((s) => s.id === stopId);
    if (!stop || !canStart(app.data.progress, stopId, map)) return false;
    if (!fromGesture) {
      audio.unlock();
      deps.music?.unlock(); // iOS: the music elements play/pause once inside this tap
      app.audioUnlocked = true;
    }
    audio.cancel();
    audio.say(MSG.SESSION_START.spoken, { priority: 'normal' });
    deps.resetPipeline();
    app.stop = stop;
    if (deps.music?.track === MAP_TRACK) deps.music.stop();
    if (bgmOn()) deps.music?.prepare(TRACK_FOR_STOP[map.indexOf(stop) + 1] ?? 'stop1'); // load only this Stop's track
    app.runner = null;
    app.results = null;
    app.picker = false;
    app.smallDemons = [];
    app.converted = 0;
    app.blend = 0;
    app.combo = createCombo();
    app.beat = null;
    app.lastHit = null;
    app.finisherUntil = 0;
    app.fx = { counter: 0, projectile: 0, special: 0, heal: 0, playerHit: 0 };
    app.report = { perfect: 0, bestCombo: 0, counters: 0 };
    app.php = null;
    app.koUntil = 0;
    app.roundUntil = 0;
    app.roundNumber = 1;
    app.phase2Until = 0;
    app.specialUntil = 0;
    app.anchorUntil = 0;
    // First time only (no Stop cleared yet, a tutorial Stop): the coach demonstrates, and the
    // first rep is a guaranteed Perfect (game feel v3).
    app.awaitFirstRep = !!stop.tutorial && Object.keys(app.data.progress?.cleared ?? {}).length === 0;
    app.firstTime = app.awaitFirstRep;
    app.watchSaid = false;
    app.sumoBucket = -1;
    app.lastPrompt = '';
    app.startedWallMs = wall();
    deps.art?.preloadStop?.(stop);
    // The coach's clips for this Stop: one at a time in idle time (batch 20), a clip needed sooner loads on demand.
    (audio.preloadIdle ?? audio.preload)?.call(audio, nextStopPlan(stop, map.indexOf(stop) + 1, { lang: getLang(), bgm: false }).clips);
    if (deps.camera.isStreaming) {
      app.screen = 'precheck';
      deps.phase.advance('precheck');
      app.lastPhase = 'precheck';
    } else {
      app.screen = 'starting';
      const cam = deps.camera.start(); // getUserMedia is issued synchronously inside this tap
      startAsync(cam);
    }
    return true;
  }

  async function startAsync(cam) {
    let model = null;
    try {
      model = await deps.loader.load();
    } catch {
      model = null;
    }
    try {
      await cam;
    } catch {
      if (app.screen !== 'starting') return;
      setNotice(deps.camera.state === 'denied' ? MSG.CAMERA_BLOCKED : MSG.CAMERA_ERROR);
      audio.say(deps.camera.state === 'denied' ? MSG.CAMERA_BLOCKED.spoken : null);
      app.screen = 'fair-map';
      return;
    }
    if (app.screen !== 'starting') return;
    if (!model) {
      setNotice(MSG.MODEL_FAILED);
      audio.say(MSG.MODEL_FAILED.spoken);
      deps.camera.stop();
      app.screen = 'fair-map';
      return;
    }
    deps.onModel?.(model);
    if (deps.art?.whenStopReady) await deps.art.whenStopReady(app.stop);
    if (app.screen !== 'starting') return;
    app.screen = 'precheck';
    deps.phase.advance('precheck');
    app.lastPhase = 'precheck';
  }

  function startSession(nowMs) {
    app.sessionStartMono = nowMs;
    deps.detectors?.squats?.beginStop?.();
    const stop = app.stop;
    const plan = playablePlan(stop, deps.detectors, {
      secondMove: deps.secondMove ?? chooseSecondMove(SECOND_MOVE, deps.phase.baseline),
      lionEnabled: deps.lionEnabled ?? lionEnabled(LION_ENABLED),
    });
    app.runner = createSessionRunner({
      stopId: stop.id,
      intro: localStop(stop).intro,
      tutorial: stop.tutorial,
      plan,
      baseline: deps.phase.baseline,
      detectors: deps.detectors,
      gesture: deps.gesture ?? null,
      startedAtMs: app.startedWallMs,
      // The last Stop of the map is the boss (phase 2 at half HP); read from the map order, not an id.
      boss: map.length > 1 && map.indexOf(stop) === map.length - 1,
      // Seen this Stop's full intro before: 1 s VS, no demonstration, no spoken intro (2026-12-03).
      quick: (app.data.progress?.seen ?? []).includes(stop.id),
    });
    if (!(app.data.progress?.seen ?? []).includes(stop.id)) {
      const progress = { ...(app.data.progress ?? { cleared: {} }), seen: [...(app.data.progress?.seen ?? []), stop.id] };
      app.data = { ...app.data, progress };
      persist(KEY_PROGRESS, progress);
    }
    app.plan = plan;
    app.screen = 'session';
    app.cue = null;
    setCoach('');
    dispatch(app.runner.step({ nowMs, lm: [], newFrame: false, intents: [] }), nowMs);
  }

  // ── Events of one tick → tally, small demons, audio, cue (design "Event flow") ──
  function dispatch(events, nowMs) {
    let all = events;
    if (deps.smallDemons) {
      const r = deps.smallDemons.apply(app.smallDemons, events);
      app.smallDemons = r.state;
      app.converted += r.converted;
      all = events.concat(r.derived);
    }
    const ctx = { stop: app.stop, plan: app.plan, runner: app.runner, nowMs, stopNumber: map.indexOf(app.stop) + 1 };
    for (const e of all) {
      musicOnEvent(e);
      // Requirement 27: the baseline no longer matched the player's distance. A short, friendly prompt
      // while a new baseline is measured; it costs no HP and does not count as idle time.
      if (e.type === 'rebaseline') {
        if (e.phase === 'start') {
          setCoach(MSG.REALIGN);
          app.cueAtMs = nowMs + 600; // shown for the 2 s of measuring
          audio.say(MSG.REALIGN.spoken, { priority: 'normal' });
        } else if (e.phase === 'done') {
          deps.phase.setBaseline?.(e.baseline);
          setCoach('');
        }
        if (app.php) app.php = hpResetIdle(app.php, nowMs);
        continue;
      }
      audio.cues(e, ctx);
      if (e.type === 'unit') {
        app.popCount += 1;
        app.combo = comboHit(app.combo, nowMs); // every counted Unit is a hit (on an imp first, then the demon)
        // Game feel v3: Perfect or Good against the drum guide (feedback only; the rep counts either way).
        let kind = 'good';
        if (app.awaitFirstRep) {
          kind = 'perfect'; // first-time player: the first rep is always a huge Perfect
          app.awaitFirstRep = false;
          setCoach('');
        } else if (app.beat) {
          kind = judgeRep(app.beat, nowMs);
          if (e.deep === false) kind = 'good'; // a half squat counts; a Perfect needs the full depth (2026-11-30)
        }
        if (app.beat) {
          app.beat = adaptPace(app.beat, nowMs);
          app.paceMs = app.beat.periodMs; // the player's pace; the music's rate follows it
        }
        app.lastHit = kind;
        if (kind === 'perfect') {
          audio.cues({ type: 'perfect' }, ctx);
          app.runner?.bonusQi('perfect'); // Perfect gives +2 Qi in all
        }
        const c = comboValue(app.combo, nowMs);
        if (c === 5 || c === 10) audio.cues({ type: 'drumRoll' }, ctx);
        if (c === 5) app.anchorUntil = nowMs + 1500; // the squat move name, small, on combo 5
        // Workout report numbers and the Apprentice's HP (3 Perfects in a row heal 1).
        if (kind === 'perfect') app.report.perfect += 1;
        app.report.bestCombo = Math.max(app.report.bestCombo, c);
        if (app.php) {
          const h = hpOnRep(app.php, nowMs, kind === 'perfect');
          app.php = h.state;
          if (h.healed) app.fx.heal += 1;
        }
      }
      // The Apprentice is hit: an uncountered projectile (−1).
      if (e.type === 'projectileHit' && app.php) playerHit(hpOnProjectile(app.php, hpActive(nowMs)), nowMs, ctx);
      if (e.type === 'counter') app.report.counters += 1;
      // The idle timer starts again whenever play (re)starts; a rest ends with full HP.
      if (app.php && (e.type === 'resume' || e.type === 'stopRequestExpired')) app.php = hpResetIdle(app.php, nowMs);
      if (e.type === 'segmentStart') {
        app.php = !app.php ? createPlayerHp(nowMs) : e.index > 0 ? hpRestEnd(app.php, nowMs) : hpResetIdle(app.php, nowMs);
      }
      if (e.type === 'taunt') app.tauntCount += 1;
      // Fight spectacle (game feel v3 section 8): display only.
      if (e.type === 'intro') audio.cues({ type: 'vs' }, ctx);
      if (e.type === 'segmentStart') app.shallowShows = 0;
      if (e.type === 'demonSpawn' && e.kind === 'shallow') {
        app.shallowShows = (app.shallowShows ?? 0) + 1;
        app.shallowAt = nowMs;
      }
      // Wind-up: the coach says "Squat to counter!" once per attack (clip counter_now; text until the clip exists).
      if (e.type === 'windup') {
        app.windupSaid = 3;
        audio.say(MSG.COUNTER_NOW.spoken, { priority: 'normal' });
      }
      if (e.type === 'segmentStart') {
        app.roundUntil = nowMs + 1300;
        app.roundNumber = e.index + 1;
        audio.cues({ type: 'roundFight' }, ctx);
      }
      if (e.type === 'counter') app.fx.counter += 1;
      if (e.type === 'projectileHit') app.fx.projectile += 1;
      if (e.type === 'phase2') app.phase2Until = nowMs + 2000;
      if (e.type === 'special') {
        app.fx.special += 1;
        app.specialUntil = nowMs + 1600;
        if (e.hp === 0) {
          app.finisherUntil = nowMs + 1600 + FINISHER_MS;
          audio.cues({ type: 'finisher' }, ctx);
        }
      }
      if ((e.type === 'demonHit' || e.type === 'special') && e.hp === 1) audio.cues({ type: 'lastOne' }, ctx); // "last one!"
      // Sumo hold: the hold Unit is the charge done ("sumo_done" clip).
      if (e.type === 'unit' && e.move === 'sumo-hold') {
        audio.cues({ type: 'sumoDone' }, ctx);
        app.sumoBucket = -1;
      }
      if (e.type === 'demonHit' && e.hp === 0) {
        app.finisherUntil = nowMs + FINISHER_MS; // slow-motion finish before the result screen
        audio.cues({ type: 'finisher' }, ctx);
      }
      if (e.type === 'segmentStart') {
        const squats = app.plan[e.index]?.detectorId === 'squats';
        app.beat = squats ? createBeat(nowMs) : null; // Sumo hold has its charge ring instead
        app.lastBeatIdx = 0;
        if (e.index === 0 && app.awaitFirstRep) {
          setCoach(MSG.YOUR_TURN);
          audio.say(MSG.YOUR_TURN.spoken, { priority: 'normal' });
          continue;
        }
      }
      if (['segmentEnd', 'rest', 'pause', 'stopRequest', 'sessionEnd'].includes(e.type)) app.beat = null;
      if ((e.type === 'resume' || e.type === 'stopRequestExpired') && app.plan[app.runner?.view(nowMs).segmentIndex]?.detectorId === 'squats') {
        app.beat = createBeat(nowMs);
        app.lastBeatIdx = 0;
      }
      if (CLEARS_CUE.has(e.type)) setCoach('');
      else if (cueFor(e)) {
        setCoach(cueFor(e));
        app.cueAtMs = nowMs;
      }
    }
  }

  function endBeforeSession(reason) {
    // Ended in Starting, Pre-Check or Calibration: a stopped Session with 0 Units.
    const stop = app.stop;
    const plan = playablePlan(stop, deps.detectors, { secondMove: deps.secondMove ?? chooseSecondMove(SECOND_MOVE, deps.phase.baseline), lionEnabled: deps.lionEnabled ?? lionEnabled(LION_ENABLED) });
    const summary = {
      stopId: stop.id,
      startedAtMs: app.startedWallMs,
      endReason: reason,
      segments: plan.map((p) => ({ moveId: p.moveId, units: 0, completed: false })),
      formErrors: { knees: 0, shallow: 0 },
      squatTally: plan.some((p) => p.detectorId === 'squats') ? { n: 0, k: 0, s: 0 } : null,
      totalUnits: 0,
    };
    finish(summary);
  }

  /** The Apprentice can lose HP only while a Segment runs and a fresh pose frame shows the body. */
  function hpActive(nowMs) {
    return !!app.runner && app.runner.phase === 'running' && !!app.poseActive && nowMs - (app.poseAtMs ?? -Infinity) <= POSE_FRESH_MS;
  }
  /** A hit on the Apprentice: red flash and shake, "player_hit"; at 0 HP the K.O. sequence. */
  function playerHit(r, nowMs, ctx) {
    app.php = r.state;
    if (!r.hit) return;
    app.fx.playerHit += 1;
    audio.cues({ type: 'playerHit' }, ctx);
    if (r.ko && !app.koUntil) {
      app.koUntil = nowMs + KO_MS; // slow motion 0.6 s, then the big "K.O.!"
      audio.cancel();
      audio.cues({ type: 'ko' }, ctx);
      app.intents.push('ko');
    }
  }

  function finish(summary) {
    const stop = app.stop;
    summary.durationMs = app.sessionStartMono != null ? Math.max(0, mono() - app.sessionStartMono) : 0;
    summary.converted = app.converted;
    const before = app.data;
    const nowWall = wall();
    const demonBefore = entryView(before, nowWall).size;
    const fin = finishSession(before, stop, summary, nowWall, map);
    app.data = fin.data;
    for (const [key, value] of [
      [KEY_DEMON, fin.data.demon],
      [KEY_LAST_MOVED, fin.data.lastMoved],
      [KEY_PROGRESS, fin.data.progress],
      [KEY_SESSIONS, fin.data.sessions],
    ]) {
      if (value !== null && value !== undefined) persist(key, value);
    }
    const unitName = deps.detectors[app.plan?.[0]?.detectorId ?? 'squats']?.unitName ?? { one: 'move', many: 'moves' };
    app.results = buildResults({
      stop,
      map,
      fin,
      summary,
      unitName,
      demonBefore,
      demonAfter: fin.totalUnits >= 1 ? fin.data.demon.size : demonBefore,
    });
    // Workout report (2026-11-29): this Stop's numbers and today's totals, counts and time only.
    const dateKey = localDateKey(nowWall);
    const prevToday = app.data.today && app.data.today.date === dateKey ? app.data.today : { date: dateKey, squats: 0, activeMs: 0 };
    const today = {
      date: dateKey,
      squats: prevToday.squats + (summary.squats ?? 0),
      activeMs: prevToday.activeMs + Math.round(summary.activeMs ?? 0),
      lastEndMs: nowWall,
    };
    app.data = { ...app.data, today };
    persist(KEY_TODAY, today);
    app.results.report = {
      squats: summary.squats ?? 0,
      sumoSec: (summary.sumoHolds ?? 0) * 3,
      hasSumo: (app.plan ?? []).some((p) => p.detectorId === 'sumo-hold'),
      activeMs: summary.activeMs ?? 0,
      perfect: app.report.perfect,
      bestCombo: app.report.bestCombo,
      counters: app.report.counters,
      todaySquats: today.squats,
      todayMs: today.activeMs,
      // Batch 18: rep-insights analysis; uses repList from memory, not persisted further.
      insights: summarize(deps.detectors?.squats?.stopReps?.() ?? []),
    };
    if (summary.endReason === 'ko') {
      // K.O.: not cleared, no Stamp, no blame. "Try again" restarts this Stop.
      app.results = {
        ...app.results, caseKind: 'ko', lines: [MSG.KO_CARD.text], info: [], stampState: 'none', stampText: MSG.KO.text,
        primary: 'retry', primaryLabel: MSG.BTN_RETRY.text, secondaryLabel: MSG.BTN_BACK_TO_MAP.text,
        spoken: [MSG.BTN_RETRY.spoken], retryStopId: stop.id,
      };
    } else if (app.results.stampState === 'have') {
      app.results.spoken = [MSG.DEMON_DOWN.spoken, ...app.results.spoken]; // a replay: the coach's short summary
    }
    // Rating stamp S / A / B / C (batch 14): encouragement only; the best one shows on the map node.
    if (summary.endReason !== 'ko') {
      const grade = stopGrade({ perfect: app.report.perfect, reps: summary.squats ?? 0, bestCombo: app.report.bestCombo });
      app.results.grade = grade;
      const bestList = app.data.progress?.best ?? [];
      const old = bestList.find(([id]) => id === stop.id)?.[1] ?? null;
      const top = betterGrade(old, grade);
      if (top !== old) {
        const progress = { ...app.data.progress, best: [...bestList.filter(([id]) => id !== stop.id), [stop.id, top]] };
        app.data = { ...app.data, progress };
        persist(KEY_PROGRESS, progress);
      }
    }
    // Music: 0.5 s fade, then a jingle (K.O., the first full map clear, or a cleared Stop).
    if (bgmOn()) {
      const jingle = summary.endReason === 'ko' ? 'jingle_ko'
        : app.results.mapClearedNext ? 'jingle_allclear' : app.results.caseKind === 'cleared' ? 'jingle_clear' : null;
      deps.music?.stop(jingle);
    } else deps.music?.stop();
    app.screen = 'results';
    // Batch 20: while the report shows, fetch the next Stop's music, art and clips in idle time.
    const nextStop = app.results.nextStopId ? map.find((s) => s.id === app.results.nextStopId) : null;
    if (nextStop) {
      const plan = nextStopPlan(nextStop, map.indexOf(nextStop) + 1, { lang: getLang(), bgm: bgmOn() });
      (audio.preloadIdle ?? audio.preload)?.call(audio, plan.clips); // the Stop's intro clip first, one at a time
      deps.prefetch?.(plan); // art and music (main.js)
    }
    app.smallDemons = [];
    app.resultsSinceMs = mono();
    app.gestureState = deps.gesture ? deps.gesture.create() : null;
    setCoach('');
    audio.cancel();
    for (const line of app.results.spoken) audio.say(line, { priority: 'normal', staleAfterMs: 60000 });
    audio.cues({ type: 'results', stamp: app.results.stampState === 'new' }, { stop });
    app.runner = null;
  }

  function backToMap() {
    deps.camera.stop();
    if (app.results?.mapClearedNext) {
      app.results = { ...app.results, mapClearedNext: false };
      app.screen = 'map-cleared';
      audio.cancel();
      audio.say(MSG.MAP_CLEARED_TITLE.spoken, { priority: 'normal' });
      audio.cues({ type: 'mapCleared' }, {});
      return;
    }
    app.screen = 'fair-map';
    app.results = null;
    deps.resetPipeline();
  }

  /**
   * "I got up and moved" (2026-11-29): hidden for 30 min after a Stop and when the demon is already at
   * its smallest; at most 3 a day (then greyed out with "Logged 3 times today").
   */
  function justMovedState(now = wall()) {
    const d = app.data;
    const size = d.hasRecord ? entryView(d, now).size : 0;
    const lastEnd = d.today?.lastEndMs ?? 0;
    const todayCount = d.moved && d.moved.date === localDateKey(now) ? d.moved.count : 0;
    return {
      hidden: size <= 0 || (lastEnd > 0 && now - lastEnd < MOVED_HIDE_AFTER_STOP_MS),
      limit: todayCount >= MOVED_PER_DAY,
      todayCount,
    };
  }

  function justMoved() {
    const now = wall();
    const st = justMovedState(now);
    if (st.hidden || st.limit) return;
    const d = app.data;
    const grown = d.hasRecord ? applyGrowth(d.demon, now, d.settings) : { size: 0, updatedAtMs: now };
    const demon = shrink(grown, JUST_MOVED_SHRINK_STEPS);
    const moved = { date: localDateKey(now), count: st.todayCount + 1 };
    app.data = { ...d, hasRecord: true, demon, lastMoved: { atMs: now }, moved };
    persist(KEY_DEMON, demon);
    persist(KEY_LAST_MOVED, { atMs: now });
    persist(KEY_MOVED, moved);
    // Clear feedback: the demon on the card shrinks with a shake, a big line for 2 s, voice and a sound.
    app.movedFxUntil = mono() + 2000;
    app.movedFxCount = (app.movedFxCount ?? 0) + 1;
    audio.unlock(); // inside the tap
    audio.say(MSG.JUST_MOVED_DONE.spoken, { priority: 'normal' });
    audio.cues({ type: 'justMoved' }, {});
  }

  function changeSettings(change) {
    const r = validateSettings(app.data.settings, change);
    app.settingsError = r.message;
    if (!r.ok) return;
    // Grow the demon up to now with the old hours, then switch (Requirement 6).
    const now = wall();
    const demon = app.data.hasRecord ? applyGrowth(app.data.demon, now, app.data.settings) : app.data.demon;
    app.data = { ...app.data, settings: r.settings, demon };
    persist(KEY_SETTINGS, r.settings);
    if (app.data.hasRecord) persist(KEY_DEMON, demon);
  }

  // ── Palanquin Duet (.kiro/specs/palanquin-duet) ──────────────────────────────
  /** Start tap on the Duet node: same unlock-then-camera order as a Stop (Requirement 8 of the snack). */
  function startDuet() {
    if (!['fair-map', 'duet-results'].includes(app.screen)) return;
    audio.unlock();
    deps.music?.unlock();
    app.audioUnlocked = true;
    if (deps.music?.track === MAP_TRACK) deps.music.stop();
    if (bgmOn()) deps.music?.prepare(TRACK_FOR_STOP.duet);
    audio.cancel();
    audio.say(MSG.DUO_INTRO.spoken, { priority: 'normal' });
    deps.resetPipeline();
    audio.preload?.(['duo_intro', 'duo_need_two', 'duo_sync', 'duo_tilt', 'duo_done', 'round_fight', 'rest', 'rest_end',
      'n1', 'n2', 'n3', 'n4', 'n5', 'demon_down', 'exorcised']);
    app.duo = createDuoMode();
    app.stop = DUET_NODE;
    app.duoFx = { sync: 0, tilt: 0 };
    app.duoAt = { needTwo: -Infinity, tilt: -Infinity };
    app.duoResults = null;
    app.finisherUntil = 0;
    app.combo = createCombo();
    app.beat = null;
    app.screen = 'duet';
    // The stage shows only after its art is decoded (palanquin and both Apprentices; boss's test 2026-11-29).
    app.duoArtReady = !deps.art?.whenDuetReady;
    deps.art?.preloadDuet?.();
    deps.art?.whenDuetReady?.().then(() => { app.duoArtReady = true; });
    deps.setNumPoses?.(2); // Requirement 2.1: two poses only in the Duet
    if (!deps.camera.isStreaming) {
      const cam = deps.camera.start();
      (async () => {
        let model = null;
        try { model = await deps.loader.load(); } catch { model = null; }
        try { await cam; } catch {
          setNotice(deps.camera.state === 'denied' ? MSG.CAMERA_BLOCKED : MSG.CAMERA_ERROR);
          endDuet(false);
          return;
        }
        if (!model) { setNotice(MSG.MODEL_FAILED); endDuet(false); return; }
        deps.onModel?.(model);
        deps.setNumPoses?.(2);
      })();
    }
  }

  function endDuet(showResults) {
    deps.setNumPoses?.(1);
    deps.music?.stop(showResults && bgmOn() ? 'jingle_clear' : null);
    const v = app.duo ? app.duo.view(mono()) : null;
    if (showResults && v && v.phase === 'done' && v.syncs >= DUET_SYNC_GOAL) {
      // Duet cleared (batch 15): its stamp and best sync rate / sync lifts in exfit.progress.
      const old = app.data.progress?.duet ?? { rate: 0, syncs: 0 };
      const progress = {
        ...app.data.progress,
        cleared: { ...(app.data.progress?.cleared ?? {}), duet: app.data.progress?.cleared?.duet ?? localDateKey(wall()) },
        duet: { rate: Math.max(old.rate, v.stats.syncRate), syncs: Math.max(old.syncs, v.stats.syncs) },
      };
      app.data = { ...app.data, progress };
      persist(KEY_PROGRESS, progress);
    }
    if (showResults && v) {
      const t = duetResultTitle(v);
      app.duoResults = { ...v.stats, title: t.title.text, subtitle: t.subtitle?.text ?? null };
      app.screen = 'duet-results';
      audio.cancel();
      if (t.title.spoken) audio.say(t.title.spoken, { priority: 'normal' }); // no recording for "Almost!": silent
    } else {
      deps.camera.stop();
      app.screen = 'fair-map';
      deps.resetPipeline();
    }
    app.duo = null;
  }

  /** Duet events → sound, hit effects, combo (display and audio only; the rules live in duo.js). */
  function dispatchDuo(events, nowMs) {
    for (const e of events) {
      if (e.type === 'unit') audio.cues({ type: 'unit', clean: true, index: e.index }, {});
      if (e.type === 'countdown') audio.cues({ type: 'countdown', n: e.n }, {});
      if (e.type === 'roundStart') {
        audio.cues({ type: 'roundFight' }, {});
        app.beat = createBeat(nowMs); // one shared drum for both players
        app.lastBeatIdx = 0;
        if (bgmOn()) {
          if (e.round === 1) deps.music?.start(TRACK_FOR_STOP.duet);
          else deps.music?.setRest(false);
          deps.music?.ensurePlaying?.(TRACK_FOR_STOP.duet); // iPhone: play on if the element stayed paused
        }
      }
      if (e.type === 'rest' && bgmOn()) deps.music?.setRest(true);
      if (e.type === 'syncHit') {
        if (bgmOn()) deps.music?.ensurePlaying?.(TRACK_FOR_STOP.duet); // batch 15: continue, never from 0
        app.duoFx.sync += 1;
        app.popCount += 1;
        app.combo = comboHit(app.combo, nowMs);
        audio.cues({ type: 'perfect' }, {});
        if (e.syncs % 3 === 0) audio.say(MSG.DUO_SYNC.spoken, { priority: 'normal' });
        app.cueAtMs = nowMs;
        app.duoCue = MSG.DUO_SYNC;
        if (e.hp === 0) {
          app.finisherUntil = nowMs + FINISHER_MS;
          audio.cues({ type: 'finisher' }, {});
        }
      }
      if (e.type === 'soloTilt') {
        app.duoFx.tilt += 1;
        app.combo = createCombo();
        audio.cues({ type: 'projectileHit' }, {});
        if (nowMs - app.duoAt.tilt >= 8000) {
          app.duoAt.tilt = nowMs;
          audio.say(MSG.DUO_TILT.spoken, { priority: 'normal' });
        }
        app.cueAtMs = nowMs;
        app.duoCue = MSG.DUO_TILT;
      }
      if (e.type === 'rest') { app.beat = null; audio.cues({ type: 'rest' }, {}); }
      if (e.type === 'restEnd') audio.cues({ type: 'shout', clip: 'rest_end' }, {});
      if (e.type === 'done') app.duoDoneAt = nowMs;
    }
  }

  function tickDuo(nowMs) {
    if (!app.duo) return;
    dispatchDuo(app.duo.tick(nowMs), nowMs);
    const v = app.duo.view(nowMs);
    if (v.needTwo && nowMs - app.duoAt.needTwo >= 8000) {
      app.duoAt.needTwo = nowMs;
      const line = duoGuideLine(v) ?? MSG.DUO_NEED_TWO;
      audio.say(line.spoken, { priority: 'normal' });
    }
    if (app.beat && v.phase === 'play') {
      const idx = halfBeatIndex(app.beat, nowMs);
      if (idx > app.lastBeatIdx) { app.lastBeatIdx = idx; audio.cues({ type: 'beat', up: idx % 2 === 1 }, {}); }
    }
    if (v.phase === 'done' && nowMs >= Math.max(app.finisherUntil, (app.duoDoneAt ?? 0) + 300)) endDuet(true);
  }

  function duetView(nowMs) {
    const v = app.duo.view(nowMs);
    return {
      ...v,
      demonKey: DUET_NODE.art.demon,
      demonName: localStop(map[0]).demonName,
      palanquinKey: DUET_NODE.art.palanquin,
      combo: comboValue(app.combo, nowMs),
      rank: comboRank(comboValue(app.combo, nowMs)),
      aura: comboValue(app.combo, nowMs) >= AURA_COMBO,
      fxSync: app.duoFx.sync,
      fxTilt: app.duoFx.tilt,
      popCount: app.popCount,
      lastHit: 'perfect',
      finisher: app.finisherUntil > 0 && nowMs < app.finisherUntil + 1000,
      beatPhase: app.beat && v.phase === 'play' ? beatPhase(app.beat, nowMs) : null,
      pipHidden: app.pipHidden,
      artReady: !!app.duoArtReady,
    };
  }

  function duetBanner(d, nowMs) {
    if (d.needTwo) return duoGuideLine(d) ?? MSG.DUO_NEED_TWO;
    if (d.countdown) return getCountdown(d.countdown);
    if (d.phase === 'position') return MSG.HOLD_STILL;
    if (d.phase === 'rest') return { text: getRestBanner(d.restLeftS ?? 0), distance: 'far' };
    if (app.duoCue && nowMs - (app.cueAtMs ?? 0) < CUE_SHOW_MS) return app.duoCue;
    return MSG.DUO_TOGETHER;
  }

  /** All poses of one frame (the Duet needs two); a Stop still gets the first pose via onPoseFrame. */
  function onPoseFrames(poses, nowMs) {
    if (app.screen === 'duet' && app.duo) dispatchDuo(app.duo.onPoses(poses, nowMs), nowMs);
  }

  /** Every tap and gesture ends up here. Runs synchronously inside the click handler. */
  function intent(name, arg) {
    const s = app.screen;
    if (name === 'noticeClose') { app.notice = null; return; }
    if (name === 'pipToggle') { app.pipHidden = !app.pipHidden; return; } // small camera window
    if (name === 'voiceSilent') { setNotice(MSG.VOICE_UNAVAILABLE); return; } // Requirement 8.5
    if (name === 'lang') {
      // 中文 / English switch; saved through storage.js (try/catch inside).
      const next = setLang(getLang() === 'zh-TW' ? 'en' : 'zh-TW');
      app.data = { ...app.data, lang: next };
      persist(KEY_LANG, next);
      return;
    }
    if (s === 'duet') {
      if (name === 'stop' || name === 'hidden') endDuet(true); // stopping early still shows what they did
      return;
    }
    if (s === 'duet-results') {
      if (name === 'primary') endDuet(false);
      return;
    }
    if (s === 'howto') {
      if (name === 'howtoGo' || name === 'howtoSkip') {
        app.howtoSeen = true;
        handleStartTap(app.howtoStop); // still inside the tap: audio unlock and camera request
      }
      return;
    }
    if (s === 'fair-map') {
      // First time on a tutorial Stop: a 3-panel "how to play" card first (skippable), once per visit.
      const startOrHowto = (stopId) => {
        const stop = map.find((x) => x.id === stopId);
        const firstEver = Object.keys(app.data.progress?.cleared ?? {}).length === 0;
        if (deps.howto !== false && !app.howtoSeen && stop?.tutorial && firstEver && canStart(app.data.progress, stopId, map)) {
          app.howtoStop = stopId;
          app.screen = 'howto';
          return;
        }
        handleStartTap(stopId);
      };
      if (name === 'primary') {
        const p = primaryAction(app.data.progress, map);
        if (p.kind === 'replay') app.picker = true;
        else startOrHowto(p.stopId);
      } else if (name === 'duet') startDuet();
      else if (name === 'startStop') startOrHowto(arg);
      else if (name === 'pickerClose') app.picker = false;
      else if (name === 'justMoved') justMoved();
      else if (name === 'settings') { app.settingsOpen = !app.settingsOpen; app.settingsError = null; }
      else if (name === 'settingsChange') changeSettings(arg);
      else if (name === 'settingsTime') {
        const [field, delta] = String(arg).split(':');
        changeSettings({ [field]: app.data.settings[field] + Number(delta) });
      } else if (name === 'bgm') {
        changeSettings({ bgm: app.data.settings.bgm === false }); // toggle; saved in exfit.settings
        if (app.data.settings.bgm === false) deps.music?.stop();
      } else if (name === 'settingsDay') {
        const d = Number(arg);
        const off = app.data.settings.daysOff;
        changeSettings({ daysOff: off.includes(d) ? off.filter((x) => x !== d) : [...off, d] });
      }
      return;
    }
    if (s === 'results') {
      if (name === 'primary') {
        if (app.results.primary === 'next-stop') handleStartTap(app.results.nextStopId, { fromGesture: arg === 'gesture' });
        else if (app.results.primary === 'retry') handleStartTap(app.results.retryStopId, { fromGesture: arg === 'gesture' });
        else backToMap();
      } else if (name === 'secondary') backToMap();
      return;
    }
    if (s === 'map-cleared') {
      if (name === 'primary') {
        app.screen = 'fair-map';
        app.results = null;
        deps.resetPipeline();
      }
      return;
    }
    if (name === 'skipIntro' && s === 'session') { app.intents.push('skipIntro'); return; } // tap = skip intro
    if (name === 'stop' || name === 'hidden') {
      if (s === 'session') app.intents.push(name);
      else if (['starting', 'precheck', 'calibration'].includes(s)) {
        if (name === 'hidden' || s !== 'starting') deps.camera.stop();
        endBeforeSession(name === 'stop' ? 'tap' : 'hidden');
      }
    }
  }

  // ── Frames and ticks ──
  function onPoseFrame(lm, nowMs) {
    app.lm = lm;
    app.newFrame = true;
    // The Apprentice follows the squat depth only while a Segment runs and the counter sees the body
    // (display only). Otherwise it stands (owner's test 2026-11-27: it squatted while "Paused" showed).
    if (app.screen === 'session' && app.runner) {
      const v = app.runner.view(nowMs);
      const det = v.detectorId ? deps.detectors[v.detectorId] : null;
      const visible = !!det && det.missing(lm) === null;
      app.poseActive = v.phase === 'running' && visible;
      app.poseAtMs = nowMs;
      const depthRatio = visible && deps.depthRatio ? deps.depthRatio(lm) : null;
      app.blend = smoothBlend(app.blend, playerDepthTarget({ phase: v.phase, visible, depthRatio }));
    }
    if (app.screen === 'precheck' || app.screen === 'calibration') deps.phase.onFrame(lm);
    if (app.screen === 'results' && deps.gesture && deps.camera.isStreaming && app.gestureState) {
      const depthRatio = deps.depthRatio ? deps.depthRatio(lm) : 1;
      const r = deps.gesture.step(app.gestureState, { lm, depthRatio, nowMs });
      app.gestureState = r.state;
      app.resultsGesture = r.holding;
      if (r.fired) intent('primary', 'gesture');
    }
  }

  const bgmOn = () => app.data.settings?.bgm !== false;
  /** The Stop's track: Stop 1 stop1, Stop 2 and the Duet stop2, Stop 3 stop3. */
  const trackFor = () => (app.screen === 'duet' || app.stop?.id === 'duet' ? TRACK_FOR_STOP.duet : TRACK_FOR_STOP[map.indexOf(app.stop) + 1] ?? 'stop1');
  /**
   * Background music (batch 13 v3): the music is the metronome. While a Stop track plays, the drum
   * guide's clock is the music's media time (one bar = one squat), and the music's rate follows the
   * player's pace at bar boundaries. Map: the ambience loops. Off in the settings = silent.
   */
  function tickMusic(nowMs) {
    const music = deps.music;
    if (!music) return;
    if (!bgmOn()) {
      if (music.playing) music.stop();
      return;
    }
    music.recover?.(nowMs); // iOS: an interrupted or suspended AudioContext is woken again (batch 18 fix 3)
    if (app.screen === 'fair-map') {
      if (app.audioUnlocked) music.loopMap();
      return;
    }
    if (music.track === MAP_TRACK && music.playing) music.stop(); // leaving the map
    const clock = music.clock();
    if (clock && app.beat) {
      app.beat = beatFromMusic(app.beat, clock.currentTime, clock.rate, nowMs);
      music.follow(app.paceMs ?? BEAT_DEFAULT_MS);
    }
  }
  /** Session events → music: start after the first "1", rest 40%, pause and resume. */
  function musicOnEvent(e) {
    const music = deps.music;
    if (!music || !bgmOn()) return;
    if (e.type === 'segmentStart' && e.index === 0) music.start(trackFor());
    else if (e.type === 'segmentStart') music.setRest(false);
    if (e.type === 'rest') music.setRest(true);
    if (e.type === 'pause' || e.type === 'stopRequest') music.pause();
    if (e.type === 'resume' || e.type === 'stopRequestExpired') music.resume();
  }
  function tick(nowMs) {
    tickMusic(nowMs);
    if (app.screen === 'duet') {
      tickDuo(nowMs);
      return;
    }
    if (app.notice && nowMs - app.noticeSinceMs > 6000) app.notice = null; // banner hides after 6 s
    const phase = deps.phase.currentPhase;
    if (app.screen === 'precheck' || app.screen === 'calibration') {
      if (phase === 'calibration' && app.lastPhase !== 'calibration') {
        app.screen = 'calibration';
        audio.cues({ type: 'calibrationStart' }, {});
      } else if (phase === 'precheck' && app.lastPhase === 'calibration') {
        app.screen = 'precheck';
        audio.cues({ type: 'calibrationRetry' }, {});
      } else if (phase === 'counting' && app.lastPhase !== 'counting') {
        audio.cues({ type: 'calibrationDone' }, {});
        app.lastPhase = phase;
        startSession(nowMs);
        return;
      }
      app.lastPhase = phase;
      // Speak the Pre-Check prompts that the unchanged handlers show (text edge).
      const text = getCoach();
      if (text !== app.lastPrompt) {
        app.lastPrompt = text;
        const entry = Object.values(MSG).find((e) => e.text === text && e.spoken);
        if (entry) audio.cues({ type: 'prompt', entry }, {});
      }
    }
    if (app.screen === 'session' && app.runner) {
      const intents = app.intents;
      app.intents = [];
      let events;
      try {
        events = app.runner.step({ nowMs, lm: app.lm, newFrame: app.newFrame, intents });
      } catch (err) {
        console.error('[SnackApp] runtime error', err);
        events = [];
        const summary = app.runner.summary();
        summary.endReason = 'error';
        app.newFrame = false;
        finish(summary);
        return;
      }
      app.newFrame = false;
      dispatch(events, nowMs);
      // Not running (pause, rest, countdown…): the figure eases back to standing even without frames.
      if (app.runner.phase !== 'running') {
        app.poseActive = false;
        app.blend = smoothBlend(app.blend, 0);
      }
      // Drum guide: one drum hit at the end of every beat cycle while a squat Segment runs.
      // Sumo charge: "3", "2", "1" seconds left while the 3 s hold fills (recorded clips only).
      const vNow = app.runner.view(nowMs);
      if (vNow.phase === 'running' && vNow.detectorId === 'sumo-hold' && vNow.holdFraction > 0) {
        const bucket = Math.min(2, Math.floor(vNow.holdFraction * 3));
        if (bucket !== app.sumoBucket) {
          app.sumoBucket = bucket;
          audio.cues({ type: 'sumoLeft', n: 3 - bucket }, {});
        }
      } else if (vNow.holdFraction === 0) app.sumoBucket = -1;
      // First time: "Watch me" when the coach starts the demonstration.
      if (app.firstTime && vNow.phase === 'tutorial' && TUTORIAL_STEPS[vNow.tutorialStepIndex]?.shape === 'squat' && !app.watchSaid) {
        app.watchSaid = true;
        audio.cues({ type: 'watchMe' }, {});
      }
      if (app.beat && app.runner.phase === 'running') {
        // Two sounds per cycle (2026-12-03): "Down" on the cycle start, a lighter "Up" at the bottom.
        const idx = halfBeatIndex(app.beat, nowMs);
        if (idx > app.lastBeatIdx) {
          app.lastBeatIdx = idx;
          audio.cues({ type: 'beat', up: idx % 2 === 1 }, {});
          // Combo 8+: one extra big drum (40%) on beat 1 of the bar. The beat clock is the music's media
          // time while it plays, so this lands on the track's kick (batch 14).
          if (idx % 2 === 0 && comboValue(app.combo, nowMs) >= AURA_COMBO) audio.cues({ type: 'auraBeat' }, {});
        }
      }
      // Standing still while a Segment runs: the demon strikes after 8 s, then every 8 s.
      // Wind-up countdown 3, 2, 1, "Squat!": one drum on "Squat!".
      if (vNow.windup) {
        const n = windupCount(vNow.windupElapsedMs ?? 0);
        if (n === 0 && app.windupSaid !== 0) audio.cues({ type: 'windupGo' }, {}); // big drum + cymbal
        app.windupSaid = n;
      }
      // Only while the Segment runs and the body is in view (no HP lost while paused or out of frame).
      if (app.php) playerHit(hpTick(app.php, nowMs, hpActive(nowMs)), nowMs, {});
      if (app.runner.phase === 'ended' && app.finisherUntil > nowMs) return; // let the finisher play
      if (app.runner.phase === 'ended' && app.koUntil > nowMs) return; // let the K.O. play
      if (app.runner.phase === 'ended') {
        const summary = app.runner.summary();
        summary.unitNames = app.plan.map((p) => deps.detectors[p.detectorId].unitName);
        finish(summary);
      }
      return;
    }
    app.newFrame = false;
    if (app.screen === 'results' && deps.camera.isStreaming && nowMs - app.resultsSinceMs > RESULTS_IDLE_MS) {
      deps.camera.stop();
    }
  }

  // ── View model for DisplayLayer ──
  function mapView(nowWall) {
    const progress = app.data.progress;
    const ev = entryView(app.data, nowWall);
    const open = new Set(unlockedIds(progress, map));
    const primary = primaryAction(progress, map);
    const pn = map.findIndex((s) => s.id === primary.stopId) + 1;
    return {
      timeText: getMapTimeText(ev, mapTimeText(ev)),
      demonScale: ev.scale,
      demonSize: ev.size,
      demonKey: map[0].art.demon,
      demonName: localStop(map[0]).demonName,
      primary: { ...primary, label: getPrimaryLabel(primary.kind, pn, primary.label) },
      lang: getLang(),
      duet: { label: MSG.DUO_TITLE.text, marker: DUET_NODE.marker, palanquinKey: DUET_NODE.art.palanquin,
        cleared: !!progress?.cleared?.duet, bestRate: progress?.duet?.rate ?? null },
      moved: { ...justMovedState(nowWall), fx: mono() < (app.movedFxUntil ?? 0), fxCount: app.movedFxCount ?? 0 },
      picker: app.picker
        ? map.filter((s) => open.has(s.id)).map((s, i) => ({ id: s.id, label: getStopLabel(i + 1, localStop(s).placeName) }))
        : null,
      cleared: mapCleared(progress, map),
      settingsOpen: app.settingsOpen,
      settings: app.data.settings,
      settingsError: app.settingsError,
      stops: map.map((s, i) => {
        const state = isCleared(progress, s.id) ? 'cleared' : open.has(s.id) ? 'next' : 'locked';
        return {
          id: s.id,
          number: i + 1,
          label: getStopLabel(i + 1, localStop(s).placeName),
          placeName: localStop(s).placeName,
          demonName: localStop(s).demonName,
          state,
          hint: lockedHint(progress, s.id, map) && getLockHint(i, lockedHint(progress, s.id, map)),
          noStamp: state !== 'cleared',
          marker: s.marker,
          stampKey: s.art.stamp,
          demonKey: s.art.demon,
          grade: (progress?.best ?? []).find(([id]) => id === s.id)?.[1] ?? null,
        };
      }),
      // First full map clear: the "night market lights" map (batch 14).
      nightMarket: mapCleared(progress, map),
    };
  }

  const seg0 = (v) => (v.segmentIndex >= 0 ? app.plan[v.segmentIndex].seconds : 0);

  function segmentView(nowMs) {
    const v = app.runner ? app.runner.view(nowMs) : null;
    if (!v) return null;
    const det = v.detectorId;
    const counting = v.phase === 'announce' && v.countdownN !== null && v.countdownN <= 3 && v.countdownN >= 1;
    return {
      phase: v.phase,
      moveName: det ? MOVE_TEXT[det]?.text ?? '' : '',
      // Segments end at a count target now, so Sumo hold shows its holds like any move (owner, 2026-11-25).
      count: counting ? String(v.countdownN) : String(v.count),
      countdown: counting,
      timeLeft: det ? `${v.timeLeftS}s` : '',
      defaultCue: det ? DEFAULT_CUE[det] ?? null : null,
      tutorialStep: v.phase === 'tutorial' ? TUTORIAL_STEPS[v.tutorialStepIndex] ?? null : null,
      hint: v.phase === 'stopRequest' || (v.phase === 'tutorial' && TUTORIAL_STEPS[v.tutorialStepIndex]?.shape === 'hands'),
      // The "Go a little lower" imp and its bubble show for 2 s, at most twice per Segment (2026-12-03).
      smallDemons: app.smallDemons.map((d) => d.kind)
        .filter((k) => k !== 'shallow' || (nowMs - (app.shallowAt ?? -Infinity) < SHALLOW_SHOW_MS && (app.shallowShows ?? 0) <= 2)),
      popCount: app.popCount,
      demonKey: app.stop.art.demon,
      demonName: localStop(app.stop).demonName,
      // HUD of mockup v1: Segment number, Segment progress, unit label, the Stop demon's "HP".
      // Stage of mockup v2: the Apprentice, hits, combo, charge ring, small camera window.
      pose: det === 'sumo-hold' ? 'sumo' : 'squat',
      blend: app.blend,
      poseActive: !!app.poseActive,
      combo: comboValue(app.combo, nowMs),
      holdFraction: v.holdFraction,
      pipHidden: app.pipHidden,
      segmentNumber: v.segmentIndex + 1,
      segmentTotal: app.plan.length,
      // Segment bar = progress toward its target; the time label is the 60 s cap.
      segmentFraction: v.target ? Math.min(1, Math.max(0, 1 - v.segmentLeft / v.target)) : det && seg0(v) > 0 ? Math.min(1, 1 - v.timeLeftS / seg0(v)) : 0,
      unitLabel: det ? getUnitLabel(v.count, deps.detectors[det]?.unitName) : '',
      // Demon HP = hits left in the whole Stop ÷ the Stop's total target.
      hp: v.hpMax > 0 ? Math.min(1, v.hp / v.hpMax) : 1,
      restLeftS: v.restLeftS,
      // Game feel v3.
      beatPhase: app.beat && v.phase === 'running' ? beatPhase(app.beat, nowMs) : null,
      beatLabel: app.beat && v.phase === 'running' ? (beatCue(app.beat, nowMs) === 'Down' ? MSG.BEAT_DOWN.text : MSG.BEAT_UP.text) : '',
      lastHit: app.lastHit,
      finisher: app.finisherUntil > 0 && nowMs < app.finisherUntil + 1000 && nowMs >= app.specialUntil,
      // Fight spectacle.
      vs: v.phase === 'intro',
      // The boss Stop's entrance: lanterns out for 0.3 s, a silhouette, then the boss (batch 14).
      bossIntro: v.phase === 'intro' && map.length > 1 && map.indexOf(app.stop) === map.length - 1,
      aura: comboValue(app.combo, nowMs) >= AURA_COMBO,
      playerName: MSG.PLAYER_NAME.text,
      round: nowMs < app.roundUntil ? getRoundFight(app.roundNumber) : '',
      qi: v.qi ?? 0,
      qiMax: v.qiMax ?? 8,
      windup: !!v.windup,
      windupCount: v.windup ? windupCount(v.windupElapsedMs ?? 0) : null,
      phase2: !!v.phase2,
      phase2Banner: nowMs < app.phase2Until,
      special: nowMs < app.specialUntil,
      anchor: nowMs < app.anchorUntil,
      rank: comboRank(comboValue(app.combo, nowMs)),
      fxCounter: app.fx.counter,
      fxProjectile: app.fx.projectile,
      projectileKey: app.stop.art.projectile ?? null,
      demoCoach: app.firstTime && v.phase === 'tutorial' && TUTORIAL_STEPS[v.tutorialStepIndex]?.shape === 'squat',
      lazyImps: v.imps,
      tauntCount: app.tauntCount,
      // The Apprentice's HP (2026-11-29).
      playerHp: app.php ? app.php.hp : PLAYER_HP_MAX,
      playerHpMax: PLAYER_HP_MAX,
      fxPlayerHit: app.fx.playerHit,
      fxHeal: app.fx.heal,
      ko: app.koUntil > 0 && nowMs >= app.koUntil - KO_MS + 600, // after 0.6 s of slow motion
      koSlow: app.koUntil > 0 && nowMs < app.koUntil - KO_MS + 600,
    };
  }

  /**
   * The ONE main instruction (owner, 2026-11-27): the banner at the top centre. Every status hint goes
   * here; while playing it only says what to do now ("Down"/"Up" with the drum, "Rest 10").
   */
  function coach(seg, nowMs = mono()) {
    const s = app.screen;
    const line = (text) => ({ text, distance: 'far' });
    if (s === 'session' && seg) {
      if (seg.phase === 'intro') return line(seg.demonName);
      if (seg.tutorialStep) return MSG[seg.tutorialStep.key];
      if (seg.phase === 'announce') return line(seg.countdown ? seg.count : seg.moveName);
      if (seg.phase === 'rest') return line(getRestBanner(seg.restLeftS ?? 0));
      if (seg.phase === 'stopRequest') return MSG.STOP_REQUEST;
      if (seg.phase === 'outOfFrame' || seg.phase === 'resuming') return line(getCoach() || MSG.PAUSED.text);
      if (seg.round) return line(seg.round);
      if (seg.phase2Banner) return MSG.PHASE_TWO;
      const t = getCoach();
      if (t && nowMs - (app.cueAtMs ?? 0) < CUE_SHOW_MS) return { text: t, distance: getCoachDistance() };
      if (seg.beatLabel) return line(seg.beatLabel);
      return seg.defaultCue ?? line('');
    }
    if (s === 'precheck' || s === 'calibration') return { text: getCoach(), distance: getCoachDistance() };
    if (s === 'starting') return MSG.TAP_ALLOW;
    return { text: '', distance: 'far' };
  }

  function viewModel(nowMs = mono()) {
    const seg = app.screen === 'session' ? segmentView(nowMs) : null;
    return {
      screen: app.screen,
      notice: app.notice,
      stop: app.stop ? { id: app.stop.id, backgroundKey: app.stop.art.background, colour: app.stop.colour } : null,
      fairMap: app.screen === 'fair-map' ? mapView(wall()) : null,
      segment: seg,
      results: app.results ? { ...app.results, cameraOn: deps.camera.isStreaming, holding: app.resultsGesture } : null,
      mapCleared: app.screen === 'map-cleared' ? { stamps: map.map((s) => s.art.stamp) } : null,
      duet: app.screen === 'duet' && app.duo ? duetView(nowMs) : null,
      duetResults: app.screen === 'duet-results' ? app.duoResults : null,
      coach: app.screen === 'duet' && app.duo ? duetBanner(app.duo.view(nowMs), nowMs) : coach(seg, nowMs),
      // Paused or no body in view: dim the stage and show one big "stand 2 m away" card (owner, 2026-11-27).
      positionCard:
        (app.screen === 'session' && !!seg && seg.phase === 'outOfFrame') ||
        ((app.screen === 'precheck' || app.screen === 'calibration') &&
          (getCoach() === MSG.CANT_SEE_KNEES.text || getCoach() === MSG.STEP_BACK_SHOULDERS.text)),
      howto: app.screen === 'howto' ? { stopKey: map[0].art.demon } : null,
      showVideo: app.screen === 'precheck' || app.screen === 'calibration' || app.screen === 'starting',
      debug: !!deps.debug,
    };
  }

  return {
    mount, intent, tick, onPoseFrame, onPoseFrames, viewModel, handleStartTap, map,
    get state() { return app; },
    wantsTwoPoses: () => app.screen === 'duet',
    /**
     * The page's first tap or key (batch 16): iOS allows sound only after a user gesture, so the map
     * ambience was blocked until a Stop's Start tap. Unlock here; the next tick starts the map music.
     */
    audioGesture() {
      if (app.audioUnlocked) return;
      audio.unlock();
      deps.music?.unlock();
      app.audioUnlocked = true;
    },
  };
}
