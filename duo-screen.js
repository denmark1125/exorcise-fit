/**
 * duo-screen.js: markup of the Palanquin Duet screens (.kiro/specs/palanquin-duet "Screens").
 * Stage: the Sitting Demon, the palanquin, one Apprentice under each end of the pole (the right one
 * tinted blue with a CSS filter), the HUD, the sync bar and the "two players" card. DisplayLayer
 * writes the live values (pose blends, palanquin lift and tilt, bars) every frame.
 */
import { esc, shapeMarkup } from './display-layer.js';
import { MSG } from './messages.js';

const apprentice = (ctx, side) => `<div class="duo-player ${side}" data-live="duo-${side}">
    ${ctx.img('player_stand', 'player-img', '').replace('class="player-img', `data-live="duo-${side}-stand" class="player-img`)}
    ${ctx.img('player_squat', 'player-img', '').replace('class="player-img', `data-live="duo-${side}-squat" class="player-img`)}
  </div>`;

/** What the two players should do now (position guide, 2026-11-30). null when both are seen. */
export function duoGuideLine(d) {
  const g = d.guide ?? { left: 'none', right: 'none', tooClose: false };
  if (g.tooClose) return MSG.DUO_SPLIT;
  if (g.left === 'back' && g.right === 'back') return MSG.DUO_BOTH_BACK;
  if (g.left === 'back') return MSG.DUO_LEFT_BACK;
  if (g.right === 'back') return MSG.DUO_RIGHT_BACK;
  if (d.needTwo && g.headCut) return MSG.DUO_HEAD_CUT;
  return d.needTwo ? MSG.DUO_NEED_TWO : null;
}
const sideIcon = (ctx, status) => shapeMarkup(ctx.shape('stand'), `duo-side ${status}`);
export function renderDuet(vm, ctx) {
  const d = vm.duet;
  // The stage waits for its art (palanquin, both Apprentices) so no empty frames show.
  if (!d.artReady) {
    return { key: ['duet-loading', MSG.LOADING.text].join('|'),
      html: `<div class="stage duo"></div><div class="pos-dim"></div><div class="pos-card"><div class="pos-line">${esc(MSG.LOADING.text)}</div></div>` };
  }
  // Position card: one big line, each player's live state (green seen, yellow step back, grey not seen), the placement hint.
  const g = d.guide ?? { left: 'none', right: 'none', tooClose: false };
  const line = d.needTwo ? duoGuideLine(d) ?? MSG.DUO_NEED_TWO : null;
  const card = d.needTwo
    ? `<div class="pos-dim"></div><div class="pos-card duo-pos">
        <div class="pos-line">${esc(line.text)}</div>
        <div class="duo-sides">${sideIcon(ctx, g.tooClose ? 'back' : g.left)}${sideIcon(ctx, g.tooClose ? 'back' : g.right)}</div>
        ${shapeMarkup(ctx.shape('positionDuo'), 'pos-icon')}
        <div class="pos-hint">${esc(MSG.DUO_PLACE_HINT.text)}</div></div>`
    : '';
  const pip = d.pipHidden
    ? `<button class="pip pip-closed" data-intent="pipToggle" aria-label="Show camera window">${shapeMarkup(ctx.shape('stand'), 'pip-icon')}</button>`
    : `<button class="pip" data-intent="pipToggle" aria-label="Hide camera window"><canvas data-live="pip"></canvas></button>`;
  const html = `<div class="stage duo">
      ${ctx.img(d.demonKey, 'stage-demon duo-demon', d.demonName).replace('class="stage-demon', 'data-live="demon" class="stage-demon')}
      <div class="hit-fx" data-live="fx">${ctx.img('fx_hit_spark', 'hit-spark', '')}
        ${ctx.img('fx_slash', 'hit-slash-img', '').replace('class="hit-slash-img', 'data-live="slash" class="hit-slash-img')}
        <div class="hit-dmg" data-live="dmg">-2</div></div>
      <div class="speedlines" data-live="speed"></div>
      <div class="sparks" data-live="sparks"></div>
      <div class="combo" data-live="combo"></div>
      ${d.finisher ? `<div class="finisher"><div class="finisher-burst"></div><div class="finisher-text">${esc(MSG.EXORCISED.text)}</div></div>` : ''}
      <div class="duo-carry" data-live="duo-carry">
        <div class="duo-palanquin" data-live="duo-palanquin">${ctx.img(d.palanquinKey, 'duo-palanquin-img', '')}</div>
        ${apprentice(ctx, 'left')}${apprentice(ctx, 'right')}
      </div>
      ${d.beatPhase !== null && d.beatPhase !== undefined ? `<div class="beat-guide"><svg class="beat-ring" viewBox="0 0 96 96" aria-hidden="true">
        <circle cx="48" cy="48" r="40" class="ring-bg"/><circle cx="48" cy="48" r="40" class="ring-fg" data-live="beatring" transform="rotate(-90 48 48)"/></svg></div>` : ''}
    </div>${card}${pip}
    <div class="hud">
      <div class="boss glass">${ctx.img(d.demonKey, '', d.demonName)}
        <div style="flex:1"><div class="boss-name">${esc(d.demonName)}</div><div class="hp"><b data-live="hp"></b></div></div></div>
      <div class="count-box"><span class="n" data-live="count"></span><div class="l">${esc(MSG.DUO_SYNC_LABEL.text)}</div></div>
    </div>
    <div class="seg"><span>${esc(MSG.DUO_SYNC_LABEL.text)}</span><div class="bar"><b data-live="bar"></b></div><span data-live="time"></span></div>
    <button class="btn btn-stop" data-intent="stop">${esc(MSG.BTN_STOP.text)}</button>`;
  return { key: ['duet', d.needTwo, d.needTwo && line.text, g.left, g.right, g.tooClose, d.finisher, d.pipHidden, d.beatPhase != null, MSG.BTN_STOP.text].join('|'), html };
}

export function renderDuetResults(vm, ctx) {
  const r = vm.duetResults;
  const html = `<div class="res-dim"></div>
    <div class="rtitle">${esc(r.title)}${r.subtitle ? `<div class="res-info">${esc(r.subtitle)}</div>` : ''}</div>
    <div class="burst"></div>${ctx.img('palanquin', 'duo-result-img', '')}
    <div class="stats">
      <div class="stat"><div class="n">${r.syncs}</div><div class="l">${esc(MSG.DUO_STAT_SYNCS.text)}</div></div>
      <div class="stat"><div class="n">${r.bestStreak}</div><div class="l">${esc(MSG.DUO_STAT_STREAK.text)}</div></div>
      <div class="stat"><div class="n">${r.syncRate}%</div><div class="l">${esc(MSG.DUO_STAT_RATE.text)}</div></div>
    </div>
    <div class="rbtns"><button class="btn btn-primary" data-intent="primary">${esc(MSG.BTN_BACK_TO_MAP.text)}</button></div>`;
  return { key: html, html };
}
