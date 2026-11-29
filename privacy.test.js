// Feature: squat-counter, Property 9: Privacy invariant
// Validates: Requirements 1.7, 7.1, 7.2, 7.4
//
// Static text scan of the app's own source. It cannot see network calls made
// inside the MediaPipe library, or calls built dynamically (e.g. string
// concatenation, bracket access). The authoritative check is the browser's
// Network tab during a real session.

import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(fileURLToPath(import.meta.url));

/**
 * Remove // and block comments from JS while leaving string/template literal
 * contents intact (so "https://..." constants survive).
 */
export function stripJsComments(src) {
  let out = '';
  let i = 0;
  let quote = null;
  while (i < src.length) {
    const c = src[i];
    const n = src[i + 1];
    if (quote) {
      out += c;
      if (c === '\\') {
        out += n ?? '';
        i += 2;
        continue;
      }
      if (c === quote) quote = null;
      i++;
    } else if (c === '/' && n === '/') {
      while (i < src.length && src[i] !== '\n') i++;
    } else if (c === '/' && n === '*') {
      const end = src.indexOf('*/', i + 2);
      i = end === -1 ? src.length : end + 2;
      out += ' ';
    } else {
      if (c === '"' || c === "'" || c === '`') quote = c;
      out += c;
      i++;
    }
  }
  return out;
}

function stripHtmlComments(src) {
  return src.replace(/<!--[\s\S]*?-->/g, '');
}

function loadSources(dir = ROOT) {
  const files = readdirSync(dir).filter(
    (f) => f.endsWith('.js') && !f.endsWith('.test.js') && f !== 'vite.config.js',
  );
  const sources = {};
  for (const f of files) sources[f] = stripJsComments(readFileSync(join(dir, f), 'utf8'));
  sources['index.html'] = stripHtmlComments(readFileSync(join(dir, 'index.html'), 'utf8'));
  return sources;
}

const NETWORK_PATTERNS = [
  ['fetch(', /\bfetch\s*\(/],
  ['XMLHttpRequest', /XMLHttpRequest/],
  ['new WebSocket', /new\s+WebSocket/],
  ['WebSocket(', /WebSocket\s*\(/],
  ['sendBeacon', /sendBeacon/],
  ['EventSource', /EventSource/],
  ['<form action', /<form\b[^>]*\baction\s*=/i],
  ['<img src="http', /<img\b[^>]*\bsrc\s*=\s*["']?\s*(https?:)?\/\//i],
  ['<script src="http', /<script\b[^>]*\bsrc\s*=\s*["']?\s*(https?:)?\/\//i],
];

const MEDIA_PATTERNS = [
  ['getDisplayMedia', /getDisplayMedia/],
  ['MediaRecorder', /MediaRecorder/],
  ['SpeechRecognition', /SpeechRecognition/], // also matches webkitSpeechRecognition
  ['audio: true', /audio\s*:\s*(true|\{|!0)/],
];

const PERSISTENCE_PATTERNS = [
  ['sessionStorage', /sessionStorage/],
  ['indexedDB', /indexedDB/i],
  ['toDataURL', /toDataURL/],
  ['toBlob', /toBlob/],
  ['captureStream', /captureStream/],
  ['ImageCapture', /ImageCapture/],
];

const STORAGE_FILE = 'storage.js';

const ALLOWED_URLS = new Set([
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm',
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task',
  // Palanquin Duet fallback under 20 fps (palanquin-duet Requirement 2.3): the same MediaPipe asset host.
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task',
]);

/** The site's own address in the link-preview tags (batch 25): metadata only, the page never fetches them. */
const OWN_PREVIEW_URLS = new Set(['url:https://exorcise-fit.vercel.app/', 'image:https://exorcise-fit.vercel.app/og.jpg']);

/** Returns a list of human-readable violation strings for the given sources. */
export function findViolations(sources) {
  const v = [];
  const scan = (patterns, label) => {
    for (const [file, text] of Object.entries(sources)) {
      for (const [name, re] of patterns) {
        if (re.test(text)) v.push(`${file}: forbidden ${label} pattern "${name}"`);
      }
    }
  };
  // Batch 13: sfx.js may GET the app's own recorded sounds, and nothing else: every fetch( in it must
  // start with a same-origin "/sfx/" path, and it may not send a body or set a method.
  const sfx = sources['sfx.js'];
  if (sfx !== undefined) {
    const calls = [...sfx.matchAll(/\bfetch\s*\(([^)]*)/g)];
    const bad = calls.some((m) => !/^\s*`\/sfx\//.test(m[1])) || /\b(body|method)\s*:/.test(sfx);
    if (bad) v.push('sfx.js: fetch only for same-origin /sfx/ files, GET with no body');
  }
  const scanSources = { ...sources };
  if (sfx !== undefined) scanSources['sfx.js'] = sfx.replace(/\bfetch\s*\(\s*`\/sfx\//g, 'LOCAL_SFX(`/sfx/');
  for (const [file, text] of Object.entries(scanSources)) {
    for (const [name, re] of NETWORK_PATTERNS) {
      if (re.test(text)) v.push(`${file}: forbidden network pattern "${name}"`);
    }
  }
  scan(MEDIA_PATTERNS, 'media');
  scan(PERSISTENCE_PATTERNS, 'persistence');

  // localStorage is allowed in the Storage module only (Requirement 7 criteria 1 and 7).
  for (const [file, text] of Object.entries(sources)) {
    if (file !== STORAGE_FILE && /localStorage/.test(text)) {
      v.push(`${file}: forbidden persistence pattern "localStorage"`);
    }
  }

  // getUserMedia only in camera-manager.js, and with audio: false.
  for (const [file, text] of Object.entries(sources)) {
    if (file !== 'camera-manager.js' && /getUserMedia/.test(text)) {
      v.push(`${file}: getUserMedia used outside camera-manager.js`);
    }
  }
  const cam = sources['camera-manager.js'] ?? '';
  if (!/getUserMedia\s*\(/.test(cam)) v.push('camera-manager.js: getUserMedia call not found');
  if (!/audio\s*:\s*false/.test(cam)) v.push('camera-manager.js: missing "audio: false"');

  // index.html: only the local module main.js may be loaded as a script.
  const html = sources['index.html'] ?? '';
  for (const m of html.matchAll(/<script\b[^>]*>/gi)) {
    const src = /\bsrc\s*=\s*["']([^"']*)["']/i.exec(m[0]);
    if (!src || src[1] !== 'main.js') {
      v.push(`index.html: unexpected script tag ${m[0]}`);
    }
  }

  // Absolute URLs anywhere in code must be exactly the allowed constants,
  // and only in pose-landmarker-loader.js.
  // Batch 25: link previews need absolute URLs in og:url and og:image. They are read by chat apps'
  // crawlers and never requested by the page. Only these two, only in those two meta tags of index.html.
  const urlSources = { ...sources };
  if (urlSources['index.html'] !== undefined) {
    urlSources['index.html'] = urlSources['index.html'].replace(
      /<meta\s+property="og:(url|image)"\s+content="(https:\/\/exorcise-fit\.vercel\.app\/(og\.jpg)?)"\s*\/?>/g,
      (tag, kind, url) => (OWN_PREVIEW_URLS.has(`${kind}:${url}`) ? '' : tag),
    );
  }
  const found = new Map();
  for (const [file, text] of Object.entries(urlSources)) {
    for (const m of text.matchAll(/https?:\/\/[^\s'"`<>)]+/g)) {
      if (!ALLOWED_URLS.has(m[0]) || file !== 'pose-landmarker-loader.js') {
        v.push(`${file}: unexpected absolute URL "${m[0]}"`);
      }
      found.set(m[0], file);
    }
  }
  for (const url of ALLOWED_URLS) {
    if (!found.has(url)) v.push(`pose-landmarker-loader.js: expected URL constant missing "${url}"`);
  }

  // Requirement 7.4: camera release handlers.
  for (const ev of ['visibilitychange', 'beforeunload', 'pagehide']) {
    const re = new RegExp(`addEventListener\\(\\s*['"]${ev}['"]`);
    if (!re.test(cam)) v.push(`camera-manager.js: no "${ev}" handler registered`);
  }
  if (!/addEventListener\(\s*['"]beforeunload['"]\s*,\s*stop\s*\)/.test(cam)) {
    v.push('camera-manager.js: beforeunload handler does not call stop()');
  }
  if (!/addEventListener\(\s*['"]pagehide['"]\s*,\s*stop\s*\)/.test(cam)) {
    v.push('camera-manager.js: pagehide handler does not call stop()');
  }
  if (!/['"]visibilitychange['"][\s\S]*?\bstop\s*\(\s*\)/.test(cam)) {
    v.push('camera-manager.js: visibilitychange handler does not call stop()');
  }
  return v;
}

describe('Property 9: Privacy invariant', () => {
  const sources = loadSources();

  it('scans the expected app files', () => {
    expect(Object.keys(sources)).toEqual(
      expect.arrayContaining(['main.js', 'camera-manager.js', 'pose-landmarker-loader.js', 'index.html']),
    );
    expect(Object.keys(sources)).not.toContain('vite.config.js');
  });

  it('app source has no network, microphone, persistence or capture APIs, and releases the camera on exit', () => {
    expect(findViolations(sources), 'privacy violations').toEqual([]);
  });

  it('scanner detects planted violations (not vacuous)', () => {
    const bad = (file, extra) => findViolations({ ...sources, [file]: sources[file] + '\n' + extra });
    expect(bad('main.js', "fetch('/x')").join()).toContain('main.js: forbidden network pattern "fetch("');
    // sfx.js: only same-origin /sfx/ GETs (batch 13).
    expect(bad('sfx.js', "fetch('https://evil.example/x')").join()).toContain('sfx.js');
    expect(bad('sfx.js', 'fetch(`/sfx/a.mp3`, { method: "POST", body: x })').join()).toContain('sfx.js');
    expect(bad('main.js', 'fetch(`/sfx/a.mp3`)').join()).toContain('main.js: forbidden network pattern "fetch("');
    expect(bad('main.js', 'localStorage.setItem(1,2)').join()).toContain('"localStorage"');
    expect(bad('main.js', "const u='https://evil.example/a'").join()).toContain('unexpected absolute URL');
    expect(bad('camera-manager.js', 'x({audio: true})').join()).toContain('"audio: true"');
    expect(bad('index.html', '<script src="https://x/y.js"></script>').join()).toContain('index.html');
    // Batch 25: only the site's own preview URLs are allowed, and only in og:url / og:image.
    expect(bad('index.html', '<meta property="og:image" content="https://evil.example/og.jpg" />').join()).toContain('unexpected absolute URL');
    expect(bad('index.html', '<img src="https://exorcise-fit.vercel.app/og.jpg">').join()).toContain('index.html');
    expect(
      findViolations({ ...sources, 'camera-manager.js': sources['camera-manager.js'].replace("'pagehide'", "'x'") }).join(),
    ).toContain('"pagehide"');
  });

  it('storage.js exists and is the only file that mentions localStorage', () => {
    expect(Object.keys(sources)).toContain('storage.js');
    expect(sources['storage.js']).toMatch(/localStorage/);
    const mentions = Object.entries(sources).filter(([, t]) => /localStorage/.test(t)).map(([f]) => f);
    expect(mentions).toEqual(['storage.js']);
  });

  it('localStorage is allowed in storage.js but still caught in other files', () => {
    const plant = (file, extra) =>
      findViolations({ ...sources, [file]: (sources[file] ?? '') + '\n' + extra });
    expect(plant('storage.js', 'localStorage.getItem(1)').join()).not.toContain('localStorage');
    expect(plant('snack-app.js', 'localStorage.getItem(1)').join()).toContain(
      'snack-app.js: forbidden persistence pattern "localStorage"',
    );
    expect(plant('camera-manager.js', 'window.localStorage').join()).toContain(
      'camera-manager.js: forbidden persistence pattern "localStorage"',
    );
  });

  it('storage.js is still held to the other forbidden patterns', () => {
    const plant = (extra) => findViolations({ ...sources, 'storage.js': sources['storage.js'] + '\n' + extra });
    expect(plant('sessionStorage.setItem(1,2)').join()).toContain('storage.js: forbidden persistence pattern "sessionStorage"');
    expect(plant('indexedDB.open("x")').join()).toContain('"indexedDB"');
    expect(plant("fetch('/x')").join()).toContain('storage.js: forbidden network pattern "fetch("');
  });

  it('ignores forbidden words that appear only in comments', () => {
    const commented = stripJsComments("const a = 1;\n// fetch('/x')\n/* localStorage */\nconst b = 'ok';");
    expect(commented).not.toMatch(/fetch|localStorage/);
    const v = findViolations({ ...sources, 'main.js': sources['main.js'] + commented });
    expect(v).toEqual([]);
  });
});
