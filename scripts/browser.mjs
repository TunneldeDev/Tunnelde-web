import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { AxeBuilder } from '@axe-core/playwright';
import releases from '../packages/content/releases.json' with { type: 'json' };
import { mountBuild, observeLive, roots } from './browser-fixture.mjs';
import { checkDeployment } from './browser-live.mjs';
import { checkLanguages } from './browser-languages.mjs';
import { checkJourney } from './browser-journey.mjs';
import { checkMotion } from './browser-motion.mjs';
import { checkGuidedScroll } from './browser-guided-scroll.mjs';
import { checkWheelScroll } from './browser-wheel-scroll.mjs';
import { checkTouch } from './browser-touch.mjs';
import { checkLibrary, catalogFixture } from './browser-library.mjs';

async function checkFilm(page, requests) {
  await page.goto(roots.site + '/');
  await page.waitForURL(roots.site + '/zh-cn/');
  assert.ok(
    !requests.some((url) => url.endsWith('.mp4')),
    'The landing page downloaded a film before play',
  );
  const artwork = page.locator('.tunnel-glass img');
  const selected = await artwork.evaluate(async (img) => {
    await img.decode();
    return img.currentSrc;
  });
  assert.deepEqual(
    requests.filter((url) => new URL(url).pathname.startsWith('/media/tunnel-')),
    [selected],
    'Load a single responsive hero image before playback',
  );
  const film = page.locator('#encore');
  await page.locator('[data-film=""]').click();
  await page.waitForFunction(() => {
    const video = document.querySelector('video');
    return !video.paused && video.currentTime > 0 && video.videoWidth === 1920;
  });
  await page.locator('[data-seek="61"]').click();
  await page.waitForFunction(() => document.querySelector('video').currentTime >= 61);
  await page.locator('#film-subtitles').selectOption('en');
  await film.evaluate((video) => video.pause());
  const time = await film.evaluate((video) => video.currentTime);
  await page.locator('[data-shape=tall]').click();
  await page.waitForFunction((t) => {
    const video = document.querySelector('video');
    return (
      video.paused &&
      video.videoHeight === 1440 &&
      Math.abs(video.currentTime - t) < 0.3 &&
      [...video.textTracks].some(
        (track) => track.language === 'en' && track.mode === 'showing' && track.cues?.length,
      )
    );
  }, time);
  await page.keyboard.press('Escape');
  await page.locator('#film').waitFor({ state: 'hidden' });
  assert.ok(await film.evaluate((el) => el.paused));
  await page.locator('[data-film=""]').click();
  await page.waitForFunction(
    (t) => document.querySelector('video').currentTime >= t && !document.querySelector('video').paused,
    time,
  );
  // Reopen in the same task, before the browser delivers the first close event.
  const reopened = await page.evaluate(async () => {
    const dialog = document.querySelector('#film');
    const video = dialog.querySelector('video');
    const closed = new Promise((resolve) => dialog.addEventListener('close', resolve, { once: true }));
    document.querySelector('#film-exit').click();
    const stopped = video.paused && !document.documentElement.classList.contains('td-playing');
    document.querySelector('[data-film=""]').click();
    await closed;
    return {
      stopped,
      playing: dialog.open && !video.paused,
      locked: document.documentElement.classList.contains('td-playing'),
      time: video.currentTime,
    };
  });
  assert.ok(reopened.stopped && reopened.playing && reopened.locked, JSON.stringify(reopened));
  assert.ok(reopened.time >= time - 0.3, 'The reopened film lost its chapter');
  await page.keyboard.press('Escape');
  await page.locator('#film').waitFor({ state: 'hidden' });
  assert.ok(await film.evaluate((el) => el.paused));
  assert.equal(await page.evaluate(() => document.activeElement.matches('[data-film=""]')), true);
  const clips = page.locator('.clip-strip a');
  assert.deepEqual(await clips.evaluateAll((links) => links.map((link) => link.dataset.film)), [
    '16',
    '21',
    '12',
    '40',
  ]);
  for (const clip of await clips.all()) {
    const start = Number(await clip.getAttribute('data-film'));
    await clip.click();
    await page.waitForFunction((time) => {
      const video = document.querySelector('video');
      return !video.paused && video.currentTime >= time && video.currentTime < time + 6;
    }, start);
    await page.keyboard.press('Escape');
    assert.ok(await clip.evaluate((link) => link === document.activeElement));
  }
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(roots.site + '/zh-cn/');
  await page.locator('[data-film=""]').click();
  await page.waitForFunction(() => document.querySelector('video').videoHeight === 1440);
  await page.locator('#film-exit').click();
  await page.setViewportSize({ width: 1280, height: 840 });
  await page.locator('[data-film=""]').click();
  await page.waitForFunction(() => document.querySelector('video').videoWidth === 1920);
  await page.locator('#film-exit').click();
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(roots.site + '/features/');
  await page.waitForURL(roots.site + '/zh-cn/features/');
  const directory = page.locator('.scene-directory');
  await directory.locator('summary').click();
  await directory.locator('a[href="#files"]').click();
  await page.waitForURL(roots.site + '/zh-cn/features/#files');
  await directory.locator('a[href="#files"][aria-current="location"]').waitFor({ state: 'attached' });
  assert.equal(await directory.evaluate((el) => el.open), false);
  await page.waitForFunction(() => document.querySelector('#files').getBoundingClientRect().top < 158);
  assert.ok(
    await page
      .locator('#files')
      .evaluate(
        (el) =>
          el.getBoundingClientRect().top >=
          document.querySelector('.scene-directory').getBoundingClientRect().bottom,
      ),
  );
  await page.locator('[data-film="21"]').click();
  await page.waitForFunction(() => {
    const video = document.querySelector('video');
    return video.videoHeight === 1440 && video.currentTime >= 21 && !video.paused;
  });
  await page.locator('#film-exit').click();
  assert.ok(await film.evaluate((el) => el.paused));
}

async function checkInstallers(page, release) {
  assert.equal(await page.locator('[data-install]').count(), release ? 5 : 0);
  if (!release) {
    await page.locator('.empty-release a[href="/en-us/download/"]').waitFor();
    await page
      .locator('.empty-release a[href="https://github.com/TunneldeDev/Tunnelde/releases"]')
      .waitFor();
    return;
  }
  assert.equal(await page.locator('[data-cli-only]').count(), 1);
  assert.equal(
    await page.locator('[data-cli-only] .cli-link').getAttribute('href'),
    release.assets.cli?.url ?? release.url,
  );
  assert.equal(await page.locator('.release-link strong').textContent(), release.tag);
  for (const [id, file] of Object.entries(release.assets)) {
    if (id === 'cli') continue;
    const link = page.locator('[data-install="' + id + '"]');
    assert.equal(await link.getAttribute('href'), file.url);
    assert.equal(await link.getAttribute('title'), file.name);
    if (file.digest)
      assert.equal(
        await page
          .locator('[data-install="' + id + '"] + details code')
          .last()
          .textContent(),
        file.digest,
      );
  }
}

async function checkInstallerDetection(page) {
  const cases = [
    {
      name: 'Windows x64',
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Edg/140.0',
      platform: 'Win32',
      userAgentData: { platform: 'Windows', architecture: 'x86' },
      os: 'windows',
      arch: 'x64',
    },
    {
      name: 'Apple Silicon macOS',
      userAgent:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/19 Safari/605.1.15',
      platform: 'MacIntel',
      userAgentData: { platform: 'macOS', architecture: 'arm' },
      os: 'mac',
      arch: 'arm64',
    },
    {
      name: 'Unknown platform',
      userAgent: 'TunneldeTest/1.0',
      platform: 'TunneldeOS',
      userAgentData: undefined,
      os: null,
      arch: null,
    },
  ];
  for (const test of cases) {
    const probe = await page.context().newPage();
    await probe.addInitScript((input) => {
      Object.defineProperty(navigator, 'userAgent', { configurable: true, value: input.userAgent });
      Object.defineProperty(navigator, 'platform', { configurable: true, value: input.platform });
      Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, value: 0 });
      if (input.userAgentData) {
        Object.defineProperty(navigator, 'userAgentData', {
          configurable: true,
          value: {
            platform: input.userAgentData.platform,
            architecture: input.userAgentData.architecture,
            getHighEntropyValues: async () => input.userAgentData,
          },
        });
      } else {
        Object.defineProperty(navigator, 'userAgentData', { configurable: true, value: undefined });
      }
    }, test);
    await probe.goto(roots.site + '/en-us/download/');
    if (test.os) {
      await probe.locator('.installers[data-detection="known"]').waitFor();
      assert.equal(
        await probe
          .locator('[data-os="' + test.os + '"]')
          .evaluate((element) => element.classList.contains('suggested')),
        true,
        test.name,
      );
      assert.equal(
        await probe
          .locator('[data-os="' + test.os + '"] [data-arch="' + test.arch + '"]')
          .evaluate((element) => element.classList.contains('recommended-package')),
        true,
        test.name,
      );
      assert.equal(
        await probe.locator('[data-os="' + test.os + '"] [data-platform-details]').getAttribute('open'),
        '',
        test.name,
      );
      assert.equal(
        await probe
          .locator('.installers [data-os]:not([data-os="' + test.os + '"]) [data-platform-details]')
          .evaluateAll((elements) => elements.every((element) => !element.hasAttribute('open'))),
        true,
        test.name,
      );
    } else {
      assert.equal(await probe.locator('.installers[data-detection]').count(), 0, test.name);
      assert.equal(
        await probe
          .locator('[data-platform-details]')
          .evaluateAll((elements) => elements.every((element) => element.hasAttribute('open'))),
        true,
        test.name,
      );
    }
    await probe.close();
  }
}

async function checkNavigation(page) {
  await page.goto(roots.site + '/download/?from=test#td-main');
  await page.waitForURL(roots.site + '/zh-cn/download/?from=test#td-main');
  await page.emulateMedia({ colorScheme: 'light' });
  const html = page.locator('html');
  assert.equal(await html.getAttribute('data-theme'), 'dark');
  assert.equal(
    await page.locator('body').evaluate((el) => getComputedStyle(el).backgroundColor),
    'rgb(13, 17, 23)',
  );
  await page.locator('#td-theme').click();
  await page.locator('[data-theme-choice="system"]').click();
  assert.equal(await html.getAttribute('data-theme'), 'light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
  await page.locator('#td-theme').press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  assert.equal(await html.getAttribute('data-mode'), 'light');
  await page.locator('#td-theme').press('Enter');
  await page.locator('[data-theme-choice="light"][aria-pressed="true"]').waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'td-theme');
  await page.locator('#td-lang').click();
  await page.locator('[data-language=en-us]').click();
  await page.waitForURL(roots.site + '/en-us/download/?from=test#td-main');
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'light');
  await checkInstallers(page, releases.stable);
  const file = releases.stable.assets.windows;
  const section = page.locator('[data-os=windows]');
  await section.locator('.package summary').first().click();
  if (file.digest && !live) {
    await section.locator('.copy-digest').click();
    await section.getByText('Copied', { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), file.digest);
    await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }));
    await section.locator('.copy-digest').click();
    await section.getByText('Copy selected text', { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => getSelection().toString()), file.digest);
  }
  await page.locator('.channels nav a').last().click();
  await page.waitForURL(roots.site + '/en-us/download/beta/');
  await checkInstallers(page, releases.beta);
  await checkInstallerDetection(page);
  const menu = page.locator('#td-menu');
  await menu.press('Enter');
  assert.equal(await page.evaluate(() => document.activeElement.matches('#td-links a')), true);
  await page.keyboard.press('Escape');
  assert.equal(await menu.getAttribute('aria-expanded'), 'false');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'td-menu');
  await menu.click();
  await page.keyboard.press('Shift+Tab');
  assert.equal(await menu.getAttribute('aria-expanded'), 'false');
  await menu.click();
  await page.locator('#td-links').getByText('Docs', { exact: true }).click();
  await page.waitForURL(roots.docs + '/en-us/');
  if (roots.site === 'https://tunnelde.dev')
    assert.equal(await html.getAttribute('data-theme'), 'light');
  await page.locator('#td-menu').click();
  await page.locator('#td-links').getByText('Plugin Hub', { exact: true }).click();
  await page.waitForURL(roots.hub + '/en-us/');
  if (roots.site === 'https://tunnelde.dev')
    assert.equal(await html.getAttribute('data-theme'), 'light');
  await page.locator('#td-theme').click();
  await page.locator('[data-theme-choice="dark"]').click();
  for (const root of Object.values(roots)) {
    const missing = await page.goto(root + '/__missing__/');
    assert.equal(missing.status(), 404);
    await page.getByRole('heading', { name: '404' }).waitFor();
    await page.getByRole('link', { name: 'Back home' }).click();
    await page.waitForURL(root + '/en-us/');
  }
}

async function checkReleases(page) {
  await page.goto(roots.site + '/zh-cn/releases/');
  for (const [channel, release] of [
    ['stable', releases.stable],
    ['beta', releases.beta],
  ]) {
    const link = page.locator('.tracks a[data-track="' + channel + '"]');
    if (release) {
      assert.equal(await link.locator('strong').textContent(), release.tag);
      assert.equal(await link.getAttribute('href'), '/zh-cn/download/' + (release.beta ? 'beta/' : ''));
    } else assert.equal(await link.count(), 0);
    await page.locator('[data-channel="' + channel + '"]').click();
    assert.equal(new URL(page.url()).searchParams.get('channel'), channel);
    const visible = page.locator('#release-list [data-version]:visible h2');
    const expected = releases.history
      .filter((item) => item.beta === (channel === 'beta'))
      .map((item) => item.tag);
    assert.deepEqual(await visible.allTextContents(), expected);
    if (channel === 'beta') {
      await page.reload();
      assert.deepEqual(await visible.allTextContents(), expected);
    }
  }
  await page.locator('[data-channel="stable"] small').click();
  assert.deepEqual(
    await page
      .locator('#release-list [data-version]:visible')
      .evaluateAll((items) => items.map((item) => item.dataset.version)),
    releases.history.filter((item) => !item.beta).map(() => 'stable'),
  );
  await page.locator('[data-channel="all"]').click();
  assert.equal(await page.locator('#release-list a:visible').count(), releases.history.length);
}

async function checkThemeSwitch(page) {
  await page.goto(roots.site + '/zh-cn/');
  for (const reducedMotion of ['reduce', 'no-preference']) {
    await page.emulateMedia({ reducedMotion });
    const frames = await page.evaluate(async () => {
      const heading = document.querySelector('.plug-grid h3');
      const card = heading.closest('a');
      const button = document.querySelector('.intro .cta.secondary');
      const sample = () => ({
        text: getComputedStyle(heading).color,
        surface: getComputedStyle(card).backgroundColor,
        actionText: getComputedStyle(button).color,
        actionSurface: getComputedStyle(button).backgroundColor,
      });
      const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
      const readings = [];
      for (const mode of ['light', 'dark']) {
        await frame();
        document.querySelector('[data-theme-choice="' + mode + '"]').click();
        const initial = sample();
        await frame();
        await frame();
        const settled = sample();
        readings.push({ initial, settled });
      }
      return readings;
    });
    for (const { initial, settled } of frames) assert.deepEqual(initial, settled, reducedMotion);
    assert.notEqual(frames[0].initial.text, frames[1].initial.text);
    assert.notEqual(frames[0].initial.surface, frames[1].initial.surface);
    await page.waitForFunction(() => !document.documentElement.hasAttribute('data-switching-theme'));
  }
}

async function audit(page, catalog) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1280, height: 840 });
  for (const mode of ['dark', 'light']) {
    for (const [site, path] of [
      ['site', 'zh-cn/'],
      ['site', 'en-us/features/'],
      ['site', 'zh-cn/download/'],
      ['site', 'en-us/download/beta/'],
      ['site', 'zh-cn/releases/'],
      ['hub', 'en-us/'],
      ['docs', 'zh-cn/'],
      ['docs', 'en-us/guide/terminal/'],
      ['hub', 'zh-cn/plugins/'],
      ['hub', 'en-us/plugins/' + catalog.id + '/'],
      ['hub', 'zh-cn/themes/'],
    ]) {
      const url = roots[site] + '/' + path;
      await page.goto(url);
      if ((await page.locator('html').getAttribute('data-theme')) !== mode) {
        await page.locator('#td-theme').click();
        await page.locator('[data-theme-choice="' + mode + '"]').click();
      }
      await page.evaluate(() => document.fonts.ready);
      const { violations } = await new AxeBuilder({ page }).analyze();
      const failures = violations.filter((v) => ['critical', 'serious'].includes(v.impact));
      assert.deepEqual(
        failures.map((v) => [v.id, v.nodes[0].target, v.nodes[0].failureSummary]),
        [],
        url + ' ' + mode,
      );
    }
  }
}

const live = process.argv.includes('--live');
if (live) {
  for (const origin of Object.values(roots)) assert.match(origin, /^https:\/\//);
  console.log('Checking published sites', roots);
}
const catalog = await catalogFixture(live);
const browser = await chromium.launch({
  // Chromium otherwise sends opaque about:srcdoc subrequests past Playwright's
  // in-memory route handler. Keep the real sandbox and CSP in both test modes.
  args: live ? [] : ['--disable-features=IsolateSandboxedIframes'],
  channel: process.env.PLAYWRIGHT_CHANNEL ?? (process.platform === 'win32' ? 'msedge' : 'chrome'),
});
try {
  const context = await browser.newContext({
    locale: 'zh-CN',
    permissions: live ? [] : ['clipboard-read', 'clipboard-write'],
    viewport: { width: 1440, height: 900 },
  });
  const { requests, errors } = live ? observeLive(context) : await mountBuild(context);
  const page = await context.newPage();
  page.setDefaultTimeout(live ? 45000 : 12000);
  try {
    for (const [name, run] of [
      ['Video, chapters and subtitles', () => checkFilm(page, requests)],
      ['Navigation, downloads and 404', () => checkNavigation(page)],
      ['Release channels and history', () => checkReleases(page)],
      ['Immediate theme contrast with and without reduced motion', () => checkThemeSwitch(page)],
      ['Scroll, snap, reverse, keyboard, zoom and reduced motion', () => checkMotion(page, roots.site)],
      [
        'Wide layout, forwarding, extension previews and fallbacks',
        () => checkJourney(page, browser, live, catalog),
      ],
      ['Touch swipes, replay, linked charts and native scroll', () => checkTouch(browser, live)],
      ...(!live
        ? [
            [
              'Discrete wheel scrolling, workbench snap and three dock bounces',
              () => checkWheelScroll(browser),
            ],
            [
              'Idle hero, guided tour, readable stops and manual takeover',
              () => checkGuidedScroll(browser),
            ],
          ]
        : []),
      ['Docs search, versions, Hub filters and themes', () => checkLibrary(page, roots, catalog)],
      [
        'Languages, translated pages and mobile matrix',
        () => checkLanguages(page, roots, live, catalog),
      ],
      ['Accessibility', () => audit(page, catalog)],
    ]) {
      console.log(name);
      await run();
      assert.deepEqual(errors, []);
    }
    if (live) {
      console.log('Public redirects, search discovery, security headers and media ranges');
      await checkDeployment(page, roots, releases.stable.tag);
      assert.deepEqual(errors, []);
    }
    console.log('Browser checks passed');
  } catch (error) {
    console.error('Failed at', page.url(), errors.slice(0, 4));
    await page.screenshot({ path: 'test-results/failure.png' }).catch(() => {});
    throw error;
  }
} finally {
  await browser.close();
}
