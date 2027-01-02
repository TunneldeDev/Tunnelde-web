import assert from 'node:assert/strict';

export const desktop = (page, scene = 'workbench') =>
  page.frameLocator('[data-desktop="' + scene + '"] iframe');

export async function rendered(page, chapter) {
  const frame = desktop(page);
  const selected = ['terminal', 'files', 'monitor', 'plugins'][chapter];
  await page.locator('[data-desktop="workbench"][data-ready]').waitFor();
  const view = frame.locator('#root[data-scene="' + selected + '"]');
  const target = [
    '.xterm-rows',
    '.sftp-row[data-path="/Users/dev/Workspace/atlas.zip"]',
    '.monitor-grid .monitor-chart__plot',
    '.plugins-sidebar .extension-row__open',
  ][chapter];
  await view.locator(target).first().waitFor();
  if (chapter === 0) {
    await view.locator('.xterm-rows').filter({ hasText: 'dev@atlas' }).waitFor();
    const sandbox = await page.locator('[data-desktop="workbench"] iframe').getAttribute('sandbox');
    assert.equal(sandbox, 'allow-scripts');
    const offline = await view.evaluate(() => ({
      native: '__TAURI_INTERNALS__' in window,
      debug: !!window.__TUNNELDE_DEBUGGER_MOCK__,
      origin: window.origin,
    }));
    assert.deepEqual(offline, { native: false, debug: false, origin: 'null' });
  }
  if (chapter === 3) {
    const detail = view.locator('.plugin-detail__identity');
    if (page.viewportSize().width > 900) {
      await detail.waitFor();
      const name = (await detail.locator('h1, h2, h3').first().innerText()).trim();
      assert.ok(name.length > 0);
      await view.locator('.extension-row__open').filter({ hasText: name }).first().waitFor();
      if (name === 'Quick Commands') {
        await view
          .locator('.plugins-sidebar input')
          .first()
          .evaluate(
            (input) =>
              new Promise((resolve, reject) => {
                const start = performance.now();
                function check() {
                  if (input.value === 'Quick') return resolve();
                  if (performance.now() - start > 3500)
                    return reject(new Error('Missing marketplace query'));
                  requestAnimationFrame(check);
                }
                check();
              }),
          );
      }
    }
  }
  if (chapter === 2) {
    const plots = view.locator('.monitor-chart__plot');
    await plots.last().waitFor();
    assert.equal(await plots.count(), 4);
    assert.ok(
      await plots.evaluateAll((nodes) =>
        nodes.every(
          (node) =>
            node.getBoundingClientRect().bottom <= innerHeight &&
            node.querySelector('polyline')?.points.length > 40,
        ),
      ),
    );
  }
}

export async function transferred(page, done = true) {
  const frame = desktop(page);
  await frame.locator('.transfer-task').waitFor();
  await frame.locator('.sftp-row[data-path="/srv/atlas/atlas.zip"]').waitFor({
    state: done ? 'visible' : 'hidden',
  });
  if (done) {
    assert.match(await frame.locator('.transfer-task').innerText(), /atlas\.zip/);
    assert.ok(await frame.locator('.sftp-row[data-path="/Users/dev/Workspace/atlas.zip"]').isVisible());
  }
}

export async function inspectPlots(page, move) {
  const frame = desktop(page);
  const plots = frame.locator('.monitor-grid .monitor-chart__plot');
  await plots.last().waitFor();
  const values = () =>
    plots.evaluateAll((list) => list.map((plot) => plot.getAttribute('aria-valuenow')));
  const before = await values();
  // Cross-process frames can report unscaled bounds in the parent page.
  // Project the chart's local coordinates into the visible iframe rectangle.
  const rect = await page.locator('[data-desktop="workbench"] iframe').boundingBox();
  const normalized = await plots.evaluateAll((list) =>
    list.map((el) => {
      const b = el.getBoundingClientRect();
      return [b.left / innerWidth, b.top / innerHeight, b.width / innerWidth, b.height / innerHeight];
    }),
  );
  const boxes = normalized.map(([x, y, width, height]) => ({
    x: rect.x + x * rect.width,
    y: rect.y + y * rect.height,
    width: width * rect.width,
    height: height * rect.height,
  }));
  await move(boxes);
  await frame.locator('.monitor-grid [role=tooltip] time').nth(3).waitFor();
  await plots.first().evaluate(
    (plot, old) =>
      new Promise((resolve, reject) => {
        const start = performance.now();
        function wait() {
          if (plot.getAttribute('aria-valuenow') !== old) return resolve();
          if (performance.now() - start > 2000) return reject(new Error('Chart cursor did not move'));
          requestAnimationFrame(wait);
        }
        wait();
      }),
    before[0],
  );
  const after = await values();
  assert.ok(
    after.every((value, i) => value !== before[i]),
    JSON.stringify({ before, after }),
  );
  const times = await frame.locator('.monitor-grid [role=tooltip] time').allTextContents();
  assert.equal(times.length, 4);
  assert.equal(new Set(times).size, 1, 'All plots must inspect the same timestamp');
}

export async function terminalSample(page, command, result) {
  const rows = desktop(page, 'commands').locator('.xterm-rows');
  await rows.filter({ hasText: command }).waitFor();
  if (result) await rows.filter({ hasText: result }).waitFor();
  else assert.doesNotMatch(await rows.innerText(), /src\/app\.js|\/home\/dev/);
}

export async function paletteApplied(page) {
  const preview = page.locator('[data-palette-preview]');
  const expected = await preview.evaluate((el) => {
    const swatch = document.createElement('i');
    swatch.style.color = 'var(--studio-terminal)';
    el.append(swatch);
    const value = getComputedStyle(swatch).color;
    swatch.remove();
    return value;
  });
  const frame = desktop(page, 'studio');
  await frame.locator('.cm-content').filter({ hasText: 'atlas.example' }).waitFor();
  const terminal = frame.locator('.xterm');
  await terminal.filter({ hasText: 'localhost:3000' }).waitFor();
  await terminal.evaluate(
    (el, value) =>
      new Promise((resolve, reject) => {
        const start = performance.now();
        function verify() {
          const actual = getComputedStyle(el).backgroundColor;
          if (actual === value) return resolve();
          if (performance.now() - start > 3000)
            return reject(new Error('Expected terminal color ' + value + ', saw ' + actual));
          requestAnimationFrame(verify);
        }
        verify();
      }),
    expected,
  );
}

export async function previewCards(page) {
  for (const item of await page.locator('.plug-grid [data-desktop]').all()) {
    const name = await item.getAttribute('data-desktop');
    const frame = desktop(page, name);
    if (name === 'quick-commands') {
      const commands = frame.locator('.qc__command');
      await commands.first().waitFor();
      assert.ok((await commands.count()) >= 2);
      assert.match(await commands.first().innerText(), /journalctl/);
    } else if (name === 'file-previews') {
      const image = frame.locator('.file-preview__media img');
      await image.waitFor();
      assert.ok(
        await image.evaluate(async (el) => {
          await el.decode();
          return el.naturalWidth > 600 && el.alt === 'atlas.webp';
        }),
      );
    } else if (name === 'prettier') {
      await frame.locator('.cm-content').filter({ hasText: 'atlas.example' }).waitFor();
      await frame.locator('.cm-editor-token-property').first().waitFor();
    }
  }
}
