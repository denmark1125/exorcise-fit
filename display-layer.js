/**
 * display-layer.js — the ONLY writer of #status-bar, #rep-count,
 * #coach-message, #rep-list and #overlay-canvas, and the show/hide of #debug-panel
 * (its contents belong to debug-panel.js).
 *
 * render(state) is called once per rAF frame. DOM writes are skipped when
 * the value is unchanged. Handlers never touch the DOM; they use setCoach().
 *
 * Phase-specific visibility is decided by the pure visibilityForPhase().
 */

import { DebugPanel } from './debug-panel.js';

/**
 * Which phase-dependent elements are visible. The coach message is always
 * visible. `progress` is only true while loading (render() additionally hides
 * the bar when there is no active load progress). `statusBar` (developer view)
 * is shown only in the counting phase while the debug panel's threshold
 * <details> is open.
 */
export function visibilityForPhase(phase, { debugDetailsOpen = false } = {}) {
  return {
    repCount: phase === 'counting',
    repList: phase === 'counting',
    debugPanel: phase === 'counting',
    progress: phase === 'loading',
    statusBar: phase === 'counting' && debugDetailsOpen === true,
  };
}
/** Landmark indices drawn on the overlay, with one colour each. */
export const LANDMARK_COLORS = {
  23: '#ff4d4d', // left hip
  24: '#ffb020', // right hip
  25: '#3ddc84', // left knee
  26: '#3da5ff', // right knee
};

/**
 * Map a normalised landmark to canvas CSS-pixel coordinates for a video
 * displayed with `object-fit: cover`. Returns UN-mirrored coordinates; the
 * canvas has the same CSS scaleX(-1) as the video, so do not mirror again.
 */
export function mapLandmarkToCanvas(lm, videoW, videoH, canvasW, canvasH) {
  const scale = Math.max(canvasW / videoW, canvasH / videoH);
  const drawnW = videoW * scale;
  const drawnH = videoH * scale;
  return {
    x: lm.x * drawnW - (drawnW - canvasW) / 2,
    y: lm.y * drawnH - (drawnH - canvasH) / 2,
  };
}

/** Compose the #status-bar text (format kept from the old renderStatus). */
export function composeStatusText(phase, repCount, repList, coach) {
  if (phase === 'counting') {
    const recent = (repList ?? [])
      .slice(-5)
      .map((r) => `#${r.repNumber} ${r.formTag}`)
      .join(', ');
    return `${phase} | reps: ${repCount}\n${recent}\n${coach}`;
  }
  return coach ? `${phase}\n${coach}` : phase;
}

// ─── DOM state (lazy, so pure helpers import fine without a DOM) ──────────────

let els = null;
const last = {
  status: null, rep: null, coach: null, coachNear: null, listLen: -1, cw: 0, ch: 0,
  showRep: null, showList: null, showDebug: null, showProgress: null, showStatus: null, statusClass: null, progress: null,
};

function getEls() {
  if (!els) {
    els = {
      video: document.getElementById('video'),
      status: document.getElementById('status-bar'),
      rep: document.getElementById('rep-count'),
      coach: document.getElementById('coach-message'),
      list: document.getElementById('rep-list'),
      debug: document.getElementById('debug-panel'),
      progress: document.getElementById('load-progress'),
      progressBar: document.getElementById('load-progress-bar'),
      canvas: document.getElementById('overlay-canvas'),
    };
    if (els.rep) els.rep.style.fontSize = '15vh';
    els.ctx = els.canvas ? els.canvas.getContext('2d') : null;
  }
  return els;
}

function setText(el, key, value) {
  if (el && last[key] !== value) {
    el.textContent = value;
    last[key] = value;
  }
}

function setDisplay(el, key, visible) {
  if (el && last[key] !== visible) {
    el.style.display = visible ? 'block' : 'none';
    last[key] = visible;
  }
}

function renderProgress(e, show, fraction) {
  setDisplay(e.progress, 'showProgress', show);
  if (!e.progressBar) return;
  const pct = Math.round(Math.min(1, Math.max(0, fraction ?? 0)) * 100);
  if (last.progress !== pct) {
    e.progressBar.style.width = `${pct}%`;
    last.progress = pct;
  }
}

function renderList(el, repList) {
  if (!el || last.listLen === repList.length) return;
  last.listLen = repList.length;
  el.textContent = '';
  for (const r of repList) {
    const row = document.createElement('div');
    row.textContent = `#${r.repNumber} ${r.formTag}`;
    el.appendChild(row);
  }
  el.scrollTop = el.scrollHeight;
}

function drawOverlay(e, landmarks) {
  const { canvas, ctx, video } = e;
  if (!canvas || !ctx || !video) return;
  const cssW = video.clientWidth;
  const cssH = video.clientHeight;
  const dpr = window.devicePixelRatio || 1;
  if (cssW !== last.cw || cssH !== last.ch || canvas.width !== Math.round(cssW * dpr)) {
    canvas.style.width = `${cssW}px`;
    canvas.style.height = `${cssH}px`;
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    last.cw = cssW;
    last.ch = cssH;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);

  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!landmarks || landmarks.length === 0 || !vw || !vh || !cssW || !cssH) return;

  const radius = Math.max(4, cssW * 0.015);
  for (const idx of Object.keys(LANDMARK_COLORS)) {
    const lm = landmarks[idx];
    if (!lm) continue;
    const { x, y } = mapLandmarkToCanvas(lm, vw, vh, cssW, cssH);
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fillStyle = LANDMARK_COLORS[idx];
    ctx.fill();
  }
}

/**
 * render — call once per rAF frame (and for pre-loop status messages).
 * @param {{phase:string, repCount:number, coachMessage:string, coachDistance?:'far'|'near',
 *          repList:Array<{repNumber:number, formTag:string}>,
 *          landmarks:Array, debugValues?:object, loadProgress?:number|null}} state
 */
export function render(state) {
  const e = getEls();
  const repList = state.repList ?? [];
  setText(e.status, 'status',
    composeStatusText(state.phase, state.repCount, repList, state.coachMessage));
  setText(e.rep, 'rep', String(state.repCount));
  setText(e.coach, 'coach', state.coachMessage);
  const near = state.coachDistance === 'near';
  if (e.coach && last.coachNear !== near) {
    e.coach.classList.toggle('coach-near', near);
    last.coachNear = near;
  }
  const vis = visibilityForPhase(state.phase, {
    debugDetailsOpen: DebugPanel.isDetailsOpen(),
  });
  setDisplay(e.status, 'showStatus', vis.statusBar);
  if (last.statusClass !== vis.statusBar) {
    document.body.classList.toggle('status-visible', vis.statusBar);
    last.statusClass = vis.statusBar;
  }
  setDisplay(e.rep, 'showRep', vis.repCount);
  setDisplay(e.list, 'showList', vis.repList);
  setDisplay(e.debug, 'showDebug', vis.debugPanel);
  if (vis.debugPanel) DebugPanel.render(state); // DebugPanel owns the panel's contents
  // loadProgress: 0..1 while loading; null/undefined = no load in progress (done or failed).
  const lp = state.loadProgress;
  renderProgress(e, vis.progress && lp != null && lp < 1, lp);
  renderList(e.list, repList);
  drawOverlay(e, state.landmarks);
}

export const DisplayLayer = { render };
