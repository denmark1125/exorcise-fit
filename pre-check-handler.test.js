// Pre-Check with shoulders to knees (Requirement 27, batch 22): ankles optional, hint once, never blocks.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
vi.mock('./status-bus.js', () => {
  let _msg = '';
  return {
    setCoach: vi.fn((msg) => { _msg = typeof msg === 'string' ? msg : msg.text; }),
    getCoach: () => _msg,
  };
});
import { PreCheckHandler } from './pre-check-handler.js';
import { PhaseController } from './phase-controller.js';
import { MSG } from './messages.js';
import { setCoach } from './status-bus.js';

let now = 0;
/** 29 landmarks, all visible; `hide` lists indices set to low visibility. */
function pose(hide = []) {
  return Array.from({ length: 29 }, (_, i) => ({ x: 0.5, y: 0.5, visibility: hide.includes(i) ? 0.1 : 1 }));
}
/** Feed frames every 100 ms for ms; returns the coach messages set. */
function feed(lm, ms) {
  const shown = [];
  vi.mocked(setCoach).mockClear();
  for (let t = 0; t <= ms; t += 100) {
    now += 100;
    PreCheckHandler.onFrame(lm);
  }
  for (const [m] of vi.mocked(setCoach).mock.calls) shown.push(m);
  return shown;
}

beforeEach(() => {
  now = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  PreCheckHandler.reset();
  PhaseController.currentPhase = 'precheck';
});
afterEach(() => {
  vi.restoreAllMocks();
  PhaseController.currentPhase = 'loading';
});

describe('Pre-Check needs shoulders, hips and knees', () => {
  it('Property-like: any one missing shoulder keeps Pre-Check waiting and asks to step back', () => {
    for (const idx of [11, 12]) {
      PreCheckHandler.reset();
      PhaseController.currentPhase = 'precheck';
      const shown = feed(pose([idx]), 3000);
      expect(PhaseController.currentPhase).toBe('precheck');
      expect(shown).toContain(MSG.STEP_BACK_SHOULDERS);
    }
  });

  it('missing hips or knees keeps the existing "I can\'t see your knees" message', () => {
    for (const idx of [23, 24, 25, 26]) {
      PreCheckHandler.reset();
      const shown = feed(pose([idx]), 1500);
      expect(PhaseController.currentPhase).toBe('precheck');
      expect(shown).toContain(MSG.CANT_SEE_KNEES);
    }
  });

  it('the ankles are not required: shoulders to knees for 1 s moves on to Calibration', () => {
    const shown = feed(pose([27, 28]), 1500);
    expect(PhaseController.currentPhase).toBe('calibration');
    expect(shown).toContain(MSG.ANKLES_HINT);
  });

  it('the ankles hint comes once per page load: the second time only the usual line shows', () => {
    PhaseController.currentPhase = 'precheck';
    const shown = feed(pose([27, 28]), 1500);
    expect(PhaseController.currentPhase).toBe('calibration');
    expect(shown).not.toContain(MSG.ANKLES_HINT);
  });
});
