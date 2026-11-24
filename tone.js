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
});

/** @param getCtor () => AudioContext constructor or undefined (injected for tests) */
export function createTone(getCtor) {
  let ctx = null;
  let master = null;
  return {
    get unlocked() { return ctx !== null; },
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
