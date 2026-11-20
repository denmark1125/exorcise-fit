/**
 * segment-clock.js: a pausable countdown for one Segment. Pure; time is always passed in.
 *
 * Elapsed time only grows while the clock is running. There is no global Segment length:
 * every clock gets its own durationMs from the Stop config.
 *
 * Requirements: 9.4, 19.2, 19.3, 19.5
 */

/** @returns {{ durationMs:number, runningSince:number|null, accruedMs:number }} */
export function createClock(durationMs) {
  return { durationMs, runningSince: null, accruedMs: 0 };
}

export function start(c, nowMs) {
  return { ...c, runningSince: nowMs, accruedMs: 0 };
}

export function pause(c, nowMs) {
  if (c.runningSince === null) return c;
  return { ...c, runningSince: null, accruedMs: c.accruedMs + Math.max(0, nowMs - c.runningSince) };
}

export function resume(c, nowMs) {
  if (c.runningSince !== null) return c;
  return { ...c, runningSince: nowMs };
}

export function elapsedMs(c, nowMs) {
  const live = c.runningSince === null ? 0 : Math.max(0, nowMs - c.runningSince);
  return Math.min(c.durationMs, c.accruedMs + live);
}

export function remainingMs(c, nowMs) {
  return Math.max(0, c.durationMs - elapsedMs(c, nowMs));
}

export function isRunning(c) {
  return c.runningSince !== null;
}
