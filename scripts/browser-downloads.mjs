import assert from 'node:assert/strict';
import releases from '../packages/content/releases.json' with { type: 'json' };
import { mountBuild, roots } from './browser-fixture.mjs';
import { betaDownload } from '../apps/site/src/lib/installers.mjs';

const download = roots.site + '/en-us/download/';
const allFiles = Object.keys(releases.stable.assets).sort();
const files = (page, selector) =>
  page.locator(selector).evaluateAll((links) => links.map((el) => el.dataset.install).sort());

export async function checkInstallerDetection(context) {
  const windows = { platform: 'Win32', ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0' };
  const mac = {
    platform: 'MacIntel',
    ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15',
  };
  const linux = { platform: 'Linux x86_64', ua: 'Mozilla/5.0 (X11; Linux x86_64) Firefox/140.0' };
  const cases = [
    ['Windows x64', windows, { architecture: 'x86', bitness: '64' }, ['windows']],
    ['Windows x86-32', windows, { architecture: 'x86', bitness: '32' }],
    ['Windows unknown width', windows, { architecture: 'x86' }],
    ['Windows ARM without a build', windows, { architecture: 'arm', bitness: '64' }],
    ['Hints denied', windows, { denied: true }],
    ['Reduced UA', windows],
    ['Apple Silicon', mac, { architecture: 'arm', bitness: '64' }, ['armMac']],
    ['Intel Mac', mac, { architecture: 'x86', bitness: '64' }, ['intelMac']],
    ['Mac unknown width', mac, { architecture: 'arm' }, [], ['armMac', 'intelMac']],
    ['Mac hints denied', mac, { denied: true }, [], ['armMac', 'intelMac']],
    ['Mac Safari', mac, undefined, [], ['armMac', 'intelMac']],
    ['Desktop iPadOS', { ...mac, touch: 5 }, { architecture: 'arm64' }],
    ['Linux x64', linux, undefined, ['deb', 'linux']],
    ['Linux ARM without a build', linux, { architecture: 'arm64' }],
    ['Android', { ...linux, ua: 'Android Linux x86_64' }],
    ['Unknown OS', { platform: 'Other', ua: 'Other x64' }],
  ];
  for (const [name, system, hints, matches = [], expectedVisible = matches] of cases) {
    const probe = await context.newPage();
    try {
      await probe.addInitScript(
        ({ system, hints }) => {
          const data = hints && {
            getHighEntropyValues: async (keys) => {
              if (hints.denied) throw new Error('denied');
              return Object.fromEntries(keys.map((key) => [key, hints[key]]));
            },
          };
          Object.defineProperties(navigator, {
            userAgent: { value: system.ua },
            platform: { value: system.platform },
            maxTouchPoints: { value: system.touch ?? 0 },
            userAgentData: { value: data },
          });
        },
        { system, hints },
      );
      await probe.goto(download);
      const visible = '[data-install]:visible';
      const suggested = expectedVisible.length > 0;
      assert.deepEqual(await files(probe, visible), suggested ? expectedVisible : allFiles, name);
      assert.deepEqual(await files(probe, '.recommended-package > a'), matches, name);
      assert.equal(
        await probe.locator('.suggested .recommend:visible').count(),
        suggested ? 1 : 0,
        name,
      );
      assert.equal(
        await probe.locator('[data-platform-details][open]').count(),
        suggested ? 1 : 3,
        name,
      );
      if (suggested) {
        assert.equal(await probe.locator('.installers > .suggested:first-child').count(), 1, name);
        if (!matches.length) {
          const group = probe.locator('.installers');
          assert.equal(await group.getAttribute('data-platform'), 'mac', name);
          assert.equal(await group.getAttribute('data-architecture'), null, name);
          assert.equal(await group.locator('.other-architectures:visible').count(), 0, name);
        } else if (system === mac) {
          await probe.locator('.other-architectures > summary').click();
          assert.deepEqual(await files(probe, visible), ['armMac', 'intelMac'], name);
          assert.deepEqual(await files(probe, '.recommended-package > a'), matches, name);
        }
        const closed = probe.locator('[data-platform-details]:not([open]) > summary');
        await closed.first().click();
        await closed.first().click();
        assert.deepEqual(await files(probe, visible), allFiles, name);
      }
    } finally {
      await probe.close();
    }
  }
}

export async function checkDownloadFallbacks(browser) {
  for (const javaScriptEnabled of [false, true]) {
    const context = await browser.newContext({ javaScriptEnabled });
    try {
      const { errors } = await mountBuild(context);
      const page = await context.newPage();
      await page.addInitScript(() => {
        Object.defineProperty(navigator, 'userAgentData', {
          value: {
            platform: 'Windows',
            getHighEntropyValues: () =>
              new Promise((resolve) => {
                window.finishHints = () => resolve({ architecture: 'x86', bitness: '64' });
              }),
          },
        });
      });
      await page.goto(download);
      assert.deepEqual(await files(page, '[data-install]:visible'), allFiles);
      if (javaScriptEnabled) {
        await page.locator('[data-os=mac] summary[data-platform-summary]').click();
        await page.evaluate(() => window.finishHints());
        assert.deepEqual(await files(page, '[data-install]:visible'), ['deb', 'linux', 'windows']);
        assert.equal(await page.locator('.suggested').count(), 0);
      }
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
}

export async function checkReleases(page) {
  await page.goto(roots.site + '/zh-cn/releases/');
  for (const [channel, release] of [
    ['stable', releases.stable],
    ['beta', betaDownload(releases)],
  ]) {
    const link = page.locator('.tracks a[data-track="' + channel + '"]');
    if (release) {
      assert.equal(await link.locator('strong').textContent(), release.tag);
      if (release.beta) {
        assert.equal(
          await link.locator('div span').textContent(),
          releases.beta ? 'Beta' : '历史 Beta 版',
        );
      }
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
