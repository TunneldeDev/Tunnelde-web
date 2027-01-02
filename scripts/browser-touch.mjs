import { checkVersionMenu } from './browser-library.mjs';
import { rendered, transferred, inspectPlots } from './browser-desktop.mjs';
import assert from 'node:assert/strict';
import { mountBuild, observeLive, roots } from './browser-fixture.mjs';
import { checkFling, checkFlingBeforeFonts } from './browser-fling.mjs';

async function checkCompactMenus(page) {
  await page.goto(roots.docs + '/de-de/guide/terminal/');
  await page.evaluate(() => document.fonts.ready);
  for (const [width, height] of [
    [320, 568],
    [568, 320],
  ]) {
    await page.setViewportSize({ width, height });
    await page.waitForFunction(
      ([w, h]) =>
        innerWidth === w &&
        innerHeight === h &&
        visualViewport.width === w &&
        visualViewport.height === h,
      [width, height],
    );
    for (const [control, panel] of [
      ['#td-lang', '#td-languages'],
      ['#td-theme', '#td-theme + .td-options'],
      ['#td-menu', '#td-links'],
      ['#doc-menu', '#doc-tree'],
      ['.doc-version summary', '.doc-version div'],
    ]) {
      await page.locator(control).tap();
      const menu = page.locator(panel);
      await menu.waitFor();
      const geometry = await menu.evaluate(async (el) => {
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
        const { x, y, width, height, right, bottom } = el.getBoundingClientRect();
        const hit = document.elementFromPoint(x + width / 2, y + height / 2);
        return {
          x,
          y,
          right,
          bottom,
          overflow: el.scrollWidth - el.clientWidth,
          hit: el.contains(hit),
        };
      });
      assert.ok(
        geometry.x >= 0 &&
          geometry.y >= 0 &&
          geometry.right <= width + 1 &&
          geometry.bottom <= height + 1 &&
          geometry.overflow <= 1 &&
          geometry.hit,
        panel + ' at ' + width + '×' + height + ' ' + JSON.stringify(geometry),
      );
      // A bounded list must still scroll to the last choice on a short screen.
      await menu.locator('a:visible, button:visible').last().tap({ trial: true });
      await page.keyboard.press('Escape');
      await menu.waitFor({ state: 'hidden' });
    }
  }
}

export async function checkTouch(browser, live) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    locale: 'zh-CN',
  });
  const { errors } = live ? observeLive(context) : await mountBuild(context);
  const page = await context.newPage();
  page.setDefaultTimeout(live ? 45000 : 9000);
  const device = await context.newCDPSession(page);
  async function drag(selector, dx, dy, hold = false) {
    const { x, y, width, height } =
      typeof selector === 'string' ? await page.locator(selector).first().boundingBox() : selector;
    const start = { x: x + width * (dx < 0 ? 0.75 : 0.25), y: y + height * 0.55 };
    const send = (type, t) =>
      device.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: type === 'touchEnd' ? [] : [{ x: start.x + t * dx, y: start.y + t * dy }],
      });
    await send('touchStart', 0);
    for (let i = 1; i <= 8; i++) await send('touchMove', i / 8);
    // End the gesture at rest so platform fling velocity cannot carry the
    // page past the magnetic range under test or into the next scenario.
    if (hold) await page.waitForTimeout(180);
    await send('touchEnd', 1);
  }
  async function checkNativeTouchDoesNotSnap() {
    const metrics = await page.evaluate(() => {
      const story = document.querySelector('.story');
      const header = document.querySelector('.td-header');
      const pin = document.querySelector('.story-pin');
      return {
        start: scrollY + story.getBoundingClientRect().top - header.offsetHeight,
        distance: (story.offsetHeight - pin.offsetHeight) / 3,
      };
    });
    await page.evaluate((top) => scrollTo({ top, behavior: 'instant' }), metrics.start);
    await page.waitForFunction((top) => Math.abs(scrollY - top) < 2, metrics.start);
    await page.evaluate(() => {
      window.__touchTrace = [];
      for (const type of ['touchend', 'scrollend'])
        addEventListener(type, () => window.__touchTrace.push({ type, y: scrollY }), { passive: true });
    });
    // Stop inside the magnetic range of the first chapter. A native touch
    // release must remain there instead of starting a second smooth scroll.
    await drag('.demo-window', 0, -Math.round(metrics.distance * 0.8), true);
    await page.waitForFunction(() => {
      const trace = window.__touchTrace;
      const lift = trace.findIndex(({ type }) => type === 'touchend');
      return lift >= 0 && trace.slice(lift).some(({ type }) => type === 'scrollend');
    });
    await page.waitForTimeout(400);
    const trace = await page.evaluate(() => window.__touchTrace);
    const finalY = await page.evaluate(() => scrollY);
    const touchEnd = trace.findIndex(({ type }) => type === 'touchend');
    const scrollEnds = trace.slice(Math.max(0, touchEnd)).filter(({ type }) => type === 'scrollend');
    const progress = (finalY - metrics.start) / metrics.distance;
    assert.ok(progress > 0.73 && progress < 0.95, JSON.stringify({ progress, trace }));
    // Chromium may report the same native settling event more than once.
    assert.ok(
      scrollEnds.every(({ y }) => Math.abs(y - finalY) <= 3),
      'Touch scrolling moved after native scrollend ' + JSON.stringify({ trace, finalY }),
    );
    await page.evaluate((top) => scrollTo({ top, behavior: 'instant' }), metrics.start);
    await page.waitForFunction((top) => Math.abs(scrollY - top) < 2, metrics.start);
    await page.locator('#tab-ssh-terminal[aria-selected=true]').waitFor();
  }
  try {
    if (!live) await checkFlingBeforeFonts(page, device, roots.site);
    await checkFling(page, device, roots.site);
    await page.goto(roots.site + '/zh-cn/');
    await page.locator('.story.flowing').waitFor();
    await page.locator('.scroll-cue').tap();
    await page.waitForFunction(
      () =>
        Math.abs(
          document.querySelector('.story').getBoundingClientRect().top -
            document.querySelector('.td-header').offsetHeight,
        ) < 2,
    );
    await checkNativeTouchDoesNotSnap();
    await rendered(page, 0);
    await drag('.demo-window', -117, 6);
    await page.locator('#tab-files[aria-selected=true]').waitFor();
    await transferred(page);
    await page.locator('.story-replay').tap();
    await transferred(page, false);
    await transferred(page);
    await drag('.demo-window', -130, 0);
    await page.locator('#tab-monitor[aria-selected=true]').waitFor();
    await rendered(page, 2);
    await inspectPlots(page, (boxes) => drag(boxes.at(-1), -75, 3));
    assert.equal(await page.locator('#tab-monitor').getAttribute('aria-selected'), 'true');
    const top = await page.evaluate(() => scrollY);
    await drag('.demo-window', 4, -80);
    await page.waitForFunction((y) => scrollY > y + 20, top);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto(roots.site + '/en-us/');
    await page.locator('.story-rail').scrollIntoViewIfNeeded();
    await page.locator('.demo-window').scrollIntoViewIfNeeded();
    assert.equal(await page.locator('.story-replay').isVisible(), false);
    await drag('.demo-window', -108, 2);
    await page.locator('#tab-files[aria-selected=true]').waitFor();
    await drag('.demo-window', 104, 3);
    await page.locator('#tab-ssh-terminal[aria-selected=true]').waitFor();
    assert.equal(await page.locator('.demo-canvas').evaluate((el) => el.style.translate), '');
    await checkVersionMenu(page, roots.docs, 'tap');
    await checkCompactMenus(page);
    assert.deepEqual(errors, []);
  } catch (error) {
    await page.screenshot({ path: 'test-results/touch.png' }).catch(() => {});
    throw error;
  } finally {
    await context.close();
  }
}
