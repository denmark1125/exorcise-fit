// snack-app.test.js: the screen flow with fake camera, storage, model and pipeline.
// Validates: Requirements 1.1, 8.1-8.3, 20.8-20.10, 21.7-21.9, 23
import { describe, it, expect, beforeEach } from 'vitest';
import { createSnackApp, buildResults, resultSentence, duetResultTitle } from './snack-app.js';
import { DUET_SYNC_GOAL } from './duo.js';
import { createStorage, KEY_DEMON } from './storage.js';
import { setCoach } from './status-bus.js';
import { SquatDetector } from './squat-detector.js';
import { RepCounter } from './rep-counter.js';
import { MSG } from './messages.js';

const VISIBLE = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 1 }));

function memoryBackend() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

/** A detector that counts one clean Unit per second of frames. */
function fakeSquats(everyMs = 1000) {
  let count = 0;
  let next = 0;
  return {
    id: 'squats',
    unitName: { one: 'squat', many: 'squats' },
    reset(now) { count = 0; next = now + everyMs; },
    onFrame({ nowMs }) {
      if (everyMs > 0 && nowMs >= next) { next = nowMs + everyMs; count += 1; return [{ type: 'unit', move: 'squat', clean: true, index: count }]; }
      return [];
    },
    missing: (lm) => (lm.length >= 27 ? null : 'knees'),
    abort() {},
    view: () => ({ count }),
  };
}

function setup({ everyMs = 1000, cameraFails = null, howto = false, extra = {} } = {}) {
  const log = [];
  let t = 0;
  const camera = {
    streaming: false,
    state: 'pending',
    get isStreaming() { return this.streaming; },
    start() {
      log.push('camera.start');
      if (cameraFails) { this.state = cameraFails; return Promise.reject(new Error('x')); }
      this.streaming = true;
      this.state = 'granted';
      return Promise.resolve();
    },
    stop() { log.push('camera.stop'); this.streaming = false; },
  };
  // A phase controller whose Pre-Check and Calibration pass immediately.
  const phase = {
    currentPhase: 'loading',
    baseline: null,
    advance(p) { this.currentPhase = p; },
    reset() { this.currentPhase = 'loading'; },
    onFrame() {
      if (this.currentPhase === 'precheck') this.currentPhase = 'calibration';
      else if (this.currentPhase === 'calibration') { this.baseline = { standingHipKneeDistance: 0.25 }; this.currentPhase = 'counting'; }
    },
  };
  const audio = {
    unlock: () => log.push('audio.unlock'),
    say: (text) => log.push(`say:${text}`),
    cues: (e) => log.push(`cue:${e.type}`),
    cancel: () => {},
    isAvailable: () => true,
  };
  const storage = createStorage(memoryBackend(), { clock: () => 1_800_000_000_000 });
  const app = createSnackApp({
    storage,
    camera,
    loader: { load: () => Promise.resolve({}) },
    phase,
    resetPipeline: () => log.push('reset'),
    howto,
    navLanguage: 'en-US',
    ...extra,
    detectors: extra.detectors ?? { squats: fakeSquats(everyMs) },
    audio,
    mono: () => t,
    wall: () => 1_800_000_000_000 + t,
  });
  app.mount();
  // lm: the pose of every frame ([] = nobody in view, null = no camera frames at all).
  const advance = async (ms, lm = VISIBLE) => {
    const end = t + ms;
    for (; t <= end; t += 33) {
      if (lm) app.onPoseFrame(lm, t);
      app.tick(t);
      if (t % 990 === 0) await Promise.resolve();
    }
  };
  return { app, camera, log, storage, advance, flush: () => new Promise((r) => setTimeout(r, 0)) };
}

describe('batch 18: rep insights are wired to the report', () => {
  beforeEach(() => setCoach(''));

  it('a Stop of two or more Segments reports insights over all valid squats, not just the last Segment', async () => {
    // The real SquatDetector (reset/beginStop/stopReps), with frames replaced by one fake record per second.
    let resets = 0;
    let n = 0;
    let next = 0;
    const squats = Object.create(SquatDetector);
    squats.reset = function reset(now, ...rest) { resets += 1; next = now + 1000; SquatDetector.reset.call(this, now, ...rest); };
    squats.onFrame = function onFrame({ nowMs }) {
      if (nowMs < next) return [];
      next = nowMs + 1000;
      n += 1;
      RepCounter.repList.push({ repNumber: n, depth: 0.5, downMs: 900, upMs: 800, asymmetry: 0.02, formTag: 'Good' });
      this._count += 1;
      return [{ type: 'unit', move: 'squat', clean: true, index: this._count }];
    };
    squats.missing = () => null;
    const { app, flush, advance } = setup({ extra: { detectors: { squats } } });
    app.intent('primary');
    await flush(); await flush();
    await advance(58000); // Stop 1 cleared
    app.intent('primary'); // Next stop: Stop 2 has two Segments (both run as squats here)
    await flush(); await flush();
    n = 0;
    resets = 0;
    await advance(120000);
    const vm = app.viewModel();
    expect(vm.screen).toBe('results');
    expect(resets).toBeGreaterThanOrEqual(2);
    const ins = vm.results.report.insights;
    expect(n).toBeGreaterThanOrEqual(6);
    expect(ins.reps).toBe(n); // every Segment's reps, not only the last one's
    expect(ins.depthTrend).not.toBe('too-few');
    expect(ins.tempoValid).toBe(true);
    expect(ins.balanceValid).toBe(true);
  });
});

describe('batch 22: the player steps back after Calibration (Requirement 27)', () => {
  beforeEach(() => setCoach(''));
  it('the app says "stand still, lining up again", takes the new baseline, keeps the HP, and the squats count', async () => {
    const calls = { setBaseline: [] };
    const phase = {
      currentPhase: 'loading',
      baseline: null,
      advance(p) { this.currentPhase = p; },
      reset() { this.currentPhase = 'loading'; },
      setBaseline(b) { calls.setBaseline.push(b); this.baseline = b; },
      onFrame() {
        if (this.currentPhase === 'precheck') this.currentPhase = 'calibration';
        else if (this.currentPhase === 'calibration') { this.baseline = { standingHipKneeDistance: 0.2, hipToKneeLength: 0.2, standingHipY: 0.5, standingKneeWidthRatio: 1.5, standingHipWidth: 0.16 }; this.currentPhase = 'counting'; }
      },
    };
    // The player now stands at 0.7 of the Calibration size, still, then squats.
    const k = 0.7;
    const pose = (drop) => {
      const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 1 }));
      const put = (i, x, y) => { lm[i] = { x: 0.5 + k * (x - 0.5), y: 0.5 + k * (y - 0.5), visibility: 1 }; };
      for (const [l, r, dx, y] of [[11, 12, 0.1, 0.25 + drop], [23, 24, 0.08, 0.5 + drop], [25, 26, 0.12, 0.7], [27, 28, 0.1, 0.9]]) { put(l, 0.5 - dx, y); put(r, 0.5 + dx, y); }
      return lm;
    };
    const { app, log, flush } = setup({ extra: { detectors: { squats: SquatDetector }, phase } });
    app.intent('primary');
    await flush(); await flush();
    let t = 0;
    let runStart = null;
    for (; t < 60000; t += 33) {
      const sess = app.state.screen === 'session' && app.viewModel().segment?.phase === 'running';
      if (sess && runStart === null) runStart = t;
      const u = runStart === null ? -1 : t - runStart;
      const c = u - 8500;
      const cyc = c >= 0 ? c % 3500 : -1;
      const drop = cyc < 0 || cyc >= 2000 ? 0 : cyc < 1000 ? 0.12 * (cyc / 1000) : 0.12 * (1 - (cyc - 1000) / 1000);
      app.onPoseFrame(pose(drop), t);
      app.tick(t);
      if (t % 990 === 0) await Promise.resolve();
      if (runStart !== null && u > 8500 + 6 * 3500) break;
    }
    expect(calls.setBaseline).toHaveLength(1); // one re-baseline
    expect(calls.setBaseline[0].standingHipKneeDistance).toBeCloseTo(0.2 * k, 2);
    expect(log.some((l) => l === `say:${MSG.REALIGN.spoken}`)).toBe(true);
    expect(app.viewModel().screen === 'session' || app.viewModel().screen === 'results').toBe(true);
    // squats counted after the new baseline (a K.O. would have ended the Stop with 0)
    const summary = app.state.runner?.summary?.();
    expect((summary?.segments ?? []).reduce((a, s) => a + s.units, 0) + (app.state.results?.stats?.units ?? 0)).toBeGreaterThanOrEqual(4);
    expect(app.state.results?.caseKind).not.toBe('ko');
  });
});

describe('snack flow', () => {
  beforeEach(() => setCoach(''));

  it('the page starts on the Temple Fair Map with "Start: Stop 1"; the camera is not asked for yet', () => {
    const { app, log } = setup();
    const vm = app.viewModel();
    expect(vm.screen).toBe('fair-map');
    expect(vm.fairMap.primary.label).toBe('Start: Stop 1');
    expect(vm.fairMap.stops.map((s) => s.state)).toEqual(['next', 'locked', 'locked']);
    expect(log).not.toContain('camera.start');
  });

  it('first time: a skippable 3-panel how-to comes before Stop 1, and its button starts the Stop', () => {
    const { app, log } = setup({ howto: true });
    app.intent('primary');
    expect(app.state.screen).toBe('howto');
    expect(log).not.toContain('camera.start');
    app.intent('howtoSkip');
    expect(app.state.screen).toBe('starting');
    expect(log).toContain('camera.start');
  });

  it('the 中文 / English switch changes the texts and is saved', () => {
    const { app, storage } = setup();
    expect(app.viewModel().fairMap.primary.label).toBe('Start: Stop 1');
    app.intent('lang');
    expect(app.viewModel().fairMap.primary.label).toBe('開始：第 1 站');
    expect(storage.load().lang).toBe('zh-TW');
    app.intent('lang');
    expect(app.viewModel().fairMap.primary.label).toBe('Start: Stop 1');
  });

  it('the Start tap unlocks audio and speaks before it asks for the camera (Requirement 8.2, 8.3)', () => {
    const { app, log } = setup();
    app.intent('primary');
    const i = (s) => log.findIndex((l) => l.startsWith(s));
    expect(i('audio.unlock')).toBeGreaterThanOrEqual(0);
    expect(i('audio.unlock')).toBeLessThan(i("say:Let's go."));
    expect(i("say:Let's go.")).toBeLessThan(i('camera.start'));
    expect(app.state.screen).toBe('starting');
  });

  it('Stop 1 cleared: stamp, next unlocked, "Next stop" keeps the camera and asks for nothing', async () => {
    const { app, camera, log, flush, advance, storage } = setup();
    app.intent('primary');
    await flush();
    await flush();
    expect(app.state.screen).toBe('precheck');
    await advance(58000); // Stop 1 at one Unit per second: about 53 s, then the result screen
    const vm = app.viewModel();
    expect(vm.screen).toBe('results');
    expect(vm.results.caseKind).toBe('cleared');
    expect(vm.results.stampText).toBe('Stop stamp earned!');
    expect(vm.results.info).toContain('Next stop unlocked.');
    expect(vm.results.primaryLabel).toBe('Next stop');
    expect(vm.results.secondaryLabel).toBe('Back to the map');
    expect(storage.load().progress.cleared['stop-1']).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const starts = log.filter((l) => l === 'camera.start').length;
    app.intent('primary');
    expect(camera.isStreaming).toBe(true);
    expect(log.filter((l) => l === 'camera.start').length).toBe(starts);
    expect(app.state.screen).toBe('precheck');
    expect(app.state.stop.id).toBe('stop-2');
  });

  it('batch 20: the result screen of a cleared Stop prefetches the NEXT Stop (art, music, clips); a retry does not', async () => {
    const plans = [];
    const { app, flush, advance } = setup({ extra: { prefetch: (p) => plans.push(p) } });
    app.intent('primary');
    await flush(); await flush();
    await advance(58000);
    expect(app.viewModel().screen).toBe('results');
    expect(plans).toHaveLength(1);
    expect(plans[0].music).toBe('stop2');
    expect(plans[0].clips[0]).toBe('intro_2');
    expect(plans[0].files.every((f) => /^\/(art|voice|music)\//.test(f))).toBe(true);
  });

  it('Back to the map releases the camera; the map then shows Continue: Stop 2', async () => {
    const { app, camera, flush, advance } = setup();
    app.intent('primary');
    await flush(); await flush();
    await advance(58000); // Stop 1 at one Unit per second: about 53 s, then the result screen
    app.intent('secondary');
    expect(camera.isStreaming).toBe(false);
    expect(app.viewModel().fairMap.primary.label).toBe('Continue: Stop 2');
    expect(app.viewModel().fairMap.stops[0].state).toBe('cleared');
  });

  it('the camera is released after 60 s idle on the result screen; the buttons still work', async () => {
    const { app, camera, flush, advance } = setup();
    app.intent('primary');
    await flush(); await flush();
    await advance(58000); // Stop 1 at one Unit per second: about 53 s, then the result screen
    expect(camera.isStreaming).toBe(true);
    await advance(61000);
    expect(camera.isStreaming).toBe(false);
    expect(app.state.screen).toBe('results');
    app.intent('primary'); // "Next stop" asks for the camera again
    expect(app.state.screen).toBe('starting');
  });

  it('a Stop tap during Pre-Check ends with 0 Units: "That\'s okay", no stamp, demon untouched', async () => {
    const { app, flush, storage } = setup();
    app.intent('primary');
    await flush(); await flush();
    app.intent('stop');
    const vm = app.viewModel();
    expect(vm.screen).toBe('results');
    expect(vm.results.lines).toEqual(["That's okay. Come back whenever you like."]);
    expect(vm.results.stampText).toBe('No stamp yet.');
    expect(vm.results.primaryLabel).toBe('Back to the map');
    expect(storage.load().lastMoved).toBeNull();
  });

  it('camera blocked: back on the map with the plain message, map still usable', async () => {
    const { app, flush } = setup({ cameraFails: 'denied' });
    app.intent('primary');
    await flush(); await flush();
    expect(app.state.screen).toBe('fair-map');
    expect(app.viewModel().notice.text).toMatch(/^Camera access was blocked/);
  });

  it('"I got up and moved": hidden while the demon is smallest; shrinks it with feedback; 3 a day; no camera', () => {
    const { app, log, storage } = setup();
    expect(app.viewModel().fairMap.moved.hidden).toBe(true); // first visit: the demon starts at size 0
    storage.save(KEY_DEMON, { size: 4, updatedAtMs: 1_800_000_000_000 });
    app.mount();
    expect(app.viewModel().fairMap.moved).toMatchObject({ hidden: false, limit: false });
    app.intent('justMoved');
    expect(app.viewModel().fairMap.moved.fx).toBe(true);
    expect(log).toContain("say:The demon shrank!");
    expect(storage.load().lastMoved).not.toBeNull();
    app.intent('justMoved');
    app.intent('justMoved');
    expect(app.viewModel().fairMap.moved.limit).toBe(true);
    const size = storage.load().demon.size;
    app.intent('justMoved'); // the 4th does nothing
    expect(storage.load().demon.size).toBe(size);
    expect(log).not.toContain('camera.start');
    expect(storage.load().progress.cleared).toEqual({});
  });

  it('K.O.: standing still loses HP; at 0 the result says K.O. with Try again, no stamp; Try again restarts the Stop', async () => {
    const { app, flush, advance, storage, log } = setup({ everyMs: 0 });
    app.intent('primary');
    await flush(); await flush();
    for (let i = 0; i < 12 && app.state.screen === 'session' || i === 0; i++) await advance(10000); // 12 s idle hits; rests do not count
    const vm = app.viewModel();
    expect(vm.screen).toBe('results');
    expect(vm.results.caseKind).toBe('ko');
    expect(vm.results.lines).toEqual(['The demon knocked you out']);
    expect(vm.results.primaryLabel).toBe('Try again');
    expect(log).toContain('cue:ko');
    expect(storage.load().progress.cleared).toEqual({});
    app.intent('primary');
    expect(app.state.screen).toBe('precheck');
    expect(app.state.stop.id).toBe('stop-1');
  });

  it('no body in view for 60 s (or no camera frames at all): HP stays full, no K.O. (boss test 2026-11-29)', async () => {
    for (const lm of [[], null]) {
      const { app, flush, advance, log } = setup({ everyMs: 0 });
      app.intent('primary');
      await flush(); await flush();
      for (let i = 0; i < 600 && app.state.screen !== 'session'; i++) await advance(33); // pre-check and calibration
      expect(app.state.screen).toBe('session');
      const hits = log.filter((l) => l === 'cue:playerHit').length;
      await advance(60000, lm);
      const vm = app.viewModel();
      expect(vm.screen).toBe('session');
      expect(vm.playerHp ?? vm.segment?.playerHp).toBe(5);
      expect(log.filter((l) => l === 'cue:playerHit').length).toBe(hits);
      expect(log).not.toContain('cue:ko');
    }
  });

  it('music: the Stop track starts with the first Segment; rest 40%; music off in settings = never plays (batch 13)', async () => {
    for (const off of [false, true]) {
      const calls = [];
      const music = { playing: false, track: null, unlock: () => calls.push('unlock'), prepare: (id) => calls.push(`prepare:${id}`),
        start: (id) => calls.push(`start:${id}`), loopMap: () => calls.push('map'), pause() {}, resume() {},
        setRest: (on) => calls.push(`rest:${on}`), stop: (j) => calls.push(`stop:${j}`), clock: () => null, follow() {} };
      const { app, flush, advance, storage } = setup({ extra: { music } });
      if (off) { app.intent('settings'); app.intent('bgm'); app.intent('settings'); }
      expect(storage.load().settings.bgm ?? true).toBe(!off);
      app.intent('primary');
      await flush(); await flush();
      await advance(40000);
      if (off) expect(calls.filter((c) => c.startsWith('start') || c.startsWith('prepare') || c === 'map')).toEqual([]);
      else {
        expect(calls).toContain('prepare:stop1');
        expect(calls).toContain('start:stop1');
        expect(calls).toContain('rest:true');
      }
    }
  });

  it('the first tap anywhere unlocks audio and starts the map ambience (iOS, batch 16)', async () => {
    const calls = [];
    const music = { playing: false, track: null, unlock: () => calls.push('unlock'), prepare() {}, start() {}, loopMap: () => calls.push('map'),
      pause() {}, resume() {}, setRest() {}, stop() {}, clock: () => null, follow() {} };
    const { app, log, advance } = setup({ extra: { music } });
    await advance(100);
    expect(calls).not.toContain('map'); // blocked before any gesture
    app.audioGesture();
    await advance(100);
    expect(log).toContain('audio.unlock');
    expect(calls).toContain('unlock');
    expect(calls).toContain('map');
  });

  it('the first start of a Stop records it as seen in exfit.progress (replays then start at 3-2-1)', async () => {
    const { app, flush, advance, storage } = setup();
    app.intent('primary');
    await flush(); await flush();
    for (let i = 0; i < 600 && app.state.screen !== 'session'; i++) await advance(33);
    expect(storage.load().progress.seen).toEqual(['stop-1']);
  });

  it('after a Stop the button is hidden for 30 minutes', async () => {
    const { app, storage, flush, advance } = setup();
    storage.save(KEY_DEMON, { size: 4, updatedAtMs: 1_800_000_000_000 });
    app.mount();
    app.intent('primary');
    await flush(); await flush();
    await advance(58000);
    expect(app.state.screen).toBe('results');
    const rep = app.viewModel().results.report; // (the special move ends it a few reps early)
    expect(rep.squats).toBeGreaterThan(5);
    expect(rep.todaySquats).toBe(rep.squats);
    expect(rep.activeMs).toBeGreaterThan(5000);
    app.intent('secondary');
    expect(app.viewModel().fairMap.moved.hidden).toBe(true);
  });
});

describe('Duet result title follows the stamp rule (batch 23)', () => {
  it('goal reached: "Great carrying!" and no not-cleared line; not reached: "Almost!" plus the not-cleared line', () => {
    expect(duetResultTitle({ phase: 'done', syncs: DUET_SYNC_GOAL })).toEqual({ title: MSG.DUO_DONE, subtitle: null });
    for (const v of [{ phase: 'done', syncs: DUET_SYNC_GOAL - 1 }, { phase: 'play', syncs: 0 }, { phase: 'play', syncs: DUET_SYNC_GOAL + 3 }]) {
      expect(duetResultTitle(v)).toEqual({ title: MSG.DUO_NOT_DONE, subtitle: MSG.NOT_CLEARED_YET });
    }
    expect(MSG.DUO_NOT_DONE.spoken).toBeUndefined(); // no recording: nothing is spoken
  });
});

describe('Palanquin Duet entry (palanquin-duet Requirements 1, 2.1, 8)', () => {
  it('the map node opens the Duet without Stop 1, asks for two poses, and ends without touching progress', async () => {
    const calls = [];
    const { app, storage, flush } = setup({ extra: { setNumPoses: (n) => calls.push(n) } });
    expect(app.viewModel().fairMap.duet.label).toBe('Palanquin Duet');
    app.intent('duet');
    expect(app.state.screen).toBe('duet');
    await flush(); await flush();
    expect(calls).toContain(2);
    app.intent('stop');
    expect(app.state.screen).toBe('duet-results');
    expect(app.viewModel().duetResults).toMatchObject({ syncs: 0, bestStreak: 0, syncRate: 0 });
    // Batch 23: 0 syncs is not "Great carrying!"
    expect(app.viewModel().duetResults.title).toBe(MSG.DUO_NOT_DONE.text);
    expect(app.viewModel().duetResults.subtitle).toBe(MSG.NOT_CLEARED_YET.text);
    expect(calls.at(-1)).toBe(1);
    app.intent('primary');
    expect(app.state.screen).toBe('fair-map');
    expect(storage.load().progress.cleared).toEqual({});
  });
});

describe('result screen cases (Requirements 20, 21)', () => {
  const stop = { id: 'stop-1', art: { stamp: 's', demon: 'd', background: 'b' } };
  const map = [stop, { id: 'stop-2' }];
  const base = { data: { progress: { cleared: {} } }, firstClear: false, nextUnlocked: null, mapClearedNow: false };
  const unit = { one: 'squat', many: 'squats' };

  it('segment missed: acknowledging line first, then the sentence; no Next stop, no stamp text', () => {
    const summary = { squatTally: { n: 4, k: 0, s: 0 }, formErrors: { knees: 0, shallow: 0 }, totalUnits: 4, segments: [], converted: 0 };
    const r = buildResults({ stop, map, fin: { ...base, kind: 'segmentMissed', totalUnits: 4 }, summary, unitName: unit, demonBefore: 2, demonAfter: 1 });
    expect(r.lines).toEqual(['Nice moving! Do every move once to clear this stop.', '4 reps, all with good form. Nice work!']);
    expect(r.primary).toBe('back');
    expect(r.stampText).toBe('No stamp yet.');
    expect(r.stopDemonState).toBe('pushedBack');
  });

  it('stopped with Units: sentence plus "not cleared yet"; spoken acknowledgement names the count', () => {
    const summary = { squatTally: { n: 7, k: 2, s: 0 }, formErrors: { knees: 2, shallow: 0 }, totalUnits: 7, segments: [], converted: 1 };
    const r = buildResults({ stop, map, fin: { ...base, kind: 'stopped', totalUnits: 7 }, summary, unitName: unit, demonBefore: 2, demonAfter: 1 });
    expect(r.lines[0]).toBe('7 reps, 2 with knees caving in — widen your stance next time.');
    expect(r.info).toContain("This stop isn't cleared yet. Try it again any time.");
    expect(r.info).toContain('1 demon converted.');
    expect(r.spoken[0]).toBe('Thanks for moving with us. 7 squats counted.');
  });

  it('the sentence uses moves when the Stop had no squat Segment', () => {
    expect(resultSentence({ squatTally: null, totalUnits: 5, formErrors: { knees: 0, shallow: 1 } })).toBe(
      '5 moves, 1 a little shallow — go a bit lower if it feels steady.',
    );
  });
});
