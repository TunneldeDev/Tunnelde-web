import type { Lang } from './links';
import de from './translations/de-de.json';
import es from './translations/es-es.json';
import fr from './translations/fr-fr.json';
import ja from './translations/ja-jp.json';
import ko from './translations/ko-kr.json';
import pt from './translations/pt-br.json';
import ru from './translations/ru-ru.json';
import tw from './translations/zh-tw.json';

const copy: Partial<Record<Lang, Record<string, string>>> = {
  'de-de': de,
  'es-es': es,
  'fr-fr': fr,
  'ja-jp': ja,
  'ko-kr': ko,
  'pt-br': pt,
  'ru-ru': ru,
  'zh-tw': tw,
};
export function label(lang: Lang, text: string) {
  const translations = copy[lang];
  const key = text.trim().replace(/\s+/gu, ' ');
  if (translations && Object.hasOwn(translations, key)) return translations[key];
}
export function translateLabel(lang: Lang, zh: string, en: string): string {
  if (lang === 'zh-cn') return zh;
  if (lang === 'en-us') return en;
  const local = label(lang, en);
  if (!local) return en;
  return en.replace(/\S[\s\S]*\S|\S/u, () => local);
}
