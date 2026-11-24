/**
 * snack-screens.js: markup of the playing, Stop result and Map-cleared screens, laid out as the
 * owner's UI mockup v1 (2026-11-21). Each renderer returns { key, html }; DisplayLayer puts it into
 * the page and writes the per-frame values (count, bars, time) in place.
 *
 * Playing: the middle of the screen stays empty so the body is never covered. The Stop demon and
 * its bar sit top-left, the count top-right, the Segment bar under them, the coach line is a
 * subtitle at the bottom, and the Stop background frames the camera edges (#snack-frame).
 */
import { esc, shapeMarkup } from './display-layer.js';
import { MSG } from './messages.js';

const IMP = Object.freeze({
  knees: { key: 'demon_knee', name: 'Knee Pincher', bubble: MSG.KNEES_OUT.text },
  shallow: { key: 'demon_shallow', name: 'Shallow Imp', bubble: MSG.GO_LOWER.text },
});

function hint(ctx, active) {
  return `<div class="raise-hint${active ? ' active' : ''}">${shapeMarkup(ctx.shape('hands'), 'hint-icon')}<span>${esc(MSG.RAISE_HINT.text)}</span></div>`;
}

const stopButton = `<button class="btn btn-stop" data-intent="stop">${esc(MSG.BTN_STOP.text)}</button>`;
const subCoach = (ctx) => ctx.img('coach', 'sub-coach', 'Coach');

export function renderSession(vm, ctx) {
  const s = vm.segment;
  const step = s.tutorialStep;
  const playing = s.phase !== 'intro' && s.phase !== 'tutorial';
  const boss = `<div class="boss glass">${ctx.img(s.demonKey, '', s.demonName)}
      <div style="flex:1"><div class="boss-name">${esc(s.demonName)}</div><div class="hp"><b data-live="hp"></b></div></div></div>`;
  const left = step
    ? `<div class="tut-card glass">${shapeMarkup(ctx.shape(step.shape), 'tut-shape')}</div>`
    : boss;
  const count = playing
    ? `<div class="count-box"><span class="n" data-live="count"></span><div class="l">${esc(s.unitLabel)}</div></div>`
    : '';
  const seg = playing
    ? `<div class="seg"><span>${esc(s.moveName)} ${s.segmentNumber}/${s.segmentTotal}</span><div class="bar"><b data-live="bar"></b></div><span data-live="time"></span></div>`
    : '';
  const imps = s.smallDemons
    .map((k) => `${ctx.img(IMP[k].key, 'imp', IMP[k].name).replace('class="imp', `data-imp="${k}" class="imp`)}
      <div class="bubble" data-bubble="${k}">${esc(IMP[k].bubble)}</div>`)
    .join('');
  const key = ['session', playing ? 'play' : s.phase, step?.key, s.hint, s.smallDemons.join(','), s.unitLabel, s.segmentNumber, s.moveName, s.demonKey].join('|');
  const html = `<div class="hud">${left}${count}</div>${seg}${imps}${subCoach(ctx)}${hint(ctx, s.hint)}${stopButton}`;
  return { key, html };
}

export function renderCameraScreen(vm, ctx) {
  const html = vm.screen === 'starting' ? subCoach(ctx) : `${subCoach(ctx)}${stopButton}`;
  return { key: vm.screen, html };
}

const fmtTime = (ms) => {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
const fmtDelta = (d) => (d < 0 ? `−${Math.abs(d)}` : d > 0 ? `+${d}` : '0');

export function renderResults(vm, ctx) {
  const r = vm.results;
  const stamped = r.stampState === 'new' || r.stampState === 'have';
  const hero = stamped
    ? `<div class="burst"></div>${ctx.img(r.stampKey, 'bigstamp', 'Stamp')}${ctx.img(r.demonKey, 'hero-demon defeated', '')}`
    : ctx.img(r.demonKey, `hero-demon ${r.stopDemonState}`, '');
  const st = r.stats;
  const sitting = ctx.img(r.sittingKey, 'sit', '').replace('class="sit', `style="transform:scale(${(r.sittingAfter / 2).toFixed(3)})" class="sit`);
  const info = r.info
    .map((l) => `<p class="${l === MSG.NEXT_UNLOCKED.text ? 'good' : ''}">${esc(l)}</p>`)
    .join('');
  const html = `<div class="res-dim"></div>
    <div class="rtitle">${esc(r.stampText)}</div>
    ${hero}
    <div class="stats">
      <div class="stat"><div class="n">${st.units}</div><div class="l">${esc(st.unitLabel)}</div></div>
      <div class="stat"><div class="n">${sitting}${fmtDelta(st.demonDelta)}</div><div class="l">demon size</div></div>
      <div class="stat"><div class="n">${fmtTime(st.durationMs)}</div><div class="l">time</div></div>
    </div>
    <div class="coachline">${ctx.img('coach', '', 'Coach')}<div class="txt">${r.lines.map((l) => `<p>${esc(l)}</p>`).join('')}</div></div>
    <div class="rbtns">
      <div class="res-info">${info}</div>
      ${r.cameraOn ? hint(ctx, true) : ''}
      <button class="btn btn-primary" data-intent="primary">${esc(r.primaryLabel)}</button>
      ${r.secondaryLabel ? `<button class="btn btn-ghost" data-intent="secondary">${esc(r.secondaryLabel)}</button>` : ''}
    </div>`;
  return { key: html, html };
}

export function renderMapCleared(vm, ctx) {
  const html = `<div class="res-dim"></div>
    <div class="cleared-title">${esc(MSG.MAP_CLEARED_TITLE.text)}</div>
    <div class="cleared-stamps">${vm.mapCleared.stamps.map((k) => ctx.img(k, 'cleared-stamp', 'Stamp')).join('')}</div>
    <div class="cleared-btns"><button class="btn btn-primary" data-intent="primary">${esc(MSG.BTN_BACK_TO_MAP.text)}</button></div>`;
  return { key: html, html };
}

export const SNACK_SCREENS = Object.freeze({
  session: renderSession,
  starting: renderCameraScreen,
  precheck: renderCameraScreen,
  calibration: renderCameraScreen,
  results: renderResults,
  'map-cleared': renderMapCleared,
});
