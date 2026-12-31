import { posix } from 'node:path';
import type { Lang } from '@tunnelde/ui/links';

export type Channel = 'stable' | 'beta' | 'sdk';
export type Source = {
  repo: string;
  tag: string;
  channel: Channel;
  sha: string;
  files: Record<string, string>;
};
export type Entry = Omit<Source, 'files'> & {
  lang: Lang;
  englishOnly: boolean;
  source: string;
  path: string;
  slug: string;
  url: string;
};
const languages = ['en-us', 'zh-cn'] as const;
export const route = (channel: Channel, slug: string) =>
  [channel === 'stable' ? '' : channel, slug].filter(Boolean).join('/');

function paths(source: Source, lang: Lang) {
  const prefix = 'docs/' + lang + '/';
  const entries = new Map<string, string>();
  for (const name of Object.keys(source.files)) {
    if (name.startsWith(prefix)) {
      const slug = name
        .slice(prefix.length)
        .replace(/(?:^|\/)README\.md$/, '')
        .replace(/\.md$/, '')
        .replace(/[._]/g, '-')
        .toLowerCase();
      if (entries.has(slug)) throw new Error('Duplicate document ' + slug);
      entries.set(slug, name);
    }
  }
  if (source.channel !== 'sdk') {
    for (const policy of ['CONTRIBUTING', 'SECURITY']) {
      const name = policy + (lang === 'zh-cn' ? '.zh-cn' : '') + '.md';
      if (source.files[name]) entries.set('development/' + policy.toLowerCase(), name);
    }
    return entries;
  }

  entries.set('overview', 'README.md');
  if (source.files['MIGRATION.md']) entries.set('migration', 'MIGRATION.md');
  entries.set('reference', 'sdk/README.md');
  entries.set('api', 'sdk/api.md');
  for (const name of Object.keys(source.files)) {
    if (!name.startsWith('examples/') || !name.endsWith('/README.md')) continue;
    const translated = name.replace(/\.md$/, '.' + lang + '.md');
    entries.set(posix.dirname(name), source.files[translated] ? translated : name);
  }
  return entries;
}

export function catalog(sources: Source[]) {
  const entries = new Map<string, Entry>();
  const aliases = new Map<string, Entry>();
  const key = (channel: Channel, lang: Lang, name: string) => [channel, lang, name].join(':');
  for (const source of sources) {
    const { files, ...ref } = source;
    const locales = { 'en-us': paths(source, 'en-us'), 'zh-cn': paths(source, 'zh-cn') };
    const slugs = new Set([...locales['en-us'].keys(), ...locales['zh-cn'].keys()]);
    for (const lang of languages) {
      for (const slug of slugs) {
        const name = locales[lang].get(slug) ?? locales['en-us'].get(slug);
        if (!name || !Object.hasOwn(files, name))
          throw new Error('Missing source for ' + lang + '/' + slug);
        const path = route(ref.channel, slug);
        if (path && !/^[a-z0-9-]+(?:\/[a-z0-9-]+)*$/.test(path))
          throw new Error('Invalid route ' + path);
        const url = '/' + lang + '/' + (path ? path + '/' : '');
        if (entries.has(url)) throw new Error('Duplicate route ' + url);
        const englishOnly =
          lang === 'zh-cn' &&
          !name.startsWith('docs/zh-cn/') &&
          !name.endsWith('.zh-cn.md') &&
          name !== 'examples/README.md';
        const entry = { ...ref, source: name, lang, slug, path, url, englishOnly };
        entries.set(url, entry);
        const alias = (name: string) => aliases.set(key(ref.channel, lang, name), entry);
        alias(name);
        if (englishOnly) {
          alias(name.replace(/^docs\/en-us\//, 'docs/zh-cn/'));
          if (/^(?:CONTRIBUTING|SECURITY)\.md$/.test(name)) alias(name.replace(/\.md$/, '.zh-cn.md'));
        }
        if (slug === '') alias('docs/README.md');
        if (name.startsWith('examples/')) alias(posix.dirname(name) + '/README.md');
      }
    }
  }

  function resolveLink(entry: Entry, href: string): string | undefined {
    if (!href || /[\u0000-\u001f\\]/.test(href) || href.startsWith('//')) return;
    try {
      if (/^https:\/\//i.test(href)) {
        const url = new URL(href);
        if (url.username || url.password) return;
        const desktop = /^\/TunneldeDev\/Tunnelde\/blob\/(?:dev|main)\/(docs\/.+\.md)$/i.exec(
          url.pathname,
        );
        if (url.hostname === 'github.com' && desktop) {
          // The SDK was split out before the desktop plugin chapters moved into folders.
          const name = desktop[1]
            .replace(/plugins\/(configuration|storage-recovery)\.md$/, 'plugins/storage/$1.md')
            .replace(/plugins\/editor-syntax\.md$/, 'plugins/editor/editor-syntax.md');
          const found = aliases.get(
            key('stable', name.startsWith('docs/zh-cn/') ? 'zh-cn' : 'en-us', name),
          );
          if (found) return found.url + url.hash;
        }
        if (
          /^\/TunneldeDev\/tunnelde-hub\/tree\/main\/examples(?:\/syntax-basic)?$/i.test(
            url.pathname,
          ) &&
          url.hostname === 'github.com'
        ) {
          const path = url.pathname.slice(url.pathname.indexOf('examples'));
          return aliases.get(key('sdk', entry.lang, path + '/README.md'))?.url ?? url.href;
        }
        return url.href;
      }
      if (/^mailto:[^@:\s?]+@[^@:\s?]+$/i.test(href)) return href;
      const [raw, fragment] = href.split('#', 2);
      const hash = fragment ? '#' + encodeURIComponent(decodeURIComponent(fragment)) : '';
      if (!raw) return hash || entry.url;
      const relative = decodeURIComponent(raw.split('?')[0]);
      if (/[:\\\u0000-\u001f]/.test(relative) || relative.startsWith('//')) return;
      const base = relative.startsWith('/') ? '.' : posix.dirname(entry.source);
      const name = posix.normalize(posix.join(base, relative)).replace(/^\/|\/$/g, '');
      if (name === '..' || name.startsWith('../')) return;
      const lang = (name.match(/(?:^docs\/|\.)(zh-cn|en-us)(?:\/|\.md$)/)?.[1] as Lang) || entry.lang;
      const lookup = (file: string) => aliases.get(key(entry.channel, lang, file));
      const doc = lookup(name) ?? lookup(name + '/README.md') ?? lookup(name + '.md');
      if (doc) {
        // Older API coverage pages link to a heading that only appeared in Chinese.
        if (
          doc.lang === 'en-us' &&
          doc.slug.endsWith('/hosts/host-details') &&
          hash === '#panel-actions-and-api'
        ) {
          const text =
            sources.find((source) => source.channel === doc.channel)?.files[doc.source] ?? '';
          if (!/^#+\s+Panel actions and API\s*$/im.test(text)) return doc.url;
        }
        return doc.url + hash;
      }
      if (entry.channel === 'sdk' && name === 'plugins/README.md') {
        // The SDK's original chat schema lives in the Hub revision recorded in MIGRATION.md.
        return (
          'https://github.com/TunneldeDev/Tunnelde-hub/blob/1a204c979b604ac756ff32645f4962b5dba66ecf/plugins/README.md' +
          hash
        );
      }
      if (name.match(/^docs\/(zh-cn|en-us)\/.*\.md$/))
        throw new Error('Missing linked document ' + name);
      const kind = posix.extname(name) ? '/blob/' : '/tree/';
      return (
        'https://github.com/' +
        entry.repo +
        kind +
        entry.sha +
        '/' +
        name.split('/').map(encodeURIComponent).join('/') +
        hash
      );
    } catch (error) {
      if (error instanceof URIError || error instanceof TypeError) return;
      throw error;
    }
  }
  return { entries, resolveLink };
}
