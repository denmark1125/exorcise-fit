/**
 * debug-panel.js — live values + threshold controls inside #debug-panel.
 *
 * DebugPanel is the ONLY writer of the contents of #debug-panel. Visibility
 * (display on/off) is decided by display-layer.js (visibilityForPhase).
 *
 * The controls are built ONCE on the first render(); afterwards only the text
 * of the live-value spans is updated, and only when it changed, so dragging or
 * typing in an input is never interrupted.
 *
 * Requirements: 3.7, 6.4, 6.5
 */

import { Config } from './config.js';

/** Allowed range and step for every Config threshold. */
export const THRESHOLD_SPECS = [
  { key: 'emaAlpha',            min: 0.05, max: 1,    step: 0.05 },
  { key: 'downThreshold',       min: 0.2,  max: 1,    step: 0.01 },
  { key: 'deepThreshold',       min: 0.2,  max: 1,    step: 0.01 },   // depth needed for a Perfect
  { key: 'upThreshold',         min: 0.5,  max: 1.2,  step: 0.01 },
  { key: 'minRepDurationMs',    min: 0,    max: 3000, step: 50 },
  { key: 'legLiftDivergence',   min: 0.02, max: 1,    step: 0.01 },
  { key: 'hipDescentThreshold', min: 0,    max: 1,    step: 0.01 },
  { key: 'kneeWidthThreshold',  min: 0.3,  max: 1.2,  step: 0.01 },
  { key: 'visibilityMin',       min: 0,    max: 1,    step: 0.05 },
  { key: 'maxPauseMs',          min: 0,    max: 5000, step: 100 },
  { key: 'lowStanceThreshold',  min: 0.5,  max: 1,    step: 0.01 },
  { key: 'artEnabled',          min: 0,    max: 1,    step: 1 },   // art on/off, to compare FPS (Req 24.15)
];

export const PAUSED_TEXT = 'paused (landmarks not visible)';

/** Format a number with fixed digits; '--' for null/undefined/NaN/Infinity. */
export function formatNumber(value, digits = 2) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '--';
  return value.toFixed(digits);
}

/**
 * Parse raw input text for a threshold. Returns the value clamped to
 * [spec.min, spec.max], or null if the text is empty / not a finite number
 * (caller keeps the previous value).
 */
export function parseThresholdInput(raw, spec) {
  if (raw === null || raw === undefined) return null;
  const text = String(raw).trim();
  if (text === '') return null;
  const n = Number(text);
  if (!Number.isFinite(n)) return null;
  return Math.min(spec.max, Math.max(spec.min, n));
}

/** Live-value lines for the given state (pure; used by render and tests). */
export function composeLiveLines(landmarks, metrics, paused, fps, people = null, detectHz = null, music = null) {
  const lines = {};
  lines.music = music ? `music ${music.track ?? '-'} ${music.paused ? 'paused' : 'playing'} ${formatNumber(music.currentTime, 1)}s` : '';
  lines.fps = `FPS ${formatNumber(fps, 0)}` + (detectHz != null ? `  detect ${formatNumber(detectHz, 0)}/s` : '');
  // Palanquin Duet: poses detected and real, different people counted.
  lines.people = people
    ? `people ${people.detected} detected, ${people.counted} counted` + (people.why?.length ? ` [${people.why.join(',')}]` : '')
    : '';
  if (paused) {
    lines.metrics = PAUSED_TEXT;
  } else {
    lines.metrics =
      `depth ${formatNumber(metrics?.depthRatio, 2)}  ` +
      `kneeW ${formatNumber(metrics?.kneeWidthRatio, 2)}`;
  }
  for (const idx of [23, 24, 25, 26]) {
    const lm = landmarks?.[idx];
    lines[`lm${idx}`] = `${idx}: x ${formatNumber(lm?.x, 3)} y ${formatNumber(lm?.y, 3)}`;
  }
  return lines;
}

// ─── DOM (built lazily, once) ─────────────────────────────────────────────────

let built = false;
const liveEls = {};      // key -> span
let detailsOpen = false; // mirrors the threshold <details> open state
const lastText = {};     // key -> last written text

function makeLine(root, key) {
  const div = document.createElement('div');
  const span = document.createElement('span');
  div.appendChild(span);
  root.appendChild(div);
  liveEls[key] = span;
}

function build(root) {
  built = true;
  root.textContent = '';

  const live = document.createElement('div');
  for (const key of ['fps', 'people', 'music', 'metrics', 'lm23', 'lm24', 'lm25', 'lm26']) makeLine(live, key);
  root.appendChild(live);

  const details = document.createElement('details');
  details.addEventListener('toggle', () => { detailsOpen = details.open; });
  const summary = document.createElement('summary');
  summary.textContent = 'Thresholds';
  details.appendChild(summary);

  for (const spec of THRESHOLD_SPECS) {
    const label = document.createElement('label');
    const valueSpan = document.createElement('span');
    valueSpan.textContent = formatNumber(Config[spec.key], 3);
    label.append(`${spec.key}: `, valueSpan, ' ');

    const input = document.createElement('input');
    input.type = 'number';
    input.min = String(spec.min);
    input.max = String(spec.max);
    input.step = String(spec.step);
    input.value = String(Config[spec.key]);
    input.addEventListener('input', () => {
      const v = parseThresholdInput(input.value, spec);
      if (v === null) return; // keep previous value
      Config[spec.key] = v;
      valueSpan.textContent = formatNumber(v, 3);
    });
    label.appendChild(input);
    details.appendChild(label);
  }
  root.appendChild(details);
}

/**
 * render — call once per frame while the panel is visible.
 * @param {{landmarks?:Array, debugValues?:{metrics?:object, paused?:boolean, fps?:number}}} state
 */
export function render(state) {
  const root = document.getElementById('debug-panel');
  if (!root) return;
  if (!built) build(root);

  const dv = state.debugValues ?? {};
  const lines = composeLiveLines(state.landmarks, dv.metrics, !!dv.paused, dv.fps, dv.people ?? null, dv.detectHz ?? null, dv.music ?? null);
  for (const key of Object.keys(lines)) {
    if (liveEls[key] && lastText[key] !== lines[key]) {
      liveEls[key].textContent = lines[key];
      lastText[key] = lines[key];
    }
  }
}

/** True while the threshold <details> is open (read by DisplayLayer). */
export function isDetailsOpen() {
  return detailsOpen;
}

export const DebugPanel = { render, isDetailsOpen };
