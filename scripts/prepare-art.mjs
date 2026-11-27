// Prepares the owner's art for the app. Re-runnable.
// Reads only the 11 files in ART_SOURCES from ../美術/ (read only), writes only into
// public/art/ and .art-preview/, and writes art-manifest.js in the project root.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join, resolve, relative, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import {
  EDGE_ALPHA_CUTOFF, EDGE_PAD, STAMP_BOXES, STAMP_OUT,
  stampCropBox, cleanEdgeAlpha, alphaBoundingBox, padBox, fitLongEdge,
  extractStamp, checkStamp, p99Luma,
} from './art-utils.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const argDir = process.argv.indexOf('--art-dir');
const ART_DIR = resolve(argDir > 0 ? process.argv[argDir + 1] : join(ROOT, '..', '美術'));
const OUT_DIR = join(ROOT, 'public', 'art');
const PREVIEW_DIR = join(ROOT, '.art-preview');
const MANIFEST = join(ROOT, 'art-manifest.js');
const BUDGET_BYTES = 2097152;

export const ART_OPTIONS = {
  background: { cap: [1024, 1536], webp: { quality: 76, effort: 6 } },
  demon: { cap: 768, webp: { quality: 80, alphaQuality: 85, effort: 6 } },
  smallDemon: { cap: 512, webp: { quality: 80, alphaQuality: 85, effort: 6 } },
  // The three Apprentice poses share ONE scale (from the tallest, standing) so they cross-fade
  // feet-aligned; no re-crop, so the feet stay on the bottom edge.
  player: { cap: 768, webp: { quality: 80, alphaQuality: 85, effort: 6 } },
  // Fight spectacle (record 16): glowing effects keep their soft alpha; projectiles are small sprites.
  fx: { cap: 512, webp: { quality: 78, alphaQuality: 80, effort: 6 } },
  proj: { cap: 256, webp: { quality: 80, alphaQuality: 85, effort: 6 } },
  stamp: { webp: { quality: 80, alphaQuality: 90, effort: 6 } },
};

// key -> source file and kind. kind: background | demon | smallDemon.
const ART_SOURCES = [
  { key: 'bg_plaza', file: 'bg_plaza_v1.png', kind: 'background' },
  { key: 'bg_troupe', file: 'bg_troupe_v1.png', kind: 'background' },
  { key: 'bg_lionstage', file: 'bg_lionstage_v1.png', kind: 'background' },
  { key: 'bg_fairmap', file: 'bg_fairmap_v1.png', kind: 'background' },
  { key: 'demon_sitting', file: 'demon_sitting_cut.png', kind: 'demon' },
  { key: 'demon_phone', file: 'demon_phone_cut.png', kind: 'demon' },
  { key: 'demon_nightowl_boss', file: 'demon_nightowl_boss_cut.png', kind: 'demon' },
  { key: 'coach', file: 'coach_cut.png', kind: 'demon' },
  { key: 'demon_knee', file: 'demon_knee_v3_cut.png', kind: 'smallDemon' }, // v3: the imp alone (record 14)
  { key: 'demon_shallow', file: 'demon_shallow_cut.png', kind: 'smallDemon' },
];
// The Apprentice (record 15): cut from player_sheet_v1.png, feet on the bottom edge of each file.
const PLAYER_SOURCES = [
  { key: 'player_stand', file: 'player_stand_cut.png' },
  { key: 'player_squat', file: 'player_squat_cut.png' },
  { key: 'player_sumo', file: 'player_sumo_cut.png' },
];
// Fight spectacle (record 16): already transparent; the fx files are glows (brightness turned into alpha).
ART_SOURCES.push(
  { key: 'fx_lion_blast', file: 'fx_lion_blast.png', kind: 'fx' },
  { key: 'fx_hit_spark', file: 'fx_hit_spark.png', kind: 'fx' },
  { key: 'fx_slash', file: 'fx_slash.png', kind: 'fx' },
  { key: 'proj_cushion', file: 'proj_cushion.png', kind: 'proj' },
  { key: 'proj_bubble', file: 'proj_bubble.png', kind: 'proj' },
  { key: 'proj_feather', file: 'proj_feather.png', kind: 'proj' },
);
// Two-player palanquin (record 17): a cut-out like the demons, 768 px on the long edge.
ART_SOURCES.push({ key: 'palanquin', file: 'palanquin_cut.png', kind: 'demon' });
const EXPECTED_OUTPUTS = 23;
const STAMP_SOURCE = 'stamps_v2.png';
const NO_RECROP = new Set(['demon_shallow']);

function assertInside(outPath, allowedRoot) {
  const rel = relative(resolve(allowedRoot), resolve(outPath));
  if (rel === '' || rel.startsWith('..') || isAbsolute(rel)) {
    throw new Error(`Refusing to write outside ${allowedRoot}: ${outPath}`);
  }
}
async function writeInside(path, root, data) {
  assertInside(path, root);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, data);
}
const readSource = (file) => readFile(join(ART_DIR, file)); // read only

const results = []; // { key, file, width, height, bytes, kind, alpha, p99Luma? }
async function emit(key, kind, alpha, webpBuf, extra = {}) {
  const meta = await sharp(webpBuf).metadata();
  await writeInside(join(OUT_DIR, `${key}.webp`), OUT_DIR, webpBuf);
  results.push({ key, kind, alpha, width: meta.width, height: meta.height, bytes: webpBuf.length, ...extra });
}

async function doBackground({ key, file }) {
  const input = await readSource(file);
  const [capW, capH] = ART_OPTIONS.background.cap;
  const base = sharp(input).removeAlpha();
  const { data, info } = await base.clone().raw().toBuffer({ resolveWithObject: true });
  const luma = p99Luma(data, info.channels);
  const buf = await base.resize({ width: capW, height: capH, fit: 'inside', withoutEnlargement: true })
    .webp(ART_OPTIONS.background.webp).toBuffer();
  await emit(key, 'background', false, buf, { p99Luma: luma });
}

async function doCutout({ key, file, kind }) {
  const input = await readSource(file);
  const { data, info } = await sharp(input).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  if (kind !== 'fx') cleanEdgeAlpha(data, EDGE_ALPHA_CUTOFF); // a glow's faint edge is part of the effect
  let img = sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } });
  let w = info.width, h = info.height;
  if (!NO_RECROP.has(key)) {
    const bb = alphaBoundingBox(data, w, h, EDGE_ALPHA_CUTOFF);
    if (!bb) throw new Error(`${key}: image is fully transparent`);
    const box = padBox(bb, EDGE_PAD, w, h);
    img = img.extract(box);
    w = box.width; h = box.height;
  }
  const cap = ART_OPTIONS[kind].cap;
  const fit = fitLongEdge(w, h, cap);
  if (fit.width !== w || fit.height !== h) img = img.resize(fit.width, fit.height, { kernel: 'lanczos3' });
  const buf = await img.webp(ART_OPTIONS[kind].webp).toBuffer();
  await emit(key, kind, true, buf);
}

async function doPlayers() {
  const inputs = await Promise.all(PLAYER_SOURCES.map((p) => readSource(p.file)));
  const metas = await Promise.all(inputs.map((b) => sharp(b).metadata()));
  const longest = Math.max(...metas.map((m) => Math.max(m.width, m.height)));
  const factor = Math.min(1, ART_OPTIONS.player.cap / longest);
  for (let i = 0; i < PLAYER_SOURCES.length; i++) {
    const { data, info } = await sharp(inputs[i]).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    cleanEdgeAlpha(data, EDGE_ALPHA_CUTOFF);
    const buf = await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } })
      .resize(Math.round(info.width * factor), Math.round(info.height * factor), { kernel: 'lanczos3' })
      .webp(ART_OPTIONS.player.webp).toBuffer();
    await emit(PLAYER_SOURCES[i].key, 'player', true, buf);
  }
}
const stampPreviews = [];
async function doStamps() {
  const src = await readSource(STAMP_SOURCE);
  const meta = await sharp(src).metadata();
  const problems = [];
  for (const [name, box] of Object.entries(STAMP_BOXES)) {
    const { left, top, size } = stampCropBox(box, meta.width, meta.height);
    const crop = sharp(src).ensureAlpha().extract({ left, top, width: size, height: size });
    const rgba = await crop.clone().raw().toBuffer();
    const cropPng = await crop.clone().resize(STAMP_OUT, STAMP_OUT).png().toBuffer();
    const { out, alphaPre } = extractStamp(rgba, size);
    const buf = await sharp(out, { raw: { width: size, height: size, channels: 4 } })
      .resize(STAMP_OUT, STAMP_OUT, { kernel: 'lanczos3' })
      .webp(ART_OPTIONS.stamp.webp).toBuffer();
    const final = await sharp(buf).ensureAlpha().raw().toBuffer();
    problems.push(...checkStamp(`stamp_${name}`, alphaPre, size, final, STAMP_OUT));
    stampPreviews.push({ name, cropPng });
    await emit(`stamp_${name}`, 'stamp', true, buf);
  }
  if (problems.length) {
    console.error('Stamp checks failed:\n  ' + problems.join('\n  '));
    process.exit(1);
  }
}

function checkerSvg(w, h, cell = 16) {
  let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#ffffff"/>`;
  for (let y = 0; y * cell < h; y++) {
    for (let x = 0; x * cell < w; x++) {
      if ((x + y) % 2 === 0) s += `<rect x="${x * cell}" y="${y * cell}" width="${cell}" height="${cell}" fill="#c8c8c8"/>`;
    }
  }
  return Buffer.from(s + '</svg>');
}
const solid = (w, h, color) => sharp({ create: { width: w, height: h, channels: 4, background: color } }).png().toBuffer();

async function previews() {
  // stamps.png: padded crop, then the extracted stamps on a checkerboard, navy and white.
  const T = STAMP_OUT, gap = 10, n = stampPreviews.length;
  const W = n * T + (n + 1) * gap, H = 4 * T + 5 * gap;
  const layers = [];
  for (let i = 0; i < n; i++) {
    const { name, cropPng } = stampPreviews[i];
    const x = gap + i * (T + gap);
    const stamp = await readFile(join(OUT_DIR, `stamp_${name}.webp`));
    const stampPng = await sharp(stamp).png().toBuffer();
    layers.push({ input: cropPng, left: x, top: gap });
    layers.push({ input: checkerSvg(T, T), left: x, top: 2 * gap + T });
    layers.push({ input: stampPng, left: x, top: 2 * gap + T });
    layers.push({ input: await solid(T, T, '#10204a'), left: x, top: 3 * gap + 2 * T });
    layers.push({ input: stampPng, left: x, top: 3 * gap + 2 * T });
    layers.push({ input: await solid(T, T, '#ffffff'), left: x, top: 4 * gap + 3 * T });
    layers.push({ input: stampPng, left: x, top: 4 * gap + 3 * T });
  }
  const sheet = await sharp({ create: { width: W, height: H, channels: 4, background: '#555555' } })
    .composite(layers).png().toBuffer();
  await writeInside(join(PREVIEW_DIR, 'stamps.png'), PREVIEW_DIR, sheet);

  // contact-sheet.png: all outputs at 160 px on a checkerboard, labelled.
  const S = 160, lab = 18, cols = 5, rows = Math.ceil(results.length / cols);
  const CW = cols * (S + gap) + gap, CH = rows * (S + lab + gap) + gap;
  const cl = [];
  for (let i = 0; i < results.length; i++) {
    const r = results[i];
    const x = gap + (i % cols) * (S + gap);
    const y = gap + Math.floor(i / cols) * (S + lab + gap);
    const thumb = await sharp(join(OUT_DIR, `${r.key}.webp`))
      .resize(S, S, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
    cl.push({ input: checkerSvg(S, S, 10), left: x, top: y });
    cl.push({ input: thumb, left: x, top: y });
    const label = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${lab}"><text x="2" y="13" font-size="12" font-family="Helvetica, Arial, sans-serif" fill="#ffffff">${r.key}</text></svg>`);
    cl.push({ input: label, left: x, top: y + S });
  }
  const contact = await sharp({ create: { width: CW, height: CH, channels: 4, background: '#333333' } })
    .composite(cl).png().toBuffer();
  await writeInside(join(PREVIEW_DIR, 'contact-sheet.png'), PREVIEW_DIR, contact);
}

async function writeManifest() {
  const order = ['bg_plaza', 'bg_troupe', 'bg_lionstage', 'bg_fairmap', 'demon_sitting', 'demon_phone',
    'demon_nightowl_boss', 'coach', 'demon_knee', 'demon_shallow', 'stamp_gong', 'stamp_drum', 'stamp_lion',
    'player_stand', 'player_squat', 'player_sumo',
    'fx_lion_blast', 'fx_hit_spark', 'fx_slash', 'proj_cushion', 'proj_bubble', 'proj_feather', 'palanquin'];
  const byKey = new Map(results.map((r) => [r.key, r]));
  let s = '// generated by scripts/prepare-art.mjs. Do not edit.\nexport const ART = Object.freeze({\n';
  for (const key of order) {
    const r = byKey.get(key);
    const luma = r.p99Luma !== undefined ? `, p99Luma: ${r.p99Luma}` : '';
    s += `  ${key}: Object.freeze({ src: '/art/${key}.webp', width: ${r.width}, height: ${r.height}, bytes: ${r.bytes}, kind: '${r.kind}', alpha: ${r.alpha}${luma} }),\n`;
  }
  s += '});\n';
  await writeInside(MANIFEST, ROOT, s);
  return order.map((k) => byKey.get(k));
}

for (const a of ART_SOURCES) {
  if (a.kind === 'background') await doBackground(a);
  else await doCutout(a);
}
await doPlayers();
await doStamps();
await previews();
const rows = await writeManifest();

let total = 0;
console.log('key'.padEnd(22) + 'size px'.padEnd(12) + 'bytes');
for (const r of rows) {
  total += r.bytes;
  console.log(r.key.padEnd(22) + `${r.width}x${r.height}`.padEnd(12) + r.bytes);
}
console.log(`total bytes: ${total} (budget ${BUDGET_BYTES})`);
if (rows.length !== EXPECTED_OUTPUTS) { console.error(`Expected ${EXPECTED_OUTPUTS} outputs`); process.exit(1); }
if (total > BUDGET_BYTES) { console.error('Over budget'); process.exit(1); }
