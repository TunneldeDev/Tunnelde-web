import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import semver from 'semver';
import {
  commit,
  publishedRelease,
  sdk,
  sources,
  verifySnapshots,
} from '../apps/docs/scripts/sources.mjs';
import { githubFile, githubJson } from '../apps/hub/scripts/github.mjs';
import { hubRepository, matchesCommit, matchesDigest } from '../apps/hub/scripts/pins.mjs';
import { sha256, verifySnapshot } from '../apps/hub/scripts/snapshot.mjs';
import { hasCompleteInstallers, readReleases } from './releases.mjs';
import { inconsistentSites, readMarker, writeMarkers } from './site-status.mjs';

const json = async (file) => JSON.parse(await readFile(file, 'utf8'));
const hash = (value) => sha256(JSON.stringify(value));
const desktop = 'TunneldeDev/Tunnelde';
const planFile = '.tmp/sync-plan.json';
const redirect = 'apps/www/public/_redirects';

// Dispatches are wake-ups. Optional assertions can only narrow the independently resolved sources.
export function checkDispatch({ action, client_payload: payload }, inputs, docs) {
  const targets = {
    'desktop-release': [desktop, 'stable', 'beta'],
    'sdk-release': [sdk.repo, 'sdk'],
    'hub-registry': [hubRepository, 'hub'],
  };
  if (!Object.hasOwn(targets, action)) throw new Error('Unknown source event');
  if (payload == null || Object.keys(payload).length === 0) return;
  const [repo, ...channels] = targets[action];
  const { source_repo, source_sha, tag, source_digest } = payload;
  const channel = channels.find((key) => inputs[key] && inputs[key].tag === tag);
  const ref = inputs[channel];
  if (source_repo !== repo || !matchesCommit(source_sha) || source_sha !== ref?.sha)
    throw new Error('Event does not match the current published repository, tag or commit');
  if (
    source_digest !== undefined &&
    (!matchesDigest(source_digest) ||
      (repo === hubRepository
        ? ref.registry !== source_digest
        : docs && docs[channel] !== source_digest))
  )
    throw new Error('Event digest mismatch');
}

export function releaseInputs(releases) {
  const { stable, beta, history } = releases;
  if (!hasCompleteInstallers(stable?.assets))
    throw new Error('Missing installer or SHA-256 for ' + (stable?.tag ?? 'stable'));
  if (beta && !hasCompleteInstallers(beta.assets))
    throw new Error('Missing installer or SHA-256 for ' + beta.tag);
  const incompleteInstallers = [];
  const installers = Object.fromEntries(
    history.map(({ tag, assets }) => {
      if (!hasCompleteInstallers(assets)) incompleteInstallers.push(tag);
      return [tag, hash(assets)];
    }),
  );
  return { releases: hash(releases), installers, incompleteInstallers };
}

export async function probe() {
  const [releases, sdkTag, main, www] = await Promise.all([
    readReleases(),
    publishedRelease(sdk.repo, 'sdk'),
    githubJson('repos/' + hubRepository + '/branches/main'),
    readFile(redirect),
  ]);
  const revision = main.commit?.sha;
  if (!matchesCommit(revision)) throw new Error('Invalid Hub main commit');
  const registry = await githubFile({ repo: hubRepository, commit: revision, file: 'registry.json' });
  const inputs = {
    commit: process.env.GITHUB_SHA,
    www: sha256(www),
    ...releaseInputs(releases),
    beta: null,
    hub: { sha: revision, registry: sha256(registry) },
  };
  for (const ref of sources(releases)) {
    const tag = ref.channel === 'sdk' ? sdkTag : ref.tag;
    const sha = await commit({ repo: ref.repo, tag });
    if (tag === ref.tag && ref.sha && sha !== ref.sha) throw new Error('Moved audited tag ' + tag);
    inputs[ref.channel] = { tag, sha };
  }
  return inputs;
}

function compareVersion(name, before, after) {
  if (semver.lt(after, before)) throw new Error('Refusing downgrade of ' + name);
}

function verifiedInstallers(previous, { releases, installers, incompleteInstallers }) {
  const historical = previous?.pins?.installers;
  const legacy = previous?.inputs?.installers;
  const sameLegacySource = !historical && previous?.inputs?.releases === releases;
  // Legacy schema 1 markers hold the original hashes for all previously displayed sets.
  const pins = { ...(historical ?? previous?.inputs.installers) };
  const incomplete = new Set(incompleteInstallers ?? []);
  for (const [tag, digest] of Object.entries(installers)) {
    const partial = incomplete.has(tag);
    if (
      Object.hasOwn(pins, tag) &&
      (pins[tag] !== digest || ((historical || legacy) && !sameLegacySource && partial))
    )
      throw new Error('Published installers changed for ' + tag);
    if (partial) delete pins[tag];
    else pins[tag] = digest;
  }
  return pins;
}

export function changed(previous, inputs) {
  if (!previous) return true;
  const old = previous.inputs;
  for (const channel of ['stable', 'beta', 'sdk']) {
    const before = old[channel],
      after = inputs[channel];
    if (!before) continue;
    if (!after && channel === 'beta' && semver.gt(inputs.stable.tag, before.tag)) continue;
    if (!after) throw new Error('Missing release for ' + channel);
    compareVersion(channel, before.tag, after.tag);
    if (before.tag === after.tag && before.sha !== after.sha)
      throw new Error('Moved tag ' + before.tag);
  }
  verifiedInstallers(previous, inputs);
  if (old.hub.sha === inputs.hub.sha && old.hub.registry !== inputs.hub.registry)
    throw new Error('Hub registry changed under an existing commit');
  // A main commit that only touches other files does not change the registry.
  return (
    !previous.pins ||
    !isDeepStrictEqual({ ...old, hub: old.hub.registry }, { ...inputs, hub: inputs.hub.registry })
  );
}

export async function liveSnapshot(request = fetch) {
  const snapshot = await readMarker('site', request);
  if (snapshot === undefined) return null;
  if (snapshot?.schema !== 1 || !matchesCommit(snapshot.inputs?.commit))
    throw new Error('Invalid published pins');
  return snapshot;
}

async function prepare() {
  const [previous, inputs] = await Promise.all([liveSnapshot(), probe()]);
  const event =
    process.env.GITHUB_EVENT_NAME === 'repository_dispatch'
      ? await json(process.env.GITHUB_EVENT_PATH)
      : null;
  if (!changed(previous, inputs)) {
    if (event) checkDispatch(event, inputs, previous.docs);
    const drift = await inconsistentSites(previous);
    if (!drift.length) {
      console.log('Website, public origins and published sources unchanged');
      return;
    }
    console.warn('::warning::Repairing inconsistent public origins: ' + drift.join(', '));
  }
  if (event) checkDispatch(event, inputs);
  await mkdir('.tmp', { recursive: true });
  await writeFile(planFile, JSON.stringify({ previous, inputs }));
  await appendFile(process.env.GITHUB_OUTPUT, 'changed=true\n');
}

export function verifyPins({ previous, inputs }, releases, docs, hub, entries) {
  const observed = releaseInputs(releases);
  if (
    observed.releases !== inputs.releases ||
    !isDeepStrictEqual(observed.installers, inputs.installers) ||
    !isDeepStrictEqual(observed.incompleteInstallers, inputs.incompleteInstallers) ||
    hub.revision !== inputs.hub.sha ||
    hub.registry !== inputs.hub.registry
  )
    throw new Error('Sources changed during sync');
  const pins = {
    installers: verifiedInstallers(previous, observed),
    plugins: { ...(previous?.pins?.plugins ?? previous?.plugins) },
  };
  const snapshot = { schema: 1, inputs, docs: {}, plugins: {}, pins };
  for (const { channel, tag, sha, digest } of docs) {
    const ref = inputs[channel];
    if (
      ref?.tag !== tag ||
      ref.sha !== sha ||
      (previous?.inputs[channel]?.tag === tag && previous.docs[channel] !== digest)
    )
      throw new Error('Documentation pin mismatch for ' + tag);
    snapshot.docs[channel] = digest;
  }
  for (const { id, version, url, sha256 } of entries) {
    const before = Object.hasOwn(pins.plugins, id) ? pins.plugins[id] : undefined;
    const next = {
      version,
      digest: hash([url, sha256, hub.manifests[id], id === 'quick-commands' ? hub.quickReadmes : null]),
    };
    if (before) {
      compareVersion(id, before.version, version);
      if (semver.eq(before.version, version) && before.digest !== next.digest)
        throw new Error('Changed plugin under an existing version: ' + id);
    }
    snapshot.plugins[id] = next;
    pins.plugins[id] = next;
  }
  return snapshot;
}

async function seal() {
  const plan = await json(planFile);
  const releases = await json('packages/content/releases.json');
  const docs = await json('apps/docs/.data/sources.json');
  const hub = await json('apps/hub/scripts/pins.json');
  verifySnapshots(docs, releases);
  const { entries } = verifySnapshot(await json('apps/hub/.data/hub.json'), hub);
  const snapshot = verifyPins(plan, releases, docs, hub, entries);
  if (process.env.GITHUB_EVENT_NAME === 'repository_dispatch')
    checkDispatch(await json(process.env.GITHUB_EVENT_PATH), snapshot.inputs, snapshot.docs);
  await writeMarkers(snapshot);
  await appendFile(
    process.env.GITHUB_OUTPUT,
    'previous=' + (plan.previous ? hash(plan.previous) : 'bootstrap') + '\n',
  );
  console.log(
    'Validated',
    snapshot.inputs.stable,
    snapshot.inputs.beta,
    snapshot.inputs.sdk,
    snapshot.inputs.hub,
  );
}

if (import.meta.main) {
  switch (process.argv[2]) {
    case 'prepare':
      await prepare();
      break;
    case 'seal':
      await seal();
      break;
    default:
      throw new Error('Expected prepare or seal');
  }
}
