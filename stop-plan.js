// stop-plan.js: pure functions over the Map config (Requirement 4).
import { TUTORIAL_PLANNED_MS, GAP_PLANNED_MS, STOP_TOLERANCE_MS } from './snack-constants.js';

export const KNOWN_MOVE_IDS = Object.freeze(['squat', 'second', 'lion']);
const DETECTOR_FOR_FIXED = { squat: 'squats', lion: 'lion' };

/**
 * Resolve a Stop's logical Segments into what runs.
 * Lion off: each 'lion' Segment takes its replaceWhenLionOff move and keeps its seconds.
 * 'second' resolves to opts.secondMove. Returns [{ moveId, detectorId, seconds }].
 */
export function resolveSegments(stop, { secondMove = 'sumo-hold', lionEnabled = true } = {}) {
  return stop.segments.map((seg) => {
    const moveId = seg.moveId === 'lion' && !lionEnabled ? seg.replaceWhenLionOff : seg.moveId;
    const detectorId = moveId === 'second' ? secondMove : DETECTOR_FOR_FIXED[moveId];
    return { moveId, detectorId, seconds: seg.seconds };
  });
}

/** Tutorial (if any) + Segment seconds + one gap between consecutive Segments. */
export function plannedTotalMs(stop, opts = {}) {
  const segs = resolveSegments(stop, opts);
  const segMs = segs.reduce((sum, s) => sum + s.seconds * 1000, 0);
  return (stop.tutorial ? TUTORIAL_PLANNED_MS : 0) + segMs + GAP_PLANNED_MS * Math.max(0, segs.length - 1);
}

const isStr = (v) => typeof v === 'string' && v.trim().length > 0;
const inUnit = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;

/** @returns {{ ok: boolean, problems: string[] }} */
export function validateMap(map, manifest) {
  const problems = [];
  if (!Array.isArray(map) || map.length === 0) {
    return { ok: false, problems: ['map has no Stops'] };
  }
  const ids = new Set();
  const places = new Set();
  const demons = new Set();
  map.forEach((stop, i) => {
    const tag = `stop ${stop && stop.id ? stop.id : '#' + (i + 1)}`;
    if (!stop || typeof stop !== 'object') {
      problems.push(`${tag}: not an object`);
      return;
    }
    if (!isStr(stop.id)) problems.push(`${tag}: missing id`);
    else if (ids.has(stop.id)) problems.push(`${tag}: duplicate id`);
    else ids.add(stop.id);
    if (!isStr(stop.placeName)) problems.push(`${tag}: missing place name`);
    else if (places.has(stop.placeName)) problems.push(`${tag}: duplicate place name`);
    else places.add(stop.placeName);
    if (!isStr(stop.demonName)) problems.push(`${tag}: missing demon name`);
    else if (demons.has(stop.demonName)) problems.push(`${tag}: duplicate demon name`);
    else demons.add(stop.demonName);
    if (typeof stop.colour !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(stop.colour)) {
      problems.push(`${tag}: fallback colour missing or not #rrggbb`);
    }
    if (!isStr(stop.intro)) problems.push(`${tag}: missing intro`);
    else if (stop.intro.trim().split(/\s+/).length > 10) problems.push(`${tag}: intro has more than 10 words`);

    for (const key of ['background', 'demon', 'stamp']) {
      const artKey = stop.art && stop.art[key];
      if (!isStr(artKey)) problems.push(`${tag}: missing ${key} art key`);
      else if (manifest && !Object.prototype.hasOwnProperty.call(manifest, artKey)) {
        problems.push(`${tag}: unknown ${key} art key "${artKey}"`);
      }
    }

    const m = stop.marker;
    if (!m || typeof m !== 'object') problems.push(`${tag}: missing marker`);
    else {
      if (!inUnit(m.cx) || !inUnit(m.cy)) problems.push(`${tag}: marker coordinate outside 0 to 1`);
      if (typeof m.r !== 'number' || !Number.isFinite(m.r) || m.r <= 0 || m.r > 0.5) {
        problems.push(`${tag}: marker radius outside (0, 0.5]`);
      }
    }

    const segs = stop.segments;
    if (!Array.isArray(segs) || segs.length === 0) {
      problems.push(`${tag}: no Segments`);
      return;
    }
    let segmentsOk = true;
    segs.forEach((seg, j) => {
      const st = `${tag} segment ${j + 1}`;
      if (!seg || !KNOWN_MOVE_IDS.includes(seg.moveId)) {
        problems.push(`${st}: unknown move id`);
        segmentsOk = false;
      }
      if (!seg || typeof seg.seconds !== 'number' || !Number.isFinite(seg.seconds) || seg.seconds <= 0) {
        problems.push(`${st}: seconds must be a positive number`);
        segmentsOk = false;
      }
      if (seg && seg.moveId === 'lion') {
        const r = seg.replaceWhenLionOff;
        if (!KNOWN_MOVE_IDS.includes(r) || r === 'lion') {
          problems.push(`${st}: lion Segment needs a replaceWhenLionOff move other than lion`);
          segmentsOk = false;
        }
      }
    });

    if (segmentsOk) {
      if (typeof stop.targetSeconds !== 'number' || !Number.isFinite(stop.targetSeconds)) {
        problems.push(`${tag}: missing targetSeconds`);
      } else {
        for (const lionEnabled of [true, false]) {
          const total = plannedTotalMs(stop, { lionEnabled });
          if (Math.abs(total - stop.targetSeconds * 1000) > STOP_TOLERANCE_MS) {
            problems.push(
              `${tag}: planned total ${total / 1000} s (lion ${lionEnabled ? 'on' : 'off'}) is outside ${stop.targetSeconds} s +/- ${STOP_TOLERANCE_MS / 1000} s`,
            );
          }
        }
      }
    }
  });
  return { ok: problems.length === 0, problems };
}

/** Req 26.7: the shipped map if valid, else the fallback map. */
export function chooseMap(map, fallback, manifest) {
  return validateMap(map, manifest).ok ? map : fallback;
}
