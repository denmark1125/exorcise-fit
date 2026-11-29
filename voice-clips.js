/**
 * voice-clips.js: the recorded coach voice (owner, 2026-11-28). Replaces browser speech.
 *
 * Files: /voice/<lang>/<id>.mp3 (zh or en), served from public/voice like the art; no other host.
 * - A line plays its clip in the current language. A line without a clip, or whose file is missing
 *   or fails to load, is shown as text only: it never switches to speechSynthesis (no second voice).
 * - Only when no clip can be loaded at all (for example offline) does the old speech voice step in.
 * - One line at a time, the voice-policy rules apply; rep counts ('low') are dropped while something
 *   plays and are interrupted by any new line.
 * - While a clip plays, drums and tones are ducked to 50% (onDuck).
 */
import { MSG } from './messages.js';
import { getLang } from './i18n.js';
import { createPolicy, decide, nextQueued, clearQueue } from './voice-policy.js';

/** messages.js key → clip id (the owner's table). */
export const CLIP_BY_KEY = Object.freeze({
  SESSION_START: 'session_start',
  STEP_BACK: 'step_back',
  CANT_SEE_KNEES: 'cant_see_knees',
  STEP_BACK_KNEES: 'cant_see_knees',
  HOLD_STILL: 'hold_still',
  CALIBRATION_RETRY: 'calib_retry',
  CALIBRATION_GOT_IT: 'calib_done',
  FIRST_SEGMENT_PACE: 'pace',
  TUT_STAND: 'tut_stand',
  TUT_SQUAT: 'tut_squat',
  TUT_STOP: 'tut_stop',
  MOVE_SQUATS: 'move_squats',
  MOVE_SUMO: 'move_sumo',
  GO: 'go',
  GO_LOWER: 'go_lower',
  COUNTER_NOW: 'counter_now', // file pending (owner records it)
  KNEES_OUT: 'knees_out',
  SINK_DOWN: 'sink_down',
  CUE_SUMO: 'sumo_hold',
  LAST_THREE: 'last_three',
  CONVERTED: 'imp_gone',
  DEMON_DOWN: 'demon_down',
  TAUNT: 'taunt',
  COUNTER: 'counter',
  PHASE_TWO: 'phase_two',
  MOVE_LION_BURST: 'lion_burst',
  EXORCISED: 'exorcised',
  WATCH_ME: 'watch_me',
  YOUR_TURN: 'your_turn',
  REST: 'rest',
  PAUSED: 'paused',
  RESUME: 'resume',
  STOP_REQUEST: 'stop_request',
  AUTO_STOP: 'auto_stop',
  STOPPED_ZERO: 'stopped_zero',
  STAMP_NEW: 'stamp_new',
  NEXT_UNLOCKED: 'next_unlocked',
  MAP_CLEARED_TITLE: 'map_cleared',
  // Player HP, K.O., "I got up and moved" (2026-11-29)
  PLAYER_HIT: 'player_hit',
  KO: 'ko',
  BTN_RETRY: 'retry',
  JUST_MOVED_DONE: 'just_moved',
  // Palanquin Duet
  DUO_INTRO: 'duo_intro',
  DUO_NEED_TWO: 'duo_need_two',
  DUO_SYNC: 'duo_sync',
  DUO_TILT: 'duo_tilt',
  DUO_DONE: 'duo_done',
});

/** Game events with their own clips (not tied to one messages.js key). */
export const EVENT_CLIPS = Object.freeze([
  'intro_1', 'intro_2', 'intro_3', 'round_fight', 'countdown',
  'n1', 'n2', 'n3', 'n4', 'n5', 'n6', 'n7', 'n8', 'n9', 'n10', 'n11', 'n12',
  'hit_1', 'hit_2', 'hit_3', 'hit_4', 'cheer_1', 'cheer_2', 'cheer_3',
  'sumo_left_3', 'sumo_left_2', 'sumo_left_1', 'sumo_done',
  'last_one', 'imp_appear', 'rest_end',
]);

export const ALL_CLIP_IDS = Object.freeze([...new Set([...Object.values(CLIP_BY_KEY), ...EVENT_CLIPS])]);
export const SHOUTS = Object.freeze(['hit_1', 'hit_2', 'hit_3', 'hit_4', 'cheer_1', 'cheer_2', 'cheer_3']);

/** Rep count clip: n1 … n12; above 12 no number is said. */
export const repClip = (n) => (Number.isInteger(n) && n >= 1 && n <= 12 ? `n${n}` : null);

export const clipUrl = (id, lang = getLang()) => `/voice/${lang === 'zh-TW' ? 'zh' : 'en'}/${id}.mp3`;

/** The clip of a line: its own `clip`, else the messages.js key whose spoken text it is. */
export function clipForLine(line) {
  if (line.clip !== undefined) return line.clip;
  for (const [key, id] of Object.entries(CLIP_BY_KEY)) {
    const m = MSG[key];
    if (m && line.text && (m.spoken === line.text || m.text === line.text)) return id;
  }
  return null;
}

/** Clips a Stop uses, loaded before it starts (stopNumber 1, 2 or 3). */
export function stopClipIds(stopNumber) {
  return ALL_CLIP_IDS.filter((id) => !/^intro_/.test(id) || id === `intro_${stopNumber}`);
}

/**
 * @param env {
 *   makeAudio(url): { src, preload, play(): Promise, pause(), load(), addEventListener, currentTime },
 *   fallback: a voice.js voice used only when no clip loads at all,
 *   now(), onDuck(on: boolean), setTimeout? }
 */
const SETTLE_MS = 4000;

export function createClipVoice(env) {
  const { makeAudio, fallback, now, onDuck = () => {} } = env;
  const status = new Map(); // url → 'loading' | 'ready' | 'failed'
  const warm = new Map(); // url → preloaded element (kept so the browser keeps the file)
  let player = null; // one shared element, unlocked inside the Start tap
  let policy = createPolicy();
  let playing = null; // the line now playing
  let anyReady = false;
  let failures = 0;

  const clipsDown = () => !anyReady && failures >= 3;

  /** @param onSettled optional: called once when the clip is ready, failed, or after SETTLE_MS */
  function load(url, onSettled) {
    if (status.has(url)) { onSettled?.(); return; }
    status.set(url, 'loading');
    let settled = false;
    const settle = () => { if (!settled) { settled = true; onSettled?.(); } };
    try {
      const a = makeAudio(url);
      a.preload = 'auto';
      a.addEventListener('canplaythrough', () => {
        status.set(url, 'ready');
        anyReady = true;
        settle();
      }, { once: true });
      a.addEventListener('error', () => {
        status.set(url, 'failed');
        failures += 1;
        settle();
      }, { once: true });
      a.load?.();
      warm.set(url, a);
      if (onSettled && !settled) (env.setTimeout ?? setTimeout)(settle, SETTLE_MS); // never stall the queue
    } catch {
      status.set(url, 'failed');
      failures += 1;
      settle();
    }
  }

  // Idle preload (batch 20): the clips of the next Stop are fetched one at a time while the result
  // screen shows, so pressing "Next stop" does not start ~80 media elements at once.
  const idleQueue = [];
  let idleBusy = false;
  const whenIdle = env.idle ?? ((fn) => fn());
  function pumpIdle() {
    if (idleBusy) return;
    const url = idleQueue.shift();
    if (!url) return;
    if (status.has(url)) { pumpIdle(); return; }
    idleBusy = true;
    load(url, () => { idleBusy = false; whenIdle(pumpIdle); });
  }

  function finish() {
    playing = null;
    onDuck(false);
    const r = nextQueued(policy, now());
    policy = r.state;
    if (r.line) start(r.line);
  }

  function start(line) {
    const url = clipUrl(line.clipId);
    if (status.get(url) === 'failed') return finish();
    if (!player) player = makeAudio(url);
    const p = player;
    p.onended = () => { if (playing === line) finish(); };
    p.onerror = () => {
      status.set(url, 'failed');
      failures += 1;
      if (playing === line) finish();
    };
    playing = line;
    onDuck(true);
    try {
      if (p.src !== url) p.src = url;
      p.currentTime = 0;
      const r = p.play();
      if (r && typeof r.then === 'function') {
        r.then(() => { status.set(url, 'ready'); anyReady = true; }, () => { if (playing === line) finish(); });
      }
    } catch {
      finish();
    }
  }

  function stop() {
    try { player?.pause(); } catch { /* ignore */ }
    if (playing) {
      playing = null;
      onDuck(false);
    }
  }

  return {
    get state() { return 'ready'; },
    isAvailable: () => true,
    /** Inside the Start tap: create the shared element so later plays are allowed on iOS. */
    prime() {
      if (!player) player = makeAudio(clipUrl('session_start'));
      fallback?.prime?.();
    },
    preload(ids) {
      for (const id of ids) load(clipUrl(id));
    },
    /** In idle time, one clip at a time, in the given order. A clip needed sooner is loaded by speak(). */
    preloadIdle(ids) {
      for (const id of ids) {
        const url = clipUrl(id);
        if (!status.has(url) && !idleQueue.includes(url)) idleQueue.push(url);
      }
      pumpIdle();
    },
    clipStatus: (id) => status.get(clipUrl(id)) ?? 'idle',
    /** @returns the action taken: 'speak' | 'cancel-then-speak' | 'queue' | 'drop' | 'text-only' | 'fallback' */
    speak(line) {
      if (!line || !line.text && !line.clip) return 'drop';
      const clipId = clipForLine(line);
      if (clipsDown()) return fallback ? (fallback.speak(line), 'fallback') : 'text-only';
      if (!clipId) return 'text-only'; // not in the table: shown on screen only
      const url = clipUrl(clipId);
      if (status.get(url) === 'failed') return 'text-only';
      load(url);
      const item = { ...line, text: line.text || clipId, clipId };
      const busy = playing !== null && playing.priority !== 'low'; // a rep count can always be cut off
      if (item.priority === 'low' && playing !== null) return 'drop';
      const r = decide(policy, item, now(), busy);
      policy = r.state;
      if (r.action === 'speak' || r.action === 'cancel-then-speak') {
        stop();
        start(item);
      }
      return r.action;
    },
    cancel() {
      policy = clearQueue(policy);
      stop();
      fallback?.cancel?.();
    },
  };
}

/** The real clip voice over HTMLAudioElement (Web Audio decoding would need a network API call). */
export function browserClipVoice({ fallback, onDuck }) {
  return createClipVoice({
    makeAudio: (url) => new Audio(url),
    fallback,
    now: () => performance.now(),
    onDuck,
    idle: (fn) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(fn, { timeout: 200 }) : setTimeout(fn, 50)),
  });
}
