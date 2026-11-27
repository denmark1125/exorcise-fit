import { describe, it, expect, afterEach } from 'vitest';
import { MSG, getStopLabel, getRepCall, getRoundFight, getResultsSentence } from './messages.js';
import { ZH } from './messages-zh.js';
import { setLang, detectLang, zhNumber } from './i18n.js';
import { MAP_CONFIG } from './stops.js';
import { localStop } from './stop-text.js';

afterEach(() => setLang('en'));

describe('zh-TW covers every message id (owner, 2026-11-27)', () => {
  it('every messages.js id has zh-TW text, and spoken text where English has it', () => {
    const missing = [];
    for (const [id, e] of Object.entries(MSG)) {
      const z = ZH[id];
      if (!z) { missing.push(id); continue; }
      if (e.text && !z[0]) missing.push(`${id} (screen)`);
      if (e.spoken && !z[1]) missing.push(`${id} (spoken)`);
    }
    expect(missing).toEqual([]);
  });

  it('switching the language switches the text; English stays the default', () => {
    expect(MSG.KNEES_OUT.text).toBe('Knees out!');
    setLang('zh-TW');
    expect(MSG.KNEES_OUT.text).toBe('膝蓋往外！');
    expect(MSG.KNEES_OUT.spoken).toBe('膝蓋往外推！');
    expect(getStopLabel(1, '廟埕')).toBe('第 1 站・廟埕');
    expect(getRepCall(12)).toBe('十二。');
    expect(getRoundFight(2)).toBe('第 2 回合，開打！');
    expect(getResultsSentence(0, 0, 0)).toBe('謝謝你陪我動一動，下次見。');
    expect(localStop(MAP_CONFIG[0])).toMatchObject({ placeName: '廟埕', demonName: '久坐妖' });
  });

  it('navigator.language zh… means Chinese, anything else English; numerals', () => {
    expect(detectLang('zh-TW')).toBe('zh-TW');
    expect(detectLang('zh-Hant')).toBe('zh-TW');
    expect(detectLang('en-US')).toBe('en');
    expect(detectLang(undefined)).toBe('en');
    expect([1, 10, 12, 20, 25].map(zhNumber)).toEqual(['一', '十', '十二', '二十', '二十五']);
  });

  it('no zh text uses blame words or deity names', () => {
    const all = Object.values(ZH).flat().join('|');
    expect(all).not.toMatch(/媽祖|懶惰鬼|好遜|你很爛/);
  });
});
