/**
 * tone.js: short sounds generated in code with the Web Audio API (Requirement 17 criteria 3, 4, 7).
 * No audio files and no music. Every recipe is listed in docs/audio-sources.md.
 */
import { TONE_MASTER_GAIN } from './snack-constants.js';

/** Each sound: notes of { f: frequency Hz, at: start offset s, len: length s, wave }. */
export const TONE_RECIPES = Object.freeze({
  count: [{ f: 880, at: 0, len: 0.08, wave: 'square' }],
  good: [{ f: 660, at: 0, len: 0.09, wave: 'triangle' }, { f: 990, at: 0.08, len: 0.12, wave: 'triangle' }],
  bad: [{ f: 220, at: 0, len: 0.18, wave: 'sawtooth' }],
  converted: [
    { f: 523, at: 0, len: 0.08, wave: 'triangle' },
    { f: 659, at: 0.07, len: 0.08, wave: 'triangle' },
    { f: 784, at: 0.14, len: 0.16, wave: 'triangle' },
  ],
  stamp: [{ f: 110, at: 0, len: 0.25, wave: 'sine' }, { f: 1320, at: 0.02, len: 0.06, wave: 'square' }],
  // A hit on the demon (mockup v2): a low thud plus a short high swish.
  hit: [{ f: 140, at: 0, len: 0.12, wave: 'square' }, { f: 1760, at: 0.01, len: 0.05, wave: 'sawtooth' }],
  // Game feel v3: the drum guide beat, a Perfect chime, a combo drum roll and the finisher burst.
  drum: [{ f: 82, at: 0, len: 0.22, wave: 'sine' }, { f: 165, at: 0, len: 0.06, wave: 'triangle' }],
  perfect: [{ f: 988, at: 0, len: 0.08, wave: 'triangle' }, { f: 1319, at: 0.06, len: 0.14, wave: 'triangle' }],
  drumroll: [0, 0.06, 0.12, 0.18, 0.24, 0.3, 0.36].map((at, i) => ({ f: 90 + i * 6, at, len: 0.07, wave: 'sine' }))
    .concat([{ f: 70, at: 0.42, len: 0.3, wave: 'sine' }]),
  // Fight spectacle: the demon's wind-up, a Counter, a projectile whoosh, the special move, the boss roar.
  windup: [0, 0.1, 0.2, 0.3, 0.4].map((at, i) => ({ f: 220 + i * 70, at, len: 0.09, wave: 'sawtooth' })),
  counter: [{ f: 1568, at: 0, len: 0.05, wave: 'square' }, { f: 784, at: 0.04, len: 0.12, wave: 'triangle' }, { f: 120, at: 0, len: 0.15, wave: 'square' }],
  whoosh: [{ f: 600, at: 0, len: 0.08, wave: 'sawtooth' }, { f: 300, at: 0.07, len: 0.1, wave: 'sawtooth' }, { f: 150, at: 0.15, len: 0.12, wave: 'sine' }],
  special: [
    { f: 55, at: 0, len: 0.9, wave: 'sine' },
    ...[0.1, 0.2, 0.3, 0.4, 0.5].map((at, i) => ({ f: 330 * 2 ** (i / 4), at, len: 0.12, wave: 'triangle' })),
    { f: 1319, at: 0.65, len: 0.35, wave: 'triangle' },
  ],
  roar: [{ f: 70, at: 0, len: 0.6, wave: 'sawtooth' }, { f: 95, at: 0.05, len: 0.5, wave: 'sawtooth' }],
  finisher: [
    { f: 60, at: 0, len: 0.5, wave: 'sine' },
    { f: 523, at: 0.05, len: 0.12, wave: 'triangle' },
    { f: 784, at: 0.15, len: 0.12, wave: 'triangle' },
    { f: 1047, at: 0.25, len: 0.3, wave: 'triangle' },
  ],
});

/** @param getCtor () => AudioContext constructor or undefined (injected for tests) */
export function createTone(getCtor) {
  let ctx = null;
  let master = null;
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
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = n.wave;
          osc.frequency.setValueAtTime(n.f, t0 + n.at);
          g.gain.setValueAtTime(0.9, t0 + n.at);
          g.gain.exponentialRampToValueAtTime(0.001, t0 + n.at + n.len);
          osc.connect(g);
          g.connect(master);
          osc.start(t0 + n.at);
          osc.stop(t0 + n.at + n.len + 0.02);
        }
      } catch {
        // ignore
      }
    },
  };
}

export const browserTone = () =>
  createTone(() => (typeof window !== 'undefined' ? window.AudioContext || window.webkitAudioContext : undefined));
