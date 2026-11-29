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
import { MSG, getRank } from './messages.js';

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

/**
 * Chinese banner font size (pure; owner, 2026-11-28): up to 12 characters on one line, longer text on
 * two lines; shrinks to fit the width, never below 22 px and never above 4.6% of the screen height.
 * Each Chinese character is about 1 em wide; the banner's text width is 88% of the screen width.
 */
export function bannerFontPx(chars, screenW, screenH) {
  const perLine = chars <= 12 ? chars : Math.ceil(chars / 2);
  const fit = (0.88 * screenW) / Math.max(1, perLine);
  return Math.round(Math.max(22, Math.min(fit, 0.046 * screenH)));
}

/** Which shared elements a snack screen shows (pure). */
export function visibilityForScreen(screen, { debug = false } = {}) {
  // The camera image is shown only while getting into position (mockup v2). During the Session the
  // Stop background and the Apprentice fill the screen; the camera keeps running for detection, hidden,
  // and shows up only as a small stick-figure window.
  const camera = screen === 'starting' || screen === 'precheck' || screen === 'calibration';
  const playing = screen === 'session' || screen === 'duet';
  return {
    video: camera,
    frame: camera,
    stage: !camera,
    coach: camera || playing,
    debugPanel: debug && (camera || playing),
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

/** Px the Apprentice sinks at full depth, as a fraction of its own height (mockup v2). */
const PLAYER_SINK = 0.12;
const stageLast = { pop: 0, combo: null, blend: null, ring: null };

/** Per-frame values of the play stage: pose cross-fade, hits, combo, charge ring, camera window. */
function renderStage(root, sg, landmarks, video) {
  const q = (k) => root.querySelector(`[data-live="${k}"]`);
  const b = Math.round((sg.blend ?? 0) * 100) / 100;
  if (stageLast.blend !== b || !q('player')?.dataset.set) {
    stageLast.blend = b;
    const stand = q('pstand');
    const pose = q('ppose');
    const player = q('player');
    if (stand) stand.style.opacity = String(1 - b);
    if (pose) pose.style.opacity = String(b);
    if (player) {
      player.style.transform = `translateX(-50%) translateY(${(b * PLAYER_SINK * 100).toFixed(1)}%)`;
      player.dataset.set = '1';
    }
  }
  // A counted Unit is a hit: flash, slash, "-1", the demon shakes (sound comes from audio-director).
  if (sg.popCount !== stageLast.pop) {
    const first = stageLast.pop === 0 && sg.popCount > 1;
    stageLast.pop = sg.popCount;
    const fx = q('fx');
    const demon = q('demon');
    if (!first && fx && typeof fx.animate === 'function') hitJuice(root, q, sg.lastHit === 'perfect');
  }
  // Drum guide ring under the Apprentice: fills on "Down", empties on "Up".
  const beatRing = q('beatring');
  if (beatRing && sg.beatPhase != null) {
    const fill = sg.beatPhase < 0.5 ? sg.beatPhase * 2 : 2 - sg.beatPhase * 2;
    beatRing.style.strokeDashoffset = String(251.3 * (1 - fill));
    const label = q('beatlabel');
    if (label && label.textContent !== sg.beatLabel) label.textContent = sg.beatLabel;
  }
  // Finisher: the demon spins and shrinks off stage in slow motion.
  if (sg.finisher && !stageLast.finisher) {
    q('demon')?.animate?.(
      [{ transform: 'translateX(-50%) rotate(0) scale(1)', opacity: 1, filter: 'brightness(2)' },
        { transform: 'translateX(-50%) rotate(200deg) scale(0.8)', opacity: 1, offset: 0.4 },
        { transform: 'translateX(-50%) translateY(-30vh) rotate(720deg) scale(0)', opacity: 0 }],
      { duration: 1500, easing: 'cubic-bezier(.2,.6,.3,1)', fill: 'forwards' },
    );
  }
  stageLast.finisher = sg.finisher;
  // The demon taunts ("Tired already?"): a slow sideways wobble.
  if (sg.tauntCount !== stageLast.taunt) {
    const firstSeen = stageLast.taunt === undefined;
    stageLast.taunt = sg.tauntCount;
    if (!firstSeen) {
      q('demon')?.animate?.(
        [{ transform: 'translateX(-50%) rotate(0)' }, { transform: 'translateX(-50%) rotate(-8deg) scale(1.06)' },
          { transform: 'translateX(-50%) rotate(8deg) scale(1.06)' }, { transform: 'translateX(-50%) rotate(0)' }],
        { duration: 700, easing: 'ease-in-out' },
      );
    }
  }
  // The Apprentice's HP pips; a hit flashes the figure red and shakes the screen, a heal glows.
  const pips = root.querySelectorAll('[data-pip]');
  pips.forEach((p, i) => p.classList.toggle('on', i < (sg.playerHp ?? 5)));
  if (sg.fxPlayerHit !== stageLast.playerHit) {
    if (stageLast.playerHit !== undefined) {
      q('player')?.animate?.([{ filter: 'none' }, { filter: 'sepia(1) saturate(6) hue-rotate(-30deg) brightness(1.2)' }, { filter: 'none' }], { duration: 400 });
      root.querySelector('.stage')?.animate?.(
        [{ transform: 'translate(0,0)' }, { transform: 'translate(-5px,2px)' }, { transform: 'translate(4px,-2px)' }, { transform: 'translate(0,0)' }],
        { duration: 200 },
      );
      q('me')?.animate?.([{ background: 'rgba(200,30,20,0.9)' }, { background: 'rgba(20,12,30,0.72)' }], { duration: 500 });
    }
    stageLast.playerHit = sg.fxPlayerHit;
  }
  if (sg.fxHeal !== stageLast.heal) {
    if (stageLast.heal !== undefined) q('me')?.animate?.([{ boxShadow: '0 0 0 0 #9fe3a8' }, { boxShadow: '0 0 24px 6px #9fe3a8' }, { boxShadow: '0 0 0 0 #9fe3a8' }], { duration: 700 });
    stageLast.heal = sg.fxHeal;
  }
  const qiBar = root.querySelector('[data-live="qi"]');
  if (qiBar) {
    const f = Math.min(1, (sg.qi ?? 0) / (sg.qiMax || 8));
    qiBar.style.width = `${Math.round(f * 100)}%`;
    qiBar.classList.toggle('full', f >= 1);
  }
  const rest = q('rest');
  if (rest) {
    const t = sg.restLeftS == null ? '' : String(sg.restLeftS);
    if (rest.textContent !== t) rest.textContent = t;
  }
  const combo = q('combo');
  const cv = sg.combo >= 2 ? `×${sg.combo}` : '';
  // Counter: the same hit, upgraded (impact frames). Projectile: flies at the Apprentice, who flinches.
  if (sg.fxCounter !== stageLast.counter) {
    if (stageLast.counter !== undefined) hitJuice(root, q, true, true);
    stageLast.counter = sg.fxCounter;
  }
  if (sg.fxProjectile !== stageLast.projectile) {
    if (stageLast.projectile !== undefined) {
      q('proj')?.animate?.(
        [{ opacity: 1, transform: 'translate(0,0) rotate(0) scale(0.7)' },
          { opacity: 1, transform: 'translate(-6vw, 30vh) rotate(540deg) scale(1.2)', offset: 0.85 },
          { opacity: 0, transform: 'translate(-6vw, 32vh) rotate(600deg) scale(1.4)' }],
        { duration: 650, easing: 'ease-in' },
      );
      q('player')?.animate?.(
        [{ marginLeft: '0' }, { marginLeft: '-8px' }, { marginLeft: '8px' }, { marginLeft: '-4px' }, { marginLeft: '0' }],
        { duration: 150, delay: 550 },
      );
    }
    stageLast.projectile = sg.fxProjectile;
  }
  if (combo && stageLast.combo !== cv + sg.rank) {
    stageLast.combo = cv + sg.rank;
    combo.innerHTML = cv ? `${cv}<small>${esc(getRank(sg.rank) || MSG.COMBO.text)}</small>` : '';
  }
  const ring = q('ring');
  if (ring) {
    const f = Math.round((sg.holdFraction ?? 0) * 100) / 100;
    if (stageLast.ring !== f) {
      stageLast.ring = f;
      ring.style.strokeDashoffset = String(251.3 * (1 - f));
    }
  }
  const pip = q('pip');
  if (pip) drawPip(pip, landmarks, video);
}

let lowFx = false;
/** main.js calls this when the screen stays under 40 fps for 3 s: no speed lines, no zoom punch. */
export function setLowFx(on) {
  lowFx = !!on;
  // Fog and will-o'-wisps switch off with the other heavy effects (batch 14).
  if (typeof document !== 'undefined') document.body?.classList.toggle('low-fx', lowFx);
}
const SPARK_COLOURS = ['#ffe08a', '#f2c14e', '#fff4dc', '#d43a2c', '#b8281f']; // gold sparks, red firecracker paper

/**
 * One hit (game feel v3): 70 ms hit-stop, screen shake (6 px, Perfect 10 px), demon flinch with a
 * white flash, sparks and red paper confetti, and "-1" (Perfect: "-1 Perfect!").
 */
function hitJuice(root, q, perfect, counter = false) {
  const stage = root.querySelector('.stage');
  const demon = q('demon');
  const dmg = q('dmg');
  if (dmg && !counter) dmg.textContent = perfect ? `-1 ${MSG.PERFECT.text}` : '-1';
  dmg?.classList.toggle('perfect', perfect);
  // The slash crosses the demon at a random angle (±20°).
  const slash = q('slash');
  if (slash) slash.style.transform = `translate(-50%, -50%) rotate(${(-28 + (Math.random() * 40 - 20)).toFixed(0)}deg)`;
  // Perfect and Counter: impact frames (one white, one black silhouette), speed lines and a 4% zoom punch.
  if (perfect) {
    demon?.animate?.(
      [{ filter: 'brightness(4) saturate(0)' }, { filter: 'brightness(0)', offset: 0.5 }, { filter: 'brightness(1)' }],
      { duration: 100, easing: 'steps(2, end)' },
    );
    // Speed lines and the zoom punch switch off after 3 s under 40 fps (setLowFx, boss's test 2026-11-27).
    if (!lowFx) {
      q('speed')?.animate?.([{ opacity: 0.9, transform: 'scale(0.8)' }, { opacity: 0, transform: 'scale(1.3)' }], { duration: 350, easing: 'ease-out' });
      stage?.animate?.([{ scale: '1' }, { scale: '1.04' }, { scale: '1' }], { duration: 220, easing: 'ease-out' });
    }
  }
  q('fx').animate(
    [{ opacity: 1, transform: 'translateX(-50%) scale(0.7)' }, { opacity: 1, transform: 'translateX(-50%) scale(1.1)', offset: 0.3 },
      { opacity: 0, transform: 'translateX(-50%) translateY(-4vh) scale(1.2)' }],
    { duration: perfect ? 700 : 450, easing: 'ease-out' },
  );
  const px = perfect ? 5 : 3; // halved for phones (2026-11-27)
  stage?.animate?.(
    [{ transform: 'translate(0,0)' }, { transform: `translate(${px}px,${-px / 2}px)` }, { transform: `translate(${-px}px,${px / 2}px)` },
      { transform: `translate(${px / 2}px,0)` }, { transform: 'translate(0,0)' }],
    { duration: 120, easing: 'linear' },
  );
  // Hit-stop: hold still for 70 ms, then flinch (scale 0.92) with a white flash.
  demon?.animate?.(
    [{ transform: 'translateX(-50%) scale(1)', filter: 'brightness(3) saturate(0)', offset: 0 },
      { transform: 'translateX(-50%) scale(1)', filter: 'brightness(3) saturate(0)', offset: 0.25 },
      { transform: 'translateX(-50%) scale(0.92)', filter: 'brightness(1.6)', offset: 0.55 },
      { transform: 'translateX(-50%) scale(1)', filter: 'brightness(1)' }],
    { duration: 280, easing: 'ease-out' },
  );
  const box = q('sparks');
  if (!box) return;
  const n = perfect ? 9 : 5; // halved for phones (2026-11-27)
  for (let i = 0; i < n; i++) {
    const p = document.createElement('i');
    const paper = i % 3 === 0;
    p.className = paper ? 'confetti' : 'spark';
    p.style.background = paper ? SPARK_COLOURS[3 + (i % 2)] : SPARK_COLOURS[i % 3];
    box.appendChild(p);
    const a = (Math.PI * 2 * i) / n + Math.random() * 0.5;
    const d = (perfect ? 16 : 11) * (0.6 + Math.random() * 0.6);
    const anim = p.animate(
      [{ transform: 'translate(0,0) rotate(0)', opacity: 1 },
        { transform: `translate(${Math.cos(a) * d}vh, ${Math.sin(a) * d + (paper ? 8 : 2)}vh) rotate(${paper ? 540 : 0}deg)`, opacity: 0 }],
      { duration: paper ? 900 : 500, easing: 'cubic-bezier(.2,.7,.4,1)' },
    );
    anim.onfinish = () => p.remove();
  }
}

const duoLast = { sync: undefined, tilt: undefined, combo: null };

/** Per-frame values of the Palanquin Duet stage (.kiro/specs/palanquin-duet). */
function renderDuoStage(root, d, video) {
  const q = (k) => root.querySelector(`[data-live="${k}"]`);
  for (const [side, b, active] of [['left', d.blendL, d.activeL], ['right', d.blendR, d.activeR]]) {
    const v = Math.round((b ?? 0) * 100) / 100;
    const stand = q(`duo-${side}-stand`);
    const squat = q(`duo-${side}-squat`);
    if (stand) stand.style.opacity = String(1 - v);
    if (squat) squat.style.opacity = String(v);
    const pl = q(`duo-${side}`);
    if (pl) {
      pl.style.transform = `translateY(${(v * 12).toFixed(1)}%)`;
      pl.classList.toggle('breathing', !active);
    }
  }
  // Palanquin: height = mean depth, tilt towards the shallower side (palanquin-duet Requirement 5).
  const pal = q('duo-palanquin');
  if (pal) pal.style.transform = `translate(-50%, ${(d.lift * 9).toFixed(2)}vh) rotate(${d.tiltDeg.toFixed(1)}deg)`;
  const hp = q('hp');
  if (hp) hp.style.width = `${Math.round((d.hp / d.hpMax) * 100)}%`;
  const count = q('count');
  const ct = `${d.syncs}/10`;
  if (count && count.textContent !== ct) count.textContent = ct;
  const bar = q('bar');
  if (bar) bar.style.width = `${Math.min(100, d.streak * 20)}%`;
  const time = q('time');
  const tt = d.roundLeftS != null ? `${d.roundLeftS}s` : '';
  if (time && time.textContent !== tt) time.textContent = tt;
  const beatRing = q('beatring');
  if (beatRing && d.beatPhase != null) {
    const fill = d.beatPhase < 0.5 ? d.beatPhase * 2 : 2 - d.beatPhase * 2;
    beatRing.style.strokeDashoffset = String(251.3 * (1 - fill));
  }
  // A sync lift: the big hit (Perfect size) and the palanquin steps forward with a bounce.
  if (d.fxSync !== duoLast.sync) {
    if (duoLast.sync !== undefined && q('fx')) {
      hitJuice(root, q, true);
      const dmg = q('dmg');
      if (dmg) dmg.textContent = '-2';
      q('duo-carry')?.animate?.([{ transform: 'translateY(0) scale(1)' }, { transform: 'translateY(-2vh) scale(1.04)' }, { transform: 'translateY(0) scale(1)' }],
        { duration: 320, easing: 'ease-out' });
    }
    duoLast.sync = d.fxSync;
  }
  // A solo lift: the palanquin wobbles.
  if (d.fxTilt !== duoLast.tilt) {
    if (duoLast.tilt !== undefined) {
      pal?.animate?.(
        [{ rotate: '0deg' }, { rotate: '-9deg' }, { rotate: '8deg' }, { rotate: '-5deg' }, { rotate: '0deg' }],
        { duration: 600, easing: 'ease-out', composite: 'add' },
      );
    }
    duoLast.tilt = d.fxTilt;
  }
  const combo = q('combo');
  const cv = d.combo >= 2 ? `×${d.combo}` : '';
  if (combo && duoLast.combo !== cv + d.rank) {
    duoLast.combo = cv + d.rank;
    combo.innerHTML = cv ? `${cv}<small>${esc(getRank(d.rank) || MSG.COMBO.text)}</small>` : '';
  }
  const pip = q('pip');
  if (pip) drawPip(pip, d.landmarks, video, ['#8fe08a', '#7ab8ff']);
}

const PIP_BONES = [[11, 12], [11, 23], [12, 24], [23, 24], [11, 13], [13, 15], [12, 14], [14, 16], [23, 25], [25, 27], [24, 26], [26, 28]];

/** The small camera window: body lines only, never the camera image (mockup v2). */
function drawPip(canvas, lm, video, colours = null) {
  const ctx = canvas.getContext?.('2d');
  if (!ctx) return;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  const dpr = window.devicePixelRatio || 1;
  if (canvas.width !== Math.round(w * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  // The Duet passes both players (green left, blue right); a Stop passes one pose.
  const list = colours ? lm : [lm];
  list.forEach((pose, k) => drawSkeleton(ctx, pose, video, w, h, colours ? colours[k] : '#8fe08a'));
}

function drawSkeleton(ctx, lm, video, w, h, colour) {
  if (!lm || lm.length < 29 || !video?.videoWidth) return;
  const p = (i) => {
    const m = mapLandmarkToCanvas(lm[i], video.videoWidth, video.videoHeight, w, h);
    return { x: w - m.x, y: m.y, v: lm[i].visibility ?? 1 }; // mirrored like the user sees themself
  };
  ctx.strokeStyle = colour;
  ctx.lineWidth = 2.5;
  ctx.lineCap = 'round';
  for (const [a, b] of PIP_BONES) {
    const A = p(a);
    const B = p(b);
    if (A.v < 0.5 || B.v < 0.5) continue;
    ctx.beginPath();
    ctx.moveTo(A.x, A.y);
    ctx.lineTo(B.x, B.y);
    ctx.stroke();
  }
  const n = p(0);
  if (n.v >= 0.5) {
    ctx.beginPath();
    ctx.arc(n.x, n.y, Math.max(4, w * 0.08), 0, Math.PI * 2);
    ctx.stroke();
  }
}

function stageFor(vm) {
  if (vm.screen === 'fair-map' || vm.screen === 'map-cleared' || vm.screen === 'howto') return { key: 'bg_fairmap', colour: '#2a1d14' };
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
  if (vm.screen === 'duet' && vm.duet && se.layer) renderDuoStage(se.layer, vm.duet, e.video);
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
    renderStage(se.layer, sg, state.landmarks, e.video);
  }
  // Notice: inside the map's sheet on the map (mockup v1), a top banner elsewhere.
  const n = vm.notice && vm.screen !== 'fair-map' ? vm.notice.text : '';
  if (se.notice && snackLast.notice !== n) {
    snackLast.notice = n;
    se.notice.textContent = n;
    se.notice.style.display = n ? 'block' : 'none';
  }
  // Shared elements. #coach-message is the ONE main banner (top centre, one line): the font shrinks
  // with the text length so it stays on one line (zh texts of up to 12 characters stay at full size).
  if (e.coach && last.coach !== state.coachMessage) {
    const len = Math.max(1, [...(state.coachMessage ?? '')].length);
    e.coach.style.setProperty('--len', String(len));
    e.coach.style.setProperty('--zfs', `${bannerFontPx(len, window.innerWidth, window.innerHeight)}px`);
  }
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
