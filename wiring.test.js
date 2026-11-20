/**
 * wiring.test.js — guards against "tests green, app unwired".
 * Text scan of source files only (no DOM).
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';

const dir = dirname(fileURLToPath(import.meta.url));
const MAIN = process.env.WIRING_MAIN_PATH ?? join(dir, 'main.js');
const read = (p) => readFileSync(p, 'utf8');

const sources = readdirSync(dir)
  .filter((f) => f.endsWith('.js') && !f.endsWith('.test.js') && !f.includes('vite.config'))
  .map((f) => ({ name: f, text: f === 'main.js' ? read(MAIN) : read(join(dir, f)) }));

const byId = (id) => new RegExp(`getElementById\\(\\s*['"\`]${id}['"\`]\\s*\\)`);
const filesWith = (re) => sources.filter((s) => re.test(s.text)).map((s) => s.name).sort();

describe('main.js is wired to DisplayLayer', () => {
  const main = read(MAIN);
  it('imports display-layer and calls render', () => {
    expect(main).toMatch(/from\s+['"]\.\/display-layer\.js['"]/);
    expect(main).toMatch(/DisplayLayer\.render\(|\brender\(/);
  });
  it('has no renderStatus', () => {
    expect(main).not.toContain('renderStatus');
  });
  it('references loadProgress, lastLandmarks and lastMetrics', () => {
    expect(main).toContain('loadProgress');
    expect(main).toContain('lastLandmarks');
    expect(main).toContain('lastMetrics');
  });
});

describe('Storage module is the only localStorage user', () => {
  it('only storage.js references localStorage', () => {
    expect(filesWith(/localStorage/)).toEqual(['storage.js']);
  });
  it('main.js does not touch localStorage', () => {
    expect(read(MAIN)).not.toContain('localStorage');
  });
});

describe('single writer per element', () => {
  for (const id of ['status-bar', 'rep-count', 'coach-message', 'rep-list']) {
    it(`#${id} is looked up only in display-layer.js`, () => {
      expect(filesWith(byId(id))).toEqual(['display-layer.js']);
    });
  }
  it('#debug-panel is looked up only in display-layer.js and debug-panel.js', () => {
    expect(filesWith(byId('debug-panel'))).toEqual(['debug-panel.js', 'display-layer.js']);
  });
  it('no other file assigns textContent/innerHTML on those elements', () => {
    const allowed = new Set(['display-layer.js', 'debug-panel.js']);
    const re = /(status-bar|rep-count|coach-message|rep-list|debug-panel|statusBar|coachEl|repCountEl)[\w.]*\.(textContent|innerHTML)\s*=/;
    const offenders = sources.filter((s) => !allowed.has(s.name) && re.test(s.text)).map((s) => s.name);
    expect(offenders).toEqual([]);
  });
});
