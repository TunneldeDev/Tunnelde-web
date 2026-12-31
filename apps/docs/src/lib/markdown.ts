import { Marked, Renderer } from 'marked';
import sanitize from 'sanitize-html';
import { catalog, type Entry, type Source } from './routes.ts';
import type { SearchDoc } from './search.ts';

export type Heading = { id: string; title: string; depth: number };
export type Page = Entry & {
  title: string;
  original?: 'en-us' | 'zh-cn';
  id: string;
  html: string;
  description: string;
  headings: Heading[];
  search: SearchDoc;
};

const escape = (s: string) =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
export const plain = (s: string) =>
  s
    .replace(/<\/(?:p|li|tr|td|th|pre|blockquote|dt|dd)>|<br>/g, ' ')
    .replace(/<[^>]*>/g, '')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&#39;', "'")
    .replaceAll('&quot;', '"')
    .replaceAll('&amp;', '&')
    .replace(/\s+/g, ' ')
    .replace(/([\p{Script=Han}，。、！：；]) (?=[\p{Script=Han}])/gu, '$1')
    .trim();

export function sections(html: string, title: string, url: string): SearchDoc {
  const parts = html.split(/<h[2-6] id="([^"]+)">(.+?)<\/h[2-6]>/gs);
  const chunks: SearchDoc['sections'] = [['', '', plain(parts[0])]];
  for (let i = 1; i < parts.length; i += 3)
    chunks.push([parts[i], plain(parts[i + 1]), plain(parts[i + 2])]);
  return { title, url, sections: chunks };
}

const policy: sanitize.IOptions = {
  allowedTags: [
    'p',
    'h2',
    'h3',
    'h4',
    'h5',
    'h6',
    'span',
    'a',
    'em',
    'strong',
    'del',
    'ul',
    'ol',
    'li',
    'pre',
    'code',
    'hr',
    'blockquote',
    'br',
    'table',
    'thead',
    'tr',
    'th',
    'td',
    'tbody',
    'dl',
    'dt',
    'dd',
    'div',
  ],
  allowedAttributes: {
    ...Object.fromEntries(['h2', 'h3', 'h4', 'h5', 'h6', 'span'].map((tag) => [tag, ['id']])),
    a: ['href'],
    ol: ['start'],
    th: ['scope'],
    div: ['role', 'tabindex', 'aria-label'],
  },
  allowedSchemes: ['https', 'mailto'],
  allowProtocolRelative: false,
};

export function render(
  markdown: string,
  entry: Entry,
  resolve: (entry: Entry, href: string) => string | undefined,
): Page {
  const ids = new Set<string>();
  const headings: Heading[] = [];
  let title = '';
  let id = '';
  const renderer = new Renderer();
  renderer.html = ({ text }) => {
    const rule = text.match(/^<a id="(rule-[a-z0-9-]+)">$/);
    if (rule) {
      ids.add(rule[1]);
      return `<span id="${rule[1]}"></span>`;
    }
    if (text === '<id>') return '&lt;id&gt;';
    return '';
  };
  function heading(label: string, depth: number) {
    const base =
      label
        .toLowerCase()
        .replace(/[^\p{L}\p{M}\p{N}\-_\s]/gu, '')
        .replace(/\s/g, '-') || 'section';
    let anchor = base;
    for (let n = 1; ids.has(anchor); n++) anchor = base + '-' + n;
    ids.add(anchor);
    if (depth === 1 && !title) {
      title = label;
      id = anchor;
      return '';
    }
    depth = Math.max(depth, 2);
    headings.push({ title: label, depth, id: anchor });
    return `<h${depth} id="${anchor}"><a href="#${anchor}">${escape(label)}</a></h${depth}>\n`;
  }
  renderer.heading = function ({ tokens, depth }) {
    return heading(plain(this.parser.parseInline(tokens)), depth);
  };
  renderer.link = function ({ href, tokens }) {
    const body = this.parser.parseInline(tokens);
    const link = resolve(entry, href);
    return link ? `<a href="${escape(link)}">${body}</a>` : body;
  };
  renderer.image = ({ text }) => escape(text);
  renderer.table = function (token) {
    // The host catalogue spans seven columns. Keep each method and all its
    // fields together, with a linkable heading for search and small screens.
    if (entry.source === 'sdk/api.md' && token.header[0].text === 'Method') {
      const fields = token.header.map((cell) => this.parser.parseInline(cell.tokens));
      const domains = new Map<string, string[][]>();
      for (const row of token.rows) {
        const cells = row.map((cell) => this.parser.parseInline(cell.tokens));
        const domain = plain(cells[0]).split('.')[0];
        if (!domains.has(domain)) domains.set(domain, []);
        domains.get(domain)!.push(cells);
      }
      return [...domains]
        .map(([domain, rows]) => {
          const group = heading(domain, 2);
          return (
            group +
            rows
              .map(([method, ...details]) => {
                const label = heading(plain(method), 3);
                const data = details
                  .map((value, i) => (value ? `<dt>${fields[i + 1]}</dt><dd>${value}</dd>` : ''))
                  .join('');
                return label + '<dl>' + data + '</dl>';
              })
              .join('')
          );
        })
        .join('');
    }
    const label = entry.lang === 'zh-cn' ? '表格，可横向滚动' : 'Table, scroll horizontally';
    return `<div role="region" tabindex="0" aria-label="${label}">${Renderer.prototype.table.call(this, token)}</div>`;
  };
  // Omit repository breadcrumb-only paragraphs. The site supplies both controls.
  renderer.paragraph = function (token) {
    if (
      /^\s*\[(?:English|简体中文|文档首页|Documentation|User guide|用户指南)\]\([^)]+\)(?: · \[(?:English|简体中文)\]\([^)]+\))?\s*$/.test(
        token.raw,
      )
    )
      return '';
    return Renderer.prototype.paragraph.call(this, token);
  };
  const html = sanitize(new Marked({ renderer }).parse(markdown, { async: false }), policy)
    .replace(/<p><span id="(rule-[a-z0-9-]+)"><\/span><\/p>/g, '<span id="$1"></span>')
    .trim();
  if (!title) throw new Error('No title for ' + entry.url);

  const zh = entry.lang === 'zh-cn';
  if (!entry.slug)
    title =
      entry.channel === 'sdk' ? (zh ? '插件 SDK' : 'Plugin SDK') : zh ? '快速开始' : 'Quick start';
  if (entry.channel === 'sdk' && entry.slug === 'development')
    title = zh ? '插件开发' : 'Plugin development';
  if (entry.channel === 'sdk' && entry.slug === 'overview') title = 'SDK setup and verification';
  if (entry.channel === 'sdk' && entry.slug === 'reference') title = 'SDK reference';
  const search = sections(html, title, entry.url);
  if (!entry.slug && entry.channel !== 'sdk') {
    search.sections.push([
      'connect',
      zh ? '连接 SSH 主机' : 'Connect to an SSH host',
      zh
        ? '选择已保存的主机或新建主机，核对主机密钥并登录。'
        : 'Choose a saved host or create a new host, verify the host key and sign in.',
    ]);
  }
  if (!entry.slug && entry.channel === 'sdk') {
    search.sections.push(
      [
        'develop',
        zh ? '开发插件' : 'Build a plugin',
        zh ? '插件开发文档、示例、安装与验证' : 'Development guides, examples, setup and verification',
      ],
      [
        'api-reference',
        zh ? '接口参考' : 'API reference',
        zh ? '核心 API 兼容性与宿主 API 目录' : 'Core API compatibility and host API catalogue',
      ],
    );
  }
  // Index the protocol names used in the guide’s table of contents as well as the article title.
  if (entry.slug === 'guide/connection-methods')
    search.sections[0][1] = zh
      ? 'SSH、VNC、TELNET、RDP 与串口'
      : 'SSH, VNC, TELNET, RDP and serial ports';
  const lead = plain(html.match(/<p>(.*?)<\/p>/s)?.[1] || html);
  return {
    ...entry,
    title,
    id,
    html,
    headings,
    search,
    description: lead.length > 160 ? lead.slice(0, 156) + '…' : lead || title,
  };
}

export function compile(sources: Source[]) {
  const { entries, resolveLink } = catalog(sources);
  const pages = new Map<string, Page>();
  const channels = new Map(sources.map((source) => [source.channel, source]));
  for (const entry of entries.values()) {
    const source = channels.get(entry.channel)!;
    let markdown = source.files[entry.source];
    // This SDK index is a bilingual file. Keep just the matching paragraph
    // and link label before deriving the other editions.
    if (entry.source === 'examples/README.md') {
      const zh = entry.lang === 'zh-cn';
      markdown = markdown
        .split(/\r?\n\r?\n/)
        .filter((part) => /^(#|[-*] )/.test(part) || /\p{Script=Han}/u.test(part) === zh)
        .join('\n\n')
        .replace(
          /(^# |\[)([^\]\n]+?) \/ ([\p{Script=Han}][^\]\n]*)/gmu,
          (_, start, en, cn) => start + (zh ? cn : en),
        );
    }
    pages.set(entry.url, render(markdown, entry, resolveLink));
  }
  return pages;
}
