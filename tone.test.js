import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createTone, TONE_RECIPES, DUCK_LEVEL } from './tone.js';

describe('phone speakers can play the drums (boss test 2026-11-28)', () => {
  const tonal = (r) => r.filter((n) => !n.noise);
  // Energy ~ gain² × length, per partial.
  const energy = (notes) => notes.reduce((s, n) => s + n.gain * n.gain * n.len, 0);
  for (const name of ['drum', 'drumUp', 'hit', 'drumroll']) {
    it(`${name}: most of its tonal energy is at 150 Hz or above`, () => {
      const notes = tonal(TONE_RECIPES[name]);
      expect(energy(notes.filter((n) => n.f >= 150))).toBeGreaterThan(energy(notes.filter((n) => n.f < 150)));
    });
  }
  it('"Down" and "Up" sound different: Up is higher and quieter; both have a 1–2 kHz knock', () => {
    const body = (r) => tonal(r).filter((n) => n.f >= 150 && n.f < 1000)[0];
    const knockOf = (r) => tonal(r).find((n) => n.f >= 1000 && n.f <= 2000 && n.len <= 0.03);
    expect(body(TONE_RECIPES.drumUp).f).toBeGreaterThan(body(TONE_RECIPES.drum).f);
    expect(body(TONE_RECIPES.drumUp).gain).toBeLessThan(body(TONE_RECIPES.drum).gain);
    expect(knockOf(TONE_RECIPES.drum)).toBeTruthy();
    expect(knockOf(TONE_RECIPES.drumUp)).toBeTruthy();
  });
  it('the coach voice ducks the drums only to 80%', () => {
    expect(DUCK_LEVEL).toBe(0.8);
  });
});
import { TONE_MASTER_GAIN, VOICE_VOLUME } from './snack-constants.js';

function fakeCtx() {
  const log = [];
  const param = () => ({ setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} });
  class Ctx {
    constructor() { this.state = 'running'; this.currentTime = 0; this.destination = {}; log.push('new'); }
    resume() { log.push('resume'); }
    createGain() { return { gain: param(), connect: () => {} }; }
    createOscillator() { return { frequency: param(), connect: () => {}, start: () => log.push('osc'), stop: () => {} }; }
    createBuffer() { return {}; }
    createBufferSource() { return { connect: () => {}, start: () => log.push('silent') }; }
  }
  return { Ctx, log };
}

describe('tones (Requirement 17 criteria 4, 5, 7)', () => {
  it('nothing plays before unlock; unlock resumes and plays a silent sample', () => {
    const f = fakeCtx();
    const t = createTone(() => f.Ctx);
    t.play('count');
    expect(f.log).toEqual([]);
    t.unlock();
    expect(f.log).toEqual(['new', 'resume', 'silent']);
    t.play('good');
    expect(f.log.filter((l) => l === 'osc').length).toBe(TONE_RECIPES.good.length);
  });

  it('tones are never louder than the voice', () => {
    expect(TONE_MASTER_GAIN).toBeLessThanOrEqual(VOICE_VOLUME);
  });

  it('every tone is listed in docs/audio-sources.md as generated in code', () => {
    const doc = readFileSync(new URL('./docs/audio-sources.md', import.meta.url), 'utf8');
    for (const name of Object.keys(TONE_RECIPES)) {
      expect(doc).toMatch(new RegExp(`\\|\\s*\`${name}\`\\s*\\|[^\\n]*generated in code, no external file`));
    }
  });
});
