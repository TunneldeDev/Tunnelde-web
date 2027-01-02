import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { AxeBuilder } from '@axe-core/playwright';
import { mountBuild, roots } from './browser-fixture.mjs';

const output = process.env.TD_GUIDED_SCROLL_RESULTS;
const shot = (page, name) => output && page.screenshot({ path: join(output, name + '.png') });
const top = (page) => page.evaluate(() => scrollY);
const jump = (page, y) => page.evaluate((top) => scrollTo({ top, behavior: 'instant' }), y);
const button = (page) => page.locator('[data-tour-control]');
const state = (page, value) => page.locator('[data-tour-control][data-state=' + value + ']');

async function checkMobileNavigation(page) {
  const navigation = await button(page).evaluate((el) => {
    const bar = el.closest('.td-bar').getBoundingClientRect();
    const menu = document.querySelector('#td-menu').getBoundingClientRect();
    const brand = document.querySelector('.td-brand').getBoundingClientRect();
    const control = el.getBoundingClientRect();
    return {
      barRight: bar.right,
      menuRight: menu.right,
      brandRight: brand.right,
      controlLeft: control.left,
      controlWidth: control.width,
      controlHeight: control.height,
      overflow: document.documentElement.scrollWidth - innerWidth,
    };
  });
  assert.ok(
    navigation.menuRight <= navigation.barRight + 1 &&
      navigation.controlLeft >= navigation.brandRight &&
      navigation.controlWidth >= 44 &&
      navigation.controlHeight >= 44 &&
      navigation.overflow <= 0,
    JSON.stringify(navigation),
  );
  return navigation;
}

async function stableScroll(page, time = 440) {
  // Observe a full interval, including the workbench's native scroll-end snap.
  assert.ok(
    await page.evaluate(async (time) => {
      const y = scrollY;
      await new Promise((resolve) => setTimeout(resolve, time));
      return scrollY === y;
    }, time),
    'The page moved while the tour was stopped',
  );
}

async function sampleHero(page, time) {
  return page.evaluate(async (duration) => {
    const emblem = document.querySelector('.tunnel-object');
    const first = emblem.style.transform;
    let writes = 0;
    const observer = new MutationObserver(() => writes++);
    observer.observe(emblem, { attributes: true, attributeFilter: ['style'] });
    await new Promise((resolve) => setTimeout(resolve, duration));
    observer.disconnect();
    return { first, last: emblem.style.transform, writes, duration };
  }, time);
}

async function recordStops(page) {
  await page.evaluate(() => {
    const control = document.querySelector('[data-tour-control]');
    const data = [];
    window.guidedStops = data;
    let previous = control.style.getPropertyValue('--tour-progress');
    const observer = new MutationObserver(() => {
      const progress = control.style.getPropertyValue('--tour-progress');
      if (progress === previous || progress === '0%') return;
      previous = progress;
      const before = performance.now();
      const y = scrollY;
      setTimeout(() => {
        const bounds = (selector) => {
          const rect = document.querySelector(selector)?.getBoundingClientRect();
          return rect && [Math.round(rect.top), Math.round(rect.bottom)];
        };
        const icon = document.querySelector('.tunnel-object').getBoundingClientRect();
        const studio = document.querySelector('.studio-scene');
        const error = (selector) => {
          const slot = document.querySelector(selector)?.getBoundingClientRect();
          return (
            slot &&
            Math.hypot(
              icon.left + icon.width / 2 - slot.left - slot.width / 2,
              icon.top + icon.height / 2 - icon.width * 0.044 - slot.top - slot.height / 2,
              icon.width * 0.53 - slot.width,
            )
          );
        };
        data.push({
          time: Math.round(before),
          y,
          settledY: scrollY,
          chapter: document.querySelector('.story [aria-selected=true]')?.id,
          header: bounds('.td-header'),
          relay: bounds('.relay-core'),
          relayError: error('.relay-core'),
          paletteError: error('.prism-core'),
          paletteProgress: studio && Number(getComputedStyle(studio).getPropertyValue('--refract')),
          workbench: bounds('.demo-window'),
          palette: bounds('.prism-core'),
          plugins: [...document.querySelectorAll('.plug-grid > a')].map((el) => [
            Math.round(el.getBoundingClientRect().top),
            Math.round(el.getBoundingClientRect().bottom),
          ]),
          closing: bounds('.closing-copy'),
          landed: document.querySelector('.last-stage').hasAttribute('data-arrived'),
        });
      }, 650);
    });
    observer.observe(control, { attributes: true, attributeFilter: ['style'] });
  });
}

async function completeTour(page, start, name) {
  const routeMidpoint = await page.evaluate(async () => {
    await document.fonts.ready;
    const route = document.querySelector('.port-route');
    const span = route.offsetHeight - document.querySelector('.route-pin').offsetHeight;
    const start = route.getBoundingClientRect().top + scrollY;
    const header = document.querySelector('.td-header').offsetHeight;
    return span > 1 ? Math.round(start - header + span * 0.5) : null;
  });
  await recordStops(page);
  const before = Date.now();
  await start.click();
  await state(page, 'running').waitFor();
  if (output) {
    for (const [index, checkpoint] of [
      [1, 'relay'],
      [3, 'workbench'],
      [6, 'palette'],
      [8, 'plugins'],
    ]) {
      await page.waitForFunction((count) => window.guidedStops.length >= count, index, {
        timeout: 65000,
      });
      await shot(page, name + '-' + checkpoint);
    }
  }
  await state(page, 'complete').waitFor({ timeout: 65000 });
  const elapsed = Date.now() - before;
  const stops = await page.evaluate(() => window.guidedStops);
  const paletteCount = await page.locator('.prism-core').count();
  const count = 6 + paletteCount + (await page.locator('.plug-grid > a').count());
  assert.equal(stops.length, count);
  assert.ok(
    stops.every(
      ({ y, settledY }, i) => Math.abs(y - settledY) <= 1 && (i === 0 || y >= stops[i - 1].y),
    ),
  );
  assert.deepEqual(
    stops.slice(1, 5).map((stop) => stop.chapter),
    ['tab-ssh-terminal', 'tab-files', 'tab-monitor', 'tab-plugins'],
  );
  const inView = ([top, bottom], { header }) => bottom > header[1] && top < page.viewportSize().height;
  assert.ok(inView(stops[0].relay, stops[0]) && stops[0].relayError < 2, JSON.stringify(stops[0]));
  if (routeMidpoint !== null) assert.ok(Math.abs(stops[0].y - routeMidpoint) <= 1);
  assert.ok(stops.slice(1, 5).every((stop) => inView(stop.workbench, stop)));
  if (paletteCount)
    assert.ok(
      inView(stops[5].palette, stops[5]) && stops[5].paletteError < 2 && stops[5].paletteProgress === 1,
      JSON.stringify(stops[5]),
    );
  assert.ok(stops.slice(5 + paletteCount, -1).every((stop, i) => inView(stop.plugins[i], stop)));
  const last = stops.at(-1);
  assert.ok(inView(last.closing, last) && last.landed, JSON.stringify(last));
  await shot(page, name + '-arrival');
  await stableScroll(page);
  return { elapsed, routeMidpoint, stops };
}

export async function checkGuidedScroll(browser) {
  if (output) await mkdir(output, { recursive: true });
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const phone = await browser.newContext({
    viewport: { width: 320, height: 568 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
  });
  try {
    const desktopBuild = await mountBuild(desktop);
    const mobileBuild = await mountBuild(phone);
    const page = await desktop.newPage();
    await page.goto(roots.site + '/en-us/');
    const start = page.getByRole('button', { name: 'Start guided tour' });
    await start.waitFor();
    await page.locator('.tunnel:not([data-resting])').waitFor({ state: 'attached' });
    await page.waitForTimeout(5200);
    await shot(page, 'desktop-dark-hero');
    const idle = await sampleHero(page, 950);
    await shot(page, 'desktop-dark-hero-later');
    assert.notEqual(idle.first, idle.last);
    assert.ok(idle.writes > 10 && idle.writes <= 37, JSON.stringify(idle));
    assert.equal(await top(page), 0);
    await page.getByRole('button', { name: 'Pause hero motion' }).click();
    await page.waitForTimeout(850);
    const paused = await sampleHero(page, 480);
    assert.equal(paused.writes, 0);
    await page.getByRole('button', { name: 'Resume hero motion' }).press('Enter');
    assert.ok((await sampleHero(page, 440)).writes > 4);

    await start.press('Enter');
    await state(page, 'running').waitFor();
    assert.ok(await button(page).evaluate((el) => el === document.activeElement));
    await page.waitForFunction(() => scrollY > 65);
    await page.keyboard.press('Space');
    await state(page, 'paused').waitFor();
    await stableScroll(page);
    await page.keyboard.press('Enter');
    await state(page, 'running').waitFor();
    await page.mouse.wheel(0, 400);
    await state(page, 'paused').waitFor();
    await page.waitForFunction(() => scrollY > 300);
    await jump(page, 0);
    await button(page).click();
    await state(page, 'running').waitFor();
    await page.evaluate(() => document.querySelector('#film').showModal());
    await state(page, 'paused').waitFor();
    await stableScroll(page);
    await page.evaluate(() => document.querySelector('#film').close());
    await stableScroll(page);
    await button(page).click();
    await state(page, 'running').waitFor();
    const background = await desktop.newPage();
    await background.goto('about:blank');
    await background.bringToFront();
    const hidden = await page.evaluate(() => document.hidden);
    if (!hidden) {
      // Some headless builds keep all tabs visible. Exercise the visibility
      // handler in that case without leaving the production document hidden.
      await page.evaluate(() => {
        Object.defineProperty(document, 'hidden', { configurable: true, value: true });
        document.dispatchEvent(new Event('visibilitychange'));
      });
    }
    await state(page, 'paused').waitFor();
    await background.close();
    await page.bringToFront();
    await page.evaluate(() => {
      delete document.hidden;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await stableScroll(page);
    await button(page).click();
    await state(page, 'running').waitFor();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.waitForFunction(
      () =>
        matchMedia('(prefers-reduced-motion: reduce)').matches &&
        document.querySelector('[data-tour-control]').hidden &&
        document.querySelector('[data-ambient-control]').hidden &&
        !document.querySelector('.home-story').classList.contains('in-flight'),
      null,
      { polling: 50 },
    );
    await button(page).waitFor({ state: 'hidden' });
    await page.locator('.scroll-cue').waitFor();
    // Removing sticky layouts can adjust native scroll anchoring on this frame.
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    await stableScroll(page);
    assert.equal((await sampleHero(page, 400)).writes, 0);
    assert.equal(await page.locator('[data-tour-start]').isVisible(), false);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await state(page, 'paused').waitFor();
    await page.goto(roots.site + '/zh-cn/');
    const desktopTour = await completeTour(
      page,
      page.getByRole('button', { name: '开始导览', exact: true }),
      'desktop',
    );
    const offscreen = await sampleHero(page, 600);
    assert.equal(offscreen.writes, 0);
    await button(page).press('Enter');
    await state(page, 'running').waitFor();
    assert.ok((await top(page)) < 200, 'Replay should return to the opener');
    await page.keyboard.press('Escape');
    await state(page, 'paused').waitFor();

    const mobile = await phone.newPage();
    await mobile.goto(roots.site + '/fr-fr/');
    await mobile.locator('#td-theme').tap();
    await mobile.locator('[data-theme-choice=light]').tap();
    const mobileStart = mobile.getByRole('button', { name: 'Lancer la visite guidée' });
    await mobileStart.waitFor();
    await mobile.evaluate(() => document.fonts.ready);
    assert.ok(
      await mobileStart.evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight),
      'The mobile tour entry must be visible on the opening screen',
    );
    await shot(mobile, 'phone-light-hero');
    await mobileStart.tap();
    await mobile.waitForFunction(() => scrollY > 45);
    await mobile.touchscreen.tap(160, 410);
    await state(mobile, 'paused').waitFor();
    await stableScroll(mobile);
    const navigation = await checkMobileNavigation(mobile);
    await shot(mobile, 'phone-light-paused');
    await jump(mobile, 0);
    await mobile.reload();
    await mobileStart.waitFor();
    const { violations } = await new AxeBuilder({ page: mobile }).analyze();
    assert.deepEqual(
      violations.filter(({ impact }) => ['serious', 'critical'].includes(impact)).map(({ id }) => id),
      [],
    );
    const mobileTour = await completeTour(mobile, mobileStart, 'phone');
    await mobile.setViewportSize({ width: 390, height: 844 });
    await mobile.goto(roots.site + '/zh-tw/');
    await mobile.locator('[data-tour-start]').press('Enter');
    await state(mobile, 'running').waitFor();
    await mobile.evaluate(() => document.fonts.ready);
    const mobileNavigationTraditionalChinese = await checkMobileNavigation(mobile);
    assert.deepEqual([...desktopBuild.errors, ...mobileBuild.errors], []);
    if (output) {
      const data = {
        idle,
        paused,
        offscreen,
        realBackgroundVisibility: hidden,
        desktopTour,
        mobileTour,
        mobileNavigation: navigation,
        mobileNavigationTraditionalChinese,
      };
      await writeFile(join(output, 'measurements.json'), JSON.stringify(data, null, 2) + '\n');
    }
  } finally {
    await Promise.all([desktop.close(), phone.close()]);
  }
}
