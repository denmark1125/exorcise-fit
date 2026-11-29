/**
 * tone.js: short sounds generated in code with the Web Audio API (Requirement 17 criteria 3, 4, 7).
 * No audio files and no music. Every recipe is listed in docs/audio-sources.md.
 *
 * Temple-fair sound (boss's test, 2026-11-29: "too electronic"): drums are low sine thuds, hits add a
 * short burst of white noise through a lowpass filter, Perfect is a short low gong. No square or
 * sawtooth waves. A note is either { f, at, len, wave, gain? } or { noise: true, cutoff, at, len, gain? }.
 */
import { TONE_MASTER_GAIN } from './snack-constants.js';

export const DUCK_LEVEL = 0.8; // 2026-11-28: the guide drum must stay audible under the coach's voice
export const BGM_DUCK_LEVEL = 0.35; // batch 13: the music drops to 35% while the coach speaks
export const BGM_GAIN = TONE_MASTER_GAIN * 0.5; // the music stays well under the coach's voice
/** Gains while the coach's clip plays (on) or not: effects and drum guide 80%, music 35%. */
export const duckGains = (on) => ({ sfx: on ? DUCK_LEVEL : 1, bgm: on ? BGM_DUCK_LEVEL : 1 });
const thud = (f, at, len, gain = 0.9) => ({ f, at, len, wave: 'sine', gain });
const hiss = (cutoff, at, len, gain = 0.5) => ({ noise: true, cutoff, at, len, gain });
// A short wooden knock (temple woodblock): a triangle wave, too short to sound electronic.
const knock = (f, at, len, gain = 0.6) => ({ f, at, len, wave: 'triangle', gain });
// A ringing metal partial (gong): keeps its pitch (the lowpass flag turns off the drum pitch fall).
const ring = (f, at, len, gain = 0.4) => ({ f, at, len, wave: 'sine', gain, lowpass: 8000 });
// Firecrackers: n short bright noise bursts at uneven gaps, each with a small crack above 150 Hz.
const firecrackers = (at0, n) => Array.from({ length: n }, (_, i) => at0 + i * 0.055 + (i % 3) * 0.012)
  .flatMap((at) => [hiss(7000, at, 0.025, 0.55), knock(900 + (at * 1000) % 300, at, 0.015, 0.25)]);

export const TONE_RECIPES = Object.freeze({
  count: [thud(320, 0, 0.05, 0.5)], // a soft wood knock (countdown, Stop request); not played per rep any more
  good: [thud(440, 0, 0.08, 0.5), thud(660, 0.06, 0.12, 0.35)],
  bad: [thud(110, 0, 0.18), hiss(500, 0, 0.08, 0.35)],
  converted: [thud(392, 0, 0.08, 0.5), thud(523, 0.07, 0.08, 0.5), thud(659, 0.14, 0.18, 0.45)],
  // Stamp (batch 13): a wooden stamp "kok" on paper.
  stamp: [thud(240, 0, 0.12, 0.8), knock(1200, 0, 0.03, 0.6), hiss(1200, 0, 0.04, 0.4)],
  // 2026-11-28 (boss's iPhone): phone speakers play almost nothing under ~200 Hz, so the 58/87 Hz drum
  // was silent. Every drum now has a body above 150 Hz plus a 1–2 kHz wood knock ("dong" + "kok");
  // the old low tone stays only as a quiet floor.
  // A hit on the demon: drum body, a low floor and a short noise burst.
  hit: [thud(180, 0, 0.14, 0.8), thud(70, 0, 0.16, 0.4), hiss(900, 0, 0.07, 0.6)],
  // The drum guide, "Down": a falling 200 Hz drum body + a 1.5 kHz wood knock (30 ms).
  drum: [thud(200, 0, 0.2, 0.95), knock(1500, 0, 0.03, 0.7), thud(70, 0, 0.18, 0.3)],
  // The drum guide, "Up": the same sound, quieter and higher, so Down and Up are easy to tell apart.
  drumUp: [thud(260, 0, 0.14, 0.55), knock(1900, 0, 0.03, 0.45)],
  // Perfect (batch 13): a gong "ching" (metal partials that keep their pitch) and a short rising note.
  perfect: [ring(620, 0, 0.45, 0.45), ring(930, 0, 0.35, 0.3), ring(1410, 0.005, 0.25, 0.2), hiss(6000, 0, 0.04, 0.25),
    { ...ring(780, 0.08, 0.18, 0.25), rise: 1.5 }],
  // Combo 5 / 10 (batch 13): firecrackers, 7 short bright noise bursts, over a drum.
  drumroll: [thud(190, 0, 0.2, 0.6), ...firecrackers(0.02, 7)],
  // Fight spectacle.
  windup: [0, 0.12, 0.24, 0.36].map((at, i) => thud(150 + i * 40, at, 0.1, 0.5)),
  counter: [thud(90, 0, 0.15), hiss(1500, 0, 0.05, 0.6), thud(330, 0.04, 0.12, 0.4)],
  whoosh: [hiss(1800, 0, 0.12, 0.45), hiss(600, 0.1, 0.12, 0.4), thud(90, 0.18, 0.12, 0.6)],
  special: [thud(50, 0, 0.9), hiss(800, 0, 0.2, 0.5), ...[0.15, 0.3, 0.45].map((at) => thud(65, at, 0.2, 0.7)), thud(196, 0.6, 0.6, 0.5)],
  roar: [thud(55, 0, 0.6), hiss(300, 0, 0.5, 0.5)],
  // Exorcised (batch 13): a big gong and firecrackers.
  finisher: [ring(330, 0, 1.2, 0.5), ring(495, 0, 0.9, 0.35), ring(742, 0, 0.6, 0.2), thud(180, 0, 0.4, 0.5), thud(60, 0, 0.5, 0.2),
    ...firecrackers(0.25, 8)],
  // The Apprentice is hit (batch 13): a dull, low but phone-audible thump, not harsh.
  playerhit: [thud(170, 0, 0.16, 0.7), thud(85, 0, 0.18, 0.3), hiss(400, 0, 0.08, 0.35)],
  ko: [thud(45, 0, 0.9), hiss(300, 0, 0.3, 0.5), thud(65, 0.3, 0.5, 0.7)],
});

/** @param getCtor () => AudioContext constructor or undefined (injected for tests) */
export function createTone(getCtor) {
  let ctx = null;
  let master = null;
  let noiseBuf = null;
  let bgmBus = null; // background music, its own gain (batch 13)
  let ducked = false;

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
    /** The shared AudioContext (recorded sounds and music use it too), or null before unlock. */
    get context() { return ctx; },
    /** Ducking: drums and tones at 80% (was 50%) while the coach's voice clip plays, so the guide drum stays audible. */
    duck(on) {
      ducked = !!on;
      if (!ctx || !master) return;
      try {
        const g = duckGains(on);
        master.gain.setValueAtTime(TONE_MASTER_GAIN * g.sfx, ctx.currentTime);
        bgmBus?.gain.setValueAtTime(BGM_GAIN * g.bgm, ctx.currentTime); // the music drops to 35%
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
      this.playNotes(TONE_RECIPES[name], false);
    },
    /** One step of the background music (bgm.js notes) on its own, quieter bus. */
    bgm(notes) {
      this.playNotes(notes, true);
    },
    /** Notes in the recipe format; bgm = true routes them to the music bus. */
    playNotes(recipe, bgm) {
      if (!ctx || !recipe || !recipe.length) return;
      try {
        if (ctx.state !== 'running') ctx.resume?.();
        if (bgm && !bgmBus) {
          bgmBus = ctx.createGain();
          bgmBus.gain.setValueAtTime(BGM_GAIN * (ducked ? BGM_DUCK_LEVEL : 1), ctx.currentTime);
          bgmBus.connect(ctx.destination);
        }
        const t0 = ctx.currentTime;
        for (const n of recipe) {
          const g = ctx.createGain();
          g.gain.setValueAtTime(n.gain ?? 0.9, t0 + n.at);
          g.gain.exponentialRampToValueAtTime(0.001, t0 + n.at + n.len);
          let out = g;
          if (n.lowpass && ctx.createBiquadFilter) {
            // Suona / flute colour: a lowpass on the triangle or square wave.
            const lp = ctx.createBiquadFilter();
            lp.type = 'lowpass';
            lp.frequency.setValueAtTime(n.lowpass, t0 + n.at);
            g.connect(lp);
            out = lp;
          }
          out.connect(bgm ? bgmBus : master);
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
            // A drum falls in pitch as it rings; melody notes (with a lowpass) keep their pitch.
            if (!n.lowpass) src.frequency.exponentialRampToValueAtTime?.(Math.max(30, n.f * 0.7), t0 + n.at + n.len);
            // A rising note (Perfect "ching" + short rise).
            if (n.rise) src.frequency.exponentialRampToValueAtTime?.(n.f * n.rise, t0 + n.at + n.len);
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
