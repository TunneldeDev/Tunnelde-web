import assert from 'node:assert/strict';
import { mountBuild, observeLive, roots } from './browser-fixture.mjs';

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
  async function drag(selector, dx, dy) {
    const { x, y, width, height } = await page.locator(selector).first().boundingBox();
    const start = { x: x + width * (dx < 0 ? 0.75 : 0.25), y: y + height * 0.55 };
    const send = (type, t) =>
      device.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: type === 'touchEnd' ? [] : [{ x: start.x + t * dx, y: start.y + t * dy }],
      });
    await send('touchStart', 0);
    for (let i = 1; i <= 8; i++) await send('touchMove', i / 8);
    await send('touchEnd', 1);
  }
  try {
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
    assert.ok(
      await page
        .locator('.console-scene')
        .evaluate((el) => parseFloat(getComputedStyle(el).fontSize) >= 12),
    );
    await drag('.demo-window', -117, 6);
    await page.locator('#tab-files[aria-selected=true]').waitFor();
    await page.waitForFunction(
      () => document.querySelector('.transfer svg:last-child').style.opacity === '1',
    );
    await page.locator('.story-replay').tap();
    await page.waitForFunction(
      () => document.querySelector('.transfer svg:last-child').style.opacity === '0',
    );
    await page.waitForFunction(
      () => document.querySelector('.transfer svg:last-child').style.opacity === '1',
    );
    await drag('.demo-window', -130, 0);
    await page.locator('#tab-monitor[aria-selected=true]').waitFor();
    await page.waitForFunction(() => document.querySelector('.chart-marker').style.opacity === '1');
    const read = () => page.locator('.demo-chart strong').allTextContents();
    const before = await read();
    await drag('.demo-chart:nth-child(4) svg', -75, 3);
    const after = await read();
    assert.ok(
      after.every((value, i) => value !== before[i]),
      JSON.stringify({ before, after }),
    );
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
    assert.deepEqual(errors, []);
  } catch (error) {
    await page.screenshot({ path: 'test-results/touch.png' }).catch(() => {});
    throw error;
  } finally {
    await context.close();
  }
}
