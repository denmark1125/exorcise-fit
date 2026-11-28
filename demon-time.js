/**
 * demon-time.js: work-hours time and Sitting Demon growth (Requirements 3.2-3.6, 6).
 *
 * Every function is pure. The clock and the settings are arguments; there is no
 * Date.now() in this file. Time is local wall-clock time, read day by day through
 * the Date constructor, so month ends and DST changes are handled by the engine.
 *
 * settings = { workStartMin, workEndMin, daysOff }   minutes from local midnight; weekday 0 = Sunday
 * demon    = { size, updatedAtMs }
 */
import {
  DEFAULT_DAYS_OFF,
  DEFAULT_WORK_END_MIN,
  DEFAULT_WORK_START_MIN,
  DEMON_MAX_STEPS,
  DEMON_SCALE_BASE,
  DEMON_SCALE_PER_STEP,
  MAX_SCAN_DAYS,
  MINUTES_PER_STEP,
  SETTINGS_STEP_MIN,
} from './snack-constants.js';

const MS_PER_MIN = 60000;
const MS_PER_DAY = 86400000;

/** Exact texts of Requirement 3 criteria 3 to 6 and 6 criterion 5. */
export const MAP_TIME_TEXTS = Object.freeze({
  resting: 'The demon is resting. It only grows during your work hours.',
  dayOff: 'Day off. The demon is resting.',
  welcome: 'Welcome! Your demon starts small.',
  endBeforeStart: 'The end time must be later than the start time.',
});

export function defaultSettings() {
  return {
    workStartMin: DEFAULT_WORK_START_MIN,
    workEndMin: DEFAULT_WORK_END_MIN,
    daysOff: [...DEFAULT_DAYS_OFF],
  };
}

const clampSize = (n) => Math.min(DEMON_MAX_STEPS, Math.max(0, n));

/** Milliseconds of [fromMs, toMs] that fall inside work windows on work days (local time). */
export function workElapsedMs(fromMs, toMs, settings) {
  if (!(toMs > fromMs)) return 0;
  const start = Math.max(fromMs, toMs - MAX_SCAN_DAYS * MS_PER_DAY);
  const off = new Set(settings.daysOff);
  const first = new Date(start);
  const last = new Date(toMs);
  const lastDayStart = new Date(last.getFullYear(), last.getMonth(), last.getDate()).getTime();
  let total = 0;
  let day = new Date(first.getFullYear(), first.getMonth(), first.getDate());
  while (day.getTime() <= lastDayStart) {
    const y = day.getFullYear();
    const m = day.getMonth();
    const d = day.getDate();
    if (!off.has(day.getDay())) {
      const winStart = new Date(y, m, d, 0, settings.workStartMin).getTime();
      const winEnd = new Date(y, m, d, 0, settings.workEndMin).getTime();
      total += Math.max(0, Math.min(toMs, winEnd) - Math.max(start, winStart));
    }
    day = new Date(y, m, d + 1);
  }
  return total;
}

/**
 * Adds growth for the work time between demon.updatedAtMs and nowMs.
 * Clock moved back (updatedAtMs > nowMs): no growth, stored time reset to now.
 */
export function applyGrowth(demon, nowMs, settings) {
  if (demon.updatedAtMs > nowMs) return { size: clampSize(demon.size), updatedAtMs: nowMs };
  const steps = workElapsedMs(demon.updatedAtMs, nowMs, settings) / (MINUTES_PER_STEP * MS_PER_MIN);
  return { size: clampSize(demon.size + steps), updatedAtMs: nowMs };
}

/** Shrinks by a number of steps, clamped to [0, DEMON_MAX_STEPS]. Keeps updatedAtMs. */
export function shrink(demon, steps) {
  return { size: clampSize(demon.size - steps), updatedAtMs: demon.updatedAtMs };
}

export function workStatus(nowMs, settings) {
  const now = new Date(nowMs);
  if (settings.daysOff.includes(now.getDay())) return 'day-off';
  const minutes = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
  return minutes >= settings.workStartMin && minutes < settings.workEndMin ? 'working' : 'outside-hours';
}

export function formatElapsed(ms) {
  const totalMin = Math.max(0, Math.floor(ms / MS_PER_MIN));
  return { hours: Math.floor(totalMin / 60), minutes: totalMin % 60 };
}

/** Local calendar date as 'YYYY-MM-DD'. */
export function localDateKey(ms) {
  const d = new Date(ms);
  const p = (n, w) => String(n).padStart(w, '0');
  return `${p(d.getFullYear(), 4)}-${p(d.getMonth() + 1, 2)}-${p(d.getDate(), 2)}`;
}

/**
 * What the Temple Fair Map shows for the demon. First match wins:
 * no stored record, or no Last-moved time yet -> welcome; day off; outside hours; time line.
 * data = { hasRecord, settings, demon, lastMoved: { atMs } | null }   (the Storage.load() shape)
 */
export function entryView(data, nowMs) {
  const grown = data.hasRecord ? applyGrowth(data.demon, nowMs, data.settings) : { size: 0 };
  const size = grown.size;
  const view = { size, scale: DEMON_SCALE_BASE + DEMON_SCALE_PER_STEP * size, hours: 0, minutes: 0 };
  if (!data.hasRecord || !data.lastMoved) return { ...view, kind: 'welcome' };
  const status = workStatus(nowMs, data.settings);
  if (status === 'day-off') return { ...view, kind: 'day-off' };
  if (status === 'outside-hours') return { ...view, kind: 'resting' };
  const { hours, minutes } = formatElapsed(workElapsedMs(data.lastMoved.atMs, nowMs, data.settings));
  return { ...view, kind: 'time', hours, minutes };
}

/** The text line under the Sitting Demon for an entryView() result. */
export function mapTimeText(view) {
  switch (view.kind) {
    case 'welcome':
      return MAP_TIME_TEXTS.welcome;
    case 'day-off':
      return MAP_TIME_TEXTS.dayOff;
    case 'resting':
      return MAP_TIME_TEXTS.resting;
    default:
      return `Time since you last moved with us: ${view.hours} h ${String(view.minutes).padStart(2, '0')} min (work hours only)`;
  }
}

const validTime = (n) => Number.isInteger(n) && n >= 0 && n <= 1440 && n % SETTINGS_STEP_MIN === 0;
const validDays = (a) => Array.isArray(a) && a.length <= 7 && a.every((d) => Number.isInteger(d) && d >= 0 && d <= 6);

/**
 * Validates a settings change. `change` may hold any of workStartMin, workEndMin, daysOff.
 * Returns { ok, settings, error }. On bad input `settings` is the previous value, unchanged.
 * error: null | 'end-not-after-start' | 'invalid'; `message` is the near message for the first.
 */
export function validateSettings(previous, change) {
  const next = { ...previous, ...change };
  const keep = (error, message = null) => ({ ok: false, settings: previous, error, message });
  if (!validTime(next.workStartMin) || !validTime(next.workEndMin) || !validDays(next.daysOff)) {
    return keep('invalid');
  }
  if (next.workEndMin <= next.workStartMin) return keep('end-not-after-start', MAP_TIME_TEXTS.endBeforeStart);
  const settings = {
    workStartMin: next.workStartMin,
    workEndMin: next.workEndMin,
    daysOff: [...new Set(next.daysOff)].sort((a, b) => a - b),
  };
  if (next.bgm === false) settings.bgm = false; // background music off (default on; batch 13)
  return { ok: true, settings, error: null, message: null };
}
