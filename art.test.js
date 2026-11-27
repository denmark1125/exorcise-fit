// Property 51: the art files fit the budget and the caps.
// **Validates: Requirements 24.9, 24.10, 24.16, 24.17**
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { ART } from './art-manifest.js';

const ROOT = dirname(fileURLToPath(import.meta.url));
const ART_DIR = join(ROOT, 'public', 'art');
const BUDGET_BYTES = 2097152;
const entries = Object.entries(ART);
const files = readdirSync(ART_DIR).filter((f) => !f.startsWith('.'));

const longEdge = (e) => Math.max(e.width, e.height);
const CAPS = {
  background: (e) => e.width <= 1024 && e.height <= 1536,
  demon: (e) => longEdge(e) <= 768,
  smallDemon: (e) => longEdge(e) <= 512,
  stamp: (e) => longEdge(e) <= 320,
  player: (e) => longEdge(e) <= 768,
  fx: (e) => longEdge(e) <= 512,
  proj: (e) => longEdge(e) <= 256,
};

describe('Property 51: art budget and caps', () => {
  // 13 files of Requirement 24, the three Apprentice poses (record 15), three effects and three projectiles (record 16).
  // ...plus the palanquin for the two-player mode (record 17).
  it('manifest lists exactly 23 entries and public/art holds exactly those files', () => {
    expect(entries).toHaveLength(23);
    expect(files).toHaveLength(23);
    const manifestFiles = entries.map(([, e]) => e.src.replace('/art/', '')).sort();
    expect(files.slice().sort()).toEqual(manifestFiles);
  });

  it('manifest paths are local /art/ paths, never http', () => {
    for (const [key, e] of entries) {
      expect(e.src, key).toMatch(/^\/art\/[A-Za-z0-9_]+\.webp$/);
      expect(e.src, key).not.toMatch(/^https?:/i);
    }
  });

  it('total bytes of public/art are within the budget', () => {
    const total = files.reduce((n, f) => n + statSync(join(ART_DIR, f)).size, 0);
    expect(total).toBeLessThanOrEqual(BUDGET_BYTES);
  });

  it('manifest bytes, width and height match the real files', async () => {
    for (const [key, e] of entries) {
      const p = join(ART_DIR, e.src.replace('/art/', ''));
      expect(statSync(p).size, `${key} bytes`).toBe(e.bytes);
      const m = await sharp(p).metadata();
      expect(m.width, `${key} width`).toBe(e.width);
      expect(m.height, `${key} height`).toBe(e.height);
    }
  });

  it('every image is within the pixel cap of its kind', () => {
    for (const [key, e] of entries) {
      expect(CAPS[e.kind], `${key} has unknown kind ${e.kind}`).toBeTypeOf('function');
      expect(CAPS[e.kind](e), `${key} (${e.kind}) ${e.width}x${e.height}`).toBe(true);
    }
  });

  it('cut-outs and stamps have an alpha channel', async () => {
    for (const [key, e] of entries) {
      if (e.kind === 'background') continue;
      const m = await sharp(join(ART_DIR, e.src.replace('/art/', ''))).metadata();
      expect(m.hasAlpha, key).toBe(true);
    }
  });

  it('each stamp has a fully transparent 2 px outer border', async () => {
    for (const [key, e] of entries.filter(([, x]) => x.kind === 'stamp')) {
      const { data, info } = await sharp(join(ART_DIR, e.src.replace('/art/', '')))
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      const { width: w, height: h, channels: c } = info;
      let opaque = 0;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          if (x < 2 || y < 2 || x >= w - 2 || y >= h - 2) {
            if (data[(y * w + x) * c + (c - 1)] !== 0) opaque++;
          }
        }
      }
      expect(opaque, `${key} border pixels with alpha > 0`).toBe(0);
    }
  });

  it('docs/art-sources.md has a table row per public file and names rembg and isnet-general-use', () => {
    const doc = readFileSync(join(ROOT, 'docs', 'art-sources.md'), 'utf8');
    const rows = doc.split('\n').filter((l) => l.startsWith('|'));
    for (const f of files) {
      expect(rows.some((r) => r.includes('`' + f + '`')), `row for ${f}`).toBe(true);
    }
    expect(doc).toContain('rembg');
    expect(doc).toContain('isnet-general-use');
  });
});
