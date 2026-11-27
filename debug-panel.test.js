import { describe, it, expect } from 'vitest';
import {
  formatNumber, parseThresholdInput, composeLiveLines, THRESHOLD_SPECS, PAUSED_TEXT,
} from './debug-panel.js';
import { Config } from './config.js';

const spec = { key: 'downThreshold', min: 0.2, max: 1, step: 0.01 };

describe('formatNumber', () => {
  it('formats finite numbers and dashes non-finite ones', () => {
    expect(formatNumber(0.6, 2)).toBe('0.60');
    expect(formatNumber(NaN)).toBe('--');
    expect(formatNumber(undefined)).toBe('--');
    expect(formatNumber(null)).toBe('--');
    expect(formatNumber(Infinity)).toBe('--');
  });
});

describe('parseThresholdInput', () => {
  it('rejects empty, whitespace, NaN and non-numeric input', () => {
    for (const raw of ['', '   ', 'abc', 'NaN', 'Infinity', null, undefined]) {
      expect(parseThresholdInput(raw, spec)).toBeNull();
    }
  });
  it('clamps to the allowed range', () => {
    expect(parseThresholdInput('5', spec)).toBe(1);
    expect(parseThresholdInput('-3', spec)).toBe(0.2);
    expect(parseThresholdInput('0.75', spec)).toBe(0.75);
  });
});

describe('composeLiveLines', () => {
  const lms = []; lms[23] = { x: 0.1, y: 0.2 };
  it('shows metrics when not paused', () => {
    const l = composeLiveLines(lms, { depthRatio: 0.5, kneeWidthRatio: 1.1 }, false, 30);
    expect(l.metrics).toContain('0.50');
    expect(l.fps).toBe('FPS 30');
    expect(l.lm23).toContain('0.100');
    expect(l.lm24).toContain('--');
  });
  it('replaces stale numbers with the paused text', () => {
    expect(composeLiveLines(lms, { depthRatio: 0.5 }, true, 30).metrics).toBe(PAUSED_TEXT);
  });
  it('the Palanquin Duet shows how many people were detected and counted', () => {
    expect(composeLiveLines(lms, null, false, 30, { detected: 2, counted: 1 }).people).toBe('people 2 detected, 1 counted');
    expect(composeLiveLines(lms, null, false, 30).people).toBe('');
  });
});

describe('THRESHOLD_SPECS', () => {
  it('covers every Config key with the default inside range', () => {
    expect(THRESHOLD_SPECS.map((s) => s.key).sort()).toEqual(Object.keys(Config).sort());
    for (const s of THRESHOLD_SPECS) {
      expect(Config[s.key]).toBeGreaterThanOrEqual(s.min);
      expect(Config[s.key]).toBeLessThanOrEqual(s.max);
    }
  });
});
