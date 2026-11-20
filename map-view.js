/**
 * map-view.js: where the Temple Fair Map puts things (Requirements 3.8, 3.9, 24.6 to 24.8). Pure.
 *
 * Markers use the same object-fit: cover mapping as the camera overlay (mapLandmarkToCanvas), with
 * the map image as the "video" and the stage as the "canvas", so they sit on the painted circles on
 * every portrait phone. Marker positions are data in stops.js; nothing here hard-codes them.
 */
import { mapLandmarkToCanvas } from './display-layer.js';
import { ART } from './art-manifest.js';

const MIN_TAP_PX = 44;

/** marker = { cx, cy, r } (fractions of the image), img = { w, h }, stage = { w, h } -> pixels */
export function markerToStage(marker, img, stage) {
  const c = mapLandmarkToCanvas({ x: marker.cx, y: marker.cy }, img.w, img.h, stage.w, stage.h);
  const e = mapLandmarkToCanvas({ x: marker.cx + marker.r, y: marker.cy }, img.w, img.h, stage.w, stage.h);
  return { x: c.x, y: c.y, r: e.x - c.x };
}

export const FAIRMAP_IMG = Object.freeze({ w: ART.bg_fairmap.width, h: ART.bg_fairmap.height });

/**
 * Pixel layout of each Stop: marker circle, tap target (at least 44 px) and the label box below it.
 * The label is centred under the marker and clamped to the 4vw side margins.
 */
export function mapLayout(stops, stage) {
  const margin = stage.w * 0.04;
  const vh = stage.h / 100;
  return stops.map((s) => {
    const m = markerToStage(s.marker, FAIRMAP_IMG, stage);
    const tap = Math.max(2 * m.r, MIN_TAP_PX);
    const labelW = Math.min(stage.w - 2 * margin, stage.w * 0.8);
    const labelLeft = Math.min(Math.max(m.x - labelW / 2, margin), stage.w - margin - labelW);
    return {
      id: s.id,
      marker: m,
      tap: { left: m.x - tap / 2, top: m.y - tap / 2, size: tap },
      label: { left: labelLeft, top: m.y + m.r + 0.5 * vh, width: labelW },
    };
  });
}

/** True when every marker circle lies completely inside the stage. */
export function markersInside(layout, stage) {
  return layout.every(({ marker: m }) => m.x - m.r >= 0 && m.x + m.r <= stage.w && m.y - m.r >= 0 && m.y + m.r <= stage.h);
}
