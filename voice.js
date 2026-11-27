/**
 * voice.js: the Coach voice, an adapter over the browser's speechSynthesis (Requirements 8, 16).
 *
 * Only speechSynthesis and SpeechSynthesisUtterance, language en-US. No speech recognition, no
 * microphone, no server. Every line goes through voice-policy.js.
 *
 * state: 'ready' | 'silent' | 'missing'
 *   missing: the browser has no speechSynthesis; silent: the first line never started within 3 s,
 *   or two later lines failed in a row. In both cases calls become no-ops and the Session goes on
 *   with on-screen cues and tones.
 */
import { createPolicy, decide, nextQueued, clearQueue } from './voice-policy.js';
import { VOICE_VOLUME, VOICE_START_TIMEOUT_MS } from './snack-constants.js';
import { voiceLang } from './i18n.js';

/**
 * @param env { synth, Utterance, now(), setTimeout, onSilent? }  injected so tests need no browser
 */
export function createVoice(env) {
  const { synth, Utterance, now } = env;
  const later = env.setTimeout ?? ((fn, ms) => setTimeout(fn, ms));
  let state = synth && Utterance ? 'ready' : 'missing';
  let policy = createPolicy();
  let speaking = false;
  let voice = null;
  let started = false;
  let failures = 0;

  // The voice for the current language: en-US, or zh-TW (any zh voice as a fallback).
  let voiceFor = null;
  const pickVoice = () => {
    try {
      const want = voiceLang();
      const all = synth.getVoices?.() ?? [];
      const norm = (l) => String(l ?? '').replace('_', '-');
      voice = all.find((v) => norm(v.lang) === want)
        ?? (want === 'zh-TW' ? all.find((v) => /^zh-(TW|Hant)/i.test(norm(v.lang))) ?? all.find((v) => /^zh/i.test(norm(v.lang))) : null)
        ?? null;
      voiceFor = want;
    } catch {
      voice = null;
    }
  };
  if (state === 'ready') {
    pickVoice();
    synth.addEventListener?.('voiceschanged', pickVoice);
  }

  function goSilent() {
    if (state !== 'ready') return;
    state = 'silent';
    try { synth.cancel(); } catch { /* ignore */ }
    env.onSilent?.();
  }

  function utter(line) {
    const u = new Utterance(line.text);
    if (voiceFor !== voiceLang()) pickVoice(); // the language was switched in the settings
    u.lang = voiceLang();
    u.rate = 1;
    u.volume = VOICE_VOLUME;
    if (voice) u.voice = voice;
    let gotStart = false;
    u.onstart = () => {
      gotStart = true;
      started = true;
      failures = 0;
    };
    u.onend = () => {
      speaking = false;
      drain();
    };
    u.onerror = (ev) => {
      speaking = false;
      const code = ev?.error;
      if (code !== 'canceled' && code !== 'interrupted') {
        failures += 1;
        if (failures >= 2) goSilent();
      }
      drain();
    };
    speaking = true;
    synth.speak(u);
    later(() => {
      if (gotStart || state !== 'ready') return;
      if (!started) goSilent(); // the very first line never started
      else {
        failures += 1;
        if (failures >= 2) goSilent();
      }
    }, VOICE_START_TIMEOUT_MS);
  }

  function drain() {
    if (state !== 'ready' || speaking) return;
    const r = nextQueued(policy, now());
    policy = r.state;
    if (r.line) utter(r.line);
  }

  return {
    get state() { return state; },
    isAvailable: () => state !== 'missing',
    /** Inside the Start tap: clear anything stale, then the first line goes out in the same event. */
    prime() {
      if (state !== 'ready') return;
      try { synth.cancel(); } catch { /* ignore */ }
      speaking = false;
    },
    speak(line) {
      if (state !== 'ready') return 'off';
      const r = decide(policy, line, now(), speaking);
      policy = r.state;
      if (r.action === 'speak') utter(line);
      else if (r.action === 'cancel-then-speak') {
        try { synth.cancel(); } catch { /* ignore */ }
        speaking = false;
        utter(line);
      }
      return r.action;
    },
    cancel() {
      policy = clearQueue(policy);
      speaking = false;
      if (state === 'ready') {
        try { synth.cancel(); } catch { /* ignore */ }
      }
    },
  };
}

/** The real browser voice; it stops speaking when the page goes away. */
export function browserVoice(onSilent) {
  const g = typeof window !== 'undefined' ? window : {};
  const v = createVoice({
    synth: g.speechSynthesis ?? null,
    Utterance: g.SpeechSynthesisUtterance ?? null,
    now: () => performance.now(),
    onSilent,
  });
  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', () => v.cancel());
    window.addEventListener('beforeunload', () => v.cancel());
  }
  return v;
}
