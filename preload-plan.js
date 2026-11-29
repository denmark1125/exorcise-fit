/**
 * preload-plan.js: which files the NEXT Stop needs, so they can be fetched in idle time while the
 * result screen is showing (batch 20). Pure: no DOM, no network, no clock.
 *
 * Privacy: only local paths ("/art/...", "/voice/...", "/music/...") are ever returned.
 */
import { stopArtKeys } from './snack-art.js';
import { ART } from './art-manifest.js';
import { stopClipIds, clipUrl } from './voice-clips.js';
import { TRACK_FOR_STOP } from './music.js';

const FIRST_CLIPS = Object.freeze(['session_start', 'step_back', 'cant_see_knees', 'hold_still', 'calib_retry', 'calib_done']);

/**
 * @param {object} stop        a Stop of the map (stops.js)
 * @param {number} stopNumber  1, 2 or 3 (its place on the map)
 * @param {{ lang?: string, bgm?: boolean }} [opts]
 * @returns {{ art: string[], clips: string[], music: string|null, files: string[] }}
 *   art = art keys, clips = clip ids (the Stop's intro first), music = track id or null, files = every local URL.
 */
export function nextStopPlan(stop, stopNumber, { lang = 'en', bgm = true } = {}) {
  const art = [...new Set(stopArtKeys(stop))].filter((k) => ART[k]);
  // Order: the Stop's intro, then the lines of Pre-Check and Calibration (heard first), then the rest.
  const first = [`intro_${stopNumber}`, ...FIRST_CLIPS];
  const all = [...new Set(stopClipIds(stopNumber))];
  const rank = (id) => { const i = first.indexOf(id); return i === -1 ? first.length : i; };
  const clips = all.map((id, i) => ({ id, i })).sort((a, b) => rank(a.id) - rank(b.id) || a.i - b.i).map((x) => x.id);
  const music = bgm ? TRACK_FOR_STOP[stopNumber] ?? null : null;
  const files = [
    ...clips.map((id) => clipUrl(id, lang)),
    ...art.map((k) => ART[k].src),
    ...(music ? [`/music/${music}.mp3`] : []),
  ];
  return { art, clips, music, files: [...new Set(files)] };
}
