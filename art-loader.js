/**
 * art-loader.js: loads and decodes the finished art from local /art/ paths (Requirement 24.11, 24.15).
 *
 * One status per key: 'idle' | 'loading' | 'ready' | 'failed'. Nothing here throws or rejects, and
 * whenReady() always settles by its timeout, so a missing or slow picture never blocks play.
 * No DOM writes: the decoded Image objects are only kept so the browser keeps them cached.
 */
import { ART } from './art-manifest.js';
import { ART_LOAD_TIMEOUT_MS } from './snack-constants.js';

/**
 * @param env { makeImage(): { src, decoding, decode(): Promise }, setTimeout }  injected for tests
 */
export function createArtLoader(env) {
  const status = {};
  const images = {};
  const waits = {};
  const later = env.setTimeout ?? ((fn, ms) => setTimeout(fn, ms));

  function load(key) {
    if (waits[key]) return waits[key];
    const entry = ART[key];
    if (!entry || !entry.src.startsWith('/art/')) {
      status[key] = 'failed';
      waits[key] = Promise.resolve('failed');
      return waits[key];
    }
    status[key] = 'loading';
    waits[key] = new Promise((resolve) => {
      let done = false;
      const settle = (s) => {
        if (done) return;
        done = true;
        status[key] = s;
        resolve(s);
      };
      later(() => settle('failed'), ART_LOAD_TIMEOUT_MS);
      try {
        const img = env.makeImage();
        img.decoding = 'async';
        img.src = entry.src;
        images[key] = img;
        Promise.resolve(img.decode()).then(() => settle('ready'), () => settle('failed'));
      } catch {
        settle('failed');
      }
    });
    return waits[key];
  }

  return {
    preload(keys) {
      for (const k of keys) load(k);
    },
    status: (key) => status[key] ?? 'idle',
    /** Resolves { ready, failed } when all settle or at timeoutMs; never rejects. */
    whenReady(keys, timeoutMs) {
      const all = Promise.all(keys.map(load));
      const timeout = new Promise((r) => later(r, timeoutMs));
      return Promise.race([all, timeout]).then(() => ({
        ready: keys.filter((k) => status[k] === 'ready'),
        failed: keys.filter((k) => status[k] !== 'ready'),
      }));
    },
  };
}

export const browserArtLoader = () => createArtLoader({ makeImage: () => new Image() });
