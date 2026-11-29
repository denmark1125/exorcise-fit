// Batch 20: the next Stop's preload list. Only local files of that Stop, no duplicates, no external URL.
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { nextStopPlan } from './preload-plan.js';
import { MAP_CONFIG } from './stops.js';
import { stopArtKeys } from './snack-art.js';
import { ART } from './art-manifest.js';
import { ALL_CLIP_IDS, stopClipIds } from './voice-clips.js';
import { TRACK_FOR_STOP } from './music.js';

const PUBLIC = join(dirname(fileURLToPath(import.meta.url)), 'public');
const PENDING = ['counter_now']; // an en clip the owner is still recording (voice-clips.test.js)
const arbPlan = fc.record({
  n: fc.integer({ min: 1, max: MAP_CONFIG.length }),
  lang: fc.constantFrom('en', 'zh-TW'),
  bgm: fc.boolean(),
});

describe('nextStopPlan', () => {
  it('Property: only files this Stop uses: its art, its clips (its own intro only), its music', () => {
    fc.assert(fc.property(arbPlan, ({ n, lang, bgm }) => {
      const stop = MAP_CONFIG[n - 1];
      const plan = nextStopPlan(stop, n, { lang, bgm });
      const artAllowed = new Set(stopArtKeys(stop).map((k) => ART[k].src));
      const clipAllowed = new Set(stopClipIds(n).map((id) => `/voice/${lang === 'zh-TW' ? 'zh' : 'en'}/${id}.mp3`));
      const musicUrl = bgm ? `/music/${TRACK_FOR_STOP[n]}.mp3` : null;
      for (const f of plan.files) {
        expect(artAllowed.has(f) || clipAllowed.has(f) || f === musicUrl).toBe(true);
      }
      // the other Stops' intros are never fetched
      for (const other of [1, 2, 3].filter((x) => x !== n)) {
        expect(plan.clips).not.toContain(`intro_${other}`);
      }
      expect(plan.clips[0]).toBe(`intro_${n}`); // the intro is needed first
      expect(plan.music).toBe(bgm ? TRACK_FOR_STOP[n] : null);
      if (!bgm) expect(plan.files.some((f) => f.startsWith('/music/'))).toBe(false);
    }));
  });

  it('Property: no duplicates, and nothing is missing from the list (every art, clip and track of the Stop is in)', () => {
    fc.assert(fc.property(arbPlan, ({ n, lang, bgm }) => {
      const stop = MAP_CONFIG[n - 1];
      const plan = nextStopPlan(stop, n, { lang, bgm });
      expect(new Set(plan.files).size).toBe(plan.files.length);
      expect(new Set(plan.art).size).toBe(plan.art.length);
      expect(new Set(plan.clips).size).toBe(plan.clips.length);
      for (const k of stopArtKeys(stop)) expect(plan.files).toContain(ART[k].src);
      expect(plan.clips.length).toBe(stopClipIds(n).length);
    }));
  });

  it('Property: privacy: every entry is a local path of this site, never an external address', () => {
    fc.assert(fc.property(arbPlan, ({ n, lang, bgm }) => {
      for (const f of nextStopPlan(MAP_CONFIG[n - 1], n, { lang, bgm }).files) {
        expect(f).toMatch(/^\/(art|voice|music)\/[A-Za-z0-9_./-]+$/);
        expect(f).not.toMatch(/:\/\/|^\/\//);
      }
    }));
  });

  it('every file in the list exists in public/ (the owner is still recording counter_now in English)', () => {
    for (const lang of ['en', 'zh-TW']) {
      MAP_CONFIG.forEach((stop, i) => {
        for (const f of nextStopPlan(stop, i + 1, { lang, bgm: true }).files) {
          if (PENDING.some((id) => f.endsWith(`/${id}.mp3`)) && lang === 'en') continue;
          expect(existsSync(join(PUBLIC, f)), f).toBe(true);
        }
      });
    }
  });

  it('a Stop never lists a clip that is not in the clip table', () => {
    for (const id of nextStopPlan(MAP_CONFIG[1], 2, {}).clips) expect(ALL_CLIP_IDS).toContain(id);
  });
});
