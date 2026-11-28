// Batch 13 v3: recorded instruments and the music as the metronome.
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { musicClock, beatFromMusic, nextRate, musicLevel, createMusic, RATE_MIN, RATE_MAX, MUSIC_BASE } from './music.js';
import { createSfx, SFX_NAMES, SFX_FOR } from './sfx.js';
import { playTone } from './audio-director.js';
import { createBeat, beatPhase, beatIndex } from './rhythm.js';

describe('the music is the metronome', () => {
  it('bar and position come from the media time: one bar = 3.0 s', () => {
    expect(musicClock(0)).toEqual({ bar: 0, pos: 0 });
    expect(musicClock(7.5)).toEqual({ bar: 2, pos: 0.5 }); // the clap ("Up") of bar 3
    expect(musicClock(9)).toMatchObject({ bar: 3 });
  });
  it('the drum guide follows the media time (fake currentTime): Down on the kick, Up on the clap', () => {
    const now = 100000;
    for (const [ct, rate] of [[6, 1], [7.5, 1], [4.2, 1.2], [10.65, 0.8]]) {
      const beat = beatFromMusic(createBeat(0), ct, rate, now);
      const { bar, pos } = musicClock(ct);
      expect(beatIndex(beat, now)).toBe(bar);
      expect(beatPhase(beat, now)).toBeCloseTo(pos, 6);
      expect(beat.periodMs).toBeCloseTo(3000 / rate, 6);
    }
  });
  it('Property: the rate stays in 0.75–1.25 and moves at most 0.05 per bar', () => {
    fc.assert(fc.property(fc.double({ min: RATE_MIN, max: RATE_MAX, noNaN: true }), fc.integer({ min: 500, max: 9000 }), (r, pace) => {
      const n = nextRate(r, pace);
      expect(n).toBeGreaterThanOrEqual(RATE_MIN);
      expect(n).toBeLessThanOrEqual(RATE_MAX);
      expect(Math.abs(n - r)).toBeLessThanOrEqual(0.05 + 1e-9);
    }));
  });
  it('the rate changes only at a bar boundary', () => {
    const el = { currentTime: 0.5, playbackRate: 1, paused: false, play: () => Promise.resolve(), pause() {} };
    const ctx = { currentTime: 0, destination: {}, createGain: () => ({ gain: { setValueAtTime() {}, linearRampToValueAtTime() {} }, connect() {} }),
      createMediaElementSource: () => ({ connect() {} }) };
    const m = createMusic({ getCtx: () => ctx, makeAudio: () => el });
    m.start('stop1');
    el.currentTime = 0.5;
    m.follow(2000); // first bar seen: may change once
    const r1 = el.playbackRate;
    el.currentTime = 2.9;
    m.follow(2000); // same bar: no change
    expect(el.playbackRate).toBe(r1);
    el.currentTime = 3.1;
    m.follow(2000); // next bar: one more step
    expect(el.playbackRate).toBeCloseTo(r1 + 0.05, 6);
  });
  it('mix: rest 40%, the coach speaking 35%, map 50%', () => {
    expect(musicLevel({ rest: true }) / MUSIC_BASE).toBeCloseTo(0.4);
    expect(musicLevel({ ducked: true }) / MUSIC_BASE).toBeCloseTo(0.35);
    expect(musicLevel({ map: true }) / MUSIC_BASE).toBeCloseTo(0.5);
    expect(musicLevel()).toBe(MUSIC_BASE);
  });
});

describe('recorded sounds, with the synth as fallback', () => {
  it('all 9 files are in the preload list and every mapped sound is one of them', async () => {
    expect(SFX_NAMES).toHaveLength(9);
    const urls = [];
    const ctx = { decodeAudioData: () => Promise.reject(new Error('x')) };
    createSfx({ getCtx: () => ctx, load: (u) => { urls.push(u); return Promise.resolve(new ArrayBuffer(1)); } }).preload();
    await new Promise((r) => setTimeout(r, 0));
    expect(urls).toEqual(SFX_NAMES.map((n) => `/sfx/${n}.mp3`));
    for (const parts of Object.values(SFX_FOR)) for (const [n] of parts) expect(SFX_NAMES).toContain(n);
  });
  it('a sound that failed to load plays the synthesised tone instead', async () => {
    const played = [];
    const ctx = { decodeAudioData: () => Promise.reject(new Error('decode failed')) };
    const sfx = createSfx({ getCtx: () => ctx, load: () => Promise.reject(new Error('404')) });
    sfx.preload();
    await new Promise((r) => setTimeout(r, 0));
    const tone = { play: (n) => played.push(n) };
    expect(playTone('drum', { tone, sfx })).toBe('synth');
    expect(playTone('windupGo', { tone, sfx })).toBe('synth');
    expect(played).toEqual(['drum', 'counter']);
  });
  it('loaded: the recorded sound plays; the guide drums at 50% while music plays', async () => {
    const gains = [];
    const ctx = {
      currentTime: 0, destination: {},
      decodeAudioData: () => Promise.resolve({}),
      createBufferSource: () => ({ connect() {}, start() {} }),
      createGain: () => ({ gain: { setValueAtTime: (v) => gains.push(v) }, connect() {} }),
    };
    const sfx = createSfx({ getCtx: () => ctx, load: () => Promise.resolve(new ArrayBuffer(1)) });
    sfx.preload();
    await new Promise((r) => setTimeout(r, 0));
    const tone = { play: () => { throw new Error('synth should not play'); } };
    expect(playTone('drum', { tone, sfx, musicPlaying: () => true })).toBe('sfx');
    expect(gains).toEqual([0.5, 0.35]); // drum_down 100% and block 70%, both × 50%
  });
});
