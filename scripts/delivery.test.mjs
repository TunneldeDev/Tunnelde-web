import assert from 'node:assert/strict';
import { test } from 'node:test';
import { changed, checkDispatch, releaseInputs, verifyPins } from './delivery.mjs';
import { publish, rollback } from './cloudflare-delivery.mjs';
import { sha256 } from '../apps/hub/scripts/snapshot.mjs';

const ref = (tag) => ({ tag, sha: 'a'.repeat(40) });
const assets = Object.fromEntries(
  ['a', 'b', 'c', 'd', 'e'].map((name) => [name, { digest: sha256(name) }]),
);
const stable = { tag: 'v1.0.0', assets },
  beta = { tag: 'v1.1.0-beta.2', assets };
const releases = { stable, beta, history: [stable, beta] };
const inputs = {
  commit: 'b'.repeat(40),
  www: sha256('/* https://tunnelde.dev/:splat 308\n'),
  stable: ref(stable.tag),
  beta: ref(beta.tag),
  sdk: ref('v2.0.0'),
  hub: { sha: 'c'.repeat(40), registry: sha256('registry') },
  ...releaseInputs(releases),
};
const docs = ['stable', 'beta', 'sdk'].map((channel) => ({
  channel,
  ...inputs[channel],
  digest: sha256(channel),
}));
const hub = {
  revision: inputs.hub.sha,
  registry: inputs.hub.registry,
  manifests: { plugin: { commit: 'abc', sha256: sha256('manifest') } },
};
const entries = [{ id: 'plugin', version: '1.0.0', url: 'plugin.zip', sha256: sha256('zip') }];
const previous = verifyPins({ inputs }, releases, docs, hub, entries);

test('all notifications reconcile against public channels, with optional exact assertions', () => {
  for (const [action, repo, ref] of [
    ['desktop-release', 'Tunnelde', inputs.stable],
    ['desktop-release', 'Tunnelde', inputs.beta],
    ['sdk-release', 'Tunnelde-plugin-sdk', inputs.sdk],
    ['hub-registry', 'Tunnelde-hub', inputs.hub],
  ]) {
    const payload = {
      source_repo: 'TunneldeDev/' + repo,
      tag: ref.tag,
      source_sha: ref.sha,
      source_digest: ref.registry ?? docs.find((item) => item.tag === ref.tag).digest,
    };
    const check = (client_payload) => checkDispatch({ action, client_payload }, inputs, previous.docs);
    check({});
    check(payload);
    for (const patch of [
      { source_repo: 'fork/repo' },
      { source_sha: 'dev' },
      { source_sha: 'd'.repeat(40) },
      { tag: 'main' },
      { source_digest: 'a'.repeat(64) },
    ])
      assert.throws(() => check({ ...payload, ...patch }), /Event/);
  }
  assert.throws(() => checkDispatch({ action: 'other' }, inputs), /Unknown/);
});

test('coalesces duplicate events and unrelated Hub commits, reconciles missed releases and stable promotion', () => {
  assert.equal(changed(null, inputs), true);
  assert.equal(changed(previous, structuredClone(inputs)), false);
  assert.equal(changed(previous, { ...inputs, hub: { ...inputs.hub, sha: 'd'.repeat(40) } }), false);
  for (const change of [
    { commit: 'd'.repeat(40) },
    { sdk: ref('v2.0.1') },
    { beta: ref('v1.1.0-beta.10') },
    { stable: ref('v1.1.0'), beta: null },
    { hub: { sha: 'd'.repeat(40), registry: sha256('next') } },
  ])
    assert.equal(changed(previous, { ...inputs, ...change }), true);
});

test('rejects missing digests, rewrites and downgrades even without dispatch assertions', () => {
  assert.throws(
    () => releaseInputs({ ...releases, beta: { ...beta, assets: { ...assets, a: { digest: null } } } }),
    /SHA-256/,
  );
  for (const change of [
    { sdk: ref('v1.0.0') },
    { stable: ref('v0.9.0') },
    { beta: null },
    { sdk: { ...inputs.sdk, sha: 'd'.repeat(40) } },
    { beta: { ...inputs.beta, sha: 'd'.repeat(40) } },
    { installers: { [stable.tag]: sha256('modified') } },
    { hub: { ...inputs.hub, registry: sha256('modified') } },
  ])
    assert.throws(() => changed(previous, { ...inputs, ...change }), /downgrade|Missing|Moved|changed/);
});

test('compares verified Markdown and each plugin to the last deployment and detects changes during sync', () => {
  const verify = (options = {}) =>
    verifyPins(
      { inputs, previous },
      options.releases ?? releases,
      options.docs ?? docs,
      options.hub ?? hub,
      options.entries ?? entries,
    );
  assert.deepEqual(verify(), previous);
  for (const options of [
    { releases: { ...releases, beta: null } },
    { hub: { ...hub, revision: 'd'.repeat(40) } },
    { docs: [{ ...docs[0], sha: 'd'.repeat(40) }] },
    { docs: [{ ...docs[2], digest: sha256('new') }] },
    { entries: [{ ...entries[0], sha256: sha256('new') }] },
    { entries: [{ ...entries[0], version: '0.9.0' }] },
    { hub: { ...hub, manifests: { plugin: { commit: 'def' } } } },
  ])
    assert.throws(() => verify(options), /mismatch|changed|Changed|downgrade/);
  verify({ entries: [{ ...entries[0], version: '1.1.0' }] });
});

const id = (n) => '00000000-0000-4000-8000-00000000000' + n;
const traffic = (n, percentage = 100) => ({ version_id: id(n), percentage });

function cloud({
  unbound,
  fail,
  rule = inputs.www,
  active = 'legacy',
  www = 'legacy',
  prior = 'bootstrap',
} = {}) {
  const initial = {
    docs: [traffic(1, 25), traffic(2, 75)],
    site: [traffic(1)],
    hub: [traffic(1)],
    www: [traffic(1)],
  };
  const live = structuredClone(initial),
    uploads = [],
    writes = [];
  let journal;
  const request = async (path, body) => {
    if (path.startsWith('domains?hostname=')) {
      assert.equal(body, undefined);
      const hostname = path.split('=')[1];
      const app = {
        'tunnelde.dev': 'site',
        'plugins.tunnelde.dev': 'hub',
        'docs.tunnelde.dev': 'docs',
        'www.tunnelde.dev': 'www',
      }[hostname];
      return unbound === app ? [] : [{ hostname, service: 'tunnelde-' + app }];
    }
    const [, app, resource] =
      /^scripts\/tunnelde-(site|docs|hub|www)\/(deployments|versions\/[\da-f-]+)$/.exec(path);
    if (!body)
      return resource === 'deployments'
        ? { deployments: [{ versions: live[app] }] }
        : { annotations: { 'workers/message': app === 'site' ? active : www } };
    assert.equal(resource, 'deployments');
    assert.deepEqual(journal.before, initial);
    assert.equal(journal.changes.length, uploads.length);
    writes.push(app);
    live[app] = body.versions;
    if (app === fail && writes.filter((x) => x === app).length === 1) throw new Error('lost response');
    return {};
  };
  return {
    initial,
    live,
    uploads,
    writes,
    publish: () =>
      publish({
        snapshot: { inputs: { ...inputs, www: rule } },
        previous: prior,
        request,
        record: (state) => {
          journal = structuredClone(state);
        },
        stage: (app) => {
          assert.deepEqual(journal.before, initial);
          uploads.push(app);
          return id(2 + uploads.length);
        },
      }),
    rollback: () => rollback(journal, request),
  };
}

test('validates every domain and snapshot before writes and leaves the original www rule alone', async () => {
  for (const options of [{ unbound: 'site' }, { active: 'web:' + sha256('different') }]) {
    const deployment = cloud(options);
    await assert.rejects(deployment.publish(), /binding|pins/);
    assert.deepEqual(deployment.uploads, []);
  }
  const deployment = cloud();
  await deployment.publish();
  assert.deepEqual(deployment.writes, ['docs', 'hub', 'site']);
  await deployment.rollback();
  assert.deepEqual(deployment.live, deployment.initial);
});

test('recovers a lost switch response and restores only changed Workers in reverse order', async () => {
  const deployment = cloud({ fail: 'www', rule: sha256('changed') });
  await assert.rejects(deployment.publish(), /lost response/);
  await deployment.rollback();
  assert.deepEqual(deployment.writes, ['docs', 'hub', 'www', 'www', 'hub', 'docs']);
  assert.deepEqual(deployment.live, deployment.initial);
});

test('checks the previous version digest and skips duplicate rollouts and unchanged annotated redirects', async () => {
  const prior = sha256(JSON.stringify(previous));
  const active = 'web:' + prior;
  const rule = sha256('new');
  await assert.rejects(cloud({ active, prior: sha256('tampered') }).publish(), /pins/);
  const deployment = cloud({ active, prior, rule, www: 'rule:' + rule });
  await deployment.publish();
  assert.deepEqual(deployment.writes, ['docs', 'hub', 'site']);
  const duplicate = cloud({ active: 'web:' + sha256(JSON.stringify({ inputs })) });
  await duplicate.publish();
  assert.deepEqual(duplicate.uploads, []);
});

test('does not overwrite an independent rollout, still restores other Workers', async () => {
  const deployment = cloud();
  await deployment.publish();
  deployment.live.hub = [traffic(9)];
  await assert.rejects(deployment.rollback(), /Incomplete/);
  assert.deepEqual(deployment.live, { ...deployment.initial, hub: [traffic(9)] });
});
