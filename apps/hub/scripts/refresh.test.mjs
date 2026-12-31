import test from 'node:test';
import assert from 'node:assert/strict';
import { collectRefresh, verifyExistingVersions, verifyRelease } from './refresh-sources.mjs';
import { sha256, verifySnapshot } from './snapshot.mjs';

const hubCommit = 'a'.repeat(40);
const tagCommit = 'b'.repeat(40);

function mockSources() {
  const packages = {};
  const repositories = new Map();
  const makeEntry = (id, runtime, tags) => {
    const manifest = {
      id, name: id, author: 'TunneldeDev', version: '1.0.0', runtime, apiVersion: 1,
      description: 'A test package.', tags, permissions: runtime === 'theme' ? [] : ['ui.trusted'],
    };
    packages[id] = manifest;
    const repository = id === 'future-plugin' ? 'ExamplePublisher/EditorTools' : 'TunneldeDev/Tunnelde-plugin-' + id;
    repositories.set(repository, id);
    const { permissions, ...entry } = manifest;
    return { ...entry, readme: '# Guide', sha256: 'c'.repeat(64),
      url: 'https://github.com/' + repository + '/releases/download/v1.0.0/' + id + '-1.0.0.zip' };
  };
  const entries = [makeEntry('studio-themes', 'theme', ['themes']),
    makeEntry('quick-commands', 'frontend', ['commands']), makeEntry('future-plugin', 'node', ['files'])];
  packages['studio-themes'].themes = [{
    id: 'sample', name: 'Sample', appearance: 'light', accent: '#112233',
    colors: { background: '#ffffff', sidebar: '#ffffff', editor: '#ffffff',
      terminalBackground: '#ffffff', terminalForeground: '#000000' },
  }];
  const getJson = async (endpoint) => {
    if (endpoint.endsWith('/branches/main')) return { commit: { sha: hubCommit } };
    if (endpoint.endsWith('/commits/refs%2Ftags%2Fv1.0.0')) return { sha: tagCommit };
    assert.ok(endpoint.endsWith('/releases/tags/v1.0.0'));
    const repository = endpoint.split('/').slice(1, 3).join('/');
    const entry = entries.find(({ id }) => id === repositories.get(repository));
    return { tag_name: 'v1.0.0', draft: false,
      assets: [{ browser_download_url: entry.url, state: 'uploaded', digest: 'sha256:' + entry.sha256 }] };
  };
  const getFile = async ({ repo, commit, file }) => {
    if (file === 'registry.json') {
      assert.equal(commit, hubCommit);
      return JSON.stringify({ version: 1, plugins: entries });
    }
    assert.equal(commit, tagCommit);
    if (file.startsWith('README.')) return '# ' + file;
    assert.equal(file, 'tunnelde-plugin.json');
    return JSON.stringify(packages[repositories.get(repo)]);
  };
  return { packages, entries, getJson, getFile };
}

test('discovers new listed packages and produces deterministic commit pins and a single registry', async () => {
  const { getJson, getFile } = mockSources();
  const candidate = await collectRefresh(getJson, getFile);
  const repeat = await collectRefresh(getJson, getFile);
  assert.deepEqual(candidate, repeat);
  assert.equal(candidate.pins.revision, hubCommit);
  assert.deepEqual(Object.keys(candidate.pins.manifests), ['future-plugin', 'quick-commands', 'studio-themes']);
  assert.equal(candidate.pins.manifests['future-plugin'].commit, tagCommit);
  assert.equal(typeof candidate.pins.registry, 'string');
  const verified = verifySnapshot(candidate.sources, candidate.pins);
  assert.deepEqual(verified.permissions['future-plugin'], ['ui.trusted']);
  assert.equal(verified.entries.find(({ id }) => id === 'future-plugin').repository, 'ExamplePublisher/EditorTools');
  assert.throws(() => verifySnapshot(Object.fromEntries(Object.entries(candidate.sources)
    .filter(([key]) => key !== 'manifest/future-plugin')), {
    ...candidate.pins, manifests: Object.fromEntries(Object.entries(candidate.pins.manifests)
      .filter(([id]) => id !== 'future-plugin')),
  }), /manifest coverage/);
});

test('rejects an unpublished release, unmatched asset digest, or manifest permission shape', async () => {
  const { entries, getJson, getFile, packages } = mockSources();
  const quick = entries.find(({ id }) => id === 'quick-commands');
  assert.throws(() => verifyRelease(quick, { tag_name: 'v1.0.0', draft: false, assets: [] }), /Published ZIP/);
  const alteredRelease = async (endpoint) => {
    const result = await getJson(endpoint);
    if (endpoint.endsWith('/releases/tags/v1.0.0')) result.assets[0].digest = 'sha256:' + '0'.repeat(64);
    return result;
  };
  await assert.rejects(collectRefresh(alteredRelease, getFile), /Published ZIP/);
  packages['quick-commands'].permissions.push('ui.trusted');
  await assert.rejects(collectRefresh(getJson, getFile), /quick-commands\.permissions/);
  packages['quick-commands'].permissions.pop();
  packages['quick-commands'].description = 'Different metadata';
  await assert.rejects(collectRefresh(getJson, getFile), /quick-commands\.manifest/);
});

test('rejects a moved existing release tag at the same declared version', async () => {
  const { getJson, getFile } = mockSources();
  const candidate = await collectRefresh(getJson, getFile);
  const previous = structuredClone(candidate.pins);
  previous.manifests['quick-commands'].commit = 'e'.repeat(40);
  assert.throws(() => verifyExistingVersions(previous, candidate.sources.registry, candidate),
    /Existing release changed without a new version: quick-commands/);
  assert.doesNotThrow(() => verifyExistingVersions(candidate.pins, candidate.sources.registry, candidate));
});

test('allows updated guides on new releases and rejects rewrites at an existing version', async () => {
  const { getJson, getFile } = mockSources();
  const candidate = await collectRefresh(getJson, getFile);
  const { pins, sources } = candidate;
  const newer = sources.registry.replaceAll('1.0.0', '1.1.0');
  assert.throws(() => verifyExistingVersions({ ...pins, registry: sha256(newer) }, newer, candidate), /downgrade/);
  const older = sources.registry.replaceAll('1.0.0', '0.9.0');
  assert.doesNotThrow(() => verifyExistingVersions({ ...pins, registry: sha256(older) }, older, candidate));
  const updated = structuredClone(candidate);
  updated.sources['quickReadme/en-us'] = '# Updated guide';
  updated.pins.quickReadmes['en-us'] = sha256(updated.sources['quickReadme/en-us']);
  verifySnapshot(updated.sources, updated.pins);
  assert.throws(() => verifyExistingVersions(pins, sources.registry, updated), /quick-commands/);
  assert.doesNotThrow(() => verifyExistingVersions({ ...pins, registry: sha256(older) }, older, updated));
});

test('refresh follows listings without requiring either featured package', async () => {
  for (const drop of [['quick-commands'], ['studio-themes'], ['quick-commands', 'studio-themes']]) {
    const { entries, getJson, getFile } = mockSources();
    const previous = await collectRefresh(getJson, getFile);
    for (const id of drop)
      entries.splice(
        entries.findIndex((entry) => entry.id === id),
        1,
      );
    const candidate = await collectRefresh(getJson, async (file) => {
      assert.ok(!drop.some((id) => file.repo.endsWith('-' + id)), file.repo);
      return getFile(file);
    });
    verifyExistingVersions(previous.pins, previous.sources.registry, candidate);
    const { pins, sources } = candidate;
    const snapshot = verifySnapshot(sources, pins);
    assert.deepEqual(
      snapshot.entries.map(({ id }) => id),
      entries.map(({ id }) => id),
    );
    assert.equal(snapshot.themes.length, drop.includes('studio-themes') ? 0 : 1);
    if (drop.includes('quick-commands')) {
      assert.deepEqual(pins.quickReadmes, {});
      assert.equal(snapshot.quickReadmes, undefined);
      assert.throws(
        () => verifySnapshot(sources, { ...pins, quickReadmes: previous.pins.quickReadmes }),
        /README/,
      );
      assert.throws(
        () => verifySnapshot({ ...sources, 'quickReadme/en-us': 'stale' }, pins),
        /sources/,
      );
    } else {
      assert.equal(snapshot.quickReadmes['en-us'], sources['quickReadme/en-us']);
      assert.throws(
        () => verifySnapshot({ ...sources, 'quickReadme/zh-cn': 'modified' }, pins),
        /digest/,
      );
      assert.throws(() => verifySnapshot(sources, { ...pins, quickReadmes: {} }), /README/);
    }
  }
});

test('listed Studio Themes still requires valid palettes, even without Quick Commands', async () => {
  const { entries, getJson, getFile, packages } = mockSources();
  entries.splice(1, 1);
  const studio = packages['studio-themes'];
  studio.themes[0].colors.background = 'invalid';
  await assert.rejects(collectRefresh(getJson, getFile), /palette color/);
  delete studio.themes;
  await assert.rejects(collectRefresh(getJson, getFile), /palettes/);
});
