import { parseFragment, serialize } from 'parse5';

const blocks = new Set([
  'details',
  'summary',
  'p',
  'div',
  'blockquote',
  'ol',
  'ul',
  'li',
  'table',
  'tbody',
  'thead',
  'tr',
  'td',
  'th',
  'dl',
  'dt',
  'dd',
  'pre',
  'hr',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
]);
const ignored = new Set(['code', 'pre', 'kbd', 'samp', 'var', 'time', 'script', 'style', 'svg']);
const key = (text) => text.trim().replace(/\s+/gu, ' ');
const placeholder = /\[(\d+)\]/gu;
const han = /\p{Script=Han}/u;

export function matchesSlots(original, translated) {
  const slots = (s) => (s.match(placeholder) || []).sort().join(',');
  return (
    typeof translated === 'string' &&
    translated.trim().length > 0 &&
    slots(original) === slots(translated)
  );
}

// A sentence containing links/inline code is a single translation unit. The
// language can reorder its references, but cannot create DOM, URLs or commands.
function segments(text) {
  const result = [];
  for (const s of text.split(/(?<=[.!?])\s+(?=[A-Z\[])/u)) {
    let rest = s;
    while (rest.length > 560) {
      const cut = rest.lastIndexOf(' ', 540);
      if (cut < 20) break;
      result.push(rest.slice(0, cut));
      rest = rest.slice(cut + 1);
    }
    if (rest) result.push(rest);
  }
  return result;
}

// Key names and terminal sequences also occur as plain table cells or bold
// text. Preserve whole combinations without suppressing the prose around them.
const chord =
  /(?:(?:Ctrl\/Cmd|Ctrl|Control|Cmd|Command|Alt|Option|Shift|Meta|Super|Win|Escape|Esc)\s*\+\s*)+(?:Left\/Right|C\/V|[A-Za-z0-9]|F\d{1,2}|Home|End|Tab|Space|Enter|Delete|Del|Backspace|Escape|Esc|Insert|PageUp|PageDown|Left|Right|Up|Down|[←→↑↓.,])/u;
const keySequence = new RegExp(
  '^(?:Escape|Tab|' + chord.source + '(?:\\s*/\\s*' + chord.source + ')*)$',
  'u',
);

export function proseText(text, locale, lookup) {
  const leading = text.match(/^\s*/u)?.[0] ?? '';
  const trailing = text.match(/\s*$/u)?.[0] ?? '';
  const bodyEnd = text.length - trailing.length;
  let body = text.slice(leading.length, bodyEnd);
  const escapedTail = body.match(/(?:\\[nrt])+$/u)?.[0] ?? '';
  const escapedGap = escapedTail ? body.slice(0, -escapedTail.length).match(/\s*$/u)?.[0] ?? '' : '';
  if (escapedTail) body = body.slice(0, -escapedTail.length);
  const value = key(body);
  if (!value || (locale === 'zh-cn' && han.test(value))) return text;
  const result = segments(value)
    .map((s) => {
      // Standalone identifiers, shortcuts and addresses retain their spelling.
      // Some publisher READMEs include Chinese paragraphs even in the English file.
      if (!han.test(s) && (locale === 'en-us' || !/[a-z]{2}/.test(s))) return s;
      if (
        /^(?:\S+:\/\/\S+|[.\w/-]+\.[\w.-]+(?:\(\))?|[a-zA-Z]+(?:[A-Z][a-z]+)+|[\w.-]+@[\w.-]+|[a-z0-9]+(?:-[a-z0-9]+)+|[a-z_]+\/[a-z_./]+)$/u.test(
          s,
        )
      )
        return s;
      if (
        /^(?:GitHub|Git|Tunnelde|TunneldeDev|Linux|Windows|macOS|OpenSSH|PowerShell|Quick Commands|Node\.js|TypeScript|JavaScript|Markdown|VS Code|Tauri|Rust|JSON|bash|xterm|prettier|GitHub Actions|WebView2|Chromium|WebSocket|README|Docker|Kitty)$/i.test(
          s,
        )
      )
        return s;
      if (keySequence.test(s)) return s;
      const translated = lookup(s, locale);
      return matchesSlots(s, translated) ? translated : s;
    })
    .join(' ');
  return leading + result + escapedGap + escapedTail + trailing;
}

export function localizeProse(html, source, locale, lookup, options = {}) {
  const root = parseFragment(html);
  const translate = options.text ?? proseText;
  function walk(parent) {
    if (ignored.has(parent.tagName)) return;
    for (const a of parent.attrs || []) {
      if (a.name === 'href' && a.value.startsWith('/' + source + '/')) {
        a.value = '/' + locale + a.value.slice(source.length + 1);
      } else if (a.name === 'href' && options.link && /^\/(?:zh-cn|en-us)\//.test(a.value)) {
        a.value = options.link(a.value);
      }
      if (a.name === 'aria-label') a.value = proseText(a.value, locale, lookup);
    }
    const next = [];
    let inline = [];
    function flush() {
      if (!inline.length) return;
      const group = inline;
      inline = [];
      const content = group.map((child) => child.value || '').join('');
      if (!content.trim() || /\[\d+\]/u.test(content)) {
        for (const child of group) {
          if (child.nodeName === '#text') child.value = translate(child.value, locale, lookup);
        }
        next.push(...group);
        return;
      }
      const refs = [];
      const text = group
        .map((child) => (child.nodeName === '#text' ? child.value : '[' + refs.push(child) + ']'))
        .join('');
      const candidate = translate(text, locale, lookup);
      const translated = matchesSlots(text, candidate) ? candidate : text;
      let last = 0;
      for (const m of translated.matchAll(placeholder)) {
        if (m.index > last)
          next.push({ nodeName: '#text', value: translated.slice(last, m.index), parentNode: parent });
        next.push(refs[Number(m[1]) - 1]);
        last = m.index + m[0].length;
      }
      if (last < translated.length)
        next.push({ nodeName: '#text', value: translated.slice(last), parentNode: parent });
    }
    for (const child of parent.childNodes || []) {
      if (
        child.nodeName !== '#text' &&
        !(options.api && (child.tagName === 'h2' || child.tagName === 'h3'))
      )
        walk(child);
      if (blocks.has(child.tagName)) {
        flush();
        next.push(child);
      } else inline.push(child);
    }
    flush();
    parent.childNodes = next;
  }
  walk(root);
  return serialize(root);
}
