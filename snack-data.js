/**
 * snack-data.js: what one finished Session changes in the stored data (Requirements 5, 20, 21, 22).
 *
 * Pure. The clock is an argument (nowMs); there is no Date.now() here. Persisting the returned data
 * is the caller's job (Storage.save per key).
 *
 * data          = the Storage.load() shape: { settings, demon, lastMoved, progress, sessions, ... }
 * sessionResult = { segments: [{ moveId?, units, completed }], formErrors?: { knees, shallow },
 *                   converted?, startedAtMs? }
 *                 `segments` holds one entry per Segment that started, in order. Planned Segments that
 *                 never started are missing from the list and count as units 0, not completed.
 */
import { applyGrowth, localDateKey, shrink } from './demon-time.js';
import { MAP_CONFIG } from './stops.js';
import { FINISHED_SESSION_SHRINK_TOTAL, SEGMENT_SHRINK_STEPS } from './snack-constants.js';
import { appendSummary } from './storage.js';
import { isCleared, mapCleared, reduceProgress, unlockedIds } from './map-progress.js';

const toCount = (n) => (typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);

/** One entry per PLANNED Segment of the stop. Missing entries are { units: 0, completed: false }. */
function plannedResults(stop, segmentResults) {
  const given = Array.isArray(segmentResults) ? segmentResults : [];
  return stop.segments.map((seg, i) => {
    const r = given[i] && typeof given[i] === 'object' ? given[i] : {};
    return { moveId: r.moveId ?? seg.moveId, units: toCount(r.units), completed: r.completed === true };
  });
}

/**
 * Requirement 20 criteria 1 and 11, Requirement 5 criterion 4.
 * cleared only when every planned Segment ran to the end AND counted at least 1 Unit.
 *   kind 'cleared'       -> outcome 'cleared'
 *   kind 'segmentMissed' -> all Segments ran to the end, at least one counted no Unit
 *   kind 'stopped'       -> any other end (gesture, tap, auto-end, page hidden, error)
 * countedSegments = Segments with at least 1 Unit (the shrink rule of Requirement 21 criterion 4).
 */
export function classifySession(stop, segmentResults) {
  const planned = plannedResults(stop, segmentResults);
  const allCompleted = planned.length > 0 && planned.every((s) => s.completed);
  const everyCounted = planned.length > 0 && planned.every((s) => s.units >= 1);
  const kind = allCompleted && everyCounted ? 'cleared' : allCompleted ? 'segmentMissed' : 'stopped';
  return {
    outcome: kind === 'cleared' ? 'cleared' : 'notCleared',
    kind,
    countedSegments: planned.filter((s) => s.units >= 1).length,
  };
}

/** Demon steps taken off by one Session: 3 in total on a clear (not more), else 1 per counted Segment. */
export function sessionShrinkSteps(classification) {
  return classification.outcome === 'cleared'
    ? FINISHED_SESSION_SHRINK_TOTAL
    : classification.countedSegments * SEGMENT_SHRINK_STEPS;
}

/**
 * Applies one ended Session to the stored data. Returns new data (the input is not changed) plus the
 * flags the result screen needs.
 *
 * - Units >= 1: Last-moved time = nowMs; demon grows to nowMs, then shrinks by sessionShrinkSteps().
 *   Growth is applied first so the clamp at 0 and 5 sees the real size.
 * - Units 0: demon and Last-moved time are untouched.
 * - Stamp and unlock only on a clear; the Stamp date is the local date of the Session start.
 * - The summary is always appended (30 most recent, storage rules).
 *
 * @returns {{ data, outcome, kind, totalUnits, shrinkSteps,
 *             firstClear, alreadyEarned, nextUnlocked: string|null, mapClearedNow }}
 */
export function finishSession(data, stop, sessionResult, nowMs, map = MAP_CONFIG) {
  const result = sessionResult ?? {};
  const planned = plannedResults(stop, result.segments);
  const classification = classifySession(stop, result.segments);
  const totalUnits = planned.reduce((sum, s) => sum + s.units, 0);
  const startMs = typeof result.startedAtMs === 'number' ? result.startedAtMs : nowMs;
  const dateKey = localDateKey(startMs);

  const before = data.progress;
  const after = reduceProgress(before, { type: classification.outcome, stopId: stop.id, dateKey }, map);
  const cleared = classification.outcome === 'cleared';
  const firstClear = cleared && after !== before;
  const alreadyEarned = cleared && !firstClear && isCleared(before, stop.id);
  const unlockedBefore = new Set(unlockedIds(before, map));
  const nextUnlocked = firstClear
    ? (unlockedIds(after, map).find((id) => !unlockedBefore.has(id)) ?? null)
    : null;
  const mapClearedNow = firstClear && !mapCleared(before, map) && mapCleared(after, map);

  const shrinkSteps = totalUnits >= 1 ? sessionShrinkSteps(classification) : 0;
  const demon = totalUnits >= 1 ? shrink(applyGrowth(data.demon, nowMs, data.settings), shrinkSteps) : data.demon;
  const lastMoved = totalUnits >= 1 ? { atMs: nowMs } : data.lastMoved;

  const fe = result.formErrors ?? {};
  const summary = {
    date: dateKey,
    stopId: stop.id,
    units: planned.map((s) => s.units),
    formErrors: { knees: toCount(fe.knees), shallow: toCount(fe.shallow) },
    converted: toCount(result.converted),
    outcome: classification.kind,
    second: planned.filter((s) => s.moveId === 'second').reduce((sum, s) => sum + s.units, 0),
  };

  return {
    data: {
      ...data,
      hasRecord: true,
      demon,
      lastMoved,
      progress: after,
      sessions: appendSummary(data.sessions, summary),
    },
    outcome: classification.outcome,
    kind: classification.kind,
    totalUnits,
    shrinkSteps,
    firstClear,
    alreadyEarned,
    nextUnlocked,
    mapClearedNow,
  };
}
