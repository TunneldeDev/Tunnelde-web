import { test } from 'node:test';
import assert from 'node:assert/strict';
import { discoveryFiles } from '../packages/ui/discovery.mjs';

test('sitemaps only include localized routes on a configured domain', () => {
  const pages = [
    '',
    '404',
    'search/docs.json',
    'guide/',
    '/zh-cn/',
    'en-us/',
    'en-us/guide/a&b',
    '/en-us/guide/a&b/',
  ].map((pathname) => ({ pathname }));
  const files = discoveryFiles('https://docs.example.org', pages);
  assert.match(files['robots.txt'], /Sitemap: https:\/\/docs.example.org\/sitemap.xml/);
  assert.equal(files['sitemap.xml'].match(/<loc>/g).length, 3);
  assert.match(files['sitemap.xml'], /a&amp;b\//);
  assert.deepEqual(discoveryFiles('http://127.0.0.1:4322', pages), {
    'robots.txt': 'User-agent: *\nDisallow: /\n',
  });
});
