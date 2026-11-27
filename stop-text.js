/**
 * stop-text.js: a Stop's place name, demon name and intro line in the current language.
 * stops.js holds both languages as data (`zh: { placeName, demonName, intro }`).
 */
import { isZh } from './i18n.js';

export function localStop(stop) {
  const z = isZh() && stop?.zh ? stop.zh : null;
  return {
    placeName: z?.placeName ?? stop.placeName,
    demonName: z?.demonName ?? stop.demonName,
    intro: z?.intro ?? stop.intro,
  };
}
