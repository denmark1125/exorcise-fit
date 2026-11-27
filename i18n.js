/**
 * i18n.js: the display language (owner, 2026-11-27). 'en' (default) or 'zh-TW'.
 *
 * The first choice comes from navigator.language (zh… → zh-TW, anything else → en); the player can
 * switch in the settings, and storage.js keeps the choice (it is the only module that persists
 * anything, and it wraps every read and write in try/catch).
 */
export const LANGS = Object.freeze(['en', 'zh-TW']);
let lang = 'en';

export const getLang = () => lang;
export const isZh = () => lang === 'zh-TW';

export function setLang(next) {
  lang = next === 'zh-TW' ? 'zh-TW' : 'en';
  if (typeof document !== 'undefined' && document.documentElement) document.documentElement.lang = lang === 'zh-TW' ? 'zh-Hant-TW' : 'en';
  return lang;
}

/** zh… → 'zh-TW', anything else (or nothing) → 'en'. */
export function detectLang(navLanguage) {
  return typeof navLanguage === 'string' && navLanguage.toLowerCase().startsWith('zh') ? 'zh-TW' : 'en';
}

/** Voice language for speechSynthesis. */
export const voiceLang = () => (lang === 'zh-TW' ? 'zh-TW' : 'en-US');

const ZH_DIGITS = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
/** Chinese numerals for spoken counts: 1 → 一, 10 → 十, 12 → 十二, 20 → 二十, 25 → 二十五 (0 to 99). */
export function zhNumber(n) {
  const k = Number.isInteger(n) && n >= 0 ? Math.min(n, 99) : 0;
  if (k < 10) return ZH_DIGITS[k];
  const tens = Math.floor(k / 10);
  const ones = k % 10;
  return `${tens === 1 ? '' : ZH_DIGITS[tens]}十${ones ? ZH_DIGITS[ones] : ''}`;
}
