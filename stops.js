// stops.js: Map config as DATA ONLY (Requirement 4). No imports, no functions, no branches.
// Art is named by manifest key (art-manifest.js); move ids are logical ('squat', 'second', 'lion')
// and are resolved at run time by stop-plan.js.

export const FAIR_MAP_FALLBACK_COLOUR = '#2a1d14';

// The Palanquin Duet node (.kiro/specs/palanquin-duet): always open, not a Stop, no Stamp.
// Its title comes from messages.js (DUO_TITLE); marker in the same image fractions as the Stops.
export const DUET_NODE = Object.freeze({
  id: 'duet',
  colour: '#3a2a52',
  art: Object.freeze({ background: 'bg_plaza', demon: 'demon_sitting', palanquin: 'palanquin' }),
  marker: Object.freeze({ cx: 0.29, cy: 0.47, r: 0.05 }),
});

const stop1 = {
  id: 'stop-1',
  placeName: 'Temple Plaza',
  demonName: 'Sitting Demon',
  colour: '#3a2a52',
  tutorial: true,
  intro: 'Stop one. The Sitting Demon.',
  zh: { placeName: '廟埕', demonName: '久坐妖', intro: '第一站，廟埕！久坐妖來了，打跑它！' },
  art: { background: 'bg_plaza', demon: 'demon_sitting', stamp: 'stamp_gong', projectile: 'proj_cushion' },
  marker: { cx: 0.511, cy: 0.574, r: 0.061 },
  // target = count target of the Segment; the demon's HP is their sum (each Segment ends at its target or 60 s).
  segments: [
    { moveId: 'squat', target: 5 },
    { moveId: 'squat', target: 5 },
  ],
};

const stop2 = {
  id: 'stop-2',
  placeName: 'Troupe Ground',
  demonName: 'Phone-Scroll Demon',
  colour: '#3b2a1e',
  tutorial: false,
  intro: 'Stop two. The Phone-Scroll Demon.',
  zh: { placeName: '陣頭場', demonName: '滑手機妖', intro: '第二站，陣頭場！滑手機妖在偷懶！' },
  art: { background: 'bg_troupe', demon: 'demon_phone', stamp: 'stamp_drum', projectile: 'proj_bubble' },
  marker: { cx: 0.461, cy: 0.359, r: 0.057 },
  segments: [
    { moveId: 'squat', target: 5 },
    { moveId: 'second', target: 3 },
  ],
};

const stop3 = {
  id: 'stop-3',
  placeName: 'Lion Dance Stage',
  demonName: 'Night-Owl Boss',
  colour: '#4a1f1f',
  tutorial: false,
  intro: 'Last stop. The Night-Owl Boss.',
  zh: { placeName: '舞獅台', demonName: '熬夜魔王', intro: '最後一站，舞獅台！熬夜魔王，拚了！' },
  art: { background: 'bg_lionstage', demon: 'demon_nightowl_boss', stamp: 'stamp_lion', projectile: 'proj_feather' },
  marker: { cx: 0.649, cy: 0.151, r: 0.056 },
  segments: [
    // 20 + 30 + 20 s + 2 rests of 10 s = at most 90 s (boss's tests 2026-11-30 / 12-01). Each Segment ends at its
    // target; the seconds are only a cap. The Sumo hold gets 30 s so 3 full 3 s charges fit with time to settle.
    { moveId: 'squat', target: 4, seconds: 20 },
    { moveId: 'second', target: 3, seconds: 30 },
    { moveId: 'lion', target: 4, replaceWhenLionOff: 'squat', seconds: 20 },
  ],
};

export const MAP_CONFIG = Object.freeze([stop1, stop2, stop3]);

// Used only when validateMap(MAP_CONFIG) fails at load (Requirement 26 criterion 7): Stop 1 alone.
export const FALLBACK_MAP = Object.freeze([
  {
    id: 'stop-1',
    placeName: 'Temple Plaza',
    demonName: 'Sitting Demon',
    colour: '#3a2a52',
    tutorial: true,
    intro: 'Stop one. The Sitting Demon.',
    zh: { placeName: '廟埕', demonName: '久坐妖', intro: '第一站，廟埕！久坐妖來了，打跑它！' },
    art: { background: 'bg_plaza', demon: 'demon_sitting', stamp: 'stamp_gong', projectile: 'proj_cushion' },
    marker: { cx: 0.511, cy: 0.574, r: 0.061 },
    segments: [
      { moveId: 'squat', target: 5 },
      { moveId: 'squat', target: 5 },
    ],
  },
]);
