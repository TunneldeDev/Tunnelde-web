import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { findArtifact, retain } from './retained-assets.mjs';
import { pendingPages } from './site-status.mjs';

const sha = 'a'.repeat(40);
const snapshot = { inputs: { commit: sha } };
async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), 'tunnelde-handoff-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test('only a successful upstream dev delivery can supply compatibility assets', async () => {
  const workflow_run = {
    id: 32,
    head_branch: 'dev',
    head_sha: sha,
    head_repository_id: 5,
    repository_id: 5,
  };
  const artifact = { id: 123, workflow_run, name: 'tunnelde-static-sites-1', expired: false };
  const run = {
    path: '.github/workflows/website-delivery.yml',
    head_repository: { full_name: 'TunneldeDev/Tunnelde-web' },
    event: 'push',
    head_branch: 'dev',
    head_sha: sha,
    conclusion: 'success',
    run_attempt: 1,
  };
  const check = (a, r) =>
    findArtifact(snapshot, async (path) =>
      path.endsWith('/32') ? { ...run, ...r } : { artifacts: [{ ...artifact, ...a }] },
    );
  assert.deepEqual(await check(), { id: 123, run: 32 });
  for (const a of [
    { expired: true },
    { workflow_run: { ...workflow_run, head_repository_id: 7 } },
    { name: 'anything' },
    { workflow_run: null },
  ])
    assert.equal(await check(a), undefined);
  for (const r of [
    { event: 'pull_request' },
    { head_sha: 'other' },
    { conclusion: 'failure' },
    { path: 'other' },
    { run_attempt: 2 },
  ])
    assert.equal(await check({}, r), undefined);
});

function entry(name, text) {
  const header = Buffer.alloc(512);
  header.write('apps/' + name);
  header.write(Buffer.byteLength(text).toString(8).padStart(11, '0'), 124);
  header[156] = 48;
  const bytes = Buffer.alloc(512);
  bytes.write(text);
  return Buffer.concat([header, bytes]);
}

test('keep only missing immutable files from one matching snapshot', async (t) => {
  const dir = await fixture(t);
  const current = 'site/dist/_astro/project.ABCD1234.js';
  const old = 'site/dist/_astro/app.12345678.css';
  const desktop = 'hub/dist/desktop/assets/chart-abc12345.js';
  const stale = 'docs/dist/_astro/older.99888899.js';
  await mkdir(dirname(join(dir, current)), { recursive: true });
  await writeFile(join(dir, current), 'current');
  const archive = Buffer.concat([
    entry('site/dist/web-delivery.json', JSON.stringify(snapshot)),
    entry('site/dist/retained-assets.json', JSON.stringify([stale])),
    ...[
      old,
      desktop,
      current,
      stale,
      'site/dist/zh-cn/index.html',
      'site/dist/_headers',
      'site/dist/desktop/entry.js',
      'hub/dist/_astro/unversioned.js',
      'www/public/_redirects',
    ].map((path) => entry(path, 'old')),
  ]);
  await assert.rejects(retain({ other: true }, archive, dir), /does not match/);
  assert.deepEqual(await retain(snapshot, archive, dir), [desktop, old]);
  assert.equal(await readFile(join(dir, current), 'utf8'), 'current');
  assert.equal(await readFile(join(dir, desktop), 'utf8'), 'old');
  await assert.rejects(readFile(join(dir, stale)), { code: 'ENOENT' });
});

test('new markers do not hide old HTML referencing stale styles or scripts', async (t) => {
  const dir = await fixture(t);
  const body =
    '<script type="module" src="/_astro/index.12345678.js"></script><link href="/_astro/page.12345678.css">';
  for (const [app, list] of Object.entries({
    site: ['zh-cn', 'en-us', 'zh-cn/features'],
    hub: ['zh-cn', 'zh-cn/themes'],
    docs: ['zh-cn'],
  })) {
    for (const path of list) {
      const target = join(dir, app, 'dist', path, 'index.html');
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, body);
    }
  }
  const stale = 'https://tunnelde.dev/zh-cn/';
  assert.deepEqual(
    await pendingPages(
      async (url) => new Response(url === stale ? body.replace('page.', 'old.') : body),
      dir,
    ),
    [stale],
  );
  assert.deepEqual(await pendingPages(async () => new Response(body), dir), []);
});
