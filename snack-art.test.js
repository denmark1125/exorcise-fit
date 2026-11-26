import { describe, it, expect } from 'vitest';
import { artView, SHAPES, SHAPE_TAGS, stopArtKeys, mapArtKeys } from './snack-art.js';
import { createArtLoader } from './art-loader.js';
import { ART } from './art-manifest.js';
import { MAP_CONFIG } from './stops.js';

describe('art views and fallbacks (Requirement 24.11, 24.12)', () => {
  it('ready art gives the local image; anything else gives a plain fallback', () => {
    expect(artView('coach', 'ready')).toMatchObject({ kind: 'image', url: '/art/coach.webp' });
    for (const st of ['idle', 'loading', 'failed']) {
      expect(artView('coach', st, { label: 'Coach' })).toEqual({ kind: 'fallback', colour: '#6b4a8a', label: 'Coach' });
    }
    expect(artView('nope', 'ready').kind).toBe('fallback');
  });

  it('every manifest URL is a local /art/ WebP; no art reference starts with http', () => {
    for (const e of Object.values(ART)) expect(e.src).toMatch(/^\/art\/[a-z_]+\.webp$/);
    for (const s of MAP_CONFIG) for (const k of Object.values(s.art)) expect(ART[k]).toBeDefined();
  });

  it('drawn shapes use only safe SVG tags and contain no image, href or url(', () => {
    const walk = (n) => {
      expect(SHAPE_TAGS).toContain(n.tag);
      const text = JSON.stringify(n.attrs ?? {});
      expect(text).not.toMatch(/href|url\(|image/i);
      (n.children ?? []).forEach(walk);
    };
    for (const f of Object.values(SHAPES)) f().nodes.forEach(walk);
  });

  it('a Stop pre-decodes its background, demon, stamp, the Small demons and the Coach', () => {
    expect(stopArtKeys(MAP_CONFIG[0])).toEqual(['bg_plaza', 'demon_sitting', 'stamp_gong', 'demon_knee', 'demon_shallow', 'coach',
      'player_stand', 'player_squat', 'player_sumo', 'fx_hit_spark', 'fx_slash', 'fx_lion_blast', 'proj_cushion']);
    const { first, rest } = mapArtKeys(MAP_CONFIG);
    expect(first).toEqual(['bg_fairmap', 'demon_sitting']);
    expect(rest).not.toContain('bg_fairmap');
  });
});

describe('art loader never blocks play', () => {
  it('a picture that never decodes is failed after the timeout; whenReady settles at its own timeout', async () => {
    const timers = [];
    const loader = createArtLoader({
      makeImage: () => ({ decode: () => new Promise(() => {}) }),
      setTimeout: (fn, ms) => timers.push({ fn, ms }),
    });
    const p = loader.whenReady(['coach'], 4000);
    expect(loader.status('coach')).toBe('loading');
    timers.filter((t) => t.ms === 4000).forEach((t) => t.fn());
    const r = await p;
    expect(r).toEqual({ ready: [], failed: ['coach'] });
    timers.filter((t) => t.ms === 8000).forEach((t) => t.fn());
    expect(loader.status('coach')).toBe('failed');
  });

  it('a picture that decodes becomes ready', async () => {
    const loader = createArtLoader({ makeImage: () => ({ decode: () => Promise.resolve() }), setTimeout: () => {} });
    const r = await loader.whenReady(['stamp_gong'], 4000);
    expect(r.ready).toEqual(['stamp_gong']);
  });
});
