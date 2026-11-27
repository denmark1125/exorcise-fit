// Requirement 7 (criteria 1-5, 8-10): the Storage module.
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import {
  createStorage,
  findForbiddenKey,
  appendSummary,
  ALLOWED_KEYS,
  SESSION_SUMMARY_CAP,
  KEY_SETTINGS,
  KEY_DEMON,
  KEY_LAST_MOVED,
  KEY_PROGRESS,
  KEY_SESSIONS,
  KEY_LANG,
  KEY_TODAY,
  KEY_MOVED,
  KEY_VERSION,
} from './storage.js';

function fakeBackend(init = {}) {
  const data = { ...init };
  const writes = [];
  return {
    data,
    writes,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => {
      writes.push(k);
      data[k] = String(v);
    },
    removeItem: (k) => {
      delete data[k];
    },
  };
}

const summary = (n) => ({
  date: '2026-11-05',
  stopId: 'stop-1',
  units: [n, 2],
  formErrors: { knees: 0, shallow: 1 },
  converted: 1,
  outcome: 'cleared',
  second: 0,
});

describe('defaults and load', () => {
  it('empty store gives Requirement 6 defaults, size 0, no progress, no record', () => {
    const s = createStorage(fakeBackend(), { clock: () => 1234 });
    const d = s.load();
    expect(d.settings).toEqual({ workStartMin: 540, workEndMin: 1080, daysOff: [0, 6] });
    expect(d.demon).toEqual({ size: 0, updatedAtMs: 1234 });
    expect(d.progress).toEqual({ cleared: {} });
    expect(d.lastMoved).toBeNull();
    expect(d.sessions).toEqual([]);
    expect(d.hasRecord).toBe(false);
  });

  it('unknown, newer or unreadable version gives defaults without throwing', () => {
    for (const v of ['99', '"x"', '{bad', '3']) {
      const b = fakeBackend({ [KEY_VERSION]: v, [KEY_DEMON]: '{"size":4,"updatedAtMs":5}' });
      const d = createStorage(b).load();
      expect(d.demon.size).toBe(0);
      expect(d.hasRecord).toBe(false);
    }
  });

  it('a corrupt key resets only that key', () => {
    const b = fakeBackend({
      [KEY_VERSION]: '2',
      [KEY_DEMON]: '{oops',
      [KEY_PROGRESS]: '{"cleared":{"stop-1":"2026-11-04"}}',
    });
    const d = createStorage(b).load();
    expect(d.demon.size).toBe(0);
    expect(d.progress.cleared).toEqual({ 'stop-1': '2026-11-04' });
  });

  it('save then load round-trips every key', () => {
    const s = createStorage(fakeBackend());
    const settings = { workStartMin: 480, workEndMin: 1020, daysOff: [0] };
    expect(s.save(KEY_SETTINGS, settings).ok).toBe(true);
    expect(s.save(KEY_DEMON, { size: 3, updatedAtMs: 10 }).ok).toBe(true);
    expect(s.save(KEY_LAST_MOVED, { atMs: 9 }).ok).toBe(true);
    expect(s.save(KEY_PROGRESS, { cleared: { 'stop-1': '2026-11-05' } }).ok).toBe(true);
    expect(s.save(KEY_SESSIONS, [summary(3)]).ok).toBe(true);
    const d = s.load();
    expect(d.settings).toEqual(settings);
    expect(d.demon).toEqual({ size: 3, updatedAtMs: 10 });
    expect(d.lastMoved).toEqual({ atMs: 9 });
    expect(d.progress.cleared).toEqual({ 'stop-1': '2026-11-05' });
    expect(d.sessions).toEqual([summary(3)]);
    expect(d.hasRecord).toBe(true);
  });

  it('a fractional demon size round-trips; NaN, negative and above 5 are rejected', () => {
    const s = createStorage(fakeBackend());
    expect(s.save(KEY_DEMON, { size: 2.5, updatedAtMs: 10 }).ok).toBe(true);
    expect(s.load().demon).toEqual({ size: 2.5, updatedAtMs: 10 });
    for (const size of [NaN, -1, 6]) {
      expect(s.save(KEY_DEMON, { size, updatedAtMs: 10 }).ok).toBe(false);
    }
    expect(s.load().demon.size).toBe(2.5);
  });

  it('version 1 record migrates: stamps dropped, progress empty, other keys kept', () => {
    const b = fakeBackend({
      [KEY_VERSION]: '1',
      'exfit.stamps': '["2026-11-01"]',
      [KEY_DEMON]: '{"size":2,"updatedAtMs":7}',
    });
    const s = createStorage(b);
    expect(s.load().demon.size).toBe(2);
    expect(s.load().progress).toEqual({ cleared: {} });
    s.save(KEY_LAST_MOVED, { atMs: 1 });
    expect(b.data['exfit.stamps']).toBeUndefined();
    expect(b.data[KEY_VERSION]).toBe('2');
    expect(JSON.parse(b.data[KEY_PROGRESS])).toEqual({ cleared: {} });
    expect(JSON.parse(b.data[KEY_DEMON]).size).toBe(2);
  });
});

describe('allow-list (criteria 2, 4, 8)', () => {
  it('rejects a key outside the list and writes nothing', () => {
    const b = fakeBackend();
    const r = createStorage(b).save('exfit.camera', { a: 1 });
    expect(r).toMatchObject({ ok: false, reason: 'key' });
    expect(b.writes).toEqual([]);
  });

  it('accepts map progress and per-Stop Stamps', () => {
    const b = fakeBackend();
    const r = createStorage(b).save(KEY_PROGRESS, { cleared: { 'stop-1': '2026-11-05', 'stop-2': '2026-11-06' } });
    expect(r.ok).toBe(true);
    expect(b.writes).toContain(KEY_PROGRESS);
  });

  it('accepts a Stop id that contains a forbidden word, since ids are data', () => {
    const r = createStorage(fakeBackend()).save(KEY_PROGRESS, { cleared: { 'pose-1': '2026-11-05' } });
    expect(r.ok).toBe(true);
  });

  it('rejects landmark-like and frame-like keys at any depth, case-insensitively', () => {
    for (const bad of ['landmarks', 'Frame', 'imageData', 'VIDEO', 'pose', 'landmarks3d', 'frameData']) {
      const b = fakeBackend();
      const r = createStorage(b).save(KEY_SESSIONS, [{ ...summary(1), nested: { deep: [{ [bad]: 1 }] } }]);
      expect(r).toMatchObject({ ok: false, reason: 'forbidden-key' });
      expect(b.writes).toEqual([]);
    }
  });

  it('rejects forbidden keys inside the progress structure', () => {
    const b = fakeBackend();
    const r = createStorage(b).save(KEY_PROGRESS, { cleared: {}, landmarks: [] });
    expect(r.ok).toBe(false);
    expect(b.writes).toEqual([]);
  });

  it('none of the schema keys contain a forbidden word', () => {
    for (const k of ALLOWED_KEYS) expect(findForbiddenKey({ [k]: 1 })).toBeNull();
  });

  it('rejects invalid values (bad range, bad date, bad id)', () => {
    const s = createStorage(fakeBackend());
    expect(s.save(KEY_DEMON, { size: 9, updatedAtMs: 1 }).ok).toBe(false);
    expect(s.save(KEY_SETTINGS, { workStartMin: 600, workEndMin: 600, daysOff: [] }).ok).toBe(false);
    expect(s.save(KEY_SETTINGS, { workStartMin: 545, workEndMin: 1080, daysOff: [] }).ok).toBe(false);
    expect(s.save(KEY_PROGRESS, { cleared: { 'Stop 1': '2026-11-05' } }).ok).toBe(false);
    expect(s.save(KEY_PROGRESS, { cleared: { 'stop-1': 'yesterday' } }).ok).toBe(false);
  });

  it('remove accepts retired keys only', () => {
    const b = fakeBackend({ 'exfit.stamps': '[]', [KEY_DEMON]: '{}' });
    const s = createStorage(b);
    expect(s.remove(KEY_DEMON).ok).toBe(false);
    expect(s.remove('exfit.stamps').ok).toBe(true);
    expect(b.data['exfit.stamps']).toBeUndefined();
    expect(b.data[KEY_DEMON]).toBe('{}');
  });
});

describe('30-summary cap (criterion 5)', () => {
  it('appendSummary keeps the 30 most recent in order', () => {
    let list = [];
    for (let i = 0; i < 45; i++) list = appendSummary(list, summary(i));
    expect(list).toHaveLength(SESSION_SUMMARY_CAP);
    expect(list[0].units[0]).toBe(15);
    expect(list[29].units[0]).toBe(44);
  });

  it('save trims an over-long list to the 30 most recent', () => {
    const s = createStorage(fakeBackend());
    const list = Array.from({ length: 40 }, (_, i) => summary(i));
    expect(s.save(KEY_SESSIONS, list).ok).toBe(true);
    const got = s.load().sessions;
    expect(got).toHaveLength(30);
    expect(got[0].units[0]).toBe(10);
  });

  it('property: any append sequence leaves at most 30 entries, newest last', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 80 }), (n) => {
        let list = [];
        for (let i = 0; i < n; i++) list = appendSummary(list, summary(i));
        expect(list.length).toBe(Math.min(n, 30));
        if (n > 0) expect(list[list.length - 1].units[0]).toBe(n - 1);
      }),
    );
  });
});

describe('in-memory fallback (criterion 9)', () => {
  it('null backend: works in memory, not persistent, notice once', () => {
    const s = createStorage(null);
    expect(s.isPersistent()).toBe(false);
    expect(s.save(KEY_DEMON, { size: 2, updatedAtMs: 1 })).toMatchObject({ ok: true, persistent: false });
    expect(s.load().demon.size).toBe(2);
    expect(s.consumeUnavailableNotice()).toBe(true);
    expect(s.consumeUnavailableNotice()).toBe(false);
  });

  it('setItem that throws switches to memory and keeps the value', () => {
    const b = fakeBackend();
    b.setItem = () => {
      throw new Error('quota');
    };
    const s = createStorage(b);
    expect(s.isPersistent()).toBe(true);
    expect(s.consumeUnavailableNotice()).toBe(false);
    expect(s.save(KEY_DEMON, { size: 4, updatedAtMs: 1 }).ok).toBe(true);
    expect(s.isPersistent()).toBe(false);
    expect(s.load().demon.size).toBe(4);
    expect(s.consumeUnavailableNotice()).toBe(true);
    expect(s.consumeUnavailableNotice()).toBe(false);
  });

  it('getItem that throws gives defaults without throwing', () => {
    const b = fakeBackend();
    b.getItem = () => {
      throw new Error('denied');
    };
    const s = createStorage(b);
    expect(() => s.load()).not.toThrow();
    expect(s.load().demon.size).toBe(0);
    expect(s.isPersistent()).toBe(false);
  });
});

// Feature: exorcism-snack, Property 6: Storage never accepts landmark-like data or unknown keys
// **Validates: Requirements 7.2, 7.3, 7.4, 7.8**
describe('Property 6: Storage never accepts landmark-like data or unknown keys', () => {
  const FORBIDDEN = ['landmarks', 'frame', 'image', 'video', 'pose'];
  const validBase = {
    [KEY_VERSION]: () => 2,
    [KEY_SETTINGS]: () => ({ workStartMin: 540, workEndMin: 1080, daysOff: [0, 6] }),
    [KEY_DEMON]: () => ({ size: 2, updatedAtMs: 10 }),
    [KEY_LAST_MOVED]: () => ({ atMs: 5 }),
    [KEY_PROGRESS]: () => ({ cleared: { 'stop-1': '2026-11-05' } }),
    [KEY_SESSIONS]: () => [summary(1)],
    [KEY_LANG]: () => 'zh-TW',
    [KEY_TODAY]: () => ({ date: '2026-11-29', squats: 24, activeMs: 120000, lastEndMs: 10 }),
    [KEY_MOVED]: () => ({ date: '2026-11-29', count: 2 }),
  };

  // A key containing a forbidden word, with random case and random letter padding.
  const forbiddenKey = fc
    .tuple(
      fc.constantFrom(...FORBIDDEN),
      fc.stringMatching(/^[a-z]{0,4}$/),
      fc.stringMatching(/^[a-z]{0,4}$/),
      fc.array(fc.boolean(), { minLength: 12, maxLength: 12 }),
    )
    .map(([word, pre, post, flips]) =>
      (pre + word + post).split('').map((c, i) => (flips[i % 12] ? c.toUpperCase() : c)).join(''),
    );

  // Wrap a leaf in 0-4 levels of object or array nesting.
  const wrapped = fc.tuple(forbiddenKey, fc.array(fc.boolean(), { maxLength: 4 })).map(([bad, kinds]) => {
    let v = { [bad]: 1 };
    for (const asArray of kinds) v = asArray ? [v] : { inner: v };
    return v;
  });

  it('a forbidden key at any depth is rejected under every allowed key, nothing written', () => {
    fc.assert(
      fc.property(fc.constantFrom(...ALLOWED_KEYS), wrapped, fc.boolean(), (key, bad, inArray) => {
        const base = validBase[key]();
        let value;
        if (key === KEY_VERSION) value = bad;
        else if (Array.isArray(base)) value = inArray ? [...base, bad] : [{ ...base[0], extra: bad }];
        else value = { ...base, extra: bad };
        const b = fakeBackend();
        const r = createStorage(b).save(key, value);
        expect(r.ok).toBe(false);
        expect(b.writes).toEqual([]);
        expect(b.data).toEqual({});
      }),
      { numRuns: 200 },
    );
  });

  it('a key outside the allow-list is rejected, nothing written', () => {
    fc.assert(
      fc.property(
        fc.string().filter((k) => !ALLOWED_KEYS.includes(k)),
        fc.jsonValue(),
        (key, value) => {
          const b = fakeBackend();
          const r = createStorage(b).save(key, value);
          expect(r.ok).toBe(false);
          expect(b.writes).toEqual([]);
        },
      ),
      { numRuns: 200 },
    );
  });

  it('control: a valid value under an allowed key is stored and round-trips', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 5 }),
        fc.integer({ min: 0, max: 1e9 }),
        (size, ms) => {
          const b = fakeBackend();
          const s = createStorage(b);
          expect(s.save(KEY_DEMON, { size, updatedAtMs: ms }).ok).toBe(true);
          expect(b.writes).toContain(KEY_DEMON);
          expect(s.load().demon).toEqual({ size, updatedAtMs: ms });
        },
      ),
      { numRuns: 100 },
    );
  });
});
