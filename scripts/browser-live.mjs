import { langs } from '../packages/ui/languages.mjs';
import assert from 'node:assert/strict';
import { open } from 'node:fs/promises';

async function checkRange(page, shape) {
  const path = '/media/encore-' + shape + '.mp4';
  const file = await open('apps/site/public' + path);
  try {
    const { size } = await file.stat();
    const expected = Buffer.alloc(128);
    await file.read(expected, 0, expected.length, size - expected.length);
    const result = await page.evaluate(async (path) => {
      const response = await fetch(path, { headers: { Range: 'bytes=-128' }, cache: 'no-store' });
      if (response.status !== 206) {
        await response.body?.cancel();
        throw new Error('Expected 206 for ' + path + ', received ' + response.status);
      }
      return {
        range: response.headers.get('content-range'),
        bytes: [...new Uint8Array(await response.arrayBuffer())],
      };
    }, path);
    assert.equal(result.range, `bytes ${size - expected.length}-${size - 1}/${size}`);
    assert.deepEqual(Buffer.from(result.bytes), expected, path);
  } finally {
    await file.close();
  }
}

export async function checkDeployment(page, roots) {
  const path = '/zh-cn/download/beta/?from=www&lang=zh-cn';
  const alias = new URL(path, roots.site);
  alias.hostname = 'www.' + alias.hostname;
  const destination = await page.goto(alias.href);
  assert.equal(destination.status(), 200);
  assert.equal(destination.url(), roots.site + path);
  const original = destination.request().redirectedFrom();
  assert.equal(original?.url(), alias.href);
  assert.equal((await original.response()).status(), 308);
  // Browser navigation upgrades .dev via HSTS before the request reaches
  // Cloudflare. Use the HTTP client to exercise the redirect at the edge.
  for (const origin of [...Object.values(roots), alias.origin]) {
    const probe = new URL('/zh-cn/?src=launch&path=a%2Fb', origin);
    const target = (origin === alias.origin ? roots.site : origin) + probe.pathname + probe.search;
    probe.protocol = 'http:';
    const response = await page.request.get(probe.href, { maxRedirects: 0 });
    assert.equal(response.status(), 308, probe.href);
    assert.equal(response.headers().location, target);
  }
  for (const shape of ['wide', 'tall']) await checkRange(page, shape);

  for (const root of Object.values(roots)) {
    const response = await page.goto(root + '/zh-cn/');
    assert.equal(response.status(), 200);
    assert.match(await response.headerValue('content-security-policy'), /frame-ancestors 'none'/);
    assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'), root + '/zh-cn/');
    const [robots, sitemap] = await page.evaluate(async () =>
      Promise.all(['/robots.txt', '/sitemap.xml'].map(async (path) => (await fetch(path)).text())),
    );
    assert.ok(robots.includes('Sitemap: ' + root + '/sitemap.xml'));
    for (const lang of langs)
      assert.ok(sitemap.includes('<loc>' + root + '/' + lang + '/</loc>'));
  }
}
