import assert from 'node:assert/strict';
import { test } from 'node:test';
import { origins } from '../packages/ui/origins.mjs';
import { verify } from './verify.mjs';

const production = {
  PUBLIC_SITE_ORIGIN: 'https://www.example.org/',
  PUBLIC_DOCS_ORIGIN: 'https://docs.example.org',
  PUBLIC_HUB_ORIGIN: 'https://hub.example.org',
};
const noindex = '<meta name="robots" content="noindex">';
import { langs as languages } from '../packages/ui/languages.mjs';
const limit = 25 * 1024 * 1024;

function fixture(env = {}) {
  const roots = origins(env),
    dist = {};
  const head = (lang) =>
    `<!doctype html><html lang="${lang}"><title>Test</title><meta name="viewport" content="width=device-width">`;
  const alternate = (lang, href) => `<link rel="alternate" hreflang="${lang}" href="${href}">`;
  const fallback = (path) => languages.map((l) => `<a href="/${l}/${path}">${l}</a>`).join('');
  for (const [app, root] of Object.entries(roots)) {
    const files = (dist[app] = {});
    files['/404.html'] = head('zh-CN') + noindex + '<h1>404</h1>' + fallback('');
    for (const path of ['', 'topic/']) {
      const links = (origin) =>
        languages.map((l) => alternate(l, origin + '/' + l + '/' + path)).join('');
      files['/' + path + 'index.html'] =
        head('zh-CN') + noindex + links('') + '<h1>Choose</h1>' + fallback(path);
      for (const lang of languages) {
        const choices = languages.map(code => '<a data-language="' + code + '" hreflang="' + code + '" href="/' + code + '/' + path + '">Switch</a>').join('');
        const route = '/' + lang + '/' + path;
        const canonical = `<link rel="canonical" href="${root + route}">`;
        files[route + 'index.html'] =
          head(lang) +
          (root.startsWith('https:') ? canonical + links(root) : noindex) +
          `
          <meta name="description" content="Test"><meta property="og:title" content="Title">
          <meta property="og:description" content="Test"><meta property="og:type" content="website">
          <meta property="og:image" content="${roots.site}/cover.webp"><meta property="og:url" content="${root + route}">
          <h1 id="标题">Title</h1>${choices}`;
      }
    }
  }
  dist.site['/cover.webp'] = limit;
  const check = async () => {
    const read = (app) =>
      Object.entries(dist[app]).map(([path, text]) => ({
        path,
        text,
        size: typeof text === 'number' ? text : Buffer.byteLength(text),
      }));
    return (await verify(env, read)).errors;
  };
  return { ...dist, check };
}

test('resolves relative, cross-site and encoded links without fetching external resources', async () => {
  for (const env of [{}, production]) {
    const { site, docs, check } = fixture(env);
    docs['/en-us/topic/index.html'] += `<a name="old"></a><a href="#old"></a>
      <a href="../index.html?query=#top"></a><a href="/topic/#forwarded"></a>
      <a href="${origins(env).hub}/zh-cn/topic?q=1#%E6%A0%87%E9%A2%98"></a>
      <a href="https://external.invalid/foo"></a><a href="mailto:user@example.org"></a>
      <img srcset="../../one%20pic.png, /two.png 2x"><img src="data:image/png;base64,AA==">
      <link rel="stylesheet" href="/css/file.css"><script src="/main.js"></script>`;
    docs['/css/file.css'] = `@import url("./other.css"); body{background:url('../two.png?v=1')}`;
    docs['/main.js'] = 'import "./chunk.js";';
    docs['/chunk.js'] = docs['/css/other.css'] = '';
    docs['/one pic.png'] = docs['/two.png'] = 10;
    site['/robots.txt'] = site['/sitemap.xml'] = limit + 1;
    assert.deepEqual(await check(), []);
  }
});

test('reports broken destinations, duplicate IDs, bad fragments and invalid origins with source paths', async () => {
  const { site, check } = fixture(production);
  site['/en-us/index.html'] += `
    <p id="标题"></p><a href="../missing/"></a><a href="https://docs.example.org/zh-cn/#gone"></a>
    <a href="http://hub.example.org/"></a><a href="javascript:alert(1)"></a><a href="/%FF"></a>`;
  const issues = await check();
  for (const problem of [
    'duplicate id #标题',
    'missing target ../missing/',
    'missing fragment https://docs.example.org/zh-cn/#gone',
    'unexpected origin http://hub.example.org/',
    'unsafe URL javascript:',
    'invalid URL /%FF',
  ])
    assert.ok(
      issues.some((e) => e.includes('site/en-us/index.html') && e.includes(problem)),
      problem,
    );
});

test('checks assets from markup, CSS and scripts, refresh links and the inclusive 25 MiB boundary', async () => {
  const { docs, check } = fixture();
  docs['/zh-cn/index.html'] += `<img srcset="a.png, b.png"><video poster="poster.png"></video>
    <meta http-equiv="refresh" content="0; url=/removed/"><dialog data-index="/find.json"></dialog>`;
  docs['/css/base.css'] = '@font-face{src:url(../font.woff2)}';
  docs['/app.js'] = 'import("./missing.js")';
  docs['/large.bin'] = limit + 1;
  const issues = (await check()).join('\n');
  for (const name of [
    'a.png',
    'b.png',
    'poster.png',
    '/find.json',
    '../font.woff2',
    './missing.js',
    '/removed/',
  ])
    assert.ok(issues.includes('missing target ' + name), name);
  assert.match(issues, /large\.bin .*25 MiB/);
});

test('validates alias destinations, all fallback links, preview noindex and required error pages', async () => {
  const { docs, hub, site, check } = fixture();
  docs['/topic/index.html'] = docs['/topic/index.html'].replace('/zh-cn/topic/', '/zh-cn/');
  hub['/404.html'] = hub['/404.html'].replace('/en-us/', '/zh-cn/');
  site['/en-us/index.html'] = site['/en-us/index.html'].replace(
    noindex,
    '<link rel="canonical" href="/en-us/">',
  );
  delete site['/404.html'];
  delete hub['/topic/index.html'];
  const issues = (await check()).join('\n');
  assert.match(issues, /incorrect redirect alternate \/zh-cn\/topic\//);
  assert.match(issues, /missing fallback link to \/en-us\//);
  assert.match(issues, /missing 404\.html/);
  assert.match(issues, /missing redirect \/topic\//);
  assert.match(issues, /missing noindex/);
  assert.match(issues, /invalid canonical/);
});

test('checks public metadata and reciprocal language switches, including malformed URLs', async () => {
  const { docs, hub, site, check } = fixture(production);
  site['/en-us/index.html'] =
    site['/en-us/index.html']
      .replace('canonical', 'other')
      .replace('description', 'other')
      .replace('lang="en-us"', 'lang="zh-cn"')
      .replace('og:url', 'other') + noindex;
  hub['/en-us/index.html'] = hub['/en-us/index.html'].replace('href="/zh-cn/"', 'href="https://["');
  docs['/zh-cn/index.html'] = docs['/zh-cn/index.html'].replace(
    'href="/en-us/"',
    'href="/en-us/topic/"',
  );
  const issues = (await check()).join('\n');
  for (const problem of [
    'invalid canonical',
    'missing description',
    'wrong document language',
    'incorrect og:url',
    'unexpected noindex',
    'incorrect hreflang alternates',
    'invalid language switch',
    'nonreciprocal language switch',
  ])
    assert.ok(issues.includes(problem), problem);
});
