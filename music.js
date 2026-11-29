/**
 * music.js: the original "electro temple fair" music (batch 13 v3; docs/sfx-sources.md).
 *
 * The music is the metronome: one bar = one squat. At playbackRate 1 a bar is 3.0 s; the kick on
 * beat 1 (0, 3, 6 ... s) is "Down", the clap on beat 3 (1.5 s into the bar) is "Up". Played with an
 * HTMLAudioElement (streamed, not decoded), routed through a MediaElementAudioSourceNode into a gain
 * for volume and ducking (iOS ignores element.volume). preservesPitch keeps the pitch when the
 * adaptive pace changes the rate.
 */
export const BAR_S = 3.0;
export const RATE_MIN = 0.75;
export const RATE_MAX = 1.25;
export const RATE_STEP = 0.05;
export const TRACK_FOR_STOP = Object.freeze({ 1: 'stop1', 2: 'stop2', 3: 'stop3', duet: 'stop2' });
export const MAP_TRACK = 'map_ambient';
// Mix: rest 40%, map 50%, the coach speaking 35%; base level kept under the coach's voice.
export const MUSIC_BASE = 0.55;
export const REST_LEVEL = 0.4;
export const MAP_LEVEL = 0.5;
export const DUCK_LEVEL_MUSIC = 0.35;
export const FADE_S = 0.5;

/** Bar number and position in the bar (0..1) from the music's media time. */
export function musicClock(currentTime) {
  const t = Math.max(0, currentTime);
  return { bar: Math.floor(t / BAR_S), pos: (t % BAR_S) / BAR_S };
}
/** The drum-guide beat (rhythm.js shape) lined up with the music at wall time nowMs. */
export function beatFromMusic(beat, currentTime, rate, nowMs) {
  const r = rate > 0 ? rate : 1;
  const periodMs = (BAR_S * 1000) / r;
  return { ...beat, startMs: nowMs - (currentTime * 1000) / r, periodMs };
}
/** Next playbackRate toward the player's pace: 3.0 s ÷ pace, within 0.75–1.25, at most 0.05 per bar. */
export function nextRate(current, paceMs) {
  const target = Math.min(RATE_MAX, Math.max(RATE_MIN, (BAR_S * 1000) / paceMs));
  const step = Math.max(-RATE_STEP, Math.min(RATE_STEP, target - current));
  return Math.min(RATE_MAX, Math.max(RATE_MIN, current + step));
}
/** Music gain for the current state. */
export function musicLevel({ rest = false, map = false, ducked = false } = {}) {
  return MUSIC_BASE * (rest ? REST_LEVEL : 1) * (map ? MAP_LEVEL : 1) * (ducked ? DUCK_LEVEL_MUSIC : 1);
}

/**
 * iOS Safari 16.4+: the page's audio session defaults to "auto", which follows the silent switch for
 * Web Audio. "playback" makes Web Audio (the music goes through it) sound with the switch on, like
 * the coach's plain <audio> clips (MDN: Audio Session API, AudioSession.type). Browsers without
 * the API, or that refuse the value, are skipped silently.
 */
export function setPlaybackSession(audioSession) {
  try { if (audioSession && audioSession.type !== 'playback') audioSession.type = 'playback'; } catch { /* unsupported */ }
}

const RECOVER_EVERY_MS = 1000;

/**
 * @param env { getCtx(): AudioContext|null, makeAudio(): HTMLAudioElement, audioSession?: AudioSession }
 */
export function createMusic(env) {
  let el = null; // the track or map ambience
  let jingleEl = null;
  let gain = null;
  let jingleGain = null;
  let track = null;
  let playing = false;
  let lastBar = -1;
  let gamePaused = false; // the Session paused the music on purpose (stepped out of the frame)
  let interrupted = false; // the AudioContext left "running" (call, screen recording, other app)
  let retryPlay = false; // play() was refused: try again on the next tap or segment
  let lastRecoverMs = -Infinity;
  let warmEl = null; // the prefetch element (kept so the browser keeps the download)
  let warmId = null;
  const state = { rest: false, map: false, ducked: false };

  /** An AudioContext that is suspended or interrupted sends no sound even though el.play() worked. */
  function ensureRunning() {
    const ctx = env.getCtx();
    if (!ctx || ctx.state === 'running') return;
    try { Promise.resolve(ctx.resume?.()).catch(() => {}); } catch { /* ignore */ }
  }

  function setup() {
    const ctx = env.getCtx();
    if (el || !ctx) return !!el;
    try {
      ctx.addEventListener?.('statechange', () => {
        if (ctx.state !== 'running') { interrupted = true; return; }
        // Running again: iOS may have paused the element during the interruption; play on (never from 0).
        if (interrupted) {
          interrupted = false;
          if (playing && !gamePaused && el && el.paused) safePlay(el);
        }
      });
      el = env.makeAudio();
      jingleEl = env.makeAudio();
      for (const a of [el, jingleEl]) {
        a.preload = 'auto';
        a.preservesPitch = true;
        a.webkitPreservesPitch = true;
      }
      gain = ctx.createGain();
      jingleGain = ctx.createGain();
      ctx.createMediaElementSource(el).connect(gain);
      ctx.createMediaElementSource(jingleEl).connect(jingleGain);
      gain.connect(ctx.destination);
      jingleGain.connect(ctx.destination);
      jingleGain.gain.setValueAtTime(MUSIC_BASE, ctx.currentTime);
      apply();
    } catch {
      el = null;
    }
    return !!el;
  }
  function apply() {
    const ctx = env.getCtx();
    if (!gain || !ctx) return;
    try { gain.gain.setValueAtTime(musicLevel(state), ctx.currentTime); } catch { /* ignore */ }
  }
  function load(id, loop = false) {
    if (!setup()) return false;
    if (track !== id) {
      el.src = `/music/${id}.mp3`;
      track = id;
    }
    el.loop = loop;
    return true;
  }
  function playFailed(a) {
    const wasPlaying = playing;
    playing = false;
    if (a === el && wasPlaying) retryPlay = true; // not after stop(): playing is already false then
  }
  function safePlay(a) {
    try {
      const p = a.play();
      p?.then?.(() => { if (a === el) retryPlay = false; }, () => playFailed(a));
    } catch { playFailed(a); }
  }
  /** A refused play() (autoplay rules, an interruption) is tried once more from where it is. */
  function retry() {
    if (!retryPlay || !el || playing) return;
    retryPlay = false;
    ensureRunning();
    playing = true;
    safePlay(el);
  }
  return {
    get playing() { return playing; },
    get track() { return track; },
    /** Inside the Start tap (iOS): create the elements and play/pause once so later play() is allowed. */
    unlock() {
      setPlaybackSession(env.audioSession);
      if (!setup()) return;
      for (const a of [el, jingleEl]) {
        try { const p = a.play(); p?.then?.(() => { if (!playing) a.pause(); }, () => {}); a.pause(); } catch { /* ignore */ }
      }
    },
    /** Pick a Stop's track (loads only that one). */
    prepare(id) { load(id); },
    /**
     * Idle prefetch of a track the next Stop will use (batch 20): a spare element that only downloads
     * (no AudioContext, no play), so the browser has the file when prepare() sets the real element.
     */
    warm(id) {
      if (!id || id === warmId) return;
      try {
        warmEl = env.makeAudio();
        warmEl.preload = 'auto';
        warmEl.src = `/music/${id}.mp3`;
        warmEl.load?.();
        warmId = id;
      } catch { warmEl = null; warmId = null; }
    },
    /** A Stop's track from 0 s at rate 1 (after the "1" of the first countdown). */
    start(id) {
      if (!load(id)) return;
      state.map = false;
      state.rest = false;
      apply();
      try { el.currentTime = 0; el.playbackRate = 1; } catch { /* ignore */ }
      lastBar = -1;
      gamePaused = false;
      retryPlay = false;
      ensureRunning();
      playing = true;
      safePlay(el);
    },
    /** The map ambience, looping at 50%. */
    loopMap() {
      if (track === MAP_TRACK && playing) return;
      if (!load(MAP_TRACK, true)) return;
      state.map = true;
      state.rest = false;
      apply();
      ensureRunning();
      playing = true;
      safePlay(el);
    },
    pause() { gamePaused = true; if (el && playing) { try { el.pause(); } catch { /* ignore */ } } },
    resume() { gamePaused = false; if (el && playing) { ensureRunning(); safePlay(el); } },
    setRest(on) {
      state.rest = !!on;
      apply();
      if (!on) retry(); // the next segment: a second chance if play() was refused
    },
    /** Any later tap: wake the AudioContext, retry a refused play(), play on if the element was left paused. */
    onGesture() {
      ensureRunning();
      retry();
      if (playing && !gamePaused && el && el.paused) safePlay(el);
    },
    /** Called every frame: a context that stays interrupted or suspended is resumed, at most once a second. */
    recover(nowMs) {
      if (!el || !playing || gamePaused || nowMs - lastRecoverMs < RECOVER_EVERY_MS) return;
      const ctx = env.getCtx();
      if (!ctx || ctx.state === 'running') return;
      lastRecoverMs = nowMs;
      ensureRunning();
    },
    duck(on) { state.ducked = !!on; apply(); },
    /** Fade out in 0.5 s and stop; then an optional jingle. */
    stop(jingle = null) {
      const ctx = env.getCtx();
      if (el && playing && gain && ctx) {
        try {
          gain.gain.setValueAtTime(gain.gain.value, ctx.currentTime);
          gain.gain.linearRampToValueAtTime(0, ctx.currentTime + FADE_S);
        } catch { /* ignore */ }
        const a = el;
        setTimeout(() => { try { a.pause(); } catch { /* ignore */ } apply(); }, FADE_S * 1000);
      }
      playing = false;
      retryPlay = false;
      gamePaused = false;
      track = track === MAP_TRACK ? null : track;
      if (jingle && jingleEl) {
        jingleEl.src = `/music/${jingle}.mp3`;
        safePlay(jingleEl);
      }
    },
    /** iPhone sometimes leaves the element paused: play on from where it is (never from 0). */
    ensurePlaying(id) {
      if (!el || track !== id || !el.paused) return false;
      playing = true;
      safePlay(el);
      return true;
    },
    /** For the debug panel. */
    status() {
      return el ? { track, paused: el.paused, currentTime: el.currentTime } : { track: null, paused: true, currentTime: 0 };
    },
    /** Media time and rate while a Stop track plays, else null (the game keeps its own clock). */
    clock() {
      if (!el || !playing || state.map || el.paused) return null;
      return { currentTime: el.currentTime, rate: el.playbackRate || 1 };
    },
    /** At a bar boundary only: move the rate toward the player's pace. */
    follow(paceMs) {
      if (!el || !playing || state.map) return;
      const { bar } = musicClock(el.currentTime);
      if (bar === lastBar) return;
      lastBar = bar;
      try { el.playbackRate = nextRate(el.playbackRate || 1, paceMs); } catch { /* ignore */ }
    },
  };
}
