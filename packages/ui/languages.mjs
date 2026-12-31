// Names follow the desktop locale registry. Routes are always lowercase.
export const names = Object.freeze({
  'en-us': 'English',
  'zh-cn': '简体中文',
  'zh-tw': '繁體中文',
  'ja-jp': '日本語',
  'ko-kr': '한국어',
  'de-de': 'Deutsch',
  'fr-fr': 'Français',
  'es-es': 'Español',
  'pt-br': 'Português (Brasil)',
  'ru-ru': 'Русский',
});
export const langs = /** @type {(keyof typeof names)[]} */ (Object.keys(names));
export const tag = (lang) => lang.slice(0, 3) + lang.slice(3).toUpperCase();
export const isLanguage = (lang) => Object.hasOwn(names, lang);
export const sourceLocale = (lang) => (lang.startsWith('zh-') ? 'zh-cn' : 'en-us');
