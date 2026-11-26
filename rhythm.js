/**
 * rhythm.js: the drum guide (game feel v3, owner 2026-11-26). Pure; time is passed in.
 * Guidance and feedback only: a rep off the beat still counts exactly as before.
 *
 * One beat cycle = one squat: "Down" for the first half, "Up" for the second half.
 * A rep is counted by RepCounter when the user is standing again, so it is judged against the end
 * of a cycle (the drum hit): within ±0.6 s it is Perfect, otherwise Good. There is no miss.
 */
export const BEAT_DEFAULT_MS = 3000;
export const BEAT_MIN_MS = 2400;
export const BEAT_MAX_MS = 4000;
export const BEAT_SLOWER_MS = 300;
export const BEAT_FASTER_MS = 200;
export const PERFECT_WINDOW_MS = 600;
export const PACE_WINDOW = 3;

export function createBeat(startMs, periodMs = BEAT_DEFAULT_MS) {
  return { startMs, periodMs, lastRepMs: null, intervals: [] };
}

/** Position in the current cycle, 0..1 (0 = standing at the drum hit, 0.5 = bottom). */
export function beatPhase(beat, nowMs) {
  const t = (nowMs - beat.startMs) / beat.periodMs;
  return t - Math.floor(t);
}

/** 'Down' in the first half of the cycle, 'Up' in the second. */
export function beatCue(beat, nowMs) {
  return beatPhase(beat, nowMs) < 0.5 ? 'Down' : 'Up';
}

/** Index of the cycle that nowMs is in (a new index = a drum hit). */
export function beatIndex(beat, nowMs) {
  return Math.floor((nowMs - beat.startMs) / beat.periodMs);
}

/** Perfect when the rep lands within the window of the nearest drum hit (cycle end); else Good. */
export function judgeRep(beat, repAtMs, windowMs = PERFECT_WINDOW_MS) {
  const k = Math.round((repAtMs - beat.startMs) / beat.periodMs);
  const nearest = beat.startMs + k * beat.periodMs;
  return Math.abs(repAtMs - nearest) <= windowMs ? 'perfect' : 'good';
}

/**
 * Adaptive pace: after 3 reps all slower than the beat, slow it by 0.3 s (at most 4.0 s); after 3 reps
 * all faster, speed it up by 0.2 s (at least 2.4 s). The beat restarts at this rep, so the next drum
 * hit is one new period away. The player is never pushed past their own pace.
 */
export function adaptPace(beat, repAtMs) {
  if (beat.lastRepMs === null) return { ...beat, lastRepMs: repAtMs };
  const intervals = [...beat.intervals, repAtMs - beat.lastRepMs].slice(-PACE_WINDOW);
  let periodMs = beat.periodMs;
  let changed = false;
  if (intervals.length === PACE_WINDOW) {
    if (intervals.every((d) => d > beat.periodMs)) {
      periodMs = Math.min(BEAT_MAX_MS, beat.periodMs + BEAT_SLOWER_MS);
      changed = periodMs !== beat.periodMs;
    } else if (intervals.every((d) => d < beat.periodMs)) {
      periodMs = Math.max(BEAT_MIN_MS, beat.periodMs - BEAT_FASTER_MS);
      changed = periodMs !== beat.periodMs;
    }
  }
  return {
    startMs: changed ? repAtMs : beat.startMs,
    periodMs,
    lastRepMs: repAtMs,
    intervals: changed ? [] : intervals,
  };
}
