/**
 * frame-metrics.js: one pure function, run once per frame and shared by the move detectors.
 *
 * The depth formula is the same as in RepCounter (a test asserts they agree).
 * Distances that mix x and y multiply the x difference by `aspect` (video width / height),
 * because MediaPipe's normalised x and y use different pixel scales.
 *
 * Requirements: 1.1, 11.1, 11.6
 */
const num = (v) => typeof v === 'number' && Number.isFinite(v);

/**
 * @param {Array} lm        smoothed landmarks (length >= 27 for the leg metrics)
 * @param {object} baseline CalibrationBaseline
 * @param {number} aspect   video width / height
 * @returns {{ depthRatio:number|null, leftDepthRatio:number|null, rightDepthRatio:number|null,
 *             legDivergence:number|null, kneeWidthRatio:number|null, hipMidX:number|null,
 *             extL:number|null, extR:number|null }}
 */
export function computeFrameMetrics(lm, baseline, aspect = 1) {
  const out = {
    depthRatio: null,
    leftDepthRatio: null,
    rightDepthRatio: null,
    legDivergence: null,
    kneeWidthRatio: null,
    hipMidX: null,
    extL: null,
    extR: null,
  };
  if (!Array.isArray(lm) || !baseline) return out;
  const a = num(aspect) && aspect > 0 ? aspect : 1;
  const [h23, h24, k25, k26] = [lm[23], lm[24], lm[25], lm[26]];
  if (h23 && h24 && k25 && k26 && num(baseline.standingHipKneeDistance) && baseline.standingHipKneeDistance > 0) {
    const d = baseline.standingHipKneeDistance;
    const hipMidY = (h23.y + h24.y) / 2;
    const kneeMidY = (k25.y + k26.y) / 2;
    out.depthRatio = (kneeMidY - hipMidY) / d;
    out.leftDepthRatio = (k25.y - h23.y) / d;
    out.rightDepthRatio = (k26.y - h24.y) / d;
    out.legDivergence = Math.abs(out.leftDepthRatio - out.rightDepthRatio);
    const hipWidth = Math.abs(h23.x - h24.x);
    out.kneeWidthRatio = hipWidth > 0 ? Math.abs(k25.x - k26.x) / hipWidth : null;
    out.hipMidX = (h23.x + h24.x) / 2;
  }
  const torso = baseline.standingTorsoLength;
  if (num(torso) && torso > 0) {
    const ext = (s, w) =>
      s && w ? Math.hypot((w.x - s.x) * a, w.y - s.y) / torso : null;
    out.extL = ext(lm[11], lm[15]);
    out.extR = ext(lm[12], lm[16]);
  }
  return out;
}
