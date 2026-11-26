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

/**
 * The play stage of mockup v2: the Stop demon in the middle, the Apprentice below it (stand art
 * cross-faded with the squat or sumo art by the live depth), hit effects, combo, the Sumo charge ring
 * and the small stick-figure camera window. DisplayLayer writes the live values each frame.
 */
function stageMarkup(s, ctx) {
  const pose = s.pose === 'sumo' ? 'player_sumo' : 'player_squat';
  const imps = s.smallDemons
    .map((k) => `<div class="stage-imp ${k}">${ctx.img(IMP[k].key, 'imp', IMP[k].name)}<div class="bubble">${esc(IMP[k].bubble)}</div></div>`)
    .join('');
  const ring = s.pose === 'sumo'
    ? `<svg class="hold-ring" viewBox="0 0 96 96" aria-hidden="true"><circle cx="48" cy="48" r="40" class="ring-bg"/>
        <circle cx="48" cy="48" r="40" class="ring-fg" data-live="ring" transform="rotate(-90 48 48)"/></svg>`
    : '';
  // Lazy imps: the Stop demon's own art at about 40%, at the screen edges.
  const lazy = Array.from({ length: s.lazyImps ?? 0 }, (_, i) =>
    ctx.img(s.demonKey, `lazy-imp lazy-${i}`, s.demonName)).join('');
  const rest = s.phase === 'rest'
    ? `<div class="rest-card"><div class="rest-word">${esc(MSG.REST.text)}</div><div class="rest-left" data-live="rest"></div></div>`
    : '';
  const pip = s.pipHidden
    ? `<button class="pip pip-closed" data-intent="pipToggle" aria-label="Show camera window">${shapeMarkup(ctx.shape('stand'), 'pip-icon')}</button>`
    : `<button class="pip" data-intent="pipToggle" aria-label="Hide camera window"><canvas data-live="pip"></canvas></button>`;
  const demonCls = `stage-demon${s.windup ? ' winding' : ''}${s.phase2 ? ' enraged' : ''}`;
  return `<div class="stage${s.phase2 ? ' phase2' : ''}">
      ${ctx.img(s.demonKey, demonCls, s.demonName).replace(`class="${demonCls}`, `data-live="demon" class="${demonCls}`)}
      ${s.windup ? '<div class="windup-mark">!</div>' : ''}
      <div class="hit-fx" data-live="fx">${ctx.img('fx_hit_spark', 'hit-spark', '')}
        ${ctx.img('fx_slash', 'hit-slash-img', '').replace('class="hit-slash-img', 'data-live="slash" class="hit-slash-img')}
        <div class="hit-dmg" data-live="dmg">-1</div></div>
      <div class="speedlines" data-live="speed"></div>
      <div class="sparks" data-live="sparks"></div>
      ${s.projectileKey ? ctx.img(s.projectileKey, 'proj', '').replace('class="proj', 'data-live="proj" class="proj') : ''}
      ${s.anchor ? `<div class="anchor-name">${esc(MSG.MOVE_IRON_ANCHOR.text)}</div>` : ''}
      ${s.round ? `<div class="round-banner">${esc(s.round)}</div>` : ''}
      ${s.phase2Banner ? `<div class="round-banner phase2-banner">${esc(MSG.PHASE_TWO.text)}</div>` : ''}
      ${s.special ? `<div class="special">
          <div class="special-dim"></div>
          <div class="special-band">${ctx.img('player_stand', 'special-face', '')}<div class="special-name">${esc(MSG.MOVE_LION_BURST.text)}</div></div>
          ${ctx.img('fx_lion_blast', 'special-blast', '')}
          ${ctx.img('fx_hit_spark', 'special-impact', '')}
        </div>` : ''}
      ${s.finisher ? `<div class="finisher"><div class="finisher-burst"></div><div class="finisher-text">${esc(MSG.EXORCISED.text)}</div></div>` : ''}
      ${s.vs ? `<div class="vs">
          <div class="vs-side vs-left">${ctx.img('player_stand', 'vs-img', '')}<div class="vs-plate">${esc(s.playerName)}</div></div>
          <div class="vs-side vs-right">${ctx.img(s.demonKey, 'vs-img', s.demonName)}<div class="vs-plate">${esc(s.demonName)}</div></div>
          <div class="vs-word">${esc(MSG.VS.text)}</div>
        </div>` : ''}
      ${s.demoCoach ? `<div class="demo-coach">${ctx.img('coach', 'demo-coach-img', 'Coach')}<div class="demo-label">${esc(MSG.WATCH_ME.text)}</div></div>` : ''}
      <div class="combo" data-live="combo"></div>
      ${ring}
      <div class="stage-shadow ${s.pose}"></div>
      ${s.beatPhase !== null && s.beatPhase !== undefined ? `<div class="beat-guide">
        <svg class="beat-ring" viewBox="0 0 96 96" aria-hidden="true"><circle cx="48" cy="48" r="40" class="ring-bg"/>
          <circle cx="48" cy="48" r="40" class="ring-fg" data-live="beatring" transform="rotate(-90 48 48)"/></svg>
        <span class="beat-label" data-live="beatlabel"></span></div>` : ''}
      <div class="player ${s.pose}" data-live="player">
        ${ctx.img('player_stand', 'player-img', '').replace('class="player-img', 'data-live="pstand" class="player-img')}
        ${ctx.img(pose, 'player-img', '').replace('class="player-img', 'data-live="ppose" class="player-img')}
        ${s.smallDemons.includes('knees') ? '<div class="knee-ring"></div>' : ''}
      </div>
      ${imps}
      ${lazy}
      ${rest}
    </div>${pip}`;
}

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
  const key = ['session', playing ? 'play' : s.phase, step?.key, s.hint, s.smallDemons.join(','), s.unitLabel, s.segmentNumber,
    s.moveName, s.demonKey, s.pose, s.pipHidden, s.lazyImps, s.phase === 'rest',
    s.beatPhase !== null && s.beatPhase !== undefined, s.finisher, s.demoCoach,
    s.vs, !!s.round, s.windup, s.special, s.phase2, s.phase2Banner, s.anchor].join('|');
  const qi = playing
    ? `<div class="qi"><span>${esc(MSG.QI_LABEL.text)}</span><div class="qibar"><b data-live="qi"></b></div></div>`
    : '';
  const html = `${stageMarkup(s, ctx)}<div class="hud">${left}${count}</div>${seg}${qi}${subCoach(ctx)}${hint(ctx, s.hint)}${stopButton}`;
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
