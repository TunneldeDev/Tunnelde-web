import assert from 'node:assert/strict';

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

async function checkDocs(page, root) {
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

async function checkHub(page, root) {
  await visit(page, root + '/zh-cn/plugins/');
  const search = page.getByRole('searchbox', { name: '搜索插件' });
  const results = page.getByRole('list', { name: '符合条件的插件' });
  const quick = results.getByRole('link', { name: '快捷命令', exact: true });
  const studio = results.getByRole('link', { name: 'Studio 主题', exact: true });
  await studio.waitFor();
  await page.keyboard.press('/');
  await page.waitForFunction(() => document.activeElement?.id === 'plugin-search');
  for (const term of ['quick', '@plugin:quick']) {
    await search.fill(term);
    await page.waitForFunction((q) => new URLSearchParams(location.search).get('q') === q, term);
    await quick.waitFor();
  }
  await studio.waitFor({ state: 'hidden' });
  await results.getByText('Quick Commands', { exact: true }).waitFor();
  await page
    .getByRole('navigation', { name: '插件类别' })
    .getByRole('link', { name: '效率工具' })
    .click();
  const tag = page.getByRole('combobox', { name: '按标签筛选' });
  const runtime = page.getByRole('combobox', { name: '按运行时筛选' });
  await tag.selectOption('commands');
  await runtime.selectOption('frontend');
  const filters = { q: '@plugin:quick', category: 'workflow', tag: 'commands', runtime: 'frontend' };
  await page.waitForFunction((expected) => {
    const params = new URLSearchParams(location.search);
    return Object.entries(expected).every(([key, value]) => params.get(key) === value);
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

  await page.setViewportSize({ width: 375, height: 812 });
  await noOverflow(page);
  await follow(page, quick, '/zh-cn/plugins/quick-commands/');
  await page.getByRole('heading', { level: 1, name: '快捷命令' }).waitFor();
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
  const palettes = page.getByRole('region', { name: 'Studio 主题配色' });
  await palettes.getByText('浅色', { exact: true }).first().waitFor();
  await palettes.getByText('深色', { exact: true }).first().waitFor();
  await noOverflow(page);
}

export async function checkLibrary(page, roots) {
  const initialViewport = page.viewportSize();
  try {
    await page.setViewportSize({ width: 1280, height: 900 });
    await checkDocs(page, roots.docs);
    await page.setViewportSize({ width: 1280, height: 900 });
    await checkHub(page, roots.hub);
  } finally {
    if (initialViewport) await page.setViewportSize(initialViewport);
  }
}
