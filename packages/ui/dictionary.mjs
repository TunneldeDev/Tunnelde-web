import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { isLanguage } from './languages.mjs';
import { matchesSlots } from './prose.mjs';

// Server-only. A page receives translated HTML, never the source dictionaries.
const cache = new Map();
export function translation(text, locale) {
  if (locale === 'en-us' || !isLanguage(locale)) return undefined;
  if (!cache.has(locale)) {
    const file = resolve('../docs/translations', locale + '.json');
    cache.set(locale, JSON.parse(readFileSync(file, 'utf8')));
  }
  const dict = cache.get(locale);
  return Object.hasOwn(dict, text) && matchesSlots(text, dict[text]) ? dict[text] : undefined;
}
