/**
 * messages.test.js — checks that every coach message fits its font size, and
 * that every setCoach() call goes through the catalogue in messages.js.
 *
 * The fit check is a pure ESTIMATE, not a real layout. Assumptions:
 *   - Viewport 390 x 844 px, so 1vh = 8.44 px.
 *   - #coach-message inner width = 390 - 2 x 4vw padding (4vw = 15.6 px).
 *   - Average glyph width = 0.55 em; line-height = 1.15.
 *   - Greedy word wrap on spaces; a word wider than a line is split.
 *   - Font size: 8vh for 'far' messages, 4vh for 'near' messages.
 *   - Height available below the message's top edge (status bar hidden):
 *     non-counting phases 81vh (top 19vh); counting 61vh (the rep list and
 *     debug panel sit at the bottom).
 *   - 'near' messages are checked in the loading phase (81vh).
 * Real glyph widths differ (CJK-free English, but the em dash, ellipsis and
 * capitals are wider than average), so keep a safety margin when editing text.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';
import { MSG, getReady } from './messages.js';

const VH = 844 / 100;
const INNER_W = 390 - 2 * 0.04 * 390;
const GLYPH_EM = 0.55;
const LINE_HEIGHT = 1.15;
const FONT_VH = { far: 8, near: 4 };
const AVAILABLE_VH = { nonCounting: 81, counting: 61 };

/** Greedy word wrap; returns the number of lines. */
export function countLines(text, fontPx, innerW = INNER_W) {
  const cw = fontPx * GLYPH_EM;
  const perLine = Math.max(1, Math.floor(innerW / cw));
  let lines = 1;
  let used = 0;
  for (const word of text.split(/\s+/).filter(Boolean)) {
    let len = word.length;
    const sep = used === 0 ? 0 : 1;
    if (len + sep <= perLine - used) {
      used += len + sep;
      continue;
    }
    if (used > 0) { lines += 1; used = 0; }
    while (len > perLine) { lines += 1; len -= perLine; } // split an over-long word
    used = len;
  }
  return lines;
}

function estimate(entry, availableVh) {
  const size = FONT_VH[entry.distance];
  const lines = countLines(entry.text, size * VH);
  const heightVh = lines * size * LINE_HEIGHT;
  return { size, lines, heightVh, availableVh, fits: heightVh <= availableVh };
}

// Messages that can appear in the counting phase (less room); others use 81vh.
const COUNTING = new Set([MSG.CANT_SEE_KNEES, MSG.GO_LOWER, MSG.KNEES_OUT]);

const samples = [
  ...Object.entries(MSG).map(([name, e]) => [name, e]),
  ['getReady(5)', getReady(5)],
];

describe('coach messages fit their font size (estimate)', () => {
  const rows = samples.map(([name, e]) => {
    const avail = COUNTING.has(e) ? AVAILABLE_VH.counting : AVAILABLE_VH.nonCounting;
    return { name, e, r: estimate(e, avail) };
  });

  it('prints the fit table', () => {
    const table = rows.map(({ name, e, r }) =>
      `${name.padEnd(20)} ${e.distance.padEnd(5)} ${String(r.size).padStart(2)}vh  ` +
      `lines=${r.lines}  height=${r.heightVh.toFixed(1)}vh  available=${r.availableVh}vh  ` +
      `${r.fits ? 'ok' : 'TOO TALL'}`);
    console.log(`\nCoach message fit table (estimate)\n${table.join('\n')}`);
    expect(table.length).toBe(samples.length);
  });

  for (const { name, e, r } of rows) {
    it(`${name} (${e.distance}) fits at ${r.size}vh`, () => {
      expect(r.fits, `${name}: ${r.lines} lines = ${r.heightVh.toFixed(1)}vh > ${r.availableVh}vh`).toBe(true);
    });
  }

  it('far messages are never larger than 8vh and near messages use 4vh', () => {
    expect(FONT_VH).toEqual({ far: 8, near: 4 });
    for (const [, e] of samples) expect(['far', 'near']).toContain(e.distance);
  });

  it('the long fixed errors are classed as near', () => {
    expect(MSG.CAMERA_BLOCKED.distance).toBe('near');
    expect(MSG.MODEL_FAILED.distance).toBe('near');
    expect(MSG.CAMERA_ERROR.distance).toBe('near');
    expect(MSG.START_ERROR.distance).toBe('near');
    expect(MSG.CAMERA_ERROR.text).toBe('Something went wrong with the camera. Reload the page to try again.');
    expect(MSG.START_ERROR.text).toBe('Something went wrong while starting. Reload the page to try again.');
  });
});

describe('no message is built from an error', () => {
  it('no catalogue text has a template placeholder or error wording', () => {
    for (const [name, e] of [...Object.entries(MSG), ['getReady(5)', getReady(5)]]) {
      expect(e.text, name).not.toMatch(/\$\{|\{\{|%s|undefined|\[object|Error:/);
    }
  });

  it('the catalogue exports no error-formatting helper', async () => {
    const mod = await import('./messages.js');
    // Builders take integers and enums only (design "Message catalogue entry"); none formats an error.
    expect(Object.keys(mod).sort()).toEqual([
      'MSG', 'formatMinSec', 'getConverted', 'getCountdown', 'getDayName', 'getDuetBest', 'getLockHint', 'getMapTimeText', 'getPrimaryLabel',
      'getRank', 'getReady', 'getRepCall', 'getRestBanner', 'getResultsSentence', 'getRoundFight',
      'getSecondsLeft', 'getSegmentResult', 'getStopLabel', 'getStoppedAck', 'getTodayLine', 'getUnitLabel',
    ]);
  });
  it('builders fall back to 0 for junk input', async () => {
    const m = await import('./messages.js');
    for (const junk of [undefined, null, NaN, -1, 2.5, '3', {}]) {
      expect(m.getResultsSentence(junk, junk, junk)).toBe('Thanks for moving with us. See you next time.');
      expect(m.getSegmentResult(junk)).toBe('0 moves.');
    }
  });
});

describe('Segment screen texts (Requirement 18 criteria 3, 9, 11)', () => {
  const segment = Object.entries(MSG).filter(([, e]) => e.screen === 'segment');
  it('every segment text is at most 28 characters', () => {
    const long = segment.filter(([, e]) => e.text.length > 28).map(([n]) => n);
    expect(long).toEqual([]);
    expect(segment.length).toBeGreaterThan(10);
  });
  it('every spoken line has at most 10 words, except the exempt lines', () => {
    const EXEMPT = new Set(['MAP_CLEARED_TITLE']);
    const long = Object.entries(MSG)
      .filter(([n, e]) => e.spoken && !EXEMPT.has(n) && e.spoken.split(/\s+/).length > 10)
      .map(([n]) => n);
    expect(long).toEqual([]);
  });
  it('the move name SQUATS is shown and "Palanquin squats." is spoken', () => {
    expect(MSG.MOVE_SQUATS.text).toBe('SQUATS');
    expect(MSG.MOVE_SQUATS.spoken).toBe('Palanquin squats.');
  });
});

describe('Temple Fair Map and result texts fit (Requirements 3.16, 18.10, 21.3)', () => {
  const vh = (n) => n * VH;
  it('each Stop label line fits on one line at 2.5vh in the 80% label panel', async () => {
    const { MAP_CONFIG } = await import('./stops.js');
    const { getStopLabel } = await import('./messages.js');
    const w = 390 * 0.8 - 2 * 0.02 * 390;
    MAP_CONFIG.forEach((s, i) => {
      expect(countLines(getStopLabel(i + 1, s.placeName), vh(2.5), w)).toBe(1);
      expect(countLines(s.demonName, vh(2.5), w)).toBe(1);
      expect(countLines(`Clear Stop ${i} to unlock.`, vh(2.5), w)).toBe(1);
    });
  });
  it('the worst result sentence fits in 4 near lines', async () => {
    const { getResultsSentence } = await import('./messages.js');
    for (const t of [getResultsSentence(99, 99, 0), getResultsSentence(99, 0, 99), MSG.NOT_CLEARED_ACK.text]) {
      expect(countLines(t, vh(4))).toBeLessThanOrEqual(4);
    }
  });
  it('the primary map labels fit in 2 near lines in the 250 px column', () => {
    for (const label of ['Start: Stop 1', 'Continue: Stop 2', 'Continue: Stop 3', 'Replay a Stop']) {
      expect(countLines(label, vh(4.5), 250 - 2 * 0.04 * 390)).toBeLessThanOrEqual(2);
    }
  });
});

describe('Requirement 21 criterion 2: result sentence, first matching rule', () => {
  it('a to d', async () => {
    const { getResultsSentence: f } = await import('./messages.js');
    expect(f(12, 3, 2)).toBe('12 reps, 3 with knees caving in — widen your stance next time.');
    expect(f(12, 0, 2)).toBe('12 reps, 2 a little shallow — go a bit lower if it feels steady.');
    expect(f(12, 0, 0)).toBe('12 reps, all with good form. Nice work!');
    expect(f(0, 0, 0)).toBe('Thanks for moving with us. See you next time.');
    expect(f(5, 0, 0, 'moves')).toBe('5 moves, all with good form. Nice work!');
  });
});

describe('banned words (Requirements 20.5, 25)', () => {
  it('no text or spoken line says fail, failed, Station, sitting time or Mazu', async () => {
    const m = await import('./messages.js');
    const texts = Object.values(MSG).flatMap((e) => [e.text, e.spoken ?? '']);
    texts.push(m.getResultsSentence(3, 1, 1), m.getStoppedAck(3), m.getConverted(2));
    const bad = texts.filter((t) => /\bfail(ed)?\b|station|sitting time|you have been sitting|mazu|媽祖/i.test(t));
    expect(bad).toEqual([]);
  });
});

describe('every setCoach() call uses the catalogue', () => {
  const dir = dirname(fileURLToPath(import.meta.url));
  const files = readdirSync(dir).filter(
    (f) => f.endsWith('.js') && !f.endsWith('.test.js') && !f.includes('vite.config'));

  it('no source file passes a string literal to setCoach() except the empty string', () => {
    const re = /\bsetCoach\(\s*(['"`])(.*?)\1/g;
    const offenders = [];
    for (const f of files) {
      if (f === 'messages.js') continue;
      const text = readFileSync(join(dir, f), 'utf8');
      for (const m of text.matchAll(re)) if (m[2] !== '') offenders.push(`${f}: ${m[0]}`);
    }
    expect(offenders).toEqual([]);
  });

  it('every MSG.* name used in source exists in the catalogue', () => {
    const used = new Set();
    for (const f of files) {
      if (f === 'messages.js') continue;
      for (const m of readFileSync(join(dir, f), 'utf8').matchAll(/\bMSG\.([A-Z_]+)/g)) used.add(m[1]);
    }
    expect([...used].filter((n) => !(n in MSG))).toEqual([]);
  });

  it('every setCoach() argument is \'\', MSG.<NAME> or getReady(...)', () => {
    const offenders = [];
    for (const f of files) {
      if (f === 'messages.js') continue;
      const text = readFileSync(join(dir, f), 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/^\s*\/\/.*$/gm, '')
        .replace(/\s\/\/.*$/gm, '');
      for (const m of text.matchAll(/\bsetCoach\(/g)) {
        const before = text.slice(Math.max(0, m.index - 20), m.index);
        if (/function\s*$/.test(before)) continue; // the definition itself
        const rest = text.slice(m.index + m[0].length);
        // cueFor(...) returns only catalogue entries (design "Event flow").
        if (!/^\s*(''\s*\)|""\s*\)|MSG\.[A-Z_]+\s*\)|getReady\([^()]*\)\s*\)|cueFor\([^()]*\)\s*\))/.test(rest)) {
          offenders.push(`${f}: setCoach(${rest.split('\n')[0]}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});
