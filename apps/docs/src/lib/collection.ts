import type { Lang } from '@tunnelde/ui/links';
import { compile } from './markdown.ts';
import type { Channel, Source } from './routes.ts';
import { verifySnapshots } from '../../scripts/sources.mjs';

export function collection(
  data: Source[],
  metadata: unknown,
  expand = (pages: ReturnType<typeof compile>) => pages,
) {
  verifySnapshots(data, metadata);
  const pages = expand(compile(data));
  const tags = new Map(data.map((source) => [source.channel, source.tag]));
  const allPages = [...pages.values()];
  function indexName(lang: Lang, channel: Channel) {
    if (!tags.has(channel)) throw new Error('Unavailable documentation channel ' + channel);
    return [lang, channel, tags.get(channel), tags.get('sdk')].join('-');
  }
  function searchIndex(lang: Lang, channel: Channel) {
    if (!tags.has(channel)) throw new Error('Unavailable documentation channel ' + channel);
    return allPages
      .filter((page) => page.lang === lang && (page.channel === channel || page.channel === 'sdk'))
      .map((page) => page.search);
  }
  return { pages, tags, allPages, indexName, searchIndex };
}
