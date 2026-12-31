import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { validateRegistry, verifySnapshot } from './snapshot.mjs';

const cache = await readFile(process.env.TUNNELDE_HUB_TEST_SNAPSHOT ?? new URL('../.data/hub.json', import.meta.url), 'utf8');
const pins = JSON.parse(await readFile(process.env.TUNNELDE_HUB_TEST_PINS ?? new URL('./pins.json', import.meta.url), 'utf8'));
const raw = JSON.parse(cache);
const registry = JSON.parse(raw.registry);
const [sample] = registry.plugins;

test('projects the verified registry, manifests and only the supporting files of listed plugins', () => {
  const { entries, quickReadmes, permissions, manifestRevisions, themes } = verifySnapshot(raw, pins);
  assert.deepEqual(
    entries.map(({ id }) => id),
    registry.plugins.map(({ id }) => id),
  );
  for (const [index, entry] of entries.entries()) {
    const { id, repository, url, sha256 } = entry;
    assert.equal(repository, new URL(url).pathname.split('/').slice(1, 3).join('/'));
    assert.equal(sha256, registry.plugins[index].sha256);
    assert.deepEqual(permissions[id], JSON.parse(raw['manifest/' + id]).permissions);
    assert.equal(manifestRevisions[id], pins.manifests[id].commit);
  }
  if (entries.some(({ id }) => id === 'quick-commands')) {
    for (const lang of ['en-us', 'zh-cn']) assert.equal(quickReadmes[lang], raw['quickReadme/' + lang]);
  } else assert.equal(quickReadmes, undefined);
  const palettes = raw['manifest/studio-themes']
    ? JSON.parse(raw['manifest/studio-themes']).themes
    : [];
  assert.deepEqual(
    themes.map(({ id }) => id),
    palettes.map(({ id }) => id),
  );
});

test('rejects modified, missing, or extra snapshot sources before rendering', () => {
  assert.throws(
    () => verifySnapshot({ ...raw, registry: raw.registry + '\n' }, pins),
    /registry\.digest/,
  );
  const key = 'manifest/' + sample.id;
  assert.throws(() => verifySnapshot({ ...raw, [key]: 'null' }, pins), /manifest\/.*\.digest/);
  const missing = { ...raw };
  delete missing[key];
  assert.throws(() => verifySnapshot(missing, pins), /sources/);
  assert.throws(() => verifySnapshot({ ...raw, executable: 'extra' }, pins), /sources/);
});

test('rejects invalid identities, duplicate IDs, unsupported formats and spoofed release URLs', () => {
  const one = (entry) => validateRegistry({ version: 1, plugins: [entry] });
  assert.throws(() => one({ ...sample, id: '../inject' }), /id/);
  assert.throws(() => validateRegistry({ version: 1, plugins: [sample, sample] }), /id/);
  assert.throws(() => one({ ...sample, sha256: '0'.repeat(63) }), /sha256/);
  assert.throws(() => one({ ...sample, runtime: 'external' }), /runtime/);
  const url = new URL(sample.url);
  assert.throws(
    () => one({ ...sample, url: sample.url.replace(url.host, 'github.com.example.org') }),
    /release/,
  );
  assert.throws(
    () => one({ ...sample, url: sample.url.replace(/\/[^/]+\/releases\//, '/../releases/') }),
    /release/,
  );
  assert.throws(() => one({ ...sample, url: sample.url + '?redirect=other.zip' }), /release/);
  assert.throws(
    () => one({ ...sample, version: sample.version === '1.0.0' ? '2.0.0' : '1.0.0' }),
    /release/,
  );
  const id = sample.id === 'other' ? 'another' : 'other';
  const reusedRepository = {
    ...sample,
    id,
    url: new URL(id + '-' + sample.version + '.zip', url).href,
  };
  assert.throws(
    () => validateRegistry({ version: 1, plugins: [sample, reusedRepository] }),
    /duplicate repository/,
  );
});
