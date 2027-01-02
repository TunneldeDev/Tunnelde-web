import assert from 'node:assert/strict';
import { langs, tag, names, sourceLocale } from '../packages/ui/languages.mjs';

export async function checkLanguages(page, roots, live, { id, term, query }) {
  const before = page.viewportSize();
  const start = roots.docs + '/en-us/guide/terminal/';
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(start + '?view=test');
  const chooser = page.locator('#td-lang');
  const choices = page.locator('#td-languages a');
  await chooser.click();
  assert.equal(await choices.count(), langs.length);
  assert.deepEqual(
    (await choices.allTextContents()).map((value) => value.trim()),
    langs.map((lang) => names[lang]),
  );
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'td-lang');
  const english = (await page.locator('.doc-prose p').first().innerText()).trim();
  await page.evaluate(() => (location.hash = document.querySelector('.doc-prose h2').id));
  const hash = new URL(page.url()).hash;
  await chooser.press('Enter');
  await page.locator('[data-language=de-de]').click();
  await page.waitForURL(roots.docs + '/de-de/guide/terminal/?view=test' + hash);
  await page.waitForFunction(
    () => !!document.getElementById(decodeURIComponent(location.hash.slice(1))),
  );
  await page.locator('#td-theme').click();
  await page.locator('[data-theme-choice=system]').waitFor();
  assert.equal(await page.locator('#td-languages').isVisible(), false);
  await page.keyboard.press('Escape');
  const listing = '/plugins/?q=' + encodeURIComponent(term);
  if (roots.docs.startsWith('https://docs.tunnelde.dev')) {
    await page.goto(roots.hub + listing);
    await page.waitForURL(roots.hub + '/de-de' + listing);
  } else await page.goto(roots.hub + '/de-de' + listing);
  const path = '/plugins/' + id + '/';
  const card = (lang) => page.locator('a.plugin-card-link[href="/' + lang + path + '"]');
  const category = await card('de-de').evaluate(
    (link) => JSON.parse(link.closest('[data-search-entry]').dataset.searchEntry).category,
  );
  await page.goto(roots.hub + '/de-de/plugins/?' + new URLSearchParams({ q: query, category }));
  await chooser.click();
  await page.locator('[data-language=fr-fr]').click();
  await page.waitForURL(
    (url) => url.pathname === '/fr-fr/plugins/' && url.searchParams.get('q') === query,
  );
  await card('fr-fr').waitFor();
  assert.equal(new URL(page.url()).searchParams.get('category'), category);

  const terminalSequences = new Map();
  for (const lang of langs) {
    const doc = roots.docs + '/' + lang + '/guide/terminal/';
    await page.goto(doc);
    assert.equal(await page.locator('html').getAttribute('lang'), tag(lang));
    const title = (await page.locator('h1').innerText()).trim();
    const body = (await page.locator('.doc-prose p').first().innerText()).trim();
    if (lang !== 'en-us') assert.notEqual(body, english, doc);
    const cells = (await page.locator('.doc-prose table td').allInnerTexts()).map((s) => s.trim());
    terminalSequences.set(
      lang,
      cells.filter((cell) => /^(?:Ctrl|Escape)\+\S/.test(cell)),
    );
    if (lang !== 'en-us' && lang !== 'zh-cn') await page.locator('.doc-note a[hreflang]').waitFor();
    await page.keyboard.press('/');
    const input = page.locator('#doc-finder input');
    await input.fill(title);
    await page
      .locator('#doc-hits [role=option][href^="/' + lang + '/guide/terminal/"]')
      .first()
      .waitFor();
    await page.keyboard.press('Escape');
    const hub = roots.hub + '/' + lang + '/plugins/';
    await page.goto(hub);
    const search = page.locator('#plugin-search');
    const result = card(lang);
    const name = (await result.innerText()).trim();
    for (const value of [name, term, query]) {
      await search.fill(value);
      await result.waitFor();
      await page.waitForFunction(
        (text) => new URLSearchParams(location.search).get('q') === text,
        value,
      );
    }
    if (!live || lang === 'ja-jp') {
      await result.click();
      if (!(await page.locator('.readme').evaluate((el) => el.open)))
        await page.locator('.readme summary').click();
      await page.locator('.readme-body').waitFor();
      assert.ok((await page.locator('.readme-body').innerText()).trim());
      assert.equal((await page.locator('h1').innerText()).trim(), name.trim());
    }
    if (!live || lang === 'ko-kr') {
      await page.goto(roots.site + '/' + lang + '/');
      const chapter = await page.locator('#story-title').innerText();
      assert.equal(
        await page.locator('.scene-nav a[href="#workbench"]').getAttribute('aria-label'),
        chapter.trim(),
        lang + ' workbench navigation and heading',
      );
      assert.equal(await page.locator('#film-subtitles option').count(), langs.length + 1);
      if (lang === 'ko-kr') {
        await page.locator('[data-film=""]').click();
        await page.waitForFunction(() =>
          [...document.querySelector('video').textTracks].some(
            (t) => t.language === 'ko-KR' && t.mode === 'showing' && t.cues?.length,
          ),
        );
        await page.locator('#film-exit').click();
      }
    }
    if (!live) {
      for (const width of [320, 390, 960, 1121]) {
        await page.setViewportSize({ width, height: 844 });
        await page.evaluate(() => document.fonts.ready);
        await page.waitForFunction(() => document.documentElement.scrollWidth <= innerWidth);
        const last = await page.locator('.story-rail button').last().boundingBox();
        assert.ok(last.x + last.width <= width + 1, 'Chapter is clipped for ' + lang + ' at ' + width);
      }
      await page.setViewportSize({ width: 390, height: 844 });
    }
  }
  if (!live) {
    await page.setViewportSize({ width: 320, height: 680 });
    for (const [url, selector] of [
      [roots.site + '/ru-ru/privacy/', '.page-intro h1'],
      [roots.hub + '/de-de/', '.hub-featured-top'],
    ]) {
      await page.goto(url);
      await page.evaluate(() => document.fonts.ready);
      const overflow = await page.evaluate((selector) => {
        const width = document.documentElement.clientWidth;
        const section = document.querySelector(selector);
        return Math.max(
          document.documentElement.scrollWidth - width,
          section ? section.scrollWidth - section.clientWidth : 0,
        );
      }, selector);
      assert.ok(overflow <= 1, 'Narrow layout overflow on ' + url + ' by ' + overflow + 'px');
    }
    await page.setViewportSize({ width: 390, height: 844 });
  }
  // Compare against this release's source, allowing the upstream table to evolve.
  for (const [lang, sequences] of terminalSequences) {
    assert.deepEqual(sequences, terminalSequences.get(sourceLocale(lang)), lang + ' terminal keys');
  }
  await page.goto(roots.docs + '/zh-cn/sdk/overview/');
  await page.locator('.doc-note a[hreflang=en-us]').waitFor();
  assert.match(await page.locator('.doc-prose p').first().innerText(), /[\u4e00-\u9fff]/);
  if (before) await page.setViewportSize(before);
}
