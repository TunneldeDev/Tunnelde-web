import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFile, mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { liveSnapshot } from './delivery.mjs';

const hosts = {
  docs: 'docs.tunnelde.dev',
  hub: 'plugins.tunnelde.dev',
  www: 'www.tunnelde.dev',
  site: 'tunnelde.dev',
};
const journal = '.tmp/rollout.json';
const marker = 'apps/site/dist/web-delivery.json';
const hash = (value) => createHash('sha256').update(value).digest('hex');
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
// The existing www Worker predates version annotations. Seed it from the original shipped rule.
const initialRule = '30b0ebdbf53a16dfe06597314031ff2258a553f7472449cb8570e8d5b0bc5e56';
const config = (app) => 'apps/' + app + '/wrangler.jsonc';

export async function checkBuild() {
  for (const [app, host] of Object.entries(hosts)) {
    const worker = JSON.parse(await readFile(config(app), 'utf8'));
    if (
      worker.name !== 'tunnelde-' + app ||
      worker.assets.directory !== (app === 'www' ? './public' : './dist') ||
      worker.main !== (app === 'site' ? './film-worker.mjs' : undefined) ||
      worker.build ||
      worker.account_id
    )
      throw new Error('Unexpected Worker configuration for ' + app);
    if (app === 'www') continue;
    const root = 'apps/' + app + '/dist';
    const robots = await readFile(root + '/robots.txt', 'utf8');
    if (!robots.split(/\r?\n/).includes('Sitemap: https://' + host + '/sitemap.xml'))
      throw new Error('Missing production origin for ' + host);
    const files = await readdir(root, { recursive: true, withFileTypes: true });
    if (files.some((file) => !file.isDirectory() && !file.isFile()))
      throw new Error('Unsafe asset under ' + root);
    const count = files.filter((file) => file.isFile()).length;
    console.log(host, count, 'files');
    if (count > 100000) throw new Error('Worker asset limit exceeded for ' + host);
    if (count > 20000) console.warn('::warning::Check paid Workers capacity for ' + host);
  }
}

async function api(path, body) {
  const account = process.env.CLOUDFLARE_ACCOUNT_ID,
    token = process.env.CLOUDFLARE_API_TOKEN;
  if (!/^[a-f0-9]{32}$/.test(account) || !token) throw new Error('Invalid production credentials');
  const response = await fetch(
    'https://api.cloudflare.com/client/v4/accounts/' + account + '/workers/' + path,
    {
      method: body ? 'POST' : 'GET',
      redirect: 'error',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30000),
    },
  );
  const data = await response.json();
  if (!response.ok || data.success !== true || !data.result)
    throw new Error('Cloudflare ' + path + ' failed (' + response.status + ')');
  return data.result;
}

function upload(app, message) {
  const directory = process.env.RUNNER_TEMP;
  const output = join(directory, app + '-upload.jsonl');
  execFileSync(
    join(directory, 'publisher/node_modules/.bin/wrangler'),
    ['versions', 'upload', '--strict', '-c', config(app), '--message', message],
    {
      env: { ...process.env, WRANGLER_OUTPUT_FILE_PATH: output, WRANGLER_SEND_METRICS: 'false' },
      stdio: 'inherit',
      timeout: 240000,
    },
  );
  return readFile(output, 'utf8').then((text) => {
    const records = text
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line))
      .filter((row) => row.type === 'version-upload');
    if (
      records.length !== 1 ||
      records[0].worker_name !== 'tunnelde-' + app ||
      !uuid.test(records[0].version_id)
    )
      throw new Error('Unexpected Wrangler output for ' + app);
    return records[0].version_id;
  });
}

const deployments = (app) => 'scripts/tunnelde-' + app + '/deployments';
async function current(app, request) {
  const {
    deployments: [deployment],
  } = await request(deployments(app));
  const versions = deployment?.versions;
  if (
    !versions?.length ||
    versions.some((v) => !uuid.test(v.version_id) || !(v.percentage > 0 && v.percentage <= 100)) ||
    versions.reduce((sum, v) => sum + v.percentage, 0) !== 100
  )
    throw new Error('Missing or invalid active deployment for ' + app);
  return versions.map(({ version_id, percentage }) => ({ version_id, percentage }));
}

async function switchTraffic(app, versions, request) {
  await request(deployments(app), { strategy: 'percentage', versions });
}

export async function publish({ previous, snapshot, request = api, stage = upload, record }) {
  const before = {};
  for (const [app, hostname] of Object.entries(hosts)) {
    const bindings = await request('domains?hostname=' + hostname);
    if (!bindings.some((d) => d.hostname === hostname && d.service === 'tunnelde-' + app))
      throw new Error('Missing Worker binding for ' + hostname);
    before[app] = await current(app, request);
  }
  if (before.site.length !== 1 || before.www.length !== 1)
    throw new Error('Cannot resolve pins or redirect during a traffic split');
  const message = async (app) =>
    (await request('scripts/tunnelde-' + app + '/versions/' + before[app][0].version_id)).annotations?.[
      'workers/message'
    ] ?? '';
  const active = await message('site');
  const next = 'web:' + hash(JSON.stringify(snapshot));
  if (active === next) return;
  if (previous === 'bootstrap' ? active.startsWith('web:') : active !== 'web:' + previous)
    throw new Error('Published pins do not match the active Worker version');
  const www = await message('www');
  const rule = www.startsWith('rule:') ? www.slice(5) : initialRule;
  const changes = [];
  await record({ before, changes });
  // Finish all uploads before changing traffic. The site carries the new pins and switches last.
  for (const app of Object.keys(hosts)) {
    if (app === 'www' && rule === snapshot.inputs.www) continue;
    const id = await stage(app, app === 'www' ? 'rule:' + snapshot.inputs.www : next);
    changes.push({ app, id });
  }
  await record({ before, changes });
  for (const { app, id } of changes) {
    if (JSON.stringify(await current(app, request)) !== JSON.stringify(before[app]))
      throw new Error('Concurrent deployment of ' + app);
    await switchTraffic(app, [{ version_id: id, percentage: 100 }], request);
  }
}

export async function rollback({ before, changes }, request = api) {
  const errors = [];
  for (const { app, id } of changes.toReversed()) {
    try {
      const active = await current(app, request);
      if (JSON.stringify(active) === JSON.stringify(before[app])) continue;
      if (active.length !== 1 || active[0].version_id !== id)
        throw new Error('Refusing to overwrite another deployment of ' + app);
      await switchTraffic(app, before[app], request);
      console.log('Restored', app, before[app]);
    } catch (error) {
      errors.push(error);
    }
  }
  if (errors.length) throw new AggregateError(errors, 'Incomplete rollback. See recorded versions.');
}

async function main(command) {
  if (command === 'check') return checkBuild();
  if (command === 'rollback') {
    if (
      await stat(journal).catch((error) => {
        if (error.code !== 'ENOENT') throw error;
      })
    )
      await rollback(JSON.parse(await readFile(journal, 'utf8')));
    return;
  }
  const snapshot = JSON.parse(await readFile(marker, 'utf8'));
  if (
    snapshot.inputs.commit !== process.env.GITHUB_SHA ||
    snapshot.inputs.www !== hash(await readFile('apps/www/public/_redirects'))
  )
    throw new Error('Wrong website commit or redirect');
  if (command === 'wait') {
    for (let attempt = 0; attempt < 12; attempt++) {
      const live = await liveSnapshot().catch(() => null);
      if (JSON.stringify(live) === JSON.stringify(snapshot)) return;
      await delay(5000);
    }
    throw new Error('New production snapshot did not propagate');
  }
  if (command !== 'publish') throw new Error('Unknown delivery command');
  await checkBuild();
  await mkdir('.tmp', { recursive: true });
  await publish({
    previous: process.env.PREVIOUS,
    snapshot,
    async record(state) {
      await writeFile(journal, JSON.stringify(state));
      const line =
        'Worker versions before rollout and candidate IDs\n\n    ' + JSON.stringify(state) + '\n\n';
      console.log(line);
      await appendFile(process.env.GITHUB_STEP_SUMMARY, line);
    },
  });
}

if (import.meta.main) await main(process.argv[2]);
