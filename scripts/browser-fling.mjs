import assert from 'node:assert/strict';

async function checkRotation(page) {
  const portrait = page.viewportSize();
  const position = await page.evaluate(async () => {
    await document.fonts.ready;
    const story = document.querySelector('.story');
    const pin = document.querySelector('.story-pin');
    const start =
      scrollY + story.getBoundingClientRect().top - document.querySelector('.td-header').offsetHeight;
    scrollTo({ top: start + (story.offsetHeight - pin.offsetHeight) / 3, behavior: 'instant' });
    return scrollY;
  });
  await page.locator('#tab-files[aria-selected=true]').waitFor();
  await page.locator('[data-desktop=workbench][data-ready]').waitFor();
  await page.setViewportSize({ width: portrait.height, height: portrait.width });
  await page.locator('.story:not(.flowing)').waitFor();
  await page.setViewportSize(portrait);
  await page.locator('.story.flowing').waitFor();
  await page.waitForFunction((y) => Math.abs(scrollY - y) <= 2, position);
  await page.locator('#tab-files[aria-selected=true]').waitFor();

  // The explicit destination takes precedence over restoring the previous chapter.
  await page.locator('.skip-story').tap();
  await page.waitForFunction((y) => scrollY > y + 12, position);
  await page.setViewportSize({ width: portrait.height, height: portrait.width });
  await page.waitForFunction(() => {
    const section = document.querySelector('#extensions');
    const padding = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop);
    const margin = parseFloat(getComputedStyle(section).scrollMarginTop);
    return Math.abs(section.getBoundingClientRect().top - padding - margin) < 2;
  });
  await page.setViewportSize(portrait);
  await page.locator('.story.flowing').waitFor();
  await page.evaluate((top) => scrollTo({ top, behavior: 'instant' }), position);
  await page.locator('#tab-files[aria-selected=true]').waitFor();
}

async function fling(device, direction) {
  // Maintain the same input velocity even if rendering a preview takes several frames.
  let timestamp = Date.now() / 1000 - 0.15;
  const send = (type, y) =>
    device.send('Input.dispatchTouchEvent', {
      type,
      timestamp: (timestamp += 0.016),
      touchPoints: type === 'touchEnd' ? [] : [{ x: 190, y }],
    });
  const start = direction > 0 ? 590 : 200;
  await send('touchStart', start);
  for (let i = 1; i <= 5; i++) await send('touchMove', start - direction * i * 34);
  await send('touchEnd');
}

export async function checkFlingBeforeFonts(page, device, site) {
  const fonts = '**/_astro/*.woff2';
  const ready = Promise.withResolvers();
  await page.route(fonts, async (route) => {
    await ready.promise;
    await route.fallback();
  });
  try {
    await page.goto(site + '/zh-cn/', { waitUntil: 'domcontentloaded' });
    await page.locator('.port-route.pinned').waitFor();
    await page.locator('.story.flowing').waitFor();
    const position = await page.evaluate(() => {
      const target = document.querySelector('#extensions').getBoundingClientRect().top + scrollY;
      scrollTo({ top: target, behavior: 'instant' });
      return target;
    });
    assert.equal(await page.evaluate(() => document.fonts.status), 'loading');
    await fling(device, 1);
    // Force a fit change independent of the runner's fallback font metrics.
    // Unpinning either section would replace the chapter currently in view.
    await page.evaluate(() => {
      for (const selector of ['.route-scene', '.story-shell'])
        document.querySelector(selector).style.minHeight = '100svh';
    });
    ready.resolve();
    await page.waitForLoadState('load');
    await page.evaluate(() => document.fonts.ready);
    await page.waitForFunction(
      () => !document.querySelector('.home-story').hasAttribute('data-scroll-active'),
    );
    const after = await page.evaluate(() => ({
      y: scrollY,
      target: document.querySelector('#extensions').getBoundingClientRect().top + scrollY,
    }));
    assert.ok(after.y > position && Math.abs(after.target - position) < 2, JSON.stringify(after));
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    await page.locator('.port-route:not(.pinned)').waitFor();
    await page.locator('.story:not(.flowing)').waitFor();
  } finally {
    ready.resolve();
    await page.unroute(fonts);
  }
}

export async function checkFling(page, device, site) {
  await page.goto(site + '/zh-cn/');
  await page.locator('.story.flowing').waitFor();
  await checkRotation(page);
  await page.evaluate(() => {
    const geometry = () =>
      ['.landing', '.port-route', '.story', '.story-pin', '.home-plugins', '.last-stage'].map(
        (s) => document.querySelector(s).offsetHeight,
      );
    const descriptor = Object.getOwnPropertyDescriptor(window, 'innerHeight');
    let heights;
    window.__startFling = (simulateToolbar) => {
      heights = simulateToolbar ? [660, 630, 690, innerHeight] : [];
      window.__fling = { layout: geometry(), writes: [], frames: [], lifted: null, end: null };
    };
    for (const [object, method] of [
      [window, 'scrollTo'],
      [Element.prototype, 'scrollIntoView'],
    ]) {
      const original = object[method];
      object[method] = function (...args) {
        window.__fling?.writes.push([method, scrollY, args[0]?.top]);
        return original.apply(this, args);
      };
    }
    addEventListener('touchend', () => (window.__fling.lifted = scrollY), { passive: true });
    addEventListener('resize', () => {
      const trace = window.__fling;
      if (trace?.lifted != null)
        trace.frames.push({ height: innerHeight, y: scrollY, layout: geometry() });
    });
    addEventListener(
      'scroll',
      () => {
        if (window.__fling?.lifted == null || !heights.length) return;
        const height = heights.shift();
        Object.defineProperty(
          window,
          'innerHeight',
          heights.length ? { configurable: true, value: height } : descriptor,
        );
        dispatchEvent(new Event('resize'));
      },
      { passive: true },
    );
    document.addEventListener('scrollend', () => {
      const trace = window.__fling;
      if (trace?.lifted != null && trace.end === null) trace.end = scrollY;
    });
  });
  const portrait = page.viewportSize();
  for (const direction of [1, -1]) {
    // First change only the visible window. On the reverse fling resize the layout
    // viewport too, as embedded browsers can do while revealing their controls.
    await page.evaluate((simulate) => window.__startFling(simulate), direction > 0);
    await fling(device, direction);
    if (direction < 0) await page.setViewportSize({ width: portrait.width, height: 630 });
    await page.waitForFunction(() => window.__fling.end !== null || window.__fling.writes.length);
    await page.waitForFunction(
      () => !document.querySelector('.home-story').hasAttribute('data-scroll-active'),
    );
    const trace = await page.evaluate(() => {
      const result = { ...window.__fling, final: scrollY };
      delete window.__fling;
      return result;
    });
    const details = JSON.stringify(trace);
    assert.deepEqual(trace.writes, [], 'Script interrupted a fling ' + details);
    assert.ok((trace.end - trace.lifted) * direction > 0, 'Expected native momentum ' + details);
    assert.ok(Math.abs(trace.final - trace.end) <= 3, details);
    assert.ok(
      trace.frames.some((frame) => frame.height === 630),
      'Missing toolbar resize ' + details,
    );
    let previous = trace.lifted;
    for (const frame of trace.frames) {
      assert.deepEqual(frame.layout, trace.layout, details);
      assert.ok((frame.y - previous) * direction >= 0, 'Fling reversed ' + details);
      previous = frame.y;
    }
    assert.ok((trace.end - previous) * direction >= 0, details);
  }
  // Persistent height changes are safe to apply once the reader is back
  // above the sticky sections. Normal resizes must still work after a fling.
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
  await page.locator('.story:not(.flowing)').waitFor();
  await page.setViewportSize(portrait);
  await page.locator('.story.flowing').waitFor();
}
