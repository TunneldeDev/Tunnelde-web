import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { validateRegistry, verifySnapshot } from './snapshot.mjs';

const cache = await readFile(process.env.TUNNELDE_HUB_TEST_SNAPSHOT ?? new URL('../.data/hub.json', import.meta.url), 'utf8');
const pins = JSON.parse(await readFile(process.env.TUNNELDE_HUB_TEST_PINS ?? new URL('./pins.json', import.meta.url), 'utf8'));
const raw = JSON.parse(cache);
const registry = JSON.parse(raw.registry);
const quick = registry.plugins.find((plugin) => plugin.id === 'quick-commands');

test('pinned catalog connects Quick Commands release metadata and Studio Themes palettes', () => {
  const { entries, quickReadmes, permissions, manifestRevisions, themes } = verifySnapshot(raw, pins);
  const plugin = entries.find((item) => item.id === 'quick-commands');
  assert.ok(plugin.engines.tunnelde);
  assert.equal(plugin.repository, 'TunneldeDev/Tunnelde-plugin-quick-commands');
  assert.equal(plugin.sha256, quick.sha256);
  assert.ok(permissions[plugin.id].includes('ui.trusted'));
  assert.ok(permissions[plugin.id].includes('ssh.exec'));
  assert.deepEqual(permissions['studio-themes'], []);
  for (const { id } of entries) {
    assert.deepEqual(permissions[id], JSON.parse(raw['manifest/' + id]).permissions);
    assert.equal(manifestRevisions[id], pins.manifests[id].commit);
  }
  assert.match(quickReadmes['en-us'], /Follow active session/);
  assert.match(quickReadmes['zh-cn'], /自动跟随当前活动会话/);
  assert.ok(themes.some((theme) => theme.appearance === 'dark'));
  assert.ok(themes.some((theme) => theme.appearance === 'light'));
});

test('rejects modified, missing, or extra snapshot sources before rendering', () => {
  assert.throws(() => verifySnapshot({ ...raw, registry: raw.registry + '\n' }, pins), /registry\.digest/);
  assert.throws(() => verifySnapshot({ ...raw, 'manifest/quick-commands': 'null' }, pins), /manifest\/quick-commands\.digest/);
  const missing = { ...raw };
  delete missing['quickReadme/zh-cn'];
  assert.throws(() => verifySnapshot(missing, pins), /sources/);
  assert.throws(() => verifySnapshot({ ...raw, executable: 'extra' }, pins), /sources/);
});

test('rejects invalid identities, duplicate IDs, unsupported formats and spoofed release URLs', () => {
  const one = (entry) => validateRegistry({ version: 1, plugins: [entry] });
  assert.throws(() => one({ ...quick, id: '../inject' }), /id/);
  assert.throws(() => validateRegistry({ version: 1, plugins: [quick, quick] }), /id/);
  assert.throws(() => one({ ...quick, sha256: '0'.repeat(63) }), /sha256/);
  assert.throws(() => one({ ...quick, runtime: 'external' }), /runtime/);
  assert.throws(() => one({ ...quick, url: quick.url.replace('github.com', 'github.com.example.org') }), /release/);
  assert.throws(() => one({ ...quick, url: quick.url.replace('Tunnelde-plugin-quick-commands', '..') }), /release/);
  assert.throws(() => one({ ...quick, url: quick.url + '?redirect=other.zip' }), /release/);
  assert.throws(() => one({ ...quick, version: '99999.0.0' }), /release/);
  const reusedRepository = { ...quick, id: 'other-package', url: quick.url.replace('TunneldeDev', 'tunneldedev')
    .replace('/quick-commands-', '/other-package-') };
  assert.throws(() => validateRegistry({ version: 1, plugins: [quick, reusedRepository] }), /duplicate repository/);
});
