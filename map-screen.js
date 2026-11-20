/**
 * map-screen.js: markup of the Temple Fair Map screen (Requirements 3, 23, 24.6 to 24.8).
 *
 * Returns { key, html } for DisplayLayer, which is the only code that puts it into the page.
 * Layers: the stage image (bg_fairmap, drawn by DisplayLayer), then markers with their state and
 * 44 px tap targets, then label panels, the time line, the Sitting Demon and the buttons.
 */
import { esc, shapeMarkup } from './display-layer.js';
import { mapLayout } from './map-view.js';
import { MSG } from './messages.js';
import { MAP_DEMON_BASE_VH } from './snack-constants.js';

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const hhmm = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

function markerMarkup(s, L, { img, shape }) {
  const m = L.marker;
  const inner =
    s.state === 'locked'
      ? shapeMarkup(shape('lock'), 'marker-lock')
      : s.state === 'cleared'
        ? `<span class="marker-paper">${img(s.stampKey, 'marker-stamp', 'Stamp')}</span>`
        : `<span class="marker-number">${s.number}</span>`;
  const style = `left:${L.tap.left}px;top:${L.tap.top}px;width:${L.tap.size}px;height:${L.tap.size}px`;
  const ring = `<span class="marker-ring" style="width:${2 * m.r}px;height:${2 * m.r}px">${inner}</span>`;
  const open = s.state !== 'locked';
  const label = `<div class="map-label near-panel ${s.state}" style="left:${L.label.left}px;top:${L.label.top}px;width:${L.label.width}px">
      <div>${esc(s.label)}</div>
      <div>${esc(s.demonName)}${s.state === 'next' ? ` · ${esc(MSG.NO_STAMP.text)}` : ''}</div>
      ${s.hint ? `<div>${esc(s.hint)}</div>` : ''}${s.noStamp && s.state === 'locked' ? `<div>${esc(MSG.NO_STAMP.text)}</div>` : ''}</div>`;
  const portrait =
    s.state === 'next'
      ? `<div class="map-portrait" style="left:${m.x + m.r + 4}px;top:${m.y}px">${img(s.demonKey, 'map-portrait-img', s.demonName)}</div>`
      : '';
  return `<button class="map-marker ${s.state}" style="${style}" ${open ? `data-intent="startStop" data-arg="${esc(s.id)}"` : 'disabled'} aria-label="${esc(s.label)}">${ring}</button>${portrait}${label}`;
}

function settingsMarkup(m) {
  const st = m.settings;
  const days = DAY_NAMES.map(
    (d, i) => `<button class="btn day ${st.daysOff.includes(i) ? 'off' : 'work'}" data-intent="settingsDay" data-arg="${i}">${d}</button>`,
  ).join('');
  return `<div class="settings-sheet">
    <div class="settings-title">Work hours</div>
    <div class="settings-row"><span>Start ${hhmm(st.workStartMin)}</span>
      <button class="btn" data-intent="settingsTime" data-arg="workStartMin:-30">−</button>
      <button class="btn" data-intent="settingsTime" data-arg="workStartMin:30">+</button></div>
    <div class="settings-row"><span>End ${hhmm(st.workEndMin)}</span>
      <button class="btn" data-intent="settingsTime" data-arg="workEndMin:-30">−</button>
      <button class="btn" data-intent="settingsTime" data-arg="workEndMin:30">+</button></div>
    <div class="settings-title">Days off (tap to change)</div>
    <div class="settings-days">${days}</div>
    <div class="settings-error">${esc(m.settingsError ?? '')}</div>
    <button class="btn btn-primary" data-intent="settings">Done</button>
  </div>`;
}

export function renderMapScreen(vm, ctx) {
  const m = vm.fairMap;
  const layout = mapLayout(m.stops, ctx.stage);
  const markers = m.stops.map((s, i) => markerMarkup(s, layout[i], ctx)).join('');
  const picker = m.picker
    ? `<div class="map-picker">${m.picker.map((p) => `<button class="btn btn-primary" data-intent="startStop" data-arg="${esc(p.id)}">${esc(p.label)}</button>`).join('')}
        <button class="btn" data-intent="pickerClose">Back</button></div>`
    : '';
  const html = `${markers}
    <div class="map-title near-panel">${esc(MSG.MAP_TITLE.text)}</div>
    <button class="btn map-gear" data-intent="settings" aria-label="Settings">${shapeMarkup(ctx.shape('gear'), 'gear-icon')}</button>
    <div class="map-time near-panel">${esc(m.timeText)}</div>
    <div class="map-bottom">
      <div class="map-demon-slot">${ctx.img(m.demonKey, 'map-demon', m.demonName)}</div>
      <div class="map-buttons">
        <button class="btn btn-primary" data-intent="primary">${esc(m.primary.label)}</button>
        <button class="btn" data-intent="justMoved">${esc(MSG.JUST_MOVED_BTN.text)}</button>
      </div>
    </div>
    ${picker}${m.settingsOpen ? settingsMarkup(m) : ''}
    <style>.map-demon{height:${MAP_DEMON_BASE_VH}vh;transform:scale(${m.demonScale.toFixed(3)})}</style>`;
  return { key: `${ctx.stage.w}x${ctx.stage.h}|${html}`, html };
}
