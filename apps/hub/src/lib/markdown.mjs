import { marked } from 'marked';
import sanitizeHtml from 'sanitize-html';
import { quickId } from '../../scripts/pins.mjs';

// Use the same document, language and link base for translation and rendering.
/** @returns {{source: 'en-us' | 'zh-cn', html: string}} */
export function publisherReadme(plugin, lang, snapshot) {
  const quick = plugin.id === quickId;
  const source = quick && lang.startsWith('zh-') ? 'zh-cn' : 'en-us';
  const markdown = quick ? snapshot.quickReadmes[source] : plugin.readme;
  const revision = snapshot.manifestRevisions[plugin.id];
  const file = quick ? 'README.' + source + '.md' : 'README.md';
  const base = 'https://github.com/' + plugin.repository + '/blob/' + revision + '/' + file;
  const body = markdown.replace(/^# [^\r\n]+\r?\n*/, '');
  return { source, html: renderReadme(body.trim() ? body : markdown, base) };
}

export function renderReadme(markdown, base) {
  const renderer = new marked.Renderer();
  renderer.html = () => '';
  // Published README excerpts can start at any depth. Preserve nesting without
  // skipping levels below the page's publisher documentation heading.
  const levels = [];
  renderer.heading = function ({ tokens, depth }) {
    while (levels.length && levels.at(-1) >= depth) levels.pop();
    levels.push(depth);
    const level = Math.min(6, levels.length + 2);
    return '<h' + level + '>' + this.parser.parseInline(tokens) + '</h' + level + '>';
  };
  return sanitizeHtml(marked.parse(markdown, { renderer, async: false }), {
    allowedTags: [
      'p',
      'h3',
      'h4',
      'h5',
      'h6',
      'a',
      'strong',
      'em',
      'del',
      'blockquote',
      'ul',
      'ol',
      'li',
      'code',
      'pre',
      'hr',
      'br',
      'table',
      'thead',
      'tbody',
      'tr',
      'th',
      'td',
    ],
    allowedAttributes: { a: ['href', 'rel'], ol: ['start'] },
    allowedSchemes: ['https'],
    allowProtocolRelative: false,
    transformTags: {
      a: (_tag, attributes) => {
        const href = attributes.href ?? '';
        // Fragment links belong to the source README, whose heading IDs are not embedded here.
        if (!href || /^[\\/]{2}/.test(href) || href.includes('\\')) {
          return { tagName: 'a', attribs: {} };
        }
        try {
          const url = new URL(href, base);
          if (url.protocol === 'https:' && !url.username && !url.password) {
            return { tagName: 'a', attribs: { href: url.href, rel: 'noreferrer' } };
          }
        } catch {
          // Keep the link label when the destination is invalid.
        }
        return { tagName: 'a', attribs: {} };
      },
    },
  });
}
