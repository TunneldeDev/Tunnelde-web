import type { Lang } from '@tunnelde/ui/links';
import { langs, sourceLocale } from '@tunnelde/ui/links';
import { label } from '@tunnelde/ui/locale';
import { localizeProse, proseText } from '@tunnelde/ui/prose';
import { translation } from '@tunnelde/ui/dictionary';
import { plain, sections, type Page } from './markdown.ts';

// Prefer reviewed copy for repeated titles and UI terminology.
const lookup = (text: string, lang: Lang) => label(lang, text) ?? translation(text, lang);

export function localizePages(originals: Map<string, Page>) {
  const localized = new Map<string, Page>();
  for (const page of originals.values()) {
    for (const lang of langs) {
      if (sourceLocale(lang) !== page.lang) continue;
      const url = '/' + lang + page.url.slice(page.lang.length + 1);
      const mixedEnglish = lang === 'en-us' && /\p{Script=Han}/u.test(page.title + page.html);
      if (lang === page.lang && !page.englishOnly && !mixedEnglish) {
        localized.set(url, page);
        continue;
      }
      const text = (source: string) => proseText(source, lang, lookup);
      const api = page.source === 'sdk/api.md';
      const title = label(lang, page.title) ?? text(page.title);
      const html = localizeProse(page.html, page.lang, lang, lookup, {
        api,
        link(value: string) {
          // Some SDK sources explicitly link to the English repository tree.
          // Keep the translated route only if it can resolve the fragment.
          const [path, hash] = value.split('#');
          const target = originals.get(path.replace(/^\/(?:zh-cn|en-us)\//, '/' + page.lang + '/'));
          if (!target || !page.englishOnly) return value;
          if (hash && !target.html.includes('id="' + decodeURIComponent(hash) + '"')) return value;
          return '/' + lang + target.url.slice(page.lang.length + 1) + (hash ? '#' + hash : '');
        },
      });
      const search = sections(html, title, url);
      const headings = page.headings.map((heading, i) => {
        const [id, caption] = search.sections[i + 1] ?? [];
        if (id !== heading.id || !caption)
          throw new Error('Missing section ' + heading.id + ' in ' + url);
        return { ...heading, title: caption };
      });
      // Include the hand-written start cards and the protocol aliases too.
      for (const [id, caption, body] of page.search.sections.slice(search.sections.length)) {
        search.sections.push([id, text(caption), text(body)]);
      }
      if (page.slug === 'guide/connection-methods')
        search.sections[0][1] = text(page.search.sections[0][1]);
      const lead = plain(html.match(/<p>(.*?)<\/p>/s)?.[1] || html);
      localized.set(url, {
        ...page,
        lang,
        url,
        title,
        html,
        headings,
        search,
        englishOnly: false,
        original: mixedEnglish ? undefined : page.englishOnly || page.lang === 'en-us' ? 'en-us' : 'zh-cn',
        description: lead.length > 160 ? lead.slice(0, 156) + '…' : lead || title,
      });
    }
  }
  return localized;
}
