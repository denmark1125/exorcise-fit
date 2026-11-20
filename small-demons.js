/**
 * small-demons.js: Knee Pincher and Shallow Imp (Requirement 15). Pure.
 *
 * state = [{ kind: 'knees' | 'shallow', move }], at most one per kind (so at most 2 on screen).
 * - formError of a kind with no demon of that kind for that move: spawn (derived demonSpawn).
 * - a Clean unit of the same move: every demon of that move is Converted (derived demonConvert).
 * - Segment end or Session end: all leave silently (no event, no blame).
 */
export function applySmallDemons(state, events) {
  let demons = state;
  const derived = [];
  let converted = 0;
  for (const e of events) {
    if (e.type === 'formError') {
      const kind = e.kind === 'knees' ? 'knees' : 'shallow';
      if (!demons.some((d) => d.kind === kind)) {
        demons = [...demons, { kind, move: e.move }];
        derived.push({ type: 'demonSpawn', kind, move: e.move, atMs: e.atMs });
      }
    } else if (e.type === 'unit' && e.clean) {
      const mine = demons.filter((d) => d.move === e.move);
      for (const d of mine) derived.push({ type: 'demonConvert', kind: d.kind, move: d.move, atMs: e.atMs });
      converted += mine.length;
      demons = demons.filter((d) => d.move !== e.move);
    } else if (e.type === 'segmentEnd' || e.type === 'sessionEnd') {
      demons = [];
    }
  }
  return { state: demons, derived, converted };
}

export const SmallDemons = { apply: applySmallDemons };
