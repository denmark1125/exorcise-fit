/**
 * map-progress.js: Stop clears, unlocking and the map button (Requirements 3.10, 3.11, 3.13, 5).
 *
 * Pure. No clock, no storage, no DOM. The progress value is the one Storage keeps under
 * `exfit.progress`: { cleared: { [stopId]: 'YYYY-MM-DD' } }. A Stop is cleared exactly when it has an
 * entry, and the entry is its Stamp. Unlocked Stops and the Map-cleared flag are derived, never stored.
 *
 * `map` is the Map config (an array of Stops, in order). Ids in `progress` that are not in `map` are
 * kept as data and ignored by every question below.
 */

export const PRIMARY_LABELS = Object.freeze({
  start: 'Start: Stop 1',
  replay: 'Replay a Stop',
});

export function emptyProgress() {
  return { cleared: {} };
}

const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const clearedMap = (progress) =>
  progress && typeof progress === 'object' && progress.cleared && typeof progress.cleared === 'object'
    ? progress.cleared
    : {};

/** True when the Stop has a Stop clear (and so a Stamp). */
export function isCleared(progress, stopId) {
  return hasOwn(clearedMap(progress), stopId);
}

/** The Stamp date of a cleared Stop, or null. */
export function stampDate(progress, stopId) {
  const c = clearedMap(progress);
  return hasOwn(c, stopId) ? c[stopId] : null;
}

/**
 * Stop ids that can be started: Stop 1, every Stop whose predecessor is cleared, and every cleared Stop.
 * Derived from the cleared set only, so a cleared Stop is never locked again.
 */
export function unlockedIds(progress, map) {
  return map
    .filter((stop, i) => i === 0 || isCleared(progress, stop.id) || isCleared(progress, map[i - 1].id))
    .map((stop) => stop.id);
}

/** Requirement 5 criterion 1 and 6: Stop 1 always, Stop N once N-1 is cleared, replays any time. */
export function canStart(progress, stopId, map) {
  return unlockedIds(progress, map).includes(stopId);
}

/** Requirement 22: every Stop of the Map config has a first clear. An empty map is never cleared. */
export function mapCleared(progress, map) {
  return map.length > 0 && map.every((stop) => isCleared(progress, stop.id));
}

/** The lowest-numbered Stop that is unlocked and not cleared, or null. */
export function nextStopId(progress, map) {
  const open = new Set(unlockedIds(progress, map));
  const stop = map.find((s) => open.has(s.id) && !isCleared(progress, s.id));
  return stop ? stop.id : null;
}

/** Requirement 3 criterion 13: the hint for a locked Stop, or null when it can be started. */
export function lockedHint(progress, stopId, map) {
  const i = map.findIndex((s) => s.id === stopId);
  if (i < 0 || canStart(progress, stopId, map)) return null;
  return `Clear Stop ${i} to unlock.`;
}

/**
 * Requirement 3 criteria 10 and 11: what the primary button does.
 *   no clear at all          -> { kind: 'start',    stopId: first Stop,  label: 'Start: Stop 1' }
 *   a Stop left to play      -> { kind: 'continue', stopId: that Stop,   label: 'Continue: Stop N' }
 *   Map cleared              -> { kind: 'replay',   stopId: null,        label: 'Replay a Stop' } (the caller shows the picker)
 */
export function primaryAction(progress, map) {
  if (mapCleared(progress, map)) return { kind: 'replay', stopId: null, label: PRIMARY_LABELS.replay };
  const anyCleared = map.some((s) => isCleared(progress, s.id));
  const id = nextStopId(progress, map);
  const n = map.findIndex((s) => s.id === id) + 1;
  if (!anyCleared) return { kind: 'start', stopId: id, label: `Start: Stop ${n}` };
  return { kind: 'continue', stopId: id, label: `Continue: Stop ${n}` };
}

/**
 * (progress, event) -> progress. Never mutates; returns the same object when nothing changes.
 *   { type: 'cleared', stopId, dateKey }  first clear stores dateKey; a replay never changes the stored date.
 *   { type: 'notCleared', stopId }        no change.
 * When `map` is given, an unknown or locked Stop is ignored too (Requirement 5 criterion 10).
 */
export function reduceProgress(progress, event, map) {
  if (!event || event.type !== 'cleared') return progress;
  const { stopId, dateKey } = event;
  if (typeof stopId !== 'string' || typeof dateKey !== 'string') return progress;
  if (isCleared(progress, stopId)) return progress;
  if (map && !canStart(progress, stopId, map)) return progress;
  return { ...progress, cleared: { ...clearedMap(progress), [stopId]: dateKey } };
}
