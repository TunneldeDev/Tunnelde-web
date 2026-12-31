import { origins } from './origins.mjs';

import { names } from './languages.mjs';
export { langs, names, tag, sourceLocale } from './languages.mjs';
export type Lang = keyof typeof names;
export type App = 'site' | 'docs' | 'hub';
export const roots = origins(import.meta.env);
export function local(lang: Lang, path = '') {
  const route = path.replace(/^\/+|\/+$/g, '');
  return '/' + lang + '/' + (route ? route + '/' : '');
}
export function href(app: App, lang: Lang, path = '') {
  return roots[app] + local(lang, path);
}
