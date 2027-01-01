import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { capabilities } from '../packages/desktop/catalogue.mjs';
import { writeFrontend } from '../packages/desktop/sync.mjs';
import { desktopCors } from '../packages/desktop/asset-headers.mjs';
import { githubArchive, regularFiles } from '../packages/content/github-archive.mjs';

const sha = '5'.repeat(40);
const shell = 'src/components/layout/AppShell.tsx';

test('only browser sources from the verified release enter the preview compiler', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'tunnelde-preview-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const source = [shell, Buffer.from('export function AppShell() {}')];
  const entries = [
    source,
    ...[
      'package.json',
      'src-tauri/build.rs',
      'src/debugger/mock.ts',
      'vite.config.ts',
      'src/features/terminal/TerminalPage.tsx',
      'src/styles/base.css',
      'src/i18n/en-US.json',
    ].map((name) => [name, Buffer.from('{}')]),
  ];
  await writeFrontend(sha, entries, dir);
  assert.deepEqual(await readdir(join(dir, sha)), ['src']);
  assert.deepEqual((await readdir(join(dir, sha, 'src'))).sort(), [
    'components',
    'features',
    'i18n',
    'styles',
  ]);
  for (const bad of [
    'src/../../stage.ts',
    'src/worker.cjs',
    'src/BOOT:entry.ts',
    shell.toLowerCase(),
  ]) {
    await assert.rejects(writeFrontend(sha, [source, [bad, Buffer.alloc(1)]], dir), /Invalid desktop/);
  }
  await assert.rejects(writeFrontend('..', entries, dir), /Invalid desktop commit/);
  await assert.rejects(writeFrontend(sha, [], dir), /Desktop shell missing/);
  assert.deepEqual(await readdir(dir), [sha]);
  assert.deepEqual(await readFile(join(dir, sha, shell)), source[1]);
});

test('public archives are bounded, have no credentials and never follow a symbolic link', async (t) => {
  const header = Buffer.alloc(512);
  header.write('tag/' + shell);
  header.write('00000000000', 124);
  header.write('2', 156);
  assert.deepEqual([...regularFiles(header)], []);
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(Buffer.alloc(20)));
  await assert.rejects(githubArchive('elsewhere/source', sha, 10), /Invalid archive/);
  assert.equal(fetch.mock.calls.length, 0);
  await assert.rejects(githubArchive('TunneldeDev/Tunnelde', sha, 10), /size limit/);
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.equal(url, 'https://codeload.github.com/TunneldeDev/Tunnelde/tar.gz/' + sha);
  assert.equal(options.redirect, 'error');
  assert.equal(new Headers(options.headers).has('authorization'), false);
});

test('only static preview assets allow reads from an opaque local frame', () => {
  function allowed(url, method = 'GET') {
    let origin;
    desktopCors({ url, method }, (_, options) => (origin = options.origin));
    return origin;
  }
  assert.equal(allowed('/desktop/entry.js'), '*');
  assert.equal(allowed('/desktop/assets/mono-latin-44.woff2'), '*');
  for (const url of [
    '/desktop/../entry.js',
    '/@fs/source.ts',
    '/desktop/entry.js?raw',
    '/.env',
    '/desktop/.env',
    '/src/app.css',
  ]) {
    assert.equal(allowed(url), false);
  }
  assert.equal(allowed('/desktop/entry.js', 'POST'), false);
});

test('validate desktop-facing lists before a new Hub revision enters the preview', () => {
  const view = { id: 'main', title: 'Quick Commands', scripts: ['entry.js'] };
  const data = capabilities({ id: 'quick-commands', views: [view] });
  assert.equal(data.views[0].title, view.title);
  assert.ok(!('scripts' in data.views[0]));
  assert.deepEqual(data.commands, []);
  for (const [key, bad] of Object.entries({
    views: { main: view },
    commands: [null],
    filePreviews: [{ id: 'images', name: 'Images', renderer: 'image', extensions: [42] }],
    fileIconThemes: [{ id: 'files', name: 'Files', icons: { code: { symbol: 'code', label: {} } } }],
  }))
    assert.throws(() => capabilities({ id: 'sample', [key]: bad }), new RegExp('sample.' + key));
});
