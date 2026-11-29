/**
 * snack-screens.js: markup of the how-to, playing, Stop result and Map-cleared screens.
 * Each renderer returns { key, html }; DisplayLayer puts it into the page and writes the per-frame
 * values (count, bars, time) in place.
 *
 * Readable screen (owner, 2026-11-27): ONE main instruction, the banner at the top centre
 * (#coach-message, written by DisplayLayer). Nothing here repeats it in small text. When the body is
 * out of view the stage dims and one big "stand 2 m away" card appears. Texts are read at render
 * time, so the 中文 / English switch takes effect on the next screen change.
 */
import { esc, shapeMarkup } from './display-layer.js';
import { MSG, formatMinSec, getTodayLine } from './messages.js';

/** Up to 3 insight lines from the rep-insights summary (batch 18). Pure, no DOM. */
export function insightLines(ins) {
  if (!ins) return '';
  const fmt1 = (n) => Number.isFinite(n) ? n.toFixed(1) : '—';
  const pct = (n) => Number.isFinite(n) ? `${n > 0 ? '+' : ''}${Math.round(n)}%` : '';
  const lines = [];
  if (ins.depthTrend === 'improving') {
    // Show the percentage improvement if the data is there
    // _depthPct is the depth-ratio change (negative = deeper). Shown the other way round: deeper = +N%.
    const pctStr = ins._depthPct != null ? ` ${pct(-ins._depthPct)}` : '';
    lines.push(`${MSG.INSIGHT_IMPROVING.text}${pctStr}`);
  } else if (ins.depthTrend === 'declining') {
    const pctStr = ins._depthPct != null ? ` ${pct(-ins._depthPct)}` : '';
    lines.push(`${MSG.INSIGHT_DECLINING.text}${pctStr}`);
  } else if (ins.depthTrend === 'steady') {
    lines.push(MSG.INSIGHT_STEADY.text);
  }
  if (ins.tempoValid) {
    if (ins.tempo?.rushed) lines.push(MSG.INSIGHT_RUSHED.text);
    else {
      lines.push(MSG.INSIGHT_TEMPO_FMT.text
        .replace('{d}', fmt1((ins.tempo?.medianDownMs ?? 0) / 1000))
        .replace('{u}', fmt1((ins.tempo?.medianUpMs ?? 0) / 1000)));
    }
  }
  if (ins.balanceValid) {
    if (ins.balance === 'even') lines.push(MSG.INSIGHT_BALANCE_EVEN.text);
    else if (ins.balance === 'slightly-uneven') lines.push(MSG.INSIGHT_BALANCE_SLIGHT.text);
    else if (ins.balance === 'uneven') lines.push(MSG.INSIGHT_BALANCE_UNEVEN.text);
  }
  if (!lines.length) return '';
  return `<div class="report-insights">${lines.slice(0, 3).map((l) => `<p>${esc(l)}</p>`).join('')}</div>`;
}

/**
 * Haunting layers (batch 14), CSS only, no image files: two slow fog bands at the bottom, a
 * flickering lantern glow, two will-o'-wisps. `body.low-fx` hides fog and wisps.
 */
export const HAUNT_LAYERS = `<div class="haunt" aria-hidden="true"><div class="lantern-glow"></div>
  <div class="fog f1"></div><div class="fog f2"></div><i class="wisp w1"></i><i class="wisp w2"></i></div>`;

const imp = (k) =>
  k === 'knees'
    ? { key: 'demon_knee', name: 'Knee Pincher', bubble: MSG.KNEES_OUT.text }
    : { key: 'demon_shallow', name: 'Shallow Imp', bubble: MSG.GO_LOWER.text };

function hint(ctx) {
  return `<div class="raise-hint active">${shapeMarkup(ctx.shape('hands'), 'hint-icon')}<span>${esc(MSG.RAISE_HINT.text)}</span></div>`;
}

const stopButton = () => `<button class="btn btn-stop" data-intent="stop">${esc(MSG.BTN_STOP.text)}</button>`;

/** Paused or no body in view: the dim layer and one big card (figure 2 m from the phone, one line). */
export function positionCardMarkup(ctx) {
  return `<div class="pos-dim"></div><div class="pos-card">${shapeMarkup(ctx.shape('position'), 'pos-icon')}
    <div class="pos-line">${esc(MSG.POSITION_CARD.text)}</div></div>`;
}

/**
 * The play stage of mockup v2: the Stop demon in the middle, the Apprentice below it (stand art
 * cross-faded with the squat or sumo art by the live depth), hit effects, combo, the Sumo charge ring
 * and the small stick-figure camera window. DisplayLayer writes the live values each frame.
 */
function stageMarkup(s, ctx) {
  const pose = s.pose === 'sumo' ? 'player_sumo' : 'player_squat';
  const imps = s.smallDemons
    .map((k) => `<div class="stage-imp ${k}">${ctx.img(imp(k).key, 'imp', imp(k).name)}<div class="bubble">${esc(imp(k).bubble)}</div></div>`)
    .join('');
  const ring = s.pose === 'sumo'
    ? `<svg class="hold-ring" viewBox="0 0 96 96" aria-hidden="true"><circle cx="48" cy="48" r="40" class="ring-bg"/>
        <circle cx="48" cy="48" r="40" class="ring-fg" data-live="ring" transform="rotate(-90 48 48)"/></svg>`
    : '';
  // Lazy imps: the Stop demon's own art at about 40%, at the screen edges.
  const lazy = Array.from({ length: s.lazyImps ?? 0 }, (_, i) =>
    ctx.img(s.demonKey, `lazy-imp lazy-${i}`, s.demonName)).join('');
  const pip = s.pipHidden
    ? `<button class="pip pip-closed" data-intent="pipToggle" aria-label="Show camera window">${shapeMarkup(ctx.shape('stand'), 'pip-icon')}</button>`
    : `<button class="pip" data-intent="pipToggle" aria-label="Hide camera window"><canvas data-live="pip"></canvas></button>`;
  const demonCls = `stage-demon${s.windup ? ' winding' : ''}${s.phase2 ? ' enraged' : ''}`;
  return `<div class="stage${s.phase2 ? ' phase2' : ''}${s.bossIntro ? ' boss-entrance' : ''}">
      ${HAUNT_LAYERS}
      ${ctx.img(s.demonKey, demonCls, s.demonName).replace(`class="${demonCls}`, `data-live="demon" class="${demonCls}`)}
      ${s.windup ? `<div class="windup-count${s.windupCount === 0 ? ' go' : ''}">${s.windupCount ? s.windupCount : esc(MSG.WINDUP_GO.text)}</div>
        <div class="windup-cue">${esc(MSG.COUNTER_NOW.text)}</div>` : ''}
      <div class="hit-fx" data-live="fx">${ctx.img('fx_hit_spark', 'hit-spark', '')}
        ${ctx.img('fx_slash', 'hit-slash-img', '').replace('class="hit-slash-img', 'data-live="slash" class="hit-slash-img')}
        <div class="hit-dmg" data-live="dmg">-1</div></div>
      <div class="speedlines" data-live="speed"></div>
      <div class="sparks" data-live="sparks"></div>
      ${s.projectileKey ? ctx.img(s.projectileKey, 'proj', '').replace('class="proj', 'data-live="proj" class="proj') : ''}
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
          <circle cx="48" cy="48" r="40" class="ring-fg" data-live="beatring" transform="rotate(-90 48 48)"/></svg></div>` : ''}
      <div class="player ${s.pose}${s.poseActive ? '' : ' breathing'}${s.aura ? ' aura' : ''}" data-live="player">
        ${ctx.img('player_stand', 'player-img', '').replace('class="player-img', 'data-live="pstand" class="player-img')}
        ${ctx.img(pose, 'player-img', '').replace('class="player-img', 'data-live="ppose" class="player-img')}
        ${s.smallDemons.includes('knees') ? '<div class="knee-ring"></div>' : ''}
      </div>
      ${imps}
      ${lazy}
    </div>${pip}`;
}

export function renderSession(vm, ctx) {
  const s = vm.segment;
  const step = s.tutorialStep;
  const playing = s.phase !== 'intro' && s.phase !== 'tutorial';
  const boss = `<div class="boss glass">${ctx.img(s.demonKey, '', s.demonName)}
      <div style="flex:1"><div class="boss-name">${esc(s.demonName)}</div><div class="hp"><b data-live="hp"></b></div></div></div>`;
  // The Apprentice's HP, top left, facing the demon's bar like a fighting game (2026-11-29).
  const pips = Array.from({ length: s.playerHpMax ?? 5 }, (_, i) => `<i data-pip="${i}"></i>`).join('');
  const me = playing
    ? `<div class="me glass" data-live="me">${ctx.img('player_stand', 'me-face', '')}
        <div><div class="boss-name">${esc(MSG.PLAYER_LABEL.text)}</div><div class="pips" data-live="pips">${pips}</div></div></div>`
    : '';
  const left = step
    ? `<div class="tut-card glass">${shapeMarkup(ctx.shape(step.shape), 'tut-shape')}</div>`
    : boss;
  const count = playing
    ? `<div class="count-box"><span class="n" data-live="count"></span><div class="l">${esc(s.unitLabel)}</div></div>`
    : '';
  const ko = s.ko ? `<div class="ko-overlay"><div class="ko-text">${esc(MSG.KO.text)}</div></div>` : '';
  // The Segment bar keeps only numbers ("1/2", time); the instruction is in the banner.
  const seg = playing
    ? `<div class="seg"><span>${s.segmentNumber}/${s.segmentTotal}</span><div class="bar"><b data-live="bar"></b></div><span data-live="time"></span></div>`
    : '';
  const qi = playing
    ? `<div class="qi"><span>${esc(MSG.QI_LABEL.text)}</span><div class="qibar"><b data-live="qi"></b></div></div>`
    : '';
  const card = vm.positionCard ? positionCardMarkup(ctx) : '';
  const key = ['session', playing ? 'play' : s.phase, step?.key, s.hint, s.smallDemons.join(','), s.unitLabel, s.segmentNumber,
    s.demonKey, s.pose, s.pipHidden, s.lazyImps, s.poseActive,
    s.beatPhase !== null && s.beatPhase !== undefined, s.finisher, s.demoCoach,
    s.vs, s.windup, s.windupCount, s.special, s.phase2, s.aura, s.bossIntro, vm.positionCard, MSG.BTN_STOP.text, s.ko, s.koSlow].join('|');
  const stage = stageMarkup(s, ctx).replace('<div class="stage', `<div class="stage${s.koSlow || s.ko ? ' slowmo' : ''}`);
  // Intro or demonstration: one tap anywhere skips to the 3-2-1 (2026-12-03).
  const skip = !playing ? `<button class="skip-tap" data-intent="skipIntro"><span>${esc(MSG.TAP_TO_SKIP.text)}</span></button>` : '';
  const html = `${stage}${card}${ko}<div class="hud">${me}${count}${left}</div>${seg}${qi}${s.hint ? hint(ctx) : ''}${skip}${stopButton()}`;
  return { key, html };
}

export function renderCameraScreen(vm, ctx) {
  const card = vm.positionCard ? positionCardMarkup(ctx) : '';
  const html = vm.screen === 'starting' ? '' : `${card}${stopButton()}`;
  return { key: `${vm.screen}|${vm.positionCard}|${MSG.BTN_STOP.text}`, html };
}

/** First time only: 3 panels on how to play (skippable). Existing art and drawn icons only. */
export function renderHowTo(vm, ctx) {
  const panel = (n, icon, text) => `<div class="howto-panel"><div class="howto-n">${n}</div>${icon}<div class="howto-text">${esc(text)}</div></div>`;
  const html = `<div class="res-dim"></div>
    <div class="howto">
      ${panel(1, shapeMarkup(ctx.shape('position'), 'howto-icon'), MSG.HOWTO_PHONE.text)}
      ${panel(2, `<div class="howto-pair">${shapeMarkup(ctx.shape('squat'), 'howto-icon small')}${ctx.img(vm.howto.stopKey, 'howto-demon', '')}</div>`, MSG.HOWTO_DRUM.text)}
      ${panel(3, shapeMarkup(ctx.shape('hands'), 'howto-icon'), MSG.HOWTO_HANDS.text)}
    </div>
    <div class="rbtns">
      <button class="btn btn-primary" data-intent="howtoGo">${esc(MSG.HOWTO_GO.text)}</button>
      <button class="btn btn-ghost" data-intent="howtoSkip">${esc(MSG.HOWTO_SKIP.text)}</button>
    </div>`;
  return { key: html, html };
}


/**
 * The Stop result as a workout report first, then the stamp (boss, 2026-11-29): big numbers readable
 * from 2 m (moves that were done, active time without rests, Perfect, best combo, counters, today's
 * totals); the stamp slams in afterwards. Counts and time only, no calories or health claims.
 * After a K.O. the same card says "The demon knocked you out" with "Try again".
 */
export function renderResults(vm, ctx) {
  const r = vm.results;
  const rep = r.report ?? { squats: r.stats.units, activeMs: r.stats.durationMs, perfect: 0, bestCombo: 0, counters: 0 };
  const stamped = r.stampState === 'new' || r.stampState === 'have';
  const big = (n, label, cls = '') => `<div class="rep ${cls}"><div class="rep-n">${esc(n)}</div><div class="rep-l">${esc(label)}</div></div>`;
  const moves = [
    rep.squats > 0 || !rep.hasSumo ? big(rep.squats, MSG.REPORT_SQUATS.text, 'main') : '',
    rep.hasSumo ? big(rep.sumoSec, MSG.REPORT_SUMO.text, 'main') : '',
    big(formatMinSec(rep.activeMs), MSG.REPORT_TIME.text, 'main'),
  ].join('');
  const small = [big(rep.perfect, MSG.REPORT_PERFECT.text), big(rep.bestCombo, MSG.REPORT_COMBO.text), big(rep.counters, MSG.REPORT_COUNTER.text)].join('');
  const info = r.info.map((l) => `<p class="${l === MSG.NEXT_UNLOCKED.text ? 'good' : ''}">${esc(l)}</p>`).join('');
  const stamp = stamped
    ? `<div class="report-stamp">${ctx.img(r.stampKey, 'report-stamp-img', 'Stamp')}<span>${esc(r.stampText)}</span></div>`
    : '';
  // The insight lines and the grade stamp share one row so the report stays short.
  const gradeHtml = r.grade ? `<div class="grade-stamp g-${esc(r.grade)}"><b>${esc(r.grade)}</b><span>${esc(MSG[`GRADE_${r.grade}`].text)}</span></div>` : '';
  const insightsHtml = insightLines(rep.insights);
  const mid = insightsHtml || gradeHtml ? `<div class="report-mid">${insightsHtml}${gradeHtml}</div>` : '';
  const html = `<div class="res-dim"></div>
    <div class="report">
      <div class="report-title ${r.caseKind === 'ko' ? 'ko' : ''}">${esc(r.caseKind === 'ko' ? MSG.KO.text : MSG.REPORT_TITLE.text)}</div>
      ${r.caseKind === 'ko' ? `<div class="report-ko">${esc(MSG.KO_CARD.text)}</div>` : ''}
      <div class="report-main">${moves}</div>
      <div class="report-small">${small}</div>
      ${rep.todaySquats !== undefined ? `<div class="report-today">${esc(getTodayLine(rep.todaySquats, rep.todayMs))}</div>` : ''}
      ${mid}
      ${r.caseKind === 'ko' ? '' : `<div class="report-line">${r.lines.map((l) => `<p>${esc(l)}</p>`).join('')}</div>`}
      ${stamp}
    </div>
    <div class="rbtns">
      <div class="res-info">${info}</div>
      ${r.cameraOn ? hint(ctx) : ''}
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
  howto: renderHowTo,
  results: renderResults,
  'map-cleared': renderMapCleared,
});
