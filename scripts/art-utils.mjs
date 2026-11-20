// Pure helpers for scripts/prepare-art.mjs. No file or image-library access here,
// so the maths can be unit tested.

export const EDGE_ALPHA_CUTOFF = 8; // of 255
export const EDGE_PAD = 2; // px kept around a trimmed cut-out
export const STAMP_PAD = 16; // px added around a stamp box
export const STAMP_LO = 75; // redness at or below this is paper (alpha 0)
export const STAMP_HI = 150; // redness at or above this is full ink (alpha 1)
export const STAMP_OUT = 320;

// Starting boxes in stamps_v2.png (1536x1024): [x0, x1, y0, y1].
export const STAMP_BOXES = Object.freeze({
  gong: Object.freeze([36, 500, 275, 752]),
  drum: Object.freeze([535, 995, 275, 752]),
  lion: Object.freeze([1033, 1497, 275, 752]),
});

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Ink alpha (0..1) from redness = R - max(G, B). */
export function rednessToAlpha(r, g, b, lo = STAMP_LO, hi = STAMP_HI) {
  const redness = r - Math.max(g, b);
  return clamp((redness - lo) / (hi - lo), 0, 1);
}

/** Square crop around a box with padding, kept inside the image. Returns { left, top, size }. */
export function stampCropBox(box, imgW, imgH, pad = STAMP_PAD) {
  const [x0, x1, y0, y1] = box;
  const half = Math.max(x1 - x0, y1 - y0) / 2 + pad;
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  let size = Math.min(Math.round(half * 2), imgW, imgH);
  const left = clamp(Math.round(cx - size / 2), 0, imgW - size);
  const top = clamp(Math.round(cy - size / 2), 0, imgH - size);
  size = Math.max(1, size);
  return { left, top, size };
}

/** Zero the alpha of every RGBA pixel whose alpha is below cutoff. Mutates and returns buf. */
export function cleanEdgeAlpha(buf, cutoff = EDGE_ALPHA_CUTOFF) {
  for (let i = 3; i < buf.length; i += 4) {
    if (buf[i] < cutoff) buf[i] = 0;
  }
  return buf;
}

/** Bounding box of RGBA pixels with alpha >= threshold, or null when none. */
export function alphaBoundingBox(buf, w, h, threshold = 1) {
  let minX = w, minY = h, maxX = -1, maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (buf[(y * w + x) * 4 + 3] >= threshold) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return null;
  return { left: minX, top: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
}

/** Grow a box by pad on each side, clamped to the image. */
export function padBox(box, pad, w, h) {
  const left = Math.max(0, box.left - pad);
  const top = Math.max(0, box.top - pad);
  const right = Math.min(w, box.left + box.width + pad);
  const bottom = Math.min(h, box.top + box.height + pad);
  return { left, top, width: right - left, height: bottom - top };
}

/** Scale so the long edge is at most cap. Never enlarges. */
export function fitLongEdge(w, h, cap) {
  const long = Math.max(w, h);
  if (long <= cap) return { width: w, height: h };
  const s = cap / long;
  return { width: Math.max(1, Math.round(w * s)), height: Math.max(1, Math.round(h * s)) };
}

/** Disc coverage (0..1) of pixel (x, y) in an n x n square: radius n/2 - 4, 2 px soft edge. */
export function discAlpha(x, y, n) {
  const c = n / 2;
  const d = Math.hypot(x + 0.5 - c, y + 0.5 - c);
  const radius = n / 2 - 4;
  return clamp((radius - d) / 2 + 0.5, 0, 1);
}

/** Median RGB of the pixels of an RGB(A) buffer whose alpha[i] < maxAlpha. */
export function medianPaper(rgba, alpha, maxAlpha = 0.02) {
  const rs = [], gs = [], bs = [];
  for (let i = 0; i < alpha.length; i++) {
    if (alpha[i] < maxAlpha) {
      rs.push(rgba[i * 4]);
      gs.push(rgba[i * 4 + 1]);
      bs.push(rgba[i * 4 + 2]);
    }
  }
  const med = (a) => {
    if (a.length === 0) return 255;
    a.sort((p, q) => p - q);
    return a[a.length >> 1];
  };
  return [med(rs), med(gs), med(bs)];
}

/** Un-mix a pixel channel from the paper: clamp((p - (1-a)*paper) / a, 0, 255). */
export function unmixChannel(p, a, paper) {
  if (a <= 0) return 0;
  return clamp((p - (1 - a) * paper) / a, 0, 255);
}

/**
 * Turn an n x n RGBA crop of a stamp on paper into an RGBA stamp.
 * Returns { out, alphaPre, paper } where alphaPre is the ink alpha before the disc mask.
 */
export function extractStamp(rgba, n, lo = STAMP_LO, hi = STAMP_HI) {
  const alphaPre = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) {
    alphaPre[i] = rednessToAlpha(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2], lo, hi);
  }
  const paper = medianPaper(rgba, alphaPre);
  const out = Buffer.alloc(n * n * 4);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      const a = alphaPre[i] * discAlpha(x, y, n);
      const aInk = alphaPre[i];
      out[i * 4] = Math.round(unmixChannel(rgba[i * 4], aInk, paper[0]));
      out[i * 4 + 1] = Math.round(unmixChannel(rgba[i * 4 + 1], aInk, paper[1]));
      out[i * 4 + 2] = Math.round(unmixChannel(rgba[i * 4 + 2], aInk, paper[2]));
      out[i * 4 + 3] = Math.round(a * 255);
    }
  }
  return { out, alphaPre, paper };
}

/** Stamp self-checks. Returns an array of problem strings (empty when fine). */
export function checkStamp(name, alphaPre, n, finalRgba, finalN) {
  const problems = [];
  const R = n / 2 - 4;
  let clipped = 0, ink = 0, disc = 0;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const d = Math.hypot(x + 0.5 - n / 2, y + 0.5 - n / 2);
      const a = alphaPre[y * n + x];
      if (d >= R - 6 && d <= R && a >= 0.02) clipped++;
      if (d <= R) {
        disc++;
        if (a >= 0.5) ink++;
      }
    }
  }
  if (clipped > 0) problems.push(`${name}: ink reaches the mask edge (${clipped} px); the box is too tight`);
  const cover = ink / disc;
  if (cover < 0.1 || cover > 0.5) problems.push(`${name}: ink covers ${(cover * 100).toFixed(1)}% of the disc (expected 10% to 50%)`);
  for (let i = 0; i < finalN; i++) {
    const edges = [i, (finalN - 1) * finalN + i, i * finalN, i * finalN + finalN - 1];
    for (const p of edges) {
      if (finalRgba[p * 4 + 3] !== 0) {
        problems.push(`${name}: a border pixel is not fully transparent`);
        return problems;
      }
    }
  }
  return problems;
}

/** Relative luminance (0..1) of an sRGB pixel. */
export function relLuma(r, g, b) {
  const f = (v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

/** 99th percentile of relative luminance over an RGB(A) buffer with the given channel count. */
export function p99Luma(buf, channels) {
  const BINS = 2048;
  const hist = new Uint32Array(BINS);
  const count = Math.floor(buf.length / channels);
  for (let i = 0; i < count; i++) {
    const l = relLuma(buf[i * channels], buf[i * channels + 1], buf[i * channels + 2]);
    hist[Math.min(BINS - 1, Math.floor(l * BINS))]++;
  }
  const target = count * 0.99;
  let acc = 0;
  for (let b = 0; b < BINS; b++) {
    acc += hist[b];
    if (acc >= target) return Math.round(((b + 1) / BINS) * 1000) / 1000;
  }
  return 1;
}
