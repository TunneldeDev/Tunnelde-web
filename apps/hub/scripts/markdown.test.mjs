import test from 'node:test';
import assert from 'node:assert/strict';
import { renderReadme } from '../src/lib/markdown.mjs';

const base = 'https://github.com/TunneldeDev/Tunnelde-plugin-quick-commands/blob/v1.1.0/README.md';

test('renders headings, code, tables and version-relative documentation links', () => {
  const html = renderReadme(
    '# Guide\n\n## Use\n\n[License](LICENSE) and [site](https://example.com/docs)\n\n| A | B |\n| - | - |\n| A | B |\n\n    <script>\n',
    base,
  );
  assert.match(html, /<h3>Guide<\/h3>/);
  assert.match(html, /<h4>Use<\/h4>/);
  assert.match(html, /href="https:\/\/github.com\/TunneldeDev\/Tunnelde-plugin-quick-commands\/blob\/v1.1.0\/LICENSE"/);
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
