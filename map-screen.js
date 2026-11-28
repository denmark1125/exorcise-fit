/**
 * map-screen.js: markup of the Temple Fair Map screen (Requirements 3, 23, 24.6 to 24.8), laid out as
 * the owner's UI mockup v1: the map art stays visible, each Stop is a medal on its painted disc with a
 * small name pill under it, and everything else sits in one bottom sheet.
 *
 * Returns { key, html } for DisplayLayer, which is the only code that puts it into the page.
 * Marker pixels come from map-view.js (the object-fit: cover mapping, so the crop on the left and
 * right of a tall phone is already taken into account).
 */
import { esc, shapeMarkup } from './display-layer.js';
import { mapLayout, markerToStage, FAIRMAP_IMG } from './map-view.js';
import { MSG, getDayName, getDuetBest } from './messages.js';
import { DEMON_MAX_STEPS } from './snack-constants.js';
import { HAUNT_LAYERS } from './snack-screens.js';

const hhmm = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
const PILL_FONT_VH = 1.7;
const GLYPH_EM = 0.52;

/** The small name pill under a marker (mockup v1): one line, "N · Place". */
export function pillLines(s) {
  return [`${s.number} · ${s.placeName}`];
}

/**
 * The stamp and lock status, shown in the bottom sheet instead of on the map: "No stamp yet." for the
 * Stop to play next, and the hint of the first locked Stop. Catalogue and map-progress texts only.
 */
export function sheetStatus(stops) {
  const parts = [];
  if (stops.some((s) => s.state === 'next')) parts.push(MSG.NO_STAMP.text);
  const locked = stops.find((s) => s.state === 'locked' && s.hint);
  if (locked) parts.push(locked.hint);
  return parts.join(' · ');
}

/** Centre x of a pill, kept inside the screen with a 3vw margin (estimated text width). */
export function pillCentreX(lines, markerX, stage) {
  const fontPx = (PILL_FONT_VH * stage.h) / 100;
  const longest = Math.max(...lines.map((l) => l.length));
  const width = Math.min(stage.w * 0.84, longest * fontPx * GLYPH_EM + stage.w * 0.06);
  const margin = stage.w * 0.03;
  return Math.min(Math.max(markerX, margin + width / 2), stage.w - margin - width / 2);
}

function markerMarkup(s, L, ctx) {
  const m = L.marker;
  const inner =
    s.state === 'locked'
      ? shapeMarkup(ctx.shape('lock'), 'marker-lock')
      : s.state === 'cleared'
        ? `<span class="marker-paper">${ctx.img(s.stampKey, 'marker-stamp', 'Stamp')}</span>`
        : `${s.number}`;
  const open = s.state !== 'locked';
  const button = `<button class="map-marker ${s.state}" style="left:${L.tap.left}px;top:${L.tap.top}px;width:${L.tap.size}px;height:${L.tap.size}px"
      ${open ? `data-intent="startStop" data-arg="${esc(s.id)}"` : 'disabled'} aria-label="${esc(s.label)}">
      <span class="medal" style="width:${2 * m.r}px;height:${2 * m.r}px">${inner}</span>
      ${s.grade ? `<span class="node-grade g-${esc(s.grade)}">${esc(s.grade)}</span>` : ''}</button>`;
  const lines = pillLines(s);
  const x = pillCentreX(lines, m.x, ctx.stage);
  const pill = `<div class="map-pill ${s.state}" style="left:${x}px;top:${m.y + m.r + 6}px">${esc(lines[0])}</div>`;
  return button + pill;
}

/**
 * "I got up and moved" (2026-11-29): with a one-line explanation; hidden right after a Stop and when the
 * demon is already smallest; greyed out after 3 a day.
 */
function movedMarkup(mv) {
  if (!mv || mv.hidden) return '';
  if (mv.limit) return `<div class="moved-btn limit"><div>${esc(MSG.JUST_MOVED_BTN.text)}</div><small>${esc(MSG.JUST_MOVED_LIMIT.text)}</small></div>`;
  return `<button class="btn btn-ghost moved-btn" data-intent="justMoved"><div>${esc(MSG.JUST_MOVED_BTN.text)}</div><small>${esc(MSG.JUST_MOVED_SUB.text)}</small></button>`;
}

/** The Palanquin Duet node: always open, a gold medal with the palanquin and a name pill. */
function duetMarkup(m, ctx) {
  if (!m.duet) return '';
  const p = markerToStage(m.duet.marker, FAIRMAP_IMG, ctx.stage);
  const size = Math.max(2 * p.r, 56);
  // Cleared (batch 15): a gold frame, and the best sync rate in the label.
  const pill = m.duet.cleared && m.duet.bestRate != null ? `${m.duet.label} · ${getDuetBest(m.duet.bestRate)}` : `${m.duet.label}`;
  return `<button class="map-marker duet${m.duet.cleared ? ' cleared' : ''}" style="left:${p.x - size / 2}px;top:${p.y - size / 2}px;width:${size}px;height:${size}px"
      data-intent="duet" aria-label="${esc(pill)}"><span class="medal duet-medal" style="width:${size}px;height:${size}px">
      ${ctx.img(m.duet.palanquinKey, 'duet-icon', '')}</span></button>
    <div class="map-pill duet" style="left:${pillCentreX([pill], p.x, ctx.stage)}px;top:${p.y + size / 2 + 6}px">${esc(pill)}</div>`;
}

function settingsMarkup(m) {
  const st = m.settings;
  const days = [0, 1, 2, 3, 4, 5, 6].map(
    (i) => `<button class="btn day ${st.daysOff.includes(i) ? 'off' : 'work'}" data-intent="settingsDay" data-arg="${i}">${esc(getDayName(i))}</button>`,
  ).join('');
  // One full-width switch with both languages; the current one is filled (2026-11-29).
  const zh = m.lang === 'zh-TW';
  return `<div class="settings-backdrop"></div><div class="settings-sheet">
    <div class="settings-title">${esc(MSG.SETTINGS_LANGUAGE.text)}</div>
    <button class="lang-toggle" data-intent="lang" aria-label="中文 / English">
      <span class="${zh ? 'on' : ''}">中文</span><span class="${zh ? '' : 'on'}">English</span></button>
    <div class="settings-title">${esc(MSG.SETTINGS_BGM.text)}</div>
    <button class="lang-toggle" data-intent="bgm" aria-label="${esc(MSG.SETTINGS_BGM.text)}">
      <span class="${st.bgm !== false ? 'on' : ''}">${esc(MSG.BGM_ON.text)}</span><span class="${st.bgm === false ? 'on' : ''}">${esc(MSG.BGM_OFF.text)}</span></button>
    <div class="settings-title">${esc(MSG.SETTINGS_WORK_HOURS.text)}</div>
    <div class="settings-row"><span>${esc(MSG.SETTINGS_START.text)} ${hhmm(st.workStartMin)}</span>
      <button class="btn" data-intent="settingsTime" data-arg="workStartMin:-30">−</button>
      <button class="btn" data-intent="settingsTime" data-arg="workStartMin:30">+</button></div>
    <div class="settings-row"><span>${esc(MSG.SETTINGS_END.text)} ${hhmm(st.workEndMin)}</span>
      <button class="btn" data-intent="settingsTime" data-arg="workEndMin:-30">−</button>
      <button class="btn" data-intent="settingsTime" data-arg="workEndMin:30">+</button></div>
    <div class="settings-title">${esc(MSG.SETTINGS_DAYS_OFF.text)}</div>
    <div class="settings-days">${days}</div>
    <div class="settings-error">${esc(m.settingsError ?? '')}</div>
    <button class="btn btn-primary" data-intent="settings">${esc(MSG.BTN_DONE.text)}</button>
  </div>`;
}

export function renderMapScreen(vm, ctx) {
  const m = vm.fairMap;
  const layout = mapLayout(m.stops, ctx.stage);
  const markers = m.stops.map((s, i) => markerMarkup(s, layout[i], ctx)).join('') + duetMarkup(m, ctx);
  const on = Math.round(Math.min(DEMON_MAX_STEPS, Math.max(0, m.demonSize ?? 0)));
  const meter = Array.from({ length: DEMON_MAX_STEPS }, (_, i) => `<i class="${i < on ? 'on' : ''}"></i>`).join('');
  const slots = m.stops
    .map((s) => (s.state === 'cleared' ? `<div class="slot filled">${ctx.img(s.stampKey, '', 'Stamp')}</div>` : `<div class="slot">${s.number}</div>`))
    .join('');
  // Toasts ("The demon shrank", storage or camera notices) show inside the sheet, never over the title.
  const toast = vm.notice ? `<button class="btn sheet-toast" data-intent="noticeClose">${esc(vm.notice.text)}</button>` : '';
  const picker = m.picker
    ? `<div class="map-picker">${m.picker.map((p) => `<button class="btn btn-primary" data-intent="startStop" data-arg="${esc(p.id)}">${esc(p.label)}</button>`).join('')}
        <button class="btn btn-ghost" data-intent="pickerClose">${esc(MSG.BTN_BACK.text)}</button></div>`
    : '';
  // Haunting layers under the markers; after the first full clear the map lights up ("night market").
  const haunt = HAUNT_LAYERS.replace('class="haunt"', `class="haunt map-haunt${m.nightMarket ? ' night-market' : ''}"`);
  const html = `${haunt}${markers}
    <div class="map-topbar"><h1>${esc(MSG.MAP_TITLE.text)}</h1>
      <button class="btn map-gear" data-intent="settings" aria-label="Settings">${shapeMarkup(ctx.shape('gear'), 'gear-icon')}</button></div>
    <div class="map-sheet">
      ${toast}
      <div class="sheet-row">
        <div class="sheet-demon${m.moved?.fx ? ' shrinking' : ''}">${ctx.img(m.demonKey, 'map-demon', m.demonName).replace('class="map-demon', `style="transform:scale(${m.demonScale.toFixed(3)})" class="map-demon`)}</div>
        <div style="flex:1"><div class="dname">${esc(m.demonName)}</div><div class="meter">${meter}</div></div>
        <div class="stamps">${slots}</div>
      </div>
      <div class="sheet-time">${esc(m.timeText)}</div>
      ${sheetStatus(m.stops) ? `<div class="sheet-status">${esc(sheetStatus(m.stops))}</div>` : ''}
      <button class="btn btn-primary" data-intent="primary">${esc(m.primary.label)}</button>
      ${movedMarkup(m.moved)}
    </div>
    ${m.moved?.fx ? `<div class="moved-banner">${esc(MSG.JUST_MOVED_DONE.text)}</div>` : ''}
    ${picker}${m.settingsOpen ? settingsMarkup(m) : ''}`;
  return { key: `${ctx.stage.w}x${ctx.stage.h}|${html}`, html };
}
