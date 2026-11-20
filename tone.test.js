import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createTone, TONE_RECIPES } from './tone.js';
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
