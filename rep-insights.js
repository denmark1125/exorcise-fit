/**
 * rep-insights.js: post-set squat analysis (batch 18, rep-insights spec).
 * Pure: no DOM, no clock reads, no randomness. Requirements 2.1–2.3.
 *
 * Records come from RepCounter.repList after a squat segment.
 * Fields: { depth, downMs, upMs, asymmetry } — all numbers, ideally finite and >= 0.
 */
import { BALANCE_EVEN_THRESHOLD, BALANCE_UNEVEN_THRESHOLD } from './snack-constants.js';

const TREND_MIN_REPS = 6;
const TEMPO_BALANCE_MIN_REPS = 3; // at least this many reps before showing tempo / balance lines
const TREND_THRESHOLD = 0.05;
const TEMPO_RUSH_MS = 1000;

/** Returns the median of `xs` (all assumed finite). Empty array returns 0. */
export function median(xs) {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : s[m - 1]; // lower of two middle values for even length
}

const fin = (x) => Number.isFinite(x) && x >= 0;
const mean = (xs) => xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0;

/**
 * summarize(records) → { reps, depthTrend, _depthPct, tempo, balance, tempoValid, balanceValid }
 * @param {Array<{depth:number, downMs:number, upMs:number, asymmetry:number}>} records
 */
export function summarize(records) {
  const recs = Array.isArray(records) ? records : [];
  const depths = recs.map((r) => r.depth).filter(fin);
  const downs  = recs.map((r) => r.downMs).filter(fin);
  const ups    = recs.map((r) => r.upMs).filter(fin);
  const asym   = recs.map((r) => r.asymmetry).filter(fin);

  // ── depthTrend ──────────────────────────────────────────────────────────
  let depthTrend;
  let _depthPct = null;
  if (depths.length < TREND_MIN_REPS) {
    depthTrend = 'too-few';
  } else {
    const n = depths.length;
    const third = Math.floor(n / 3);
    const firstMean = mean(depths.slice(0, third));
    const lastMean  = mean(depths.slice(Math.ceil((2 * n) / 3)));
    const ratio = firstMean > 0 ? lastMean / firstMean : 1;
    if (ratio <= 1 - TREND_THRESHOLD) {
      depthTrend = 'improving';
    } else if (firstMean > 0 && lastMean > 0 && firstMean / lastMean <= 1 - TREND_THRESHOLD) {
      depthTrend = 'declining';
    } else {
      depthTrend = 'steady';
    }
    // _depthPct: % change first→last (negative = deeper). Used by snack-screens.js for display.
    _depthPct = firstMean > 0 ? Math.round((lastMean / firstMean - 1) * 100) : null;
  }

  // ── tempo ───────────────────────────────────────────────────────────────
  const medianDownMs = median(downs);
  const medianUpMs   = median(ups);
  const tempo = { medianDownMs, medianUpMs, rushed: medianDownMs + medianUpMs < TEMPO_RUSH_MS };

  // ── balance ─────────────────────────────────────────────────────────────
  const med = median(asym);
  const balance = med < BALANCE_EVEN_THRESHOLD    ? 'even'
    : med < BALANCE_UNEVEN_THRESHOLD ? 'slightly-uneven'
    : 'uneven';

  return {
    reps: recs.length, depthTrend, _depthPct, tempo, balance,
    tempoValid:   downs.length >= TEMPO_BALANCE_MIN_REPS,
    balanceValid: asym.length  >= TEMPO_BALANCE_MIN_REPS,
  };
}
