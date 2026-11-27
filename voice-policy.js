/**
 * voice-policy.js: pure rules for when a Coach line may be spoken (Requirement 16 criteria 5, 6, 8).
 *
 *   line = { text, priority: 'critical' | 'normal', key?, reminder?: boolean, staleAfterMs? }
 *
 * - The same reminder key at most once per REMINDER_SAME_KEY_MS; any two reminders REMINDER_ANY_MS apart.
 *   A rejected reminder is dropped, never queued.
 * - critical while speaking: cancel the playing line, then speak.
 * - normal while speaking: queue (at most VOICE_QUEUE_MAX, oldest dropped); stale items are skipped.
 */
import { REMINDER_SAME_KEY_MS, REMINDER_ANY_MS, VOICE_QUEUE_MAX, VOICE_STALE_MS } from './snack-constants.js';

export function createPolicy() {
  return { lastByKey: {}, lastReminderMs: -Infinity, queue: [] };
}

/**
 * @returns {{ state, action: 'speak' | 'cancel-then-speak' | 'queue' | 'drop' }}
 */
export function decide(state, line, nowMs, speaking) {
  if (!line || typeof line.text !== 'string' || line.text === '') return { state, action: 'drop' };
  // Rep counts are the lowest priority (owner, 2026-11-28): never queued, dropped while anything plays.
  if (line.priority === 'low' && speaking) return { state, action: 'drop' };
  let next = state;
  if (line.reminder) {
    const key = line.key ?? line.text;
    const lastSame = state.lastByKey[key] ?? -Infinity;
    if (nowMs - lastSame < REMINDER_SAME_KEY_MS || nowMs - state.lastReminderMs < REMINDER_ANY_MS) {
      return { state, action: 'drop' };
    }
    next = { ...state, lastByKey: { ...state.lastByKey, [key]: nowMs }, lastReminderMs: nowMs };
  }
  if (!speaking) return { state: next, action: 'speak' };
  if (line.priority === 'critical') return { state: next, action: 'cancel-then-speak' };
  const queue = [...next.queue, { line, atMs: nowMs }].slice(-VOICE_QUEUE_MAX);
  return { state: { ...next, queue }, action: 'queue' };
}

/** The next queued line that is not stale, or null. */
export function nextQueued(state, nowMs) {
  const queue = [...state.queue];
  while (queue.length > 0) {
    const item = queue.shift();
    const limit = item.line.staleAfterMs ?? VOICE_STALE_MS;
    if (nowMs - item.atMs <= limit) return { state: { ...state, queue }, line: item.line };
  }
  return { state: { ...state, queue }, line: null };
}

/** Session end or page leave: forget the queue (the rate limits stay). */
export function clearQueue(state) {
  return { ...state, queue: [] };
}
