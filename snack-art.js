/**
 * snack-art.js: what stays drawn in code, and how art keys become pictures (Requirement 24).
 *
 * Shapes are plain data { viewBox, nodes: [{ tag, attrs, children?, text? }] } using only safe SVG
 * tags; DisplayLayer turns them into markup. No shape contains an image, an href or a url(...).
 * artView() decides between the finished art (when loaded) and a plain fallback that never blocks play.
 */
import { ART } from './art-manifest.js';

export const SHAPE_TAGS = Object.freeze(['g', 'title', 'text', 'circle', 'ellipse', 'rect', 'path', 'polygon', 'line']);

const INK = '#ffffff';
const s = (attrs) => ({ stroke: INK, 'stroke-width': 6, fill: 'none', 'stroke-linecap': 'round', ...attrs });

/** Lock symbol of a locked marker. */
export const lockShape = () => ({
  viewBox: '0 0 100 100',
  nodes: [
    { tag: 'path', attrs: s({ d: 'M32 46 V34 a18 18 0 0 1 36 0 V46' }) },
    { tag: 'rect', attrs: { x: 24, y: 46, width: 52, height: 40, rx: 6, fill: INK } },
  ],
});

/** Settings gear. */
export const gearShape = () => ({
  viewBox: '0 0 100 100',
  nodes: [
    { tag: 'circle', attrs: s({ cx: 50, cy: 50, r: 16 }) },
    ...[0, 45, 90, 135].map((deg) => ({
      tag: 'line',
      attrs: s({ x1: 50, y1: 14, x2: 50, y2: 86, transform: `rotate(${deg} 50 50)`, 'stroke-width': 12 }),
    })),
    { tag: 'circle', attrs: { cx: 50, cy: 50, r: 9, fill: '#5a2a18' } },
  ],
});

/** Two raised hands (the Raise-hands hint and Tutorial step c). */
export const raiseHandsShape = () => ({
  viewBox: '0 0 100 100',
  nodes: [
    { tag: 'circle', attrs: s({ cx: 50, cy: 40, r: 10 }) },
    { tag: 'path', attrs: s({ d: 'M50 50 V80 M50 80 L38 98 M50 80 L62 98' }) },
    { tag: 'path', attrs: s({ d: 'M50 56 L28 36 L24 8 M50 56 L72 36 L76 8' }) },
  ],
});

/** Tutorial (a): a standing figure, feet apart. */
export const standShape = () => ({
  viewBox: '0 0 100 100',
  nodes: [
    { tag: 'circle', attrs: s({ cx: 50, cy: 14, r: 10 }) },
    { tag: 'path', attrs: s({ d: 'M50 24 V60 M50 32 L32 52 M50 32 L68 52 M50 60 L34 96 M50 60 L66 96' }) },
  ],
});

/** Tutorial (b): a figure sitting back, a chair outline and a down-and-up arrow. */
export const squatShape = () => ({
  viewBox: '0 0 100 100',
  nodes: [
    { tag: 'path', attrs: s({ d: 'M14 60 H38 V96 M14 60 V96', 'stroke-width': 4, opacity: 0.6 }) },
    { tag: 'circle', attrs: s({ cx: 52, cy: 30, r: 9 }) },
    { tag: 'path', attrs: s({ d: 'M52 39 L46 62 L62 64 L62 94 M46 62 L40 94 M50 46 L72 52' }) },
    { tag: 'path', attrs: s({ d: 'M86 20 V80 M78 70 L86 80 L94 70 M78 30 L86 20 L94 30', 'stroke-width': 4 }) },
  ],
});

export const SHAPES = Object.freeze({ lock: lockShape, gear: gearShape, hands: raiseHandsShape, stand: standShape, squat: squatShape });

export function shape(name) {
  const f = SHAPES[name];
  return f ? f() : null;
}

/**
 * Requirement 24 criterion 12: the picture when ready, else a fallback.
 * @returns {{ kind: 'image', url, w, h } | { kind: 'fallback', colour, label }}
 */
export function artView(key, status, fallback = {}) {
  const entry = ART[key];
  if (entry && status === 'ready') return { kind: 'image', url: entry.src, w: entry.width, h: entry.height };
  return { kind: 'fallback', colour: fallback.colour ?? '#6b4a8a', label: fallback.label ?? '' };
}

/** The art keys a Stop's Session needs (pre-decoded before the Session, Requirement 24.15). */
export function stopArtKeys(stop) {
  return [stop.art.background, stop.art.demon, stop.art.stamp, 'demon_knee', 'demon_shallow', 'coach',
    'player_stand', 'player_squat', 'player_sumo',
    'fx_hit_spark', 'fx_slash', 'fx_lion_blast', ...(stop.art.projectile ? [stop.art.projectile] : [])];
}

/** The art the Temple Fair Map paints first, then the rest in idle time. */
export function mapArtKeys(map) {
  const first = ['bg_fairmap', map[0].art.demon];
  const rest = [...map.map((s0) => s0.art.stamp), ...map.flatMap((s0) => [s0.art.background, s0.art.demon]), 'demon_knee', 'demon_shallow', 'coach'];
  return { first, rest: [...new Set(rest)].filter((k) => !first.includes(k)) };
}
