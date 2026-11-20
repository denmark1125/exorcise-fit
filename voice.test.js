import { describe, it, expect } from 'vitest';
import { createVoice } from './voice.js';

function fakeSynth({ starts = true } = {}) {
  const spoken = [];
  const synth = {
    cancelled: 0,
    speak(u) { spoken.push(u); if (starts) u.onstart?.(); },
    cancel() { this.cancelled += 1; },
    getVoices: () => [{ lang: 'en-GB' }, { lang: 'en-US', name: 'US' }],
  };
  function Utterance(text) { this.text = text; }
  return { synth, Utterance, spoken };
}

describe('Voice adapter (Requirements 8, 16.1)', () => {
  it('speaks with en-US, rate 1, full volume and the en-US voice', () => {
    const f = fakeSynth();
    const timers = [];
    const v = createVoice({ synth: f.synth, Utterance: f.Utterance, now: () => 0, setTimeout: (fn) => timers.push(fn) });
    v.speak({ text: "Let's go.", priority: 'normal' });
    expect(f.spoken[0]).toMatchObject({ text: "Let's go.", lang: 'en-US', rate: 1, volume: 1 });
    expect(f.spoken[0].voice.name).toBe('US');
  });

  it('missing speechSynthesis: state missing, calls are no-ops', () => {
    const v = createVoice({ synth: null, Utterance: null, now: () => 0 });
    expect(v.state).toBe('missing');
    expect(v.isAvailable()).toBe(false);
    expect(v.speak({ text: 'x', priority: 'normal' })).toBe('off');
  });

  it('the first line never starts within 3 s: silent, onSilent called once', () => {
    const f = fakeSynth({ starts: false });
    const timers = [];
    let silent = 0;
    const v = createVoice({ synth: f.synth, Utterance: f.Utterance, now: () => 0, setTimeout: (fn) => timers.push(fn), onSilent: () => silent++ });
    v.speak({ text: 'Hello.', priority: 'normal' });
    timers.forEach((fn) => fn());
    expect(v.state).toBe('silent');
    expect(silent).toBe(1);
    expect(v.speak({ text: 'Again.', priority: 'normal' })).toBe('off');
  });

  it('a normal line while speaking waits, then plays on end', () => {
    const f = fakeSynth();
    const v = createVoice({ synth: f.synth, Utterance: f.Utterance, now: () => 0, setTimeout: () => {} });
    v.speak({ text: 'one', priority: 'normal' });
    expect(v.speak({ text: 'two', priority: 'normal' })).toBe('queue');
    f.spoken[0].onend();
    expect(f.spoken.map((u) => u.text)).toEqual(['one', 'two']);
  });
});
