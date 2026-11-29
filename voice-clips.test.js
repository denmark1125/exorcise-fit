// The recorded coach voice (owner, 2026-11-28).
import { describe, it, expect, afterEach } from 'vitest';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ALL_CLIP_IDS, createClipVoice, clipForLine, repClip, clipUrl } from './voice-clips.js';
import { MSG } from './messages.js';
import { setLang } from './i18n.js';
import { bannerFontPx } from './display-layer.js';

const DIR = join(dirname(fileURLToPath(import.meta.url)), 'public', 'voice');
afterEach(() => setLang('en'));

describe('every clip id in the table has a file', () => {
  it('zh: all present (except clips the owner is still recording)', () => {
    const PENDING = ['counter_now']; // 2026-12-01: text shows until the owner adds the file
    const missing = ALL_CLIP_IDS.filter((id) => !PENDING.includes(id) && !existsSync(join(DIR, 'zh', `${id}.mp3`)));
    expect(missing).toEqual([]);
  });
  it('en: missing files only warn (the owner adds them later)', () => {
    const missing = ALL_CLIP_IDS.filter((id) => !existsSync(join(DIR, 'en', `${id}.mp3`)));
    if (missing.length) console.warn(`en voice clips not there yet (${missing.length}): ${missing.join(', ')}`);
    expect(Array.isArray(missing)).toBe(true);
  });
});

/** Fake audio: files in `failing` fire 'error', the others 'canplaythrough'; play() resolves. */
function fakeEnv(failing = () => false) {
  const played = [];
  const fallback = { spoken: [], speak(l) { this.spoken.push(l.text); }, cancel() {}, prime() {} };
  const makeAudio = (url) => {
    const listeners = {};
    const a = {
      src: url,
      currentTime: 0,
      addEventListener: (t, fn) => { listeners[t] = fn; },
      load: () => { const fail = failing(a.src); (fail ? listeners.error : listeners.canplaythrough)?.(); },
      play: () => { played.push(a.src); return Promise.resolve(); },
      pause: () => {},
    };
    return a;
  };
  const v = createClipVoice({ makeAudio, fallback, now: () => 0 });
  return { v, played, fallback };
}

describe('clip voice', () => {
  it('a line plays its clip in the current language', () => {
    setLang('zh-TW');
    const { v, played } = fakeEnv();
    v.preload(['knees_out']);
    expect(v.speak({ text: MSG.KNEES_OUT.spoken, priority: 'critical' })).toBe('speak');
    expect(played).toEqual(['/voice/zh/knees_out.mp3']);
    expect(clipUrl('n3', 'en')).toBe('/voice/en/n3.mp3');
  });

  it('a missing clip, or a line not in the table, is text only: speechSynthesis is never used', () => {
    const { v, played, fallback } = fakeEnv((url) => url.includes('knees_out'));
    v.preload(['session_start', 'knees_out']);
    expect(v.speak({ text: MSG.KNEES_OUT.spoken, priority: 'critical' })).toBe('text-only');
    expect(v.speak({ text: 'Keep going.', priority: 'normal' })).toBe('text-only');
    expect(fallback.spoken).toEqual([]);
    expect(played).toEqual([]);
  });

  it('only when no clip loads at all (offline) does the speech fallback speak', () => {
    const { v, fallback } = fakeEnv(() => true);
    v.preload(['session_start', 'step_back', 'hold_still']);
    expect(v.speak({ text: MSG.STEP_BACK.spoken, priority: 'normal' })).toBe('fallback');
    expect(fallback.spoken).toEqual([MSG.STEP_BACK.spoken]);
  });

  it('rep counts are the lowest priority: dropped while a line plays', () => {
    const { v } = fakeEnv();
    v.speak({ text: MSG.KNEES_OUT.spoken, priority: 'critical' });
    expect(v.speak({ text: '3.', priority: 'low', clip: repClip(3) })).toBe('drop');
    expect(repClip(13)).toBeNull();
    expect(clipForLine({ text: MSG.PAUSED.spoken })).toBe('paused');
  });
});

describe('Chinese banner size', () => {
  it('11 characters on a 390 px phone: one line, at least 28 px; long lines go to two lines, never under 22 px', () => {
    const fs = bannerFontPx(11, 390, 844);
    expect(fs).toBeGreaterThanOrEqual(28);
    expect(fs * 11).toBeLessThanOrEqual(0.88 * 390 + 1);
    expect(bannerFontPx(24, 390, 844)).toBeGreaterThanOrEqual(22);
    expect(bannerFontPx(60, 390, 844)).toBe(22);
  });
});

describe('idle preload (batch 20): one clip at a time', () => {
  /** Fake audio that settles only when the test says so. */
  function slowEnv() {
    const els = [];
    const makeAudio = (url) => {
      const listeners = {};
      const a = { src: url, addEventListener: (t, fn) => { listeners[t] = fn; }, load() { els.push(a); }, play: () => Promise.resolve(), pause() {},
        settle() { listeners.canplaythrough?.(); } };
      return a;
    };
    const queued = [];
    const v = createClipVoice({ makeAudio, fallback: { speak() {}, cancel() {}, prime() {} }, now: () => 0, idle: (fn) => queued.push(fn), setTimeout: () => 0 });
    return { v, els, queued };
  }

  it('preloadIdle starts one element; the next starts only after the first settled and an idle slot', () => {
    const { v, els, queued } = slowEnv();
    v.preloadIdle(['intro_2', 'n1', 'n2']);
    expect(els.map((e) => e.src)).toEqual(['/voice/en/intro_2.mp3']);
    els[0].settle();
    expect(els).toHaveLength(1); // waits for an idle slot
    queued.shift()();
    expect(els).toHaveLength(2);
    expect(els[1].src).toBe('/voice/en/n1.mp3');
  });

  it('preload() still starts everything at once (the first Start needs the key clips now)', () => {
    const { v, els } = slowEnv();
    v.preload(['intro_2', 'n1', 'n2']);
    expect(els).toHaveLength(3);
  });

  it('a clip needed before its turn is loaded on demand by speak()', () => {
    const { v, els } = slowEnv();
    v.preloadIdle(['intro_2', 'n1', 'n2']);
    v.speak({ text: MSG.KNEES_OUT.spoken, priority: 'critical' });
    expect(els.some((e) => e.src.endsWith('/knees_out.mp3'))).toBe(true);
  });

  it('clips already loaded are not queued again', () => {
    const { v, els } = slowEnv();
    v.preload(['n1']);
    v.preloadIdle(['n1']);
    expect(els).toHaveLength(1);
  });
});
