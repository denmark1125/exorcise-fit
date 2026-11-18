import { describe, it, expect } from 'vitest';
import { mapLandmarkToCanvas, composeStatusText, visibilityForPhase } from './display-layer.js';

describe('mapLandmarkToCanvas (object-fit: cover)', () => {
  it('maps the video centre to the canvas centre', () => {
    const p = mapLandmarkToCanvas({ x: 0.5, y: 0.5 }, 1280, 720, 400, 800);
    expect(p.x).toBeCloseTo(200);
    expect(p.y).toBeCloseTo(400);
  });

  it('landscape video on portrait screen: crops sides, edge point falls outside', () => {
    // scale = 800/720; drawn width 1422 → ~511 px cropped each side
    const p = mapLandmarkToCanvas({ x: 0.1, y: 0.5 }, 1280, 720, 400, 800);
    expect(p.x).toBeLessThan(0);
    const q = mapLandmarkToCanvas({ x: 0.9, y: 0.5 }, 1280, 720, 400, 800);
    expect(q.x).toBeGreaterThan(400);
  });

  it('portrait video on taller portrait screen: crops left/right, y spans full height', () => {
    // video 720x1280 (9:16), screen 400x900 (taller): scale = 900/1280
    const top = mapLandmarkToCanvas({ x: 0.5, y: 0 }, 720, 1280, 400, 900);
    const bottom = mapLandmarkToCanvas({ x: 0.5, y: 1 }, 720, 1280, 400, 900);
    expect(top.y).toBeCloseTo(0);
    expect(bottom.y).toBeCloseTo(900);
    const edge = mapLandmarkToCanvas({ x: 0.02, y: 0.5 }, 720, 1280, 400, 900);
    expect(edge.x).toBeLessThan(0);
  });
});

describe('composeStatusText', () => {
  it('loading: phase then coach', () => {
    expect(composeStatusText('loading', 0, [], 'Loading… 50%')).toBe('loading\nLoading… 50%');
  });
  it('precheck: phase alone when no coach message', () => {
    expect(composeStatusText('precheck', 0, [], '')).toBe('precheck');
    expect(composeStatusText('precheck', 0, [], 'Step back')).toBe('precheck\nStep back');
  });
  it('counting: reps line, last 5 results, coach', () => {
    const list = Array.from({ length: 6 }, (_, i) => ({
      repNumber: i + 1,
      formTag: i === 5 ? 'Knees caved in' : 'Good',
    }));
    expect(composeStatusText('counting', 6, list, 'Nice')).toBe(
      'counting | reps: 6\n#2 Good, #3 Good, #4 Good, #5 Good, #6 Knees caved in\nNice',
    );
  });
});

describe('visibilityForPhase', () => {
  const none = { repCount: false, repList: false, debugPanel: false, statusBar: false };
  it('loading: only the progress bar', () => {
    expect(visibilityForPhase('loading')).toEqual({ ...none, progress: true });
  });
  it('precheck and calibration: coach message only', () => {
    for (const p of ['precheck', 'calibration']) {
      expect(visibilityForPhase(p)).toEqual({ ...none, progress: false });
    }
  });
  it('counting: rep count and list, no progress, status bar hidden', () => {
    expect(visibilityForPhase('counting')).toEqual({ repCount: true, repList: true, debugPanel: true, progress: false, statusBar: false });
  });
});
describe('status bar visibility', () => {
  it('hidden outside counting even if the details flag is true', () => {
    for (const p of ['loading', 'precheck', 'calibration']) {
      expect(visibilityForPhase(p, { debugDetailsOpen: true }).statusBar).toBe(false);
    }
  });
  it('counting: hidden with details closed, shown with details open', () => {
    expect(visibilityForPhase('counting', { debugDetailsOpen: false }).statusBar).toBe(false);
    expect(visibilityForPhase('counting', { debugDetailsOpen: true }).statusBar).toBe(true);
  });
});
