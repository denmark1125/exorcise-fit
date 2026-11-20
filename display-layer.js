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
  const camera = screen === 'starting' || screen === 'precheck' || screen === 'calibration';
  return {
    video: camera,
    stage: !camera,
    coach: camera || screen === 'session',
    debugPanel: debug && (camera || screen === 'session'),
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

function hintMarkup() {
  return `<div class="raise-hint">${shapeMarkup(snackArt.shape('hands'), 'hint-icon')}<span>Raise both hands, 1 second</span></div>`;
}

// Default renderers. Each returns { key, html }; the key decides when to rebuild.
renderers.session = (vm) => {
  const s = vm.segment;
  const step = s.tutorialStep;
  const demons = s.smallDemons
    .map((k) => img(k === 'knees' ? 'demon_knee' : 'demon_shallow', 'small-demon', k === 'knees' ? 'Knee Pincher' : 'Shallow Imp'))
    .join('');
  const showCount = s.phase !== 'intro' && s.phase !== 'tutorial';
  const key = ['session', s.phase === 'announce' ? 'announce' : s.phase, s.moveName, step?.key, s.hint, s.smallDemons.join(','), showCount].join('|');
  const html = `
    ${showCount ? `<div class="seg-move far-panel">${esc(s.moveName)}</div>
    <div class="seg-row"><span class="seg-count" data-live="count"></span><span class="seg-time" data-live="time"></span></div>` : ''}
    ${step ? `<div class="tut-illustration">${shapeMarkup(snackArt.shape(step.shape), 'tut-shape')}</div>${img('coach', 'tut-coach', 'Coach')}` : ''}
    ${s.hint ? hintMarkup() : ''}
    <div class="small-demons">${demons}</div>
    ${showCount ? img(s.demonKey, 'seg-demon', s.demonName) : ''}
    <button class="btn btn-stop" data-intent="stop">Stop</button>`;
  return { key, html };
};

renderers['fair-map'] = (vm) => {
  const m = vm.fairMap;
  const stops = m.stops
    .map((s) => `<button class="map-stop ${s.state}" ${s.state === 'locked' ? 'disabled' : `data-intent="startStop" data-arg="${esc(s.id)}"`}>
        <span class="map-stop-label">${esc(s.label)}<br>${esc(s.demonName)}</span>
        ${s.hint ? `<span class="map-hint">${esc(s.hint)}</span>` : ''}
        ${s.noStamp ? '<span class="map-hint">No stamp yet.</span>' : ''}
      </button>`)
    .reverse()
    .join('');
  const html = `<div class="map-title near-panel">Temple Fair Map</div>
    <div class="map-list">${stops}</div>
    <div class="map-time near-panel">${esc(m.timeText)}</div>
    <div class="map-bottom">
      <div class="map-demon-slot">${img(m.demonKey, 'map-demon', m.demonName)}</div>
      <div class="map-buttons">
        <button class="btn btn-primary" data-intent="primary">${esc(m.primary.label)}</button>
        <button class="btn" data-intent="justMoved">I just moved</button>
      </div>
    </div>`;
  return { key: html, html };
};

renderers.results = (vm) => {
  const r = vm.results;
  const html = `<div class="res-lines near-panel">${r.lines.map((l) => `<p>${esc(l)}</p>`).join('')}</div>
    <div class="res-demons">${img(r.demonKey, `res-stop-demon ${r.stopDemonState}`, '')}
      <div class="res-sitting" style="transform:scale(${(r.sittingAfter / 2).toFixed(3)})">${img(r.sittingKey, 'res-sitting-img', r.sittingName)}</div></div>
    <div class="res-stamp near-panel">${r.stampState !== 'none' ? img(r.stampKey, 'res-stamp-img', 'Stamp') : ''}<span>${esc(r.stampText)}</span></div>
    <div class="res-info near-panel">${r.info.map((l) => `<p>${esc(l)}</p>`).join('')}</div>
    ${r.cameraOn ? hintMarkup() : ''}
    <button class="btn btn-primary res-primary" data-intent="primary">${esc(r.primaryLabel)}</button>
    ${r.secondaryLabel ? `<button class="btn res-secondary" data-intent="secondary">${esc(r.secondaryLabel)}</button>` : ''}
    ${img('coach', 'res-coach', 'Coach')}`;
  return { key: html, html };
};

renderers['map-cleared'] = (vm) => {
  const html = `<div class="cleared-title far-panel">Map cleared! Well done.</div>
    <div class="cleared-stamps">${vm.mapCleared.stamps.map((k) => img(k, 'cleared-stamp', 'Stamp')).join('')}</div>
    <button class="btn btn-primary" data-intent="primary">Back to the map</button>`;
  return { key: html, html };
};

renderers.starting = () => ({ key: 'starting', html: '' });
renderers.precheck = () => ({ key: 'precheck', html: '<button class="btn btn-stop" data-intent="stop">Stop</button>' });
renderers.calibration = () => ({ key: 'calibration', html: '<button class="btn btn-stop" data-intent="stop">Stop</button>' });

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
    document.body.className = `snack screen-${vm.screen}`;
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
    const c = se.layer.querySelector('[data-live="count"]');
    const t = se.layer.querySelector('[data-live="time"]');
    if (c && snackLast.count !== vm.segment.count) {
      c.textContent = vm.segment.count;
      snackLast.count = vm.segment.count;
      if (vm.segment.popCount !== snackLast.pop && typeof c.animate === 'function') {
        c.animate([{ transform: 'scale(1.35)' }, { transform: 'scale(1)' }], { duration: 160, easing: 'ease-out' });
      }
      snackLast.pop = vm.segment.popCount;
    }
    if (t && snackLast.time !== vm.segment.timeLeft) {
      t.textContent = vm.segment.countdown ? '' : vm.segment.timeLeft;
      snackLast.time = vm.segment.timeLeft;
    }
  }
  // Notice banner (near messages; hides after 6 s or on tap).
  const n = vm.notice ? vm.notice.text : '';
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
  if (vis.video) drawOverlay(e, state.landmarks);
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
