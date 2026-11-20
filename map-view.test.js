import { describe, it, expect } from 'vitest';
import { markerToStage, mapLayout, markersInside, FAIRMAP_IMG } from './map-view.js';
import { MAP_CONFIG } from './stops.js';

const VIEWPORTS = [[360, 740], [375, 667], [390, 844], [430, 932]];

describe('Temple Fair Map markers (Requirement 24.6 to 24.8)', () => {
  it('the cover mapping matches the formula of Requirement 24.8', () => {
    const stage = { w: 390, h: 844 };
    const scale = Math.max(390 / 1024, 844 / 1536);
    for (const s of MAP_CONFIG) {
      const m = markerToStage(s.marker, FAIRMAP_IMG, stage);
      expect(m.x).toBeCloseTo((390 - 1024 * scale) / 2 + s.marker.cx * 1024 * scale, 6);
      expect(m.y).toBeCloseTo((844 - 1536 * scale) / 2 + s.marker.cy * 1536 * scale, 6);
      expect(m.r).toBeCloseTo(s.marker.r * 1024 * scale, 6);
    }
  });

  for (const [w, h] of VIEWPORTS) {
    it(`${w}x${h}: every marker is completely on screen, tap targets are at least 44 px`, () => {
      const stage = { w, h };
      const layout = mapLayout(MAP_CONFIG, stage);
      expect(markersInside(layout, stage)).toBe(true);
      for (const L of layout) expect(L.tap.size).toBeGreaterThanOrEqual(44);
    });
  }

  it('no marker sits in the bottom third (the buttons live there, Requirement 3.17)', () => {
    const stage = { w: 390, h: 844 };
    for (const L of mapLayout(MAP_CONFIG, stage)) expect(L.marker.y + L.marker.r).toBeLessThan((stage.h * 2) / 3);
  });
});
