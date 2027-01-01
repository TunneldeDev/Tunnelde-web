import assert from 'node:assert/strict';
import { mountBuild, observeLive, roots } from './browser-fixture.mjs';

async function seek(page, y) {
  await page.evaluate(async (top) => {
    scrollTo({ top, behavior: 'instant' });
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  }, y);
}

async function mark(page) {
  const box = await page.locator('.tunnel-object').boundingBox();
  assert.ok(box && box.width > 0);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, size: box.width };
}

async function checkLanding(page, fragment, target) {
  await page.waitForFunction(
    ([id, slot]) => {
      const section = document.getElementById(id);
      const inset = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop);
      const margin = parseFloat(getComputedStyle(section).scrollMarginTop);
      const box = document.querySelector(slot).getBoundingClientRect();
      return (
        location.hash === '#' + id &&
        Math.abs(section.getBoundingClientRect().top - inset - margin) < 1.5 &&
        box.top >= document.querySelector('.td-header').getBoundingClientRect().bottom &&
        box.bottom <= innerHeight
      );
    },
    [fragment, target],
  );
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
  const icon = await mark(page);
  const slot = await page.locator(target).boundingBox();
  // Both artwork renderers put the visual center 4.4% of a canvas width above its midpoint.
  const dx = icon.x - slot.x - slot.width / 2;
  const dy = icon.y - icon.size * 0.044 - slot.y - slot.height / 2;
  assert.ok(Math.hypot(dx, dy) < 2, fragment + ' missed its focal point by ' + [dx, dy]);
  assert.ok(Math.abs(icon.size * 0.53 - slot.width) < 2, fragment + ' stopped mid-transition');
  assert.equal(await page.locator('.scene-nav [aria-current]').getAttribute('href'), '#' + fragment);
}

async function checkPorts(page) {
  const machine = page.locator('.machine code');
  const read = () => machine.allInnerTexts();
  const first = await read();
  assert.deepEqual(first, ['127.0.0.1:15432', '127.0.0.1:5432']);
  const heading = page.locator('#route-title');
  const before = await heading.boundingBox();
  await page.locator('.route-switch input[value=remote]').check();
  assert.deepEqual(await read(), ['127.0.0.1:3000', '127.0.0.1:8080']);
  assert.match(await page.locator('.route-explanation p:visible').innerText(), /8080/);
  const after = await heading.boundingBox();
  assert.ok(Math.abs(after.y - before.y) < 2, 'The forwarding switch moved its own controls');
  await page.keyboard.press('ArrowLeft');
  assert.deepEqual(await read(), first);
}

async function checkFallbacks(browser, live) {
  for (const javaScriptEnabled of [false, true]) {
    const context = await browser.newContext({
      javaScriptEnabled,
      viewport: { width: 390, height: 844 },
    });
    try {
      const { requests, errors } = live ? observeLive(context) : await mountBuild(context);
      if (javaScriptEnabled)
        await context.addInitScript(() => {
          const get = HTMLCanvasElement.prototype.getContext;
          HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
            return kind.startsWith('webgl') ? null : get.call(this, kind, ...args);
          };
        });
      const page = await context.newPage();
      await page.goto(roots.site + '/en-us/');
      await page.evaluate(() => document.fonts.ready);
      if (javaScriptEnabled) await page.locator('.home-story.in-flight').waitFor();
      else {
        assert.equal(await page.locator('.static-guides a:visible').count(), 4);
        assert.equal(await page.locator('.story button:visible').count(), 0);
      }
      const img = page.locator('.tunnel-glass img');
      await img.evaluate((el) => el.decode());
      assert.ok(await img.isVisible());
      assert.equal(await page.locator('.clip-strip a:visible').count(), 4);
      assert.equal(
        await page.locator('.clip-strip a').last().getAttribute('href'),
        '/media/encore-wide.mp4#t=40',
      );
      await page.locator('.route-switch').scrollIntoViewIfNeeded();
      await checkPorts(page);
      if (javaScriptEnabled) {
        await page.goto(roots.site + '/en-us/#extensions');
        const focus = (await page.locator('.prism-core').count()) ? '.prism-core' : '.junction';
        await checkLanding(page, 'extensions', focus);
      }
      assert.ok(await page.locator('.last-stage a[href="/en-us/download/"]').isVisible());
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
      assert.ok(requests.every((url) => !url.endsWith('.mp4')));
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
}

export async function checkJourney(page, browser, live, catalog) {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.setViewportSize({ width: 2048, height: 1001 });
  await page.goto(roots.site + '/zh-cn/');
  await page.evaluate(() => document.fonts.ready);
  await page.locator('.port-route.pinned').waitFor();
  const targets = await page.locator('.clip-strip a').evaluateAll((links) =>
    links.map((link) => {
      const { left, width, top, height } = link.getBoundingClientRect();
      const center = left + width / 2;
      return {
        x: center / innerWidth,
        usable: height >= 44 && link.contains(document.elementFromPoint(center, top + height / 2)),
      };
    }),
  );
  assert.equal(targets.length, 4);
  assert.equal(targets.filter((t) => t.x < 0.25 && t.usable).length, 2);
  assert.equal(targets.filter((t) => t.x > 0.75 && t.usable).length, 2);
  const start = await mark(page);
  const travel = await page.locator('#forwarding').evaluate((el) => {
    const pin = el.querySelector('.route-pin');
    return {
      y: el.getBoundingClientRect().top + scrollY - document.querySelector('.td-header').offsetHeight,
      length: el.offsetHeight - pin.offsetHeight,
    };
  });
  const local = travel.y + travel.length * 0.1;
  await seek(page, local);
  const left = await mark(page);
  await seek(page, travel.y + travel.length * 0.9);
  const right = await mark(page);
  assert.ok(left.x < start.x && right.x > start.x && right.size < start.size);
  await seek(page, local);
  assert.ok(Math.abs((await mark(page)).x - left.x) < 2);
  await page.locator('.scene-nav a[href="#forwarding"]').click();
  await checkLanding(page, 'forwarding', '.relay-core');
  await checkPorts(page);
  await checkLanding(page, 'forwarding', '.relay-core');
  await page.locator('.scene-nav a[href="#extensions"]').click();
  const palettes = page.locator('.studio-swatches input');
  const focus = (await palettes.count()) ? '.prism-core' : '.junction';
  await checkLanding(page, 'extensions', focus);
  await page.setViewportSize({ width: 1366, height: 640 });
  await checkLanding(page, 'extensions', focus);
  await page.setViewportSize({ width: 2048, height: 1001 });
  await checkLanding(page, 'extensions', focus);
  let palette;
  if ((await palettes.count()) > 1) {
    await palettes.last().check();
    palette = await palettes.last().inputValue();
  }
  const cards = page.locator('.plug-grid > a');
  assert.equal(await cards.count(), Math.min(3, catalog.ids.length));
  for (const link of await cards.all()) {
    const url = new URL(await link.getAttribute('href'));
    assert.equal(url.origin, roots.hub);
    assert.ok(catalog.ids.some((id) => url.pathname === '/zh-cn/plugins/' + id + '/'));
  }
  if ((await cards.count()) >= 2) {
    const run = await page.locator('.showcase.sequenced').evaluate((el) => {
      const frame = el.querySelector('.gallery-frame');
      return {
        start: el.getBoundingClientRect().top + scrollY - parseFloat(getComputedStyle(frame).top),
        distance: el.offsetHeight - frame.offsetHeight,
      };
    });
    for (let i = 0; i < (await cards.count()); i++) {
      await seek(page, run.start + (run.distance * (i + 0.68)) / (await cards.count()));
      const { x, width, y } = await cards.nth(i).boundingBox();
      const focus = await mark(page);
      assert.ok(
        focus.x >= x && focus.x <= x + width && focus.y < y,
        'The icon must point at the active preview',
      );
    }
    await page.locator('.gallery-skip').click();
  } else await page.locator('.scene-nav a[href="#start"]').click();
  await page.waitForFunction(
    () => document.querySelector('#start .cta').getBoundingClientRect().bottom <= innerHeight,
  );
  await page.waitForFunction(() => {
    const icon = document.querySelector('.tunnel-object').getBoundingClientRect();
    const dock = document.querySelector('.arrival-core').getBoundingClientRect();
    return (
      Math.abs(icon.x + icon.width / 2 - dock.x - dock.width / 2) < 2 &&
      icon.y + icon.height / 2 < dock.bottom
    );
  });
  if (palette) {
    assert.equal(await page.locator('[data-palette-name]').innerText(), palette);
    await page.locator('.studio-swatches').scrollIntoViewIfNeeded();
    assert.ok(await palettes.last().isChecked());
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.waitForFunction(
    () => !document.querySelector('.home-story.in-flight, .port-route.pinned, .showcase.sequenced'),
  );
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.locator('.home-story.in-flight').waitFor();
  await checkFallbacks(browser, live);
}
