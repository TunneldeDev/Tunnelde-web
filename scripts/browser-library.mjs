import { terminalSample, paletteApplied } from './browser-desktop.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { liveSnapshot } from './delivery.mjs';
import { verifySnapshot } from '../apps/hub/scripts/snapshot.mjs';
import { matchesId, quickId, studioId } from '../apps/hub/scripts/pins.mjs';

// Do not infer availability from rendered cards. A missing listing in the UI is a failure.
export async function catalogFixture(live) {
  const json = async (path) => JSON.parse(await readFile('apps/hub/' + path, 'utf8'));
  const local = live
    ? undefined
    : verifySnapshot(await json('.data/hub.json'), await json('scripts/pins.json'));
  const ids = local ? local.entries.map(({ id }) => id) : Object.keys((await liveSnapshot()).plugins);
  assert.ok(ids.length && ids.every(matchesId));
  const quick = ids.includes(quickId);
  const id = quick ? quickId : ids[0];
  const term = quick ? 'quick' : id;
  return { ids, id, term, query: '@plugin:' + term, themes: local?.themes };
}

async function visit(page, url) {
  const response = await page.goto(url);
  assert.ok(response?.ok(), 'Could not load ' + url);
  await page.getByRole('heading', { level: 1 }).waitFor();
}

async function follow(page, link, pathname) {
  await link.waitFor();
  const href = await link.getAttribute('href');
  assert.ok(href, 'Navigation link has no destination on ' + page.url());
  const target = new URL(href, page.url());
  if (pathname) assert.equal(target.pathname, pathname);
  await link.click();
  await page.waitForURL(target.href);
  await page.getByRole('heading', { level: 1 }).waitFor();
  return target;
}

async function noOverflow(page) {
  const { viewport, documentWidth } = await page.evaluate(async () => {
    await document.fonts.ready;
    return { viewport: innerWidth, documentWidth: document.documentElement.scrollWidth };
  });
  assert.equal(viewport, 375);
  assert.ok(documentWidth <= viewport, page.url() + ' overflows at 375px (' + documentWidth + 'px)');
}

export async function checkVersionMenu(page, root, action = 'click') {
  const menu = page.locator('.doc-version');
  const summary = menu.locator('summary');
  const open = async () => {
    await summary[action]();
    await menu.locator('div').waitFor();
    await page.evaluate(() => document.fonts.ready);
    const overflow = await menu.locator('summary, a').evaluateAll((items) =>
      items
        .filter((item) => {
          const label = item.querySelector('.version-info span').getBoundingClientRect();
          const tag = item.querySelector('code').getBoundingClientRect();
          const box = item.getBoundingClientRect();
          return (
            item.scrollWidth > item.clientWidth + 1 ||
            box.left < 0 ||
            box.right > innerWidth + 1 ||
            tag.bottom > box.bottom ||
            (label.bottom > tag.top && label.right > tag.left)
          );
        })
        .map((item) => item.innerText),
    );
    assert.deepEqual(overflow, [], page.url());
  };
  for (const lang of ['zh-cn', 'ru-ru']) {
    await visit(page, root + '/' + lang + '/guide/shortcuts/');
    for (const channel of ['beta', 'sdk']) {
      await open();
      const link = menu.locator('a[href*="/' + channel + '/"]');
      if (!(await link.count()) && channel === 'beta') {
        await page.keyboard.press('Escape');
        continue;
      }
      const target = await link.evaluate((el) => el.href);
      await link.locator('code')[action]();
      await page.waitForURL(target);
      assert.equal(await menu.locator('a[aria-current]').evaluate((el) => el.href), target);
    }
    await open();
    await page.keyboard.press('Escape');
    assert.equal(await menu.evaluate((el) => el.open), false);
    assert.ok(await summary.evaluate((el) => el === document.activeElement));
    await open();
    await page.locator(action === 'tap' ? '#doc-menu' : 'h1')[action]();
    assert.equal(await menu.evaluate((el) => el.open), false);
  }
}

async function checkDocs(page, root) {
  await checkVersionMenu(page, root);
  await visit(page, root + '/zh-cn/');
  assert.equal(await page.locator('html').getAttribute('lang'), 'zh-CN');
  const dialog = page.getByRole('dialog', { name: '搜索文档' });
  const query = dialog.getByRole('combobox', { name: '搜索文档' });
  await page.keyboard.press('/');
  await dialog.waitFor();
  await page.waitForFunction(() => document.activeElement?.matches('#doc-finder input'));
  await query.fill('快捷键');
  await dialog
    .getByRole('option', { name: /快捷键/ })
    .first()
    .waitFor();
  const selected = dialog.getByRole('option', { selected: true });
  const first = await selected.getAttribute('id');
  const result = new URL(await selected.getAttribute('href'), page.url());
  assert.match(result.pathname, /^\/zh-cn\//);
  await query.press('ArrowDown');
  await page.waitForFunction((id) => {
    const active = document.activeElement?.getAttribute('aria-activedescendant');
    return active && active !== id;
  }, first);
  await query.press('ArrowUp');
  await page.waitForFunction(
    (id) => document.activeElement?.getAttribute('aria-activedescendant') === id,
    first,
  );
  await query.press('Enter');
  await page.waitForURL(result.href);
  await dialog.waitFor({ state: 'hidden' });
  await page.getByRole('heading', { level: 1 }).waitFor();
  await page.keyboard.press('Control+k');
  await dialog.waitFor();
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });

  const deepGuide = '/zh-cn/guide/shortcuts/';
  await visit(page, root + deepGuide);
  const versions = page.locator('.doc-version');
  const toggle = versions.locator('summary');
  const beta = versions.getByRole('link', { name: /^测试版/ });
  const stable = versions.getByRole('link', { name: /^稳定版/ });
  await toggle.press('Enter');
  if (await beta.isVisible()) {
    await follow(page, beta, '/zh-cn/beta/guide/shortcuts/');
    await toggle.press('Enter');
    await follow(page, stable, deepGuide);
    await toggle.press('Enter');
  }
  await follow(page, versions.getByRole('link', { name: /^SDK/ }), '/zh-cn/sdk/');
  await follow(
    page,
    page.locator('.doc-main').getByRole('link', { name: /^宿主 API 目录/ }),
    '/zh-cn/sdk/api/',
  );
  const section = await follow(page, page.locator('.doc-right nav a[href^="#"]').first());
  assert.ok(section.hash, 'SDK table of contents link is missing its anchor');
  const anchor = decodeURIComponent(section.hash.slice(1));
  await page.waitForFunction((id) => Boolean(document.getElementById(id)), anchor);

  await page.setViewportSize({ width: 375, height: 812 });
  await noOverflow(page);
  const menu = page.getByRole('button', { name: '目录', exact: true });
  const tree = page.getByRole('navigation', { name: '文档目录' });
  await menu.waitFor();
  await tree.waitFor({ state: 'hidden' });
  await menu.click();
  await tree.waitFor();
  assert.equal(await menu.getAttribute('aria-expanded'), 'true');
  await page.waitForFunction(() => document.activeElement?.matches('#doc-tree [aria-current="page"]'));
  await noOverflow(page);
  await page.keyboard.press('Escape');
  await tree.waitFor({ state: 'hidden' });
  assert.equal(await menu.getAttribute('aria-expanded'), 'false');
  await page.waitForFunction(() => document.activeElement?.id === 'doc-menu');
  await toggle.press('Enter');
  await follow(page, stable, '/zh-cn/');
}

async function checkPalettes(page, available, themes) {
  const studio = page.locator('[data-studio]');
  assert.equal(await studio.count(), Number(available));
  if (!available) return;
  const siteTheme = await page.locator('html').getAttribute('data-theme');
  const radios = studio.getByRole('radio');
  const count = await radios.count();
  assert.ok(count > 0);
  if (themes) assert.equal(count, themes.length);
  if (count === 1) return;
  const current = studio.locator('[data-palette-name]');
  const preview = studio.locator('[data-palette-preview]');
  async function selected(index) {
    const choice = radios.nth(index);
    assert.ok(await choice.isChecked());
    assert.equal(await current.textContent(), await choice.getAttribute('aria-label'));
    if (themes) {
      assert.equal(await current.textContent(), themes[index].name);
      assert.equal(
        await preview.evaluate((el) => el.style.getPropertyValue('--studio-terminal').trim()),
        themes[index].colors.terminalBackground,
      );
    }
    assert.equal(await page.locator('html').getAttribute('data-theme'), siteTheme);
  }
  await selected(0);
  await studio.scrollIntoViewIfNeeded();
  await paletteApplied(page);
  await studio.locator('[data-delta="-1"]').click();
  await selected(count - 1);
  await studio.locator('[data-delta="1"]').click();
  await selected(0);
  await radios.first().press('ArrowRight');
  await selected(1);
  await radios.last().click();
  await selected(count - 1);
  await paletteApplied(page);
}

async function checkHub(page, root, { ids, id, term, query, themes }) {
  await page.setViewportSize({ width: 375, height: 812 });
  await visit(page, root + '/zh-cn/');
  const demo = page.locator('[data-command-preview]');
  if (ids.includes(quickId)) {
    await demo.getByRole('radio').first().press('ArrowDown');
    await demo.locator('[data-insert]').click();
    assert.equal(await demo.locator('[data-line]').textContent(), 'git status --short');
    assert.equal(await demo.locator('[data-result]').textContent(), '');
    await terminalSample(page, 'git status --short');
    await demo.locator('[data-run]').press('Enter');
    assert.match(await demo.locator('[data-result]').textContent(), /M src\/app\.js/);
    await terminalSample(page, 'git status --short', 'M src/app.js');
    await demo.getByRole('radio').first().click();
    await demo.locator('[data-run]').click();
    assert.equal(await demo.locator('[data-result]').textContent(), '/home/dev/atlas');
    await terminalSample(page, 'pwd', '/home/dev/atlas');
  } else assert.equal(await demo.count(), 0);
  await noOverflow(page);
  await visit(page, root + '/zh-cn/plugins/');
  const search = page.getByRole('searchbox', { name: '搜索插件' });
  const results = page.getByRole('list', { name: '符合条件的插件' });
  const paths = await results
    .locator('a.plugin-card-link')
    .evaluateAll((links) => links.map((link) => link.pathname));
  assert.deepEqual(paths.sort(), ids.map((key) => '/zh-cn/plugins/' + key + '/').sort());
  const path = '/zh-cn/plugins/' + id + '/';
  const detail = results.locator('a.plugin-card-link[href="' + path + '"]');
  const name = (await detail.innerText()).trim();
  const entry = await detail.evaluate((link) =>
    JSON.parse(link.closest('[data-search-entry]').dataset.searchEntry),
  );
  assert.equal(entry.id, id);
  const toggle = page.getByRole('button', { name: /^筛选/ });
  const panel = page.locator('#plugin-filters');
  await toggle.waitFor();
  assert.equal(await panel.isVisible(), false);
  const title = await detail.boundingBox();
  assert.ok(
    title.y + title.height < page.viewportSize().height,
    'First mobile plugin is below the fold',
  );
  await toggle.press('Enter');
  await panel.waitFor();
  await page.keyboard.press('Tab');
  await page.waitForFunction(() => document.activeElement.matches('[data-category]'));
  await page.keyboard.press('Escape');
  await panel.waitFor({ state: 'hidden' });
  assert.ok(await toggle.evaluate((el) => el === document.activeElement));
  await page.keyboard.press('/');
  await page.waitForFunction(() => document.activeElement?.id === 'plugin-search');
  for (const text of [term, query]) {
    await search.fill(text);
    await page.waitForFunction((q) => new URLSearchParams(location.search).get('q') === q, text);
    await detail.waitFor();
  }
  if (id === quickId) {
    assert.equal(name, '快捷命令');
    await results.locator('a[href$="/plugins/studio-themes/"]').waitFor({ state: 'hidden' });
    await results.getByText('Quick Commands', { exact: true }).waitFor();
  }
  const examples = page.locator('[data-search-example]');
  assert.equal(await examples.count(), 3);
  for (const example of await examples.all()) {
    const text = await example.getAttribute('data-search-example');
    assert.equal(new URL(await example.getAttribute('href'), root).searchParams.get('q'), text);
    const box = await example.boundingBox();
    assert.ok(
      box.height >= 40 && box.width >= 40 && box.x + box.width <= 375,
      'Search example clipped: ' + text,
    );
    await toggle.click();
    await page.locator('select[name=runtime]').selectOption(entry.runtime);
    assert.equal(await toggle.locator('[data-filter-count]').innerText(), '1');
    await example.click();
    assert.equal(await panel.isVisible(), false);
    assert.equal(await example.getAttribute('aria-current'), 'true');
    assert.equal(await page.locator('select[name=runtime]').inputValue(), '');
    assert.equal(await search.inputValue(), text);
    await detail.waitFor();
  }
  await toggle.click();
  await page.locator('[data-category="' + entry.category + '"]').click();
  const tag = page.getByRole('combobox', { name: '按标签筛选' });
  const runtime = page.getByRole('combobox', { name: '按运行时筛选' });
  if (entry.tags.length) await tag.selectOption(entry.tags[0]);
  await runtime.selectOption(entry.runtime);
  await search.fill(query);
  const filters = {
    q: query,
    category: entry.category,
    tag: entry.tags[0] ?? '',
    runtime: entry.runtime,
  };
  await page.waitForFunction((expected) => {
    const params = new URLSearchParams(location.search);
    return Object.entries(expected).every(([key, value]) => (params.get(key) ?? '') === value);
  }, filters);
  await page.reload();
  await page.waitForFunction(
    ({ q, category, tag, runtime }) =>
      document.querySelector('#plugin-search')?.value === q &&
      document.querySelector('[data-category][aria-current]')?.dataset.category === category &&
      document.querySelector('select[name="tag"]')?.value === tag &&
      document.querySelector('select[name="runtime"]')?.value === runtime,
    filters,
  );
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
  assert.equal(await toggle.locator('[data-filter-count]').innerText(), entry.tags.length ? '3' : '2');
  await page.setViewportSize({ width: 1080, height: 812 });
  await panel.waitFor();
  assert.equal(await toggle.isVisible(), false);
  await page.setViewportSize({ width: 375, height: 812 });
  await toggle.waitFor();
  assert.equal(await panel.isVisible(), false);
  await noOverflow(page);
  await follow(page, detail, path);
  assert.equal((await page.locator('h1').innerText()).trim(), name);
  await page.getByRole('heading', { name: '在 Tunnelde 中安装' }).waitFor();
  const manifest = page.getByRole('link', { name: '发布清单' });
  await manifest.waitFor();
  assert.match(
    await manifest.getAttribute('href'),
    /^https:\/\/github\.com\/.+\/tunnelde-plugin\.json$/,
  );
  await page
    .getByRole('complementary', { name: '插件包详情' })
    .getByText(/^[a-f0-9]{64}$/)
    .waitFor();
  await noOverflow(page);
  const navigation = page.getByRole('navigation', { name: '插件市场导航' });
  await follow(page, navigation.getByRole('link', { name: '主题', exact: true }), '/zh-cn/themes/');
  await checkPalettes(page, ids.includes(studioId), themes);
  const palettes = page.getByRole('region', { name: 'Studio 主题配色' });
  if (ids.includes(studioId)) {
    const pick = palettes.locator('.theme-palette').first();
    await pick.press('Enter');
    assert.equal(await pick.getAttribute('aria-pressed'), 'true');
    assert.equal(
      await page.locator('[data-palette-name]').innerText(),
      await pick.getAttribute('data-select-theme'),
    );
    await paletteApplied(page);
    if (themes) {
      assert.equal(await palettes.locator('.theme-palette').count(), themes.length);
      for (const appearance of new Set(themes.map((theme) => theme.appearance))) {
        await palettes
          .getByText(appearance === 'light' ? '浅色' : '深色', { exact: true })
          .first()
          .waitFor();
      }
    }
  } else {
    assert.equal(await palettes.count(), 0);
    await page.locator('.theme-intro a[href="/zh-cn/plugins/"]').waitFor();
  }
  await noOverflow(page);
}

export async function checkLibrary(page, roots, catalog) {
  const initialViewport = page.viewportSize();
  try {
    await page.setViewportSize({ width: 1280, height: 900 });
    await visit(page, roots.site + '/zh-cn/');
    await checkPalettes(page, catalog.ids.includes(studioId), catalog.themes);
    await checkDocs(page, roots.docs);
    await checkHub(page, roots.hub, catalog);
  } finally {
    if (initialViewport) await page.setViewportSize(initialViewport);
  }
}
