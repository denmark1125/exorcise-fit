/**
 * storage.js: the only module that touches localStorage (Requirement 7).
 * Schema version 2. One JSON value per key, fixed key allow-list.
 * Never stores camera frames, images, video, audio or landmark data.
 * If localStorage is missing or throws, data is kept in memory for the page visit.
 */

import { defaultSettings } from './demon-time.js';
import { DEMON_MAX_STEPS } from './snack-constants.js';

export const CURRENT_VERSION = 2;
export const SESSION_SUMMARY_CAP = 30;

export const KEY_VERSION = 'exfit.version';
export const KEY_SETTINGS = 'exfit.settings';
export const KEY_DEMON = 'exfit.demon';
export const KEY_LAST_MOVED = 'exfit.lastMoved';
export const KEY_PROGRESS = 'exfit.progress';
export const KEY_SESSIONS = 'exfit.sessions';

// The display language chosen in the settings ('en' or 'zh-TW'; owner, 2026-11-27).
export const KEY_LANG = 'exfit.lang';
export const KEY_TODAY = 'exfit.today';
export const KEY_MOVED = 'exfit.moved';
export const ALLOWED_KEYS = [KEY_VERSION, KEY_SETTINGS, KEY_DEMON, KEY_LAST_MOVED, KEY_PROGRESS, KEY_SESSIONS, KEY_LANG, KEY_TODAY, KEY_MOVED];
export const RETIRED_KEYS = ['exfit.stamps'];

// Requirement 7 criterion 4: object keys containing any of these (case-insensitive) are rejected.
export const FORBIDDEN_KEY_PARTS = ['landmarks', 'frame', 'image', 'video', 'pose'];


const STOP_ID_RE = /^[a-z0-9-]{1,32}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_UNITS_LEN = 10;
const MAX_COUNT = 100000;

/** Returns the first forbidden object key found at any depth, or null. */
export function findForbiddenKey(value) {
  const seen = new Set();
  const walk = (v) => {
    if (v === null || typeof v !== 'object') return null;
    if (seen.has(v)) return null;
    seen.add(v);
    if (Array.isArray(v)) {
      for (const item of v) {
        const hit = walk(item);
        if (hit !== null) return hit;
      }
      return null;
    }
    for (const k of Object.keys(v)) {
      const lower = k.toLowerCase();
      if (FORBIDDEN_KEY_PARTS.some((p) => lower.includes(p))) return k;
      const hit = walk(v[k]);
      if (hit !== null) return hit;
    }
    return null;
  };
  return walk(value);
}

/** Keeps the most recent SESSION_SUMMARY_CAP summaries. Returns a new array. */
export function appendSummary(list, summary) {
  const next = [...(Array.isArray(list) ? list : []), summary];
  return next.slice(-SESSION_SUMMARY_CAP);
}

const isInt = (n, lo, hi) => Number.isInteger(n) && n >= lo && n <= hi;
const isTime = (n) => typeof n === 'number' && Number.isFinite(n) && n >= 0;
const isSize = (n) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= DEMON_MAX_STEPS;
const isObj = (o) => o !== null && typeof o === 'object' && !Array.isArray(o);

function sanitizeSummary(s) {
  if (!isObj(s)) return null;
  if (typeof s.date !== 'string' || !DATE_RE.test(s.date)) return null;
  if (typeof s.stopId !== 'string' || !STOP_ID_RE.test(s.stopId)) return null;
  if (!Array.isArray(s.units) || s.units.length > MAX_UNITS_LEN) return null;
  if (!s.units.every((u) => isInt(u, 0, MAX_COUNT))) return null;
  const fe = s.formErrors;
  if (!isObj(fe) || !isInt(fe.knees, 0, MAX_COUNT) || !isInt(fe.shallow, 0, MAX_COUNT)) return null;
  if (!isInt(s.converted, 0, MAX_COUNT)) return null;
  if (!['cleared', 'stopped', 'segmentMissed'].includes(s.outcome)) return null;
  if (!isInt(s.second, 0, MAX_COUNT)) return null;
  return {
    date: s.date,
    stopId: s.stopId,
    units: [...s.units],
    formErrors: { knees: fe.knees, shallow: fe.shallow },
    converted: s.converted,
    outcome: s.outcome,
    second: s.second,
  };
}

/** Rebuilds a value from known fields only. Returns null when the value is bad. */
export function sanitize(key, raw) {
  switch (key) {
    case KEY_VERSION:
      return raw === CURRENT_VERSION ? CURRENT_VERSION : null;
    case KEY_SETTINGS: {
      if (!isObj(raw)) return null;
      const { workStartMin: a, workEndMin: b, daysOff } = raw;
      const okTime = (n) => Number.isInteger(n) && n >= 0 && n <= 1440 && n % 30 === 0;
      if (!okTime(a) || !okTime(b) || b <= a) return null;
      if (!Array.isArray(daysOff) || daysOff.length > 7 || !daysOff.every((d) => isInt(d, 0, 6))) return null;
      const out = { workStartMin: a, workEndMin: b, daysOff: [...new Set(daysOff)].sort((x, y) => x - y) };
      if (raw.bgm === false) out.bgm = false; // background music off; missing = on (batch 13)
      return out;
    }
    case KEY_DEMON:
      // Size may be fractional (growth and shrink produce decimals).
      if (!isObj(raw) || !isSize(raw.size) || !isTime(raw.updatedAtMs)) return null;
      return { size: raw.size, updatedAtMs: raw.updatedAtMs };
    case KEY_LAST_MOVED:
      if (!isObj(raw) || !isTime(raw.atMs)) return null;
      return { atMs: raw.atMs };
    case KEY_PROGRESS: {
      if (!isObj(raw) || !isObj(raw.cleared)) return null;
      const cleared = {};
      for (const [id, date] of Object.entries(raw.cleared)) {
        if (!STOP_ID_RE.test(id) || typeof date !== 'string' || !DATE_RE.test(date)) return null;
        cleared[id] = date;
      }
      // Stops whose full intro was already played once (2026-11-28): replays start at 3-2-1.
      const seen = Array.isArray(raw.seen) ? raw.seen.filter((id) => typeof id === 'string' && STOP_ID_RE.test(id)) : [];
      const out = seen.length ? { cleared, seen: [...new Set(seen)] } : { cleared };
      // Palanquin Duet best (batch 15): sync rate 0–100 and sync lifts.
      if (isObj(raw.duet) && isInt(raw.duet.rate, 0, 100) && isInt(raw.duet.syncs, 0, 1000)) out.duet = { rate: raw.duet.rate, syncs: raw.duet.syncs };
      // Best rating per Stop, S / A / B / C (batch 14), kept as [stopId, grade] pairs.
      if (Array.isArray(raw.best)) {
        const best = raw.best.filter((p) => Array.isArray(p) && STOP_ID_RE.test(p[0]) && ['S', 'A', 'B', 'C'].includes(p[1]));
        if (best.length) out.best = best.map(([id, g]) => [id, g]);
      }
      return out;
    }
    case KEY_SESSIONS: {
      if (!Array.isArray(raw)) return null;
      const out = [];
      for (const s of raw) {
        const clean = sanitizeSummary(s);
        if (clean === null) return null;
        out.push(clean);
      }
      return out.slice(-SESSION_SUMMARY_CAP);
    }
    case KEY_LANG:
      return raw === 'en' || raw === 'zh-TW' ? raw : null;
    case KEY_TODAY: {
      // Today's totals for the workout report, and when the last Stop ended (counts and times only).
      if (!isObj(raw) || typeof raw.date !== 'string' || !DATE_RE.test(raw.date)) return null;
      const n = (v) => (Number.isInteger(v) && v >= 0 && v <= 1e9 ? v : 0);
      return { date: raw.date, squats: n(raw.squats), activeMs: n(raw.activeMs), lastEndMs: isTime(raw.lastEndMs) ? raw.lastEndMs : 0 };
    }
    case KEY_MOVED:
      // "I got up and moved" taps today (at most 3 count).
      if (!isObj(raw) || typeof raw.date !== 'string' || !DATE_RE.test(raw.date) || !isInt(raw.count, 0, 3)) return null;
      return { date: raw.date, count: raw.count };
    default:
      return null;
  }
}

/** Version 1 kept stamp dates in exfit.stamps. Drop it and start map progress empty. */
export const MIGRATIONS = {
  1(read, write, remove) {
    remove('exfit.stamps');
    write(KEY_PROGRESS, JSON.stringify({ cleared: {} }));
  },
};

/** Reads globalThis.localStorage, or null when it is missing or access throws. */
export function resolveBackend() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/**
 * @param backend  { getItem, setItem, removeItem } or null
 * @param options  { clock: () => ms }  used for the default Demon update time
 */
export function createStorage(backend, options = {}) {
  const clock = options.clock ?? (() => Date.now());
  const memory = new Map();
  let persistent = backend !== null && backend !== undefined;
  let noticeWanted = !persistent;
  let versionChecked = false;

  const toMemory = () => {
    if (persistent) {
      // Keep whatever is still readable so the visit continues with the same data.
      for (const k of ALLOWED_KEYS) {
        try {
          const v = backend.getItem(k);
          if (typeof v === 'string' && !memory.has(k)) memory.set(k, v);
        } catch {
          // unreadable: skip
        }
      }
      noticeWanted = true;
    }
    persistent = false;
  };

  const rawGet = (k) => {
    if (persistent) {
      try {
        const v = backend.getItem(k);
        return typeof v === 'string' ? v : null;
      } catch {
        toMemory();
      }
    }
    return memory.has(k) ? memory.get(k) : null;
  };

  const rawSet = (k, text) => {
    if (persistent) {
      try {
        backend.setItem(k, text);
        return;
      } catch {
        toMemory();
      }
    }
    memory.set(k, text);
  };

  const rawRemove = (k) => {
    if (persistent) {
      try {
        backend.removeItem(k);
      } catch {
        toMemory();
      }
    }
    memory.delete(k);
  };

  const readKey = (k) => {
    const text = rawGet(k);
    if (text === null) return null;
    try {
      return sanitize(k, JSON.parse(text));
    } catch {
      return null;
    }
  };

  const storedVersion = () => {
    const text = rawGet(KEY_VERSION);
    if (text === null) return null;
    try {
      const n = JSON.parse(text);
      return Number.isInteger(n) ? n : null;
    } catch {
      return null;
    }
  };

  /** Before the first write, bring stored data to version 2. */
  const ensureVersion = () => {
    if (versionChecked) return;
    versionChecked = true;
    const v = storedVersion();
    if (v === CURRENT_VERSION) return;
    if (v !== null && MIGRATIONS[v]) {
      MIGRATIONS[v](rawGet, rawSet, rawRemove);
    } else {
      // Missing, unreadable or unknown version: old values cannot be trusted.
      for (const k of ALLOWED_KEYS) rawRemove(k);
    }
    rawSet(KEY_VERSION, JSON.stringify(CURRENT_VERSION));
  };

  function load() {
    const defaults = {
      version: CURRENT_VERSION,
      hasRecord: false,
      settings: defaultSettings(),
      demon: { size: 0, updatedAtMs: clock() },
      lastMoved: null,
      progress: { cleared: {} },
      sessions: [],
      lang: null, // null = follow navigator.language
      today: null,
      moved: null,
    };
    try {
      const v = storedVersion();
      if (v === null) return defaults;
      if (v === 1) {
        // Stored v1 data: keep the other keys, progress starts empty.
        return {
          ...defaults,
          hasRecord: true,
          settings: readKey(KEY_SETTINGS) ?? defaults.settings,
          demon: readKey(KEY_DEMON) ?? defaults.demon,
          lastMoved: readKey(KEY_LAST_MOVED),
          sessions: readKey(KEY_SESSIONS) ?? [],
        };
      }
      if (v !== CURRENT_VERSION) return defaults;
      return {
        ...defaults,
        hasRecord: true,
        settings: readKey(KEY_SETTINGS) ?? defaults.settings,
        demon: readKey(KEY_DEMON) ?? defaults.demon,
        lastMoved: readKey(KEY_LAST_MOVED),
        progress: readKey(KEY_PROGRESS) ?? defaults.progress,
        sessions: readKey(KEY_SESSIONS) ?? [],
        lang: readKey(KEY_LANG),
        today: readKey(KEY_TODAY),
        moved: readKey(KEY_MOVED),
      };
    } catch {
      return defaults;
    }
  }

  function save(key, value) {
    if (!ALLOWED_KEYS.includes(key)) return { ok: false, persistent, reason: 'key' };
    // Map progress keys are Stop ids (data), so check its structure with the ids as values.
    const toCheck =
      key === KEY_PROGRESS && isObj(value) && isObj(value.cleared)
        ? { ...value, cleared: Object.entries(value.cleared) }
        : value;
    if (findForbiddenKey(toCheck) !== null) return { ok: false, persistent, reason: 'forbidden-key' };
    const clean = sanitize(key, value);
    if (clean === null) return { ok: false, persistent, reason: 'invalid' };
    if (key !== KEY_VERSION) ensureVersion();
    rawSet(key, JSON.stringify(clean));
    return { ok: true, persistent };
  }

  function remove(key) {
    if (!RETIRED_KEYS.includes(key)) return { ok: false };
    rawRemove(key);
    return { ok: true };
  }

  return {
    load,
    save,
    remove,
    isPersistent: () => persistent,
    /** True once when the "can't be saved" near message should be shown. */
    consumeUnavailableNotice() {
      const w = noticeWanted;
      noticeWanted = false;
      return w;
    },
  };
}

export const Storage = createStorage(resolveBackend());
