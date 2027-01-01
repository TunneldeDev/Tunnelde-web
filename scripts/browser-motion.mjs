import assert from 'node:assert/strict';

async function geometry(page) {
  return page.locator('.story').evaluate(async (section) => {
    await document.fonts.ready;
    const pin = section.querySelector('.story-pin');
    const header = document.querySelector('.td-header').getBoundingClientRect().height;
    return {
      start: section.getBoundingClientRect().top + window.scrollY - header,
      distance: (section.offsetHeight - pin.offsetHeight) / 3,
      header,
    };
  });
}

async function settled(page, index) {
  const ready = (i) => {
    const scenes = [...document.querySelectorAll('.demo-scene')];
    return (
      document.querySelectorAll('[role=tab]')[i]?.getAttribute('aria-selected') === 'true' &&
      scenes.every(
        (scene, n) => getComputedStyle(scene).visibility === (i === n ? 'visible' : 'hidden'),
      )
    );
  };
  try {
    await page.waitForFunction(ready, index);
  } catch {
    const state = await page.evaluate(
      (i) => ({
        selected: [...document.querySelectorAll('[role=tab]')].findIndex(
          (tab) => tab.getAttribute('aria-selected') === 'true',
        ),
        visibility: [...document.querySelectorAll('.demo-scene')].map(
          (scene) => getComputedStyle(scene).visibility,
        ),
        scroll: window.scrollY,
        expected: i,
      }),
      index,
    );
    throw new Error('Scene did not settle: ' + JSON.stringify(state));
  }
  const panel = page.locator('.story [role=tabpanel]:not([inert])');
  assert.equal(await panel.count(), 1);
  assert.equal(
    await panel.getAttribute('id'),
    await page.locator('.story [aria-selected=true]').getAttribute('aria-controls'),
  );
}

async function scroll(page, y) {
  await page.evaluate((top) => scrollTo({ top, behavior: 'instant' }), y);
}

export async function checkMotion(page, home) {
  for (const [width, height, lang] of [
    [1360, 840, 'zh-cn'],
    [390, 844, 'en-us'],
  ]) {
    await page.setViewportSize({ width, height });
    await page.goto(home + '/' + lang + '/');
    await page.locator('.story.flowing').waitFor();
    const { start, distance, header } = await geometry(page);
    assert.ok(distance > 100 && start > 100);
    if (width > 900) {
      const mark = page.locator('.tunnel-object');
      const base = await mark.evaluate((el) => el.style.transform);
      await page.mouse.move(width * 0.83, 290);
      await page.waitForFunction(
        (value) => document.querySelector('.tunnel-object').style.transform !== value,
        base,
      );
    }
    await scroll(page, start * 0.58);
    await page.waitForFunction(() => {
      const model = document.querySelector('.tunnel-object');
      return model.getBoundingClientRect().width < model.parentElement.offsetWidth * 0.6;
    });
    await scroll(page, 0);
    await page.locator('.scroll-cue').click();
    // Capture the first arrival without waiting for scrollend. A reader can
    // take over as soon as the workbench appears to have landed.
    const arrival = await page.waitForFunction(
      (y) => Math.abs(scrollY - y) < 2 && { y: scrollY },
      start,
    );
    await settled(page, 0);
    const box = await page.locator('.demo-window').boundingBox();
    await scroll(page, start + 0.5 * distance);
    await settled(page, 1);
    assert.equal((await arrival.jsonValue()).y, Math.round(start), 'Workbench anchor still moving');
    assert.equal(
      await page.evaluate(() => scrollY),
      Math.round(start + 0.5 * distance),
      'Anchor scroll displaced the SFTP midpoint',
    );
    const pin = await page.locator('.story-pin').boundingBox();
    assert.ok(Math.abs(pin.y - header) < 1 && pin.y + pin.height <= height + 1);
    const files = await page.locator('.demo-window').boundingBox();
    assert.ok(Math.abs(box.y - files.y) < 2, 'Scene changed window position');
    await scroll(page, start + 0.81 * distance);
    await page.waitForFunction((y) => Math.abs(scrollY - y) < 2, start + distance);
    await page.waitForFunction(
      () => document.querySelector('.transfer svg:last-child').style.opacity === '1',
    );

    const tabs = page.locator('.story [role=tab]');
    await page.locator('.story-replay').click();
    await page.locator('.story-replay[data-playing]').waitFor();
    await scroll(page, start + 0.66 * distance);
    await page.waitForFunction(
      () =>
        !document.querySelector('.story-replay[data-playing]') &&
        document.querySelector('.transfer svg:last-child').style.opacity === '0',
    );
    await tabs.last().click();
    await settled(page, 3);
    await page.waitForFunction((y) => Math.abs(scrollY - y) < 2, start + 3 * distance);
    if (width > 900) {
      await page.setViewportSize({ width, height: 625 });
      await page.waitForFunction(() => !document.querySelector('.story').classList.contains('flowing'));
      await page.setViewportSize({ width, height });
      await page.locator('.story.flowing').waitFor();
      await settled(page, 3);
      const restored = await geometry(page);
      await page.waitForFunction(
        (y) => Math.abs(scrollY - y) < 2,
        restored.start + 3 * restored.distance,
      );
    }
    await page.keyboard.press('ArrowLeft');
    await settled(page, 2);
    await page.waitForFunction((y) => Math.abs(scrollY - y) < 2, start + 2 * distance);
    await page.waitForFunction(() => document.querySelector('.chart-marker').style.opacity === '1');
    const chart = page.locator('.demo-chart svg').first();
    await chart.hover({ position: { x: 4, y: 8 } });
    assert.notEqual(await page.locator('.demo-chart strong').first().textContent(), '86%');
    await page.locator('.story-zoom').click();
    await page.waitForFunction(
      () => document.querySelector('#zoom img:not([hidden])')?.naturalWidth > 0,
    );
    await page.locator('.zoom-resize').click();
    assert.ok(await page.locator('.zoom-view').evaluate((el) => el.scrollWidth > el.clientWidth));
    await page.keyboard.press('Escape');
    await page.locator('#zoom').waitFor({ state: 'hidden' });
    await scroll(page, start + 1.16 * distance);
    await page.waitForFunction((y) => Math.abs(scrollY - y) < 2, start + distance);
    await settled(page, 1);
    await page.locator('.skip-story').click();
    await page.waitForFunction(
      () => document.querySelector('#extensions h2').getBoundingClientRect().top < innerHeight * 0.7,
    );
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await scroll(page, 0);
  await page.waitForFunction(() => {
    const model = document.querySelector('.tunnel-object');
    return !model.style.transform && getComputedStyle(model).opacity === '1';
  });
  await page.goto(home + '/zh-cn/');
  await page.locator('.story-rail').scrollIntoViewIfNeeded();
  assert.equal((await geometry(page)).distance, 0);
  await page.locator('.story-rail button').last().click();
  await settled(page, 3);
  assert.equal(await page.locator('.tunnel-object').evaluate((el) => el.style.transform), '');
  await scroll(page, 0);
  await page.waitForFunction(
    () => getComputedStyle(document.querySelector('.tunnel-object')).opacity === '1',
  );
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.setViewportSize({ width: 320, height: 568 });
  await page.waitForFunction(() => !document.querySelector('.story').classList.contains('flowing'));
  await page.locator('.story-rail button').first().click();
  await settled(page, 0);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
}
