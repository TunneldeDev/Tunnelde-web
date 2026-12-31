import test from 'node:test';
import assert from 'node:assert/strict';
import { publisherReadme, renderReadme } from '../src/lib/markdown.mjs';

const base = 'https://github.com/publisher/plugin/blob/commit/README.md';

test('renders headings, code, tables and version-relative documentation links', () => {
  const html = renderReadme(
    '# Guide\n\n## Use\n\n[License](LICENSE) and [site](https://example.com/docs)\n\n| A | B |\n| - | - |\n| A | B |\n\n    <script>\n',
    base,
  );
  assert.match(html, /<h3>Guide<\/h3>/);
  assert.match(html, /<h4>Use<\/h4>/);
  assert.ok(html.includes('href="' + new URL('LICENSE', base).href + '"'));
  assert.match(html, /href="https:\/\/example.com\/docs"/);
  assert.match(html, /<table>/);
  assert.match(html, /&lt;script&gt;/);
});

test('removes raw HTML, image requests and unsafe navigation schemes', () => {
  const html = renderReadme([
    '<script src="https://evil.test/script.js">x</script>', '',
    '<iframe src="https://evil.test/embed"></iframe>', '',
    '<img src="x" onerror="alert(1)">', '',
    '![tracking](https://evil.test/tracker.png)',
    '[js](javascript:alert%281%29)', '[data](data:text/html;base64,abc)',
    '[relative](//evil.test/)', '[insecure](http://evil.test/)', '[creds](https://user:pass@evil.test/)',
  ].join('\n'), base);
  assert.doesNotMatch(html, /<script|<iframe|<img|onerror=|href=|src=|evil\.test/i);
  assert.match(html, /<a>js<\/a>/);
});

test('publisher documents follow the listed release, locale and actual Markdown structure', () => {
  const plugin = { id: 'new-plugin', repository: 'publisher/plugin', readme: '# Heading only' };
  const snapshot = { manifestRevisions: { 'new-plugin': 'commit', 'quick-commands': 'revision' } };
  assert.deepEqual(publisherReadme(plugin, 'zh-tw', snapshot), {
    source: 'en-us',
    html: '<h3>Heading only</h3>',
  });
  plugin.readme = '# Title\n\n- [Guide](#guide)';
  assert.ok(publisherReadme(plugin, 'de-de', snapshot).html.includes('href="' + base + '#guide"'));
  plugin.id = 'quick-commands';
  snapshot.quickReadmes = { 'en-us': '# New\n\n- English', 'zh-cn': '## 新版文档' };
  assert.match(publisherReadme(plugin, 'ja-jp', snapshot).html, /<li>English<\/li>/);
  assert.deepEqual(publisherReadme(plugin, 'zh-tw', snapshot), {
    source: 'zh-cn',
    html: '<h3>新版文档</h3>',
  });
});
