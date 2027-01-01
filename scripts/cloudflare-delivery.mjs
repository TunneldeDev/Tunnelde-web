import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { appendFile, mkdir, readFile, readdir, rename, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import {
  checkMarkers,
  hosts,
  inconsistentSites,
  markerPath,
  pendingPages,
  readMarker,
  redirectMatches,
  snapshotHash,
} from './site-status.mjs';

const journal = '.tmp/rollout.json';
const marker = markerPath('site');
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
    !uuid.test(deployment?.id) ||
    !versions?.length ||
    versions.some((v) => !uuid.test(v.version_id) || !(v.percentage > 0 && v.percentage <= 100)) ||
    versions.reduce((sum, v) => sum + v.percentage, 0) !== 100
  )
    throw new Error('Missing or invalid active deployment for ' + app);
  return {
    id: deployment.id,
    message: deployment.annotations?.['workers/message'],
    versions: versions.map(({ version_id, percentage }) => ({ version_id, percentage })),
  };
}

async function switchTraffic(app, versions, request, message) {
  const result = await request(deployments(app), {
    strategy: 'percentage',
    versions,
    annotations: { 'workers/message': message },
  });
  if (!uuid.test(result.id)) throw new Error('Invalid deployment response for ' + app);
  return result.id;
}

async function inspectWorkers(request) {
  const before = {};
  for (const [app, hostname] of Object.entries(hosts)) {
    const bindings = await request('domains?hostname=' + hostname);
    if (!bindings.some((d) => d.hostname === hostname && d.service === 'tunnelde-' + app))
      throw new Error('Missing Worker binding for ' + hostname);
    before[app] = await current(app, request);
  }
  if (before.site.versions.length !== 1 || before.www.versions.length !== 1)
    throw new Error('Cannot resolve pins or redirect during a traffic split');
  const message = async (app) => {
    if (before[app].versions.length !== 1) return '';
    const version = before[app].versions[0].version_id;
    const info = await request('scripts/tunnelde-' + app + '/versions/' + version);
    return info.annotations?.['workers/message'] ?? '';
  };
  return { before, message };
}

function redirectDigest(message) {
  return message.startsWith('rule:') ? message.slice(5) : message ? null : initialRule;
}

// The manual no-change path must never upload, switch or roll back a Worker.
export async function checkAccess(snapshot, request = api) {
  const { message } = await inspectWorkers(request);
  const expected = 'web:' + snapshotHash(snapshot);
  for (const app of Object.keys(hosts)) {
    const active = await message(app);
    if (app === 'www' ? redirectDigest(active) !== snapshot.inputs.www : active !== expected)
      throw new Error('Active Worker version does not match the public snapshot for ' + app);
  }
}

export async function publish({
  previous,
  snapshot,
  request = api,
  stage = upload,
  record,
  probe = fetch,
}) {
  const { before, message } = await inspectWorkers(request);
  const active = await message('site');
  const next = 'web:' + snapshotHash(snapshot);
  const duplicate = active === next;
  if (
    !duplicate &&
    (previous === 'bootstrap' ? active.startsWith('web:') : active !== 'web:' + previous)
  )
    throw new Error('Published pins do not match the active Worker version');
  const drift = duplicate ? await inconsistentSites(snapshot, probe) : [];
  if (!duplicate && !(await redirectMatches(probe))) drift.push('www');
  const rule = redirectDigest(await message('www'));
  const changes = [];
  const state = { before, changes };
  await record(state);
  // Finish all uploads before changing traffic. The site carries the new pins and switches last.
  for (const app of Object.keys(hosts)) {
    if (app === 'www') {
      if (rule === snapshot.inputs.www && !drift.includes(app)) continue;
    } else if (
      duplicate &&
      (app === 'site' || (!drift.includes(app) && (await message(app)) === next))
    ) {
      continue;
    }
    const id = await stage(app, app === 'www' ? 'rule:' + snapshot.inputs.www : next);
    changes.push({ app, id, message: 'web-rollout:' + randomUUID() });
  }
  // Save intent before any switch. A lost response can then be tied to this
  // attempt by its unique deployment message, even if no ID was received.
  await record(state);
  for (const change of changes) {
    const { app, id, message } = change;
    if ((await current(app, request)).id !== before[app].id)
      throw new Error('Concurrent deployment of ' + app);
    change.deployment = await switchTraffic(
      app,
      [{ version_id: id, percentage: 100 }],
      request,
      message,
    );
    await record(state);
  }
}

export async function rollback({ before, changes }, request = api) {
  const errors = [];
  for (const { app, id, deployment, message } of changes.toReversed()) {
    try {
      const active = await current(app, request);
      if (JSON.stringify(active.versions) === JSON.stringify(before[app].versions)) continue;
      const owned = deployment ? active.id === deployment : message && active.message === message;
      if (!owned || active.versions.length !== 1 || active.versions[0].version_id !== id)
        throw new Error('Refusing to overwrite another deployment of ' + app);
      await switchTraffic(app, before[app].versions, request, 'web-rollback:' + active.id);
      console.log('Restored', app, before[app].versions);
    } catch (error) {
      errors.push(error);
    }
  }
  if (errors.length) throw new AggregateError(errors, 'Incomplete rollback. See recorded versions.');
}

async function main(command) {
  if (command === 'check-access') {
    const live = await readMarker('site');
    if (
      live?.schema !== 1 ||
      !process.env.GITHUB_SHA ||
      live.inputs?.commit !== process.env.GITHUB_SHA ||
      live.inputs.www !== hash(await readFile('apps/www/public/_redirects'))
    )
      throw new Error(
        'The live website no longer matches this run. Run Website delivery on the latest dev.',
      );
    await checkAccess(live);
    console.log('Read and verified all four Worker bindings, deployments and active versions.');
    return;
  }
  if (command === 'check-build') {
    await checkBuild();
    const source = await readFile(marker, 'utf8').catch((error) => {
      if (error.code !== 'ENOENT' || process.env.DELIVERY === 'true') throw error;
    });
    if (source !== undefined) await checkMarkers(JSON.parse(source));
    return;
  }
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
  await checkMarkers(snapshot);
  if (
    snapshot.inputs.commit !== process.env.GITHUB_SHA ||
    snapshot.inputs.www !== hash(await readFile('apps/www/public/_redirects'))
  )
    throw new Error('Wrong website commit or redirect');
  if (command === 'wait') {
    // Keep check-access usable in a clean checkout without installing dependencies.
    const { liveSnapshot } = await import('./delivery.mjs');
    for (let attempt = 0; attempt < 24; attempt++) {
      const live = await liveSnapshot().catch(() => null);
      if (JSON.stringify(live) === JSON.stringify(snapshot)) {
        const drift = await inconsistentSites(snapshot).catch(() => ['unreachable']);
        const pending = drift.length ? drift : await pendingPages().catch((error) => [error.message]);
        if (!pending.length) return;
        console.log('Waiting for', pending.join(', '));
      }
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
      await writeFile(journal + '.tmp', JSON.stringify(state));
      await rename(journal + '.tmp', journal);
      const line =
        'Worker versions before rollout and candidate IDs\n\n    ' + JSON.stringify(state) + '\n\n';
      console.log(line);
      await appendFile(process.env.GITHUB_STEP_SUMMARY, line);
    },
  });
}

if (import.meta.main) await main(process.argv[2]);
