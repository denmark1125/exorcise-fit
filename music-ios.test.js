// Batch 18 fix 3: the music keeps playing on iOS Safari (fake AudioContext and fake audio elements).
//   A: the silent switch (Audio Session type "playback")
//   B: the AudioContext is interrupted or suspended and must be resumed
//   C: a failed play() is tried again on the next tap or segment
import { describe, it, expect } from 'vitest';
import { createMusic, setPlaybackSession } from './music.js';

const flush = () => new Promise((r) => setTimeout(r, 0));

function makeEnv({ state = 'running', audioSession } = {}) {
  const listeners = [];
  const els = [];
  const ctx = {
    state,
    currentTime: 0,
    destination: {},
    resumeCalls: 0,
    resume() { this.resumeCalls += 1; return Promise.resolve(); },
    addEventListener(type, fn) { if (type === 'statechange') listeners.push(fn); },
    setState(s) { this.state = s; listeners.forEach((f) => f()); },
    createGain: () => ({ gain: { value: 1, setValueAtTime() {}, linearRampToValueAtTime() {} }, connect() {} }),
    createMediaElementSource: () => ({ connect() {} }),
  };
  const makeAudio = () => {
    const el = {
      paused: true, currentTime: 0, playbackRate: 1, playCalls: 0, failPlay: false,
      play() {
        this.playCalls += 1;
        if (this.failPlay) return Promise.reject(new Error('NotAllowedError'));
        this.paused = false;
        return Promise.resolve();
      },
      pause() { this.paused = true; },
    };
    els.push(el);
    return el;
  };
  return { env: { getCtx: () => ctx, makeAudio, audioSession }, ctx, els };
}

describe('A: the iOS silent switch (Audio Session API)', () => {
  it('unlock() sets navigator.audioSession.type to "playback"', () => {
    const audioSession = { type: 'auto' };
    const { env } = makeEnv({ audioSession });
    createMusic(env).unlock();
    expect(audioSession.type).toBe('playback');
  });

  it('a browser without the API, or one that throws, is skipped safely', () => {
    expect(() => createMusic(makeEnv().env).unlock()).not.toThrow();
    const angry = { set type(v) { throw new Error('nope'); } };
    expect(() => createMusic(makeEnv({ audioSession: angry }).env).unlock()).not.toThrow();
    expect(() => setPlaybackSession(undefined)).not.toThrow();
    expect(() => setPlaybackSession(null)).not.toThrow();
  });

  it('setPlaybackSession sets the type once the API exists', () => {
    const s = { type: 'ambient' };
    setPlaybackSession(s);
    expect(s.type).toBe('playback');
  });
});

describe('B: an interrupted or suspended AudioContext is resumed', () => {
  it('start() and loopMap() resume a context that is not running', () => {
    for (const state of ['suspended', 'interrupted']) {
      const a = makeEnv({ state });
      const m = createMusic(a.env);
      m.start('stop1');
      expect(a.ctx.resumeCalls).toBeGreaterThanOrEqual(1);
      const b = makeEnv({ state });
      createMusic(b.env).loopMap();
      expect(b.ctx.resumeCalls).toBeGreaterThanOrEqual(1);
    }
  });

  it('a running context is not resumed needlessly', () => {
    const a = makeEnv({ state: 'running' });
    createMusic(a.env).start('stop1');
    expect(a.ctx.resumeCalls).toBe(0);
  });

  it('after a statechange to interrupted, the next tap resumes the context', () => {
    const a = makeEnv();
    const m = createMusic(a.env);
    m.start('stop1');
    a.ctx.setState('interrupted');
    const before = a.ctx.resumeCalls;
    m.onGesture();
    expect(a.ctx.resumeCalls).toBeGreaterThan(before);
  });

  it('while the music plays, recover() resumes a context that stays interrupted (at most once a second)', () => {
    const a = makeEnv();
    const m = createMusic(a.env);
    m.start('stop1');
    a.ctx.setState('interrupted');
    const before = a.ctx.resumeCalls;
    m.recover(10000);
    m.recover(10300); // too soon
    expect(a.ctx.resumeCalls).toBe(before + 1);
    m.recover(11500);
    expect(a.ctx.resumeCalls).toBe(before + 2);
  });

  it('when the context runs again and the element was left paused, the music plays on', () => {
    const a = makeEnv();
    const m = createMusic(a.env);
    m.start('stop1');
    const el = a.els[0];
    a.ctx.setState('interrupted');
    el.paused = true; // iOS paused it during the interruption
    const plays = el.playCalls;
    a.ctx.setState('running');
    expect(el.playCalls).toBe(plays + 1);
  });

  it('a Session pause is not undone by the context running again', () => {
    const a = makeEnv();
    const m = createMusic(a.env);
    m.start('stop1');
    const el = a.els[0];
    m.pause();
    a.ctx.setState('interrupted');
    a.ctx.setState('running');
    expect(el.paused).toBe(true);
  });
});

describe('C: a failed play() is tried again', () => {
  it('start() fails, then the next tap plays the track', async () => {
    const a = makeEnv();
    const m = createMusic(a.env);
    a.els.length = 0;
    m.prepare('stop1'); // creates the elements
    const el = a.els[0];
    el.failPlay = true;
    m.start('stop1');
    await flush();
    expect(m.playing).toBe(false);
    el.failPlay = false;
    m.onGesture();
    await flush();
    expect(m.playing).toBe(true);
    expect(el.paused).toBe(false);
  });

  it('the next segment (setRest(false)) tries again too', async () => {
    const a = makeEnv();
    const m = createMusic(a.env);
    m.prepare('stop1');
    const el = a.els[0];
    el.failPlay = true;
    m.start('stop1');
    await flush();
    el.failPlay = false;
    m.setRest(false);
    await flush();
    expect(el.paused).toBe(false);
    expect(m.playing).toBe(true);
  });

  it('nothing is replayed after stop()', async () => {
    const a = makeEnv();
    const m = createMusic(a.env);
    m.prepare('stop1');
    const el = a.els[0];
    el.failPlay = true;
    m.start('stop1');
    await flush();
    m.stop();
    el.failPlay = false;
    const plays = el.playCalls;
    m.onGesture();
    await flush();
    expect(el.playCalls).toBe(plays);
    expect(m.playing).toBe(false);
  });
});

describe('warm(): idle prefetch of the next Stop track (batch 20)', () => {
  it('creates a spare element that only downloads: no play, no AudioContext routing', () => {
    const a = makeEnv();
    let routed = 0;
    a.ctx.createMediaElementSource = () => { routed += 1; return { connect() {} }; };
    const m = createMusic(a.env);
    m.warm('stop2');
    expect(a.els).toHaveLength(1);
    expect(a.els[0].src).toBe('/music/stop2.mp3');
    expect(a.els[0].preload).toBe('auto');
    expect(a.els[0].playCalls).toBe(0);
    expect(routed).toBe(0);
    expect(m.playing).toBe(false);
  });

  it('the same track is not warmed twice', () => {
    const a = makeEnv();
    const m = createMusic(a.env);
    m.warm('stop2');
    m.warm('stop2');
    expect(a.els).toHaveLength(1);
  });
});
