/**
 * tone.js: short sounds generated in code with the Web Audio API (Requirement 17 criteria 3, 4, 7).
 * No audio files and no music. Every recipe is listed in docs/audio-sources.md.
 *
 * Temple-fair sound (boss's test, 2026-11-29: "too electronic"): drums are low sine thuds, hits add a
 * short burst of white noise through a lowpass filter, Perfect is a short low gong. No square or
 * sawtooth waves. A note is either { f, at, len, wave, gain? } or { noise: true, cutoff, at, len, gain? }.
 */
import { TONE_MASTER_GAIN } from './snack-constants.js';

const thud = (f, at, len, gain = 0.9) => ({ f, at, len, wave: 'sine', gain });
const hiss = (cutoff, at, len, gain = 0.5) => ({ noise: true, cutoff, at, len, gain });

export const TONE_RECIPES = Object.freeze({
  count: [thud(320, 0, 0.05, 0.5)], // a soft wood knock (countdown, Stop request); not played per rep any more
  good: [thud(440, 0, 0.08, 0.5), thud(660, 0.06, 0.12, 0.35)],
  bad: [thud(110, 0, 0.18), hiss(500, 0, 0.08, 0.35)],
  converted: [thud(392, 0, 0.08, 0.5), thud(523, 0.07, 0.08, 0.5), thud(659, 0.14, 0.18, 0.45)],
  stamp: [thud(80, 0, 0.3), hiss(1200, 0, 0.05, 0.5)],
  // A hit on the demon: a low drum and a short noise burst.
  hit: [thud(70, 0, 0.16), hiss(900, 0, 0.07, 0.6)],
  // The drum guide: one low drum, nothing high.
  drum: [thud(58, 0, 0.26), thud(87, 0, 0.08, 0.4)],
  // Perfect: a short, low gong (a few partials of a struck metal plate).
  perfect: [thud(196, 0, 0.5, 0.55), thud(294, 0, 0.35, 0.3), thud(415, 0.01, 0.2, 0.2), hiss(2500, 0, 0.03, 0.2)],
  drumroll: [0, 0.06, 0.12, 0.18, 0.24, 0.3, 0.36].map((at, i) => thud(80 + i * 4, at, 0.07, 0.7))
    .concat([thud(60, 0.42, 0.32), hiss(700, 0.42, 0.08, 0.4)]),
  // Fight spectacle.
  windup: [0, 0.12, 0.24, 0.36].map((at, i) => thud(150 + i * 40, at, 0.1, 0.5)),
  counter: [thud(90, 0, 0.15), hiss(1500, 0, 0.05, 0.6), thud(330, 0.04, 0.12, 0.4)],
  whoosh: [hiss(1800, 0, 0.12, 0.45), hiss(600, 0.1, 0.12, 0.4), thud(90, 0.18, 0.12, 0.6)],
  special: [thud(50, 0, 0.9), hiss(800, 0, 0.2, 0.5), ...[0.15, 0.3, 0.45].map((at) => thud(65, at, 0.2, 0.7)), thud(196, 0.6, 0.6, 0.5)],
  roar: [thud(55, 0, 0.6), hiss(300, 0, 0.5, 0.5)],
  finisher: [thud(50, 0, 0.6), hiss(900, 0, 0.12, 0.6), thud(196, 0.1, 0.6, 0.5), thud(294, 0.1, 0.4, 0.3)],
  // The Apprentice is hit, and K.O. (2026-11-29).
  playerhit: [thud(95, 0, 0.14), hiss(400, 0, 0.1, 0.5)],
  ko: [thud(45, 0, 0.9), hiss(300, 0, 0.3, 0.5), thud(65, 0.3, 0.5, 0.7)],
});

/** @param getCtor () => AudioContext constructor or undefined (injected for tests) */
export function createTone(getCtor) {
  let ctx = null;
  let master = null;
  let noiseBuf = null;

  /** One second of white noise, made once and reused. */
  function noise() {
    if (noiseBuf) return noiseBuf;
    const len = ctx.sampleRate ?? 22050;
    noiseBuf = ctx.createBuffer(1, len, len);
    const data = noiseBuf.getChannelData ? noiseBuf.getChannelData(0) : [];
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return noiseBuf;
  }

  return {
    get unlocked() { return ctx !== null; },
    /** Ducking: drums and tones at 50% while the coach's voice clip plays, back to full after. */
    duck(on) {
      if (!ctx || !master) return;
      try {
        master.gain.setValueAtTime(TONE_MASTER_GAIN * (on ? 0.5 : 1), ctx.currentTime);
      } catch {
        // ignore
      }
    },
    /** Inside a tap: create the context, resume it and play one silent sample (iOS unlock). */
    unlock() {
      try {
        if (!ctx) {
          const Ctor = getCtor();
          if (!Ctor) return;
          ctx = new Ctor();
          master = ctx.createGain();
          master.gain.setValueAtTime(TONE_MASTER_GAIN, ctx.currentTime);
          master.connect(ctx.destination);
        }
        ctx.resume?.();
        const buf = ctx.createBuffer(1, 1, 22050);
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.connect(ctx.destination);
        src.start(0);
      } catch {
        // no sound; the Session goes on
      }
    },
    play(name) {
      const recipe = TONE_RECIPES[name];
      if (!ctx || !recipe) return;
      try {
        if (ctx.state !== 'running') ctx.resume?.();
        const t0 = ctx.currentTime;
        for (const n of recipe) {
          const g = ctx.createGain();
          g.gain.setValueAtTime(n.gain ?? 0.9, t0 + n.at);
          g.gain.exponentialRampToValueAtTime(0.001, t0 + n.at + n.len);
          g.connect(master);
          let src;
          if (n.noise) {
            src = ctx.createBufferSource();
            src.buffer = noise();
            const f = ctx.createBiquadFilter ? ctx.createBiquadFilter() : null;
            if (f) {
              f.type = 'lowpass';
              f.frequency.setValueAtTime(n.cutoff, t0 + n.at);
              src.connect(f);
              f.connect(g);
            } else src.connect(g);
          } else {
            src = ctx.createOscillator();
            src.type = n.wave;
            src.frequency.setValueAtTime(n.f, t0 + n.at);
            // A drum falls in pitch as it rings.
            src.frequency.exponentialRampToValueAtTime?.(Math.max(30, n.f * 0.7), t0 + n.at + n.len);
            src.connect(g);
          }
          src.start(t0 + n.at);
          src.stop(t0 + n.at + n.len + 0.02);
        }
      } catch {
        // ignore
      }
    },
  };
}

export const browserTone = () =>
  createTone(() => (typeof window !== 'undefined' ? window.AudioContext || window.webkitAudioContext : undefined));
