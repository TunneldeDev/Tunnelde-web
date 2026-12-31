import { marked } from 'marked';
import sanitize from 'sanitize-html';

// Links from notes must never add another path to an unverified binary.
const project = 'https://github.com/TunneldeDev/Tunnelde/';
const revision = String.raw`(?:v\d+\.\d+\.\d+(?:-beta\.\d+)?|[a-f0-9]{7,40})`;
const comparison = new RegExp('^compare/' + revision + '\\.\\.\\.' + revision + '$');

/** @param {string} href */
function projectPage(href) {
  if (!href.startsWith(project)) return false;
  const path = href.slice(project.length).replace(/#[\w-]+$/, '');
  return (
    /^(?:pull|issues)\/[1-9]\d*$/.test(path) ||
    /^commit\/[a-f0-9]{7,40}$/.test(path) ||
    /^releases\/tag\/v\d+\.\d+\.\d+(?:-beta\.\d+)?$/.test(path) ||
    comparison.test(path)
  );
}

/** @param {string} markdown */
export function releaseNotes(markdown) {
  return sanitize(marked.parse(markdown, { async: false, gfm: true }), {
    allowedTags: [
      'details',
      'summary',
      'h2',
      'h3',
      'h4',
      'p',
      'ul',
      'li',
      'ol',
      'code',
      'pre',
      'em',
      'strong',
      'a',
      'del',
      'br',
      'blockquote',
    ],
    allowedAttributes: { a: ['href'] },
    allowedSchemes: ['https'],
    allowProtocolRelative: false,
    transformTags: {
      a: (_tag, attrs) => {
        const href = attrs.href ?? '';
        if (projectPage(href)) {
          return { tagName: 'a', attribs: { href } };
        }
        return { tagName: 'span', attribs: {} };
      },
    },
  });
}
