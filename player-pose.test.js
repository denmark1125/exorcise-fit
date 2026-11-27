import { describe, it, expect } from 'vitest';
import { depthToBlend, smoothBlend, createCombo, comboHit, comboValue, COMBO_RESET_MS, playerDepthTarget } from './player-pose.js';

describe('depthToBlend', () => {
  it('maps 0.88 (standing) to 0 and 0.60 (bottom) to 1, clamped, junk to 0', () => {
    expect(depthToBlend(0.88, 0.88, 0.6)).toBe(0);
    expect(depthToBlend(0.6, 0.88, 0.6)).toBe(1);
    expect(depthToBlend(0.74, 0.88, 0.6)).toBeCloseTo(0.5);
    expect(depthToBlend(1.1, 0.88, 0.6)).toBe(0);
    expect(depthToBlend(0.3, 0.88, 0.6)).toBe(1);
    expect(depthToBlend(NaN)).toBe(0);
    expect(depthToBlend(null)).toBe(0);
  });
  it('smoothBlend moves part of the way and starts at the first value', () => {
    expect(smoothBlend(null, 0.8)).toBe(0.8);
    expect(smoothBlend(0, 1, 0.25)).toBeCloseTo(0.25);
  });
});

describe('playerDepthTarget (the figure does not move without a visible body)', () => {
  it('no visible body, or not Running: always the standing pose', () => {
    for (const phase of ['running', 'outOfFrame', 'resuming', 'rest', 'announce', 'intro', 'tutorial', 'stopRequest']) {
      expect(playerDepthTarget({ phase, visible: false, depthRatio: 0.5 })).toBe(0);
    }
    for (const phase of ['outOfFrame', 'rest', 'announce', 'stopRequest']) {
      expect(playerDepthTarget({ phase, visible: true, depthRatio: 0.5 })).toBe(0);
    }
    expect(playerDepthTarget({ phase: 'running', visible: true, depthRatio: 0.6 })).toBe(1);
  });
});

describe('combo', () => {
  it('grows per hit and goes back to 0 after 4 s without a new hit', () => {
    let c = createCombo();
    expect(comboValue(c, 0)).toBe(0);
    c = comboHit(c, 1000);
    c = comboHit(c, 3000);
    c = comboHit(c, 6900);
    expect(comboValue(c, 6900)).toBe(3);
    expect(comboValue(c, 6900 + COMBO_RESET_MS - 1)).toBe(3);
    expect(comboValue(c, 6900 + COMBO_RESET_MS)).toBe(0);
    c = comboHit(c, 6900 + COMBO_RESET_MS);
    expect(comboValue(c, 6900 + COMBO_RESET_MS)).toBe(1);
  });
});
