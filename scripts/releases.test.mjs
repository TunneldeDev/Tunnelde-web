import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filenames, collect, release, hasCompleteInstallers } from './releases.mjs';
import { origins, isPublicOrigin } from '../packages/ui/origins.mjs';
import { betaDownload } from '../apps/site/src/lib/installers.mjs';

function fake(tag = 'v1.2.3') {
  const base = 'https://github.com/TunneldeDev/Tunnelde/releases';
  const assets = Object.values(filenames).map((suffix) => {
    const name = 'Tunnelde_' + tag.slice(1) + '_' + suffix;
    return {
      name,
      state: 'uploaded',
      size: 15,
      browser_download_url: base + '/download/' + tag + '/' + name,
      digest: 'sha256:' + 'a'.repeat(64),
    };
  });
  return {
    tag_name: tag,
    html_url: base + '/tag/' + tag,
    draft: false,
    prerelease: tag.includes('-'),
    assets,
    published_at: '2026-07-01T00:00:00Z',
  };
}

test('separates stable from public beta, skips drafts and sorts tags by SemVer', () => {
  const latest = fake();
  const draft = { ...fake('v10.0.0-beta.1'), draft: true };
  const result = collect(latest, [
    fake('v1.3.0-beta.2'),
    draft,
    fake('v1.3.0-beta.10'),
    latest,
    fake('v1.2.3-beta.2'),
  ]);
  assert.equal(result.stable.tag, latest.tag_name);
  assert.equal(result.beta.tag, 'v1.3.0-beta.10');
  assert.equal(result.history.length, 4);
  assert.equal(collect(latest, [fake('v1.2.3-beta.10')]).beta, null);
  assert.equal(release({ ...latest, prerelease: true }), null);
  assert.equal(release(fake('v1.3.0-nightly.1')), null);
  assert.equal(release({ ...latest, html_url: 'https://example.org' }), null);
});
test('invalid asset sources, incomplete packages and mismatched tags stop a refresh', () => {
  const row = fake();
  assert.throws(() => release({ ...row, assets: [...row.assets, row.assets[0]] }), /Duplicate/);
  row.assets[0].browser_download_url = 'https://example.com/';
  assert.throws(() => release(row), /metadata/);
  row.assets.shift();
  assert.throws(() => collect(row, [row]), /installers/);
  const prerelease = fake('v1.4.0-beta.1');
  prerelease.assets.pop();
  assert.throws(() => collect(fake(), [prerelease]), /incomplete/);
});
test('Beta downloads keep the newest complete archive without reactivating a retired channel', () => {
  const missingDigest = fake('v1.2.3-beta.12');
  delete missingDigest.assets[0].digest;
  const missingPackage = fake('v1.2.3-beta.11');
  missingPackage.assets.pop();
  const old = [missingDigest, missingPackage, { ...fake('v1.2.3-beta.13'), draft: true }];
  assert.equal(betaDownload(collect(fake(), old)), null);
  old.push(fake('v1.2.3-beta.2'), fake('v1.2.3-beta.10'), fake('v1.2.2-beta.1'));
  const archived = collect(fake(), old);
  assert.equal(betaDownload(archived).tag, 'v1.2.3-beta.10');
  assert.equal(archived.beta, null);
  const active = collect(fake(), [...old, fake('v1.3.0-beta.1')]);
  assert.equal(betaDownload(active), active.beta);
  assert.equal(active.beta.tag, 'v1.3.0-beta.1');
});

test('active channels require SHA-256 while historical records may lack it', () => {
  const stable = fake();
  delete stable.assets[0].digest;
  assert.throws(() => collect(stable, []), /SHA-256/);

  const beta = fake('v1.4.0-beta.1');
  beta.assets[0].digest = 'sha256:invalid';
  assert.throws(() => collect(fake(), [beta]), /SHA-256/);

  const older = fake('v1.2.2');
  delete older.assets[0].digest;
  const incomplete = fake('v1.2.1');
  incomplete.assets.pop();
  const result = collect(fake(), [older, incomplete]);
  assert.equal(result.history[1].assets.windows.digest, null);
  assert.equal(Object.hasOwn(result.history[2].assets, 'deb'), false);
  assert.deepEqual(
    result.history.map((row) => hasCompleteInstallers(row.assets)),
    [true, false, false],
  );
  const { windows, ...rest } = result.stable.assets;
  assert.equal(hasCompleteInstallers({ ...rest, windows, cli: {} }), false);
  assert.equal(hasCompleteInstallers({ ...rest, other: windows }), false);
  assert.equal(hasCompleteInstallers({ ...rest, windows: { digest: 'bad' } }), false);
});
test('a stable release remains addressable through long beta cycles', () => {
  const record = collect(
    fake(),
    Array.from({ length: 40 }, (_, i) => fake('v1.3.0-beta.' + i)),
  );
  assert.ok(record.history.some((item) => item.tag === record.stable.tag));
});
test('configured deployment origins must be HTTPS or local', () => {
  assert.equal(origins({}).hub, 'http://127.0.0.1:4323');
  assert.equal(
    origins({
      PUBLIC_SITE_ORIGIN: 'https://example.com/',
      PUBLIC_DOCS_ORIGIN: 'https://docs.example.com/',
      PUBLIC_HUB_ORIGIN: 'https://hub.example.com/',
    }).site,
    'https://example.com',
  );
  assert.throws(() => origins({ PUBLIC_SITE_ORIGIN: 'https://example.com/' }));
  const loopback = origins({
    PUBLIC_SITE_ORIGIN: 'https://127.0.0.1/',
    PUBLIC_DOCS_ORIGIN: 'https://127.0.0.1:4322/',
    PUBLIC_HUB_ORIGIN: 'https://127.0.0.1:4323/',
  });
  assert.equal(isPublicOrigin(loopback.site), false);
  for (const input of [
    'http://external.com',
    'https://user@example.org',
    'https://example.com/hidden',
    'javascript:alert(1)',
  ])
    assert.throws(() => origins({ PUBLIC_DOCS_ORIGIN: input }));
});
