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
  if (state.snack) {
    renderSnack(state, e);
    return;
  }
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

// ─── Snack mode (exorcism-snack) ──────────────────────────────────────────────
//
// render() hands state.snack (SnackApp.viewModel()) to renderSnack(). Each screen is rebuilt from a
// template only when its structure key changes; per-frame values (count, time) are written in place.
// Buttons carry data-intent / data-arg; bindControls() turns a click into one intent call.

/** Which shared elements a snack screen shows (pure). */
export function visibilityForScreen(screen, { debug = false } = {}) {
  // While playing the user sees the camera, framed by the Stop background (mockup v1).
  const camera = screen === 'starting' || screen === 'precheck' || screen === 'calibration' || screen === 'session';
  return {
    video: camera,
    frame: camera,
    stage: !camera,
    coach: camera,
    debugPanel: debug && camera,
    progress: screen === 'starting',
  };
}

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** Markup for a drawn shape: [{ tag, attrs, text? }] using only safe SVG tags (snack-art.js). */
export function shapeMarkup(shape, cls = '') {
  if (!shape) return '';
  const node = (n) => {
    const attrs = Object.entries(n.attrs ?? {}).map(([k, v]) => ` ${k}="${esc(v)}"`).join('');
    const kids = (n.children ?? []).map(node).join('');
    return `<${n.tag}${attrs}>${esc(n.text ?? '')}${kids}</${n.tag}>`;
  };
  return `<svg class="${cls}" viewBox="${esc(shape.viewBox)}" aria-hidden="true">${shape.nodes.map(node).join('')}</svg>`;
}

const snackLast = { key: null, count: null, time: null, pop: 0, screenClass: null, stageSrc: null, notice: null, vis: null };
let snackEls = null;
let renderers = {};
let snackArt = { url: () => null, shape: () => null, onStage: () => {} };

/** snack-app art adapter: url(key) -> local '/art/..' or null; shape(name) -> drawn shape. */
export function setSnackArt(art) {
  snackArt = { ...snackArt, ...art };
}

/** Screen renderers can be replaced per screen: { [screen]: (vm) => { key, html } }. */
export function setSnackRenderers(r) {
  renderers = { ...renderers, ...r };
}

function getSnackEls() {
  if (!snackEls) {
    snackEls = {
      stage: document.getElementById('snack-stage'),
      frame: document.getElementById('snack-frame'),
      layer: document.getElementById('snack-layer'),
      notice: document.getElementById('snack-notice'),
    };
  }
  return snackEls;
}

function img(key, cls, alt = '') {
  const url = snackArt.url(key);
  return url ? `<img class="${cls}" src="${esc(url)}" alt="${esc(alt)}" decoding="async">` : `<div class="${cls} art-fallback">${esc(alt)}</div>`;
}
export { img as artImg };

// Screen markup lives in map-screen.js and snack-screens.js; main.js registers it with
// setSnackRenderers(). This module only puts it into the page and writes per-frame values.

/**
 * Where a Small demon stands beside the legs, in screen pixels (the video is mirrored).
 * knees: right of the outer knee on screen; shallow: left of the hips on screen. null without a pose.
 */
export function impPlacement(kind, landmarks, video, box, impW) {
  if (!landmarks || landmarks.length < 27 || !video.w || !video.h) return null;
  const p = (i) => {
    const q = mapLandmarkToCanvas(landmarks[i], video.w, video.h, box.w, box.h);
    return { x: box.w - q.x, y: q.y }; // mirrored like the video
  };
  if (kind === 'knees') {
    const a = p(25);
    const b = p(26);
    return { left: Math.min(box.w - impW, Math.max(a.x, b.x) + box.w * 0.04), top: (a.y + b.y) / 2 };
  }
  const a = p(23);
  const b = p(24);
  return { left: Math.max(0, Math.min(a.x, b.x) - impW - box.w * 0.04), top: (a.y + b.y) / 2 };
}

function stageFor(vm) {
  if (vm.screen === 'fair-map' || vm.screen === 'map-cleared') return { key: 'bg_fairmap', colour: '#2a1d14' };
  if (vm.stop) return { key: vm.stop.backgroundKey, colour: vm.stop.colour };
  return { key: null, colour: '#000' };
}

function renderSnack(state, e) {
  const vm = state.snack;
  const se = getSnackEls();
  const vis = visibilityForScreen(vm.screen, { debug: vm.debug });
  const visKey = JSON.stringify(vis) + vm.screen;
  if (snackLast.vis !== visKey) {
    snackLast.vis = visKey;
    if (e.video) e.video.style.visibility = vis.video ? 'visible' : 'hidden';
    if (e.canvas) e.canvas.style.visibility = vis.video ? 'visible' : 'hidden';
    if (se.stage) se.stage.style.display = vis.stage ? 'block' : 'none';
    if (se.frame) se.frame.style.display = vis.frame ? 'block' : 'none';
    document.body.className = `snack screen-${vm.screen}`;
  }
  // The Stop background framing the camera (mockup v1, "Temple frame").
  const frameUrl = vm.stop ? snackArt.url(vm.stop.backgroundKey) : null;
  if (se.frame && snackLast.frameUrl !== frameUrl) {
    snackLast.frameUrl = frameUrl;
    se.frame.style.backgroundImage = frameUrl ? `url("${frameUrl}")` : 'none';
    se.frame.style.backgroundColor = frameUrl ? 'transparent' : vm.stop?.colour ?? 'transparent';
  }
  // Stage background: the art when it is ready, else the fallback colour (Requirement 24.12).
  const st = stageFor(vm);
  const src = st.key ? snackArt.url(st.key) : null;
  const stageKey = `${src}|${st.colour}`;
  if (se.stage && snackLast.stageSrc !== stageKey) {
    snackLast.stageSrc = stageKey;
    se.stage.style.backgroundColor = st.colour;
    if (src) se.stage.setAttribute('src', src);
    else se.stage.removeAttribute('src');
  }
  // Screen body.
  // The stage box, not window.innerHeight, so markers stay on the painted circles when the
  // iPhone address bar shows or hides.
  const stage = { w: se.layer?.clientWidth || window.innerWidth, h: se.layer?.clientHeight || window.innerHeight };
  const r = (renderers[vm.screen] ?? (() => ({ key: vm.screen, html: '' })))(vm, { stage, img, shape: snackArt.shape });
  if (se.layer && snackLast.key !== r.key) {
    snackLast.key = r.key;
    se.layer.innerHTML = r.html;
    snackLast.count = null;
    snackLast.time = null;
  }
  // Live values of the Segment screen, with the count pop (Requirement 18 criterion 6).
  if (vm.screen === 'session' && se.layer) {
    const sg = vm.segment;
    const c = se.layer.querySelector('[data-live="count"]');
    const t = se.layer.querySelector('[data-live="time"]');
    if (c && snackLast.count !== sg.count) {
      c.textContent = sg.count;
      snackLast.count = sg.count;
      if (sg.popCount !== snackLast.pop && typeof c.animate === 'function') {
        c.animate([{ transform: 'scale(1.35)' }, { transform: 'scale(1)' }], { duration: 160, easing: 'ease-out' });
      }
      snackLast.pop = sg.popCount;
    }
    const time = sg.countdown ? '' : sg.timeLeft;
    if (t && snackLast.time !== time) {
      t.textContent = time;
      snackLast.time = time;
    }
    const bar = se.layer.querySelector('[data-live="bar"]');
    if (bar) bar.style.width = `${Math.round(sg.segmentFraction * 100)}%`;
    const hp = se.layer.querySelector('[data-live="hp"]');
    if (hp) hp.style.width = `${Math.round(sg.hp * 100)}%`;
    // Small demons stand beside the legs, at the knees or hips; without a pose, lower right.
    const box = { w: e.video?.clientWidth || stage.w, h: e.video?.clientHeight || stage.h };
    const vsz = { w: e.video?.videoWidth || 0, h: e.video?.videoHeight || 0 };
    for (const el of se.layer.querySelectorAll('[data-imp]')) {
      const kind = el.getAttribute('data-imp');
      const w = el.offsetWidth || box.h * 0.14;
      const at = impPlacement(kind, state.landmarks, vsz, box, w) ?? { left: box.w - w - box.w * 0.04, top: box.h * 0.62 };
      el.style.left = `${at.left}px`;
      el.style.top = `${at.top}px`;
      const b = se.layer.querySelector(`[data-bubble="${kind}"]`);
      if (b) {
        b.style.left = `${Math.max(4, Math.min(at.left - 6, box.w - (b.offsetWidth || 100) - 4))}px`;
        b.style.top = `${at.top - (el.offsetHeight || w) / 2}px`;
      }
    }
  }
  // Notice: inside the map's sheet on the map (mockup v1), a top banner elsewhere.
  const n = vm.notice && vm.screen !== 'fair-map' ? vm.notice.text : '';
  if (se.notice && snackLast.notice !== n) {
    snackLast.notice = n;
    se.notice.textContent = n;
    se.notice.style.display = n ? 'block' : 'none';
  }
  // Shared elements.
  setText(e.coach, 'coach', state.coachMessage);
  const near = state.coachDistance === 'near';
  if (e.coach && last.coachNear !== near) {
    e.coach.classList.toggle('coach-near', near);
    last.coachNear = near;
  }
  setDisplay(e.coach, 'showCoach', vis.coach && !!state.coachMessage);
  setDisplay(e.rep, 'showRep', false);
  setDisplay(e.list, 'showList', false);
  setDisplay(e.status, 'showStatus', false);
  setDisplay(e.debug, 'showDebug', vis.debugPanel);
  if (vis.debugPanel) DebugPanel.render(state);
  const lp = state.loadProgress;
  renderProgress(e, vis.progress && lp != null && lp < 1, lp);
  if (vis.video) {
    drawOverlay(e, state.landmarks);
    // Knees caving in: a red glow ring at the knees while the Knee Pincher is on screen (mockup v1).
    if (vm.segment?.smallDemons.includes('knees')) drawKneeRing(e, state.landmarks);
  }
}

function drawKneeRing(e, landmarks) {
  const { ctx, video, canvas } = e;
  if (!ctx || !video || !canvas || !landmarks || landmarks.length < 27 || !video.videoWidth) return;
  const cssW = video.clientWidth;
  const cssH = video.clientHeight;
  const a = mapLandmarkToCanvas(landmarks[25], video.videoWidth, video.videoHeight, cssW, cssH);
  const b = mapLandmarkToCanvas(landmarks[26], video.videoWidth, video.videoHeight, cssW, cssH);
  const rx = Math.abs(a.x - b.x) / 2 + cssW * 0.05;
  const ry = Math.max(cssH * 0.02, rx * 0.45);
  ctx.save();
  ctx.beginPath();
  ctx.ellipse((a.x + b.x) / 2, (a.y + b.y) / 2, rx, ry, 0, 0, Math.PI * 2);
  ctx.strokeStyle = '#ff5a3c';
  ctx.lineWidth = 4;
  ctx.shadowColor = '#ff5a3c';
  ctx.shadowBlur = 12;
  ctx.stroke();
  ctx.restore();
}

/** Delegated click handling: one call per tap, inside the browser's click event (audio unlock). */
export function bindControls(onIntent) {
  const se = getSnackEls();
  const handler = (ev) => {
    const btn = ev.target.closest?.('[data-intent]');
    if (!btn || btn.disabled) return;
    onIntent(btn.getAttribute('data-intent'), btn.getAttribute('data-arg') ?? undefined);
  };
  se.layer?.addEventListener('click', handler);
  se.notice?.addEventListener('click', () => onIntent('noticeClose'));
}

export const DisplayLayer = { render, bindControls, setSnackArt, setSnackRenderers };
