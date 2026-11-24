// Validates: Requirements 1.3, 4.6, 13.8, 14.1
import { describe, it, expect } from 'vitest';
import { chooseSecondMove, lionEnabled } from './moves.js';
import { SECOND_MOVE, LION_ENABLED } from './snack-constants.js';
import { resolveSegments } from './stop-plan.js';
import { MAP_CONFIG } from './stops.js';

describe('the Second move and lion constants', () => {
  it('SECOND_MOVE stays sumo-hold until a passing Punch gate is recorded', () => {
    expect(SECOND_MOVE).toBe('sumo-hold');
    expect(chooseSecondMove(SECOND_MOVE, { standingTorsoLength: 0.3 })).toBe('sumo-hold');
  });

  it('punch only when the constant says punch AND a torso length was recorded', () => {
    expect(chooseSecondMove('punch', { standingTorsoLength: 0.3 })).toBe('punch');
    expect(chooseSecondMove('punch', { standingTorsoLength: null })).toBe('sumo-hold');
    expect(chooseSecondMove('punch', {})).toBe('sumo-hold');
    expect(chooseSecondMove('punch', null)).toBe('sumo-hold');
  });

  it('lion is disabled, so Stop 3 runs squats, Sumo hold, squats', () => {
    expect(LION_ENABLED).toBe('disabled');
    expect(lionEnabled()).toBe(false);
    const plan = resolveSegments(MAP_CONFIG[2], { secondMove: chooseSecondMove(), lionEnabled: lionEnabled() });
    expect(plan.map((p) => p.detectorId)).toEqual(['squats', 'sumo-hold', 'squats']);
    const stop2 = resolveSegments(MAP_CONFIG[1], { secondMove: chooseSecondMove(), lionEnabled: lionEnabled() });
    expect(stop2.map((p) => p.detectorId)).toEqual(['squats', 'sumo-hold']);
  });
});
