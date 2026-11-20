import { describe, it, expect } from 'vitest';
import { applySmallDemons } from './small-demons.js';

const fe = (kind, move = 'squat') => ({ type: 'formError', kind, move });
const unit = (clean, move = 'squat') => ({ type: 'unit', clean, move });

describe('Small demons (Requirement 15)', () => {
  it('a form error spawns one demon of its kind; a second of the same kind does not', () => {
    let r = applySmallDemons([], [fe('knees'), fe('knees')]);
    expect(r.state).toEqual([{ kind: 'knees', move: 'squat' }]);
    expect(r.derived.filter((d) => d.type === 'demonSpawn').length).toBe(1);
    r = applySmallDemons(r.state, [fe('shallow')]);
    expect(r.state.length).toBe(2); // at most one per kind, so at most 2
  });

  it('a clean unit of the same move converts them; an unclean one does not', () => {
    let r = applySmallDemons([], [fe('knees'), unit(false)]);
    expect(r.state.length).toBe(1);
    r = applySmallDemons(r.state, [unit(true)]);
    expect(r.state).toEqual([]);
    expect(r.converted).toBe(1);
    expect(r.derived).toEqual([expect.objectContaining({ type: 'demonConvert', kind: 'knees' })]);
  });

  it('a clean unit of another move converts nothing', () => {
    const r = applySmallDemons([{ kind: 'shallow', move: 'squat' }], [unit(true, 'punch')]);
    expect(r.state.length).toBe(1);
  });

  it('Segment end removes them silently', () => {
    const r = applySmallDemons([{ kind: 'knees', move: 'squat' }], [{ type: 'segmentEnd' }]);
    expect(r.state).toEqual([]);
    expect(r.derived).toEqual([]);
    expect(r.converted).toBe(0);
  });
});
