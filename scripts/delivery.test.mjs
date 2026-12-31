import assert from 'node:assert/strict';
import { test } from 'node:test';
import { changed, checkDispatch, liveSnapshot, releaseInputs, verifyPins } from './delivery.mjs';
import { checkAccess, publish, rollback } from './cloudflare-delivery.mjs';
import { hosts, inconsistentSites, siteMarker, snapshotHash } from './site-status.mjs';
import { sha256 } from '../apps/hub/scripts/snapshot.mjs';
import { filenames } from './releases.mjs';

const ref = (tag) => ({ tag, sha: 'a'.repeat(40) });
const assets = Object.fromEntries(Object.keys(filenames).map((key) => [key, { digest: sha256(key) }]));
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
    () =>
      releaseInputs({
        ...releases,
        beta: { ...beta, assets: { ...assets, windows: { digest: null } } },
      }),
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

const historical = { tag: 'v0.9.0', assets };
const incomplete = { ...historical, assets: { ...assets, windows: { digest: null } } };
const missingInstaller = { ...assets };
delete missingInstaller.deb;
const withoutDeb = { ...historical, assets: missingInstaller };
const modified = {
  ...historical,
  assets: { ...assets, windows: { digest: sha256('modified') } },
};
const showing = (...rows) => ({ ...releases, history: [...releases.history, ...rows] });
const observe = (data) => ({ ...inputs, ...releaseInputs(data) });
const reconcile = (previous, data, plugins = entries) =>
  verifyPins({ inputs: observe(data), previous }, data, docs, hub, plugins);

test('an incomplete historical release can acquire missing installers or SHA-256 and become pinned', () => {
  for (const partial of [incomplete, withoutDeb]) {
    const display = showing(partial);
    const initial = reconcile(null, display);
    assert.deepEqual(initial.inputs.incompleteInstallers, [historical.tag]);
    assert.equal(Object.hasOwn(initial.pins.installers, historical.tag), false);
    assert.equal(changed(initial, observe(display)), false);

    const complete = showing(historical);
    assert.equal(changed(initial, observe(complete)), true);
    const next = reconcile(initial, complete);
    assert.equal(next.pins.installers[historical.tag], next.inputs.installers[historical.tag]);
    assert.equal(changed(next, observe(complete)), false);
  }
});

test('historical installers with verified identities cannot change or lose coverage', () => {
  const initial = reconcile(null, showing(historical));
  for (const row of [modified, incomplete, withoutDeb]) {
    const data = showing(row);
    assert.throws(() => changed(initial, observe(data)), /Published installers changed/);
    assert.throws(() => reconcile(initial, data), /Published installers changed/);
  }
});

test('installer identity survives leaving the recent list and is enforced on reappearance', () => {
  const initial = reconcile(null, showing(historical));
  assert.equal(changed(initial, observe(releases)), true);
  const absent = reconcile(initial, releases);
  assert.equal(Object.hasOwn(absent.inputs.installers, historical.tag), false);
  assert.equal(absent.pins.installers[historical.tag], initial.pins.installers[historical.tag]);
  assert.equal(changed(absent, observe(releases)), false);
  assert.throws(() => changed(absent, observe(showing(modified))), /Published installers changed/);
  assert.throws(() => reconcile(absent, showing(modified)), /Published installers changed/);
  assert.equal(changed(absent, observe(showing(historical))), true);
  assert.deepEqual(reconcile(absent, showing(historical)), initial);
});

test('a re-listed plugin must match its old version or advance it', () => {
  const absent = reconcile(previous, releases, []);
  assert.deepEqual(absent.plugins, {});
  assert.deepEqual(absent.pins.plugins, previous.plugins);
  assert.throws(() => reconcile(absent, releases, [{ ...entries[0], version: '0.9.0' }]), /downgrade/);
  assert.throws(
    () => reconcile(absent, releases, [{ ...entries[0], sha256: sha256('other') }]),
    /Changed plugin/,
  );
  assert.deepEqual(reconcile(absent, releases), previous);
  const newer = reconcile(absent, releases, [{ ...entries[0], version: '1.1.0' }]);
  assert.equal(newer.pins.plugins.plugin.version, '1.1.0');
  assert.throws(() => reconcile(reconcile(newer, releases, []), releases), /downgrade/);
});

test('schema 1 identities migrate once and survive removals in the first build', () => {
  const { schema, inputs: old, docs: oldDocs, plugins } = reconcile(null, showing(historical));
  delete old.incompleteInstallers;
  const legacy = { schema, inputs: old, docs: oldDocs, plugins };
  assert.equal(changed(legacy, observe(showing(historical))), true);
  assert.throws(() => changed(legacy, observe(showing(modified))), /Published installers changed/);
  const migrated = reconcile(legacy, releases, []);
  assert.equal(migrated.schema, 1);
  assert.deepEqual(migrated.pins, { installers: old.installers, plugins });
  assert.equal(changed(migrated, observe(releases)), false);
  assert.throws(() => changed(migrated, observe(showing(modified))), /Published installers changed/);
  assert.throws(
    () => reconcile(migrated, releases, [{ ...entries[0], url: 'different.zip' }]),
    /Changed plugin/,
  );
});

test('legacy incomplete sets can recover even if unrelated release notes change during migration', () => {
  const partial = reconcile(null, showing(incomplete));
  const legacyPartial = {
    schema: partial.schema,
    inputs: { ...partial.inputs },
    docs: partial.docs,
    plugins: partial.plugins,
  };
  delete legacyPartial.inputs.incompleteInstallers;
  assert.equal(changed(legacyPartial, observe(showing(incomplete))), true);
  const updated = showing({ ...incomplete, notes: 'New description' });
  const migratedPartial = reconcile(legacyPartial, updated);
  assert.throws(() => reconcile(legacyPartial, showing(withoutDeb)), /Published installers changed/);
  assert.equal(Object.hasOwn(migratedPartial.pins.installers, historical.tag), false);
  const recovered = reconcile(migratedPartial, showing(historical));
  assert.equal(recovered.pins.installers[historical.tag], recovered.inputs.installers[historical.tag]);
});

test('the seal checks the installer identities in the plan against synced releases', () => {
  for (const patch of [
    { installers: { ...inputs.installers, [stable.tag]: sha256('other') } },
    { incompleteInstallers: [stable.tag] },
  ])
    assert.throws(
      () => verifyPins({ inputs: { ...inputs, ...patch } }, releases, docs, hub, entries),
      /Sources changed during sync/,
    );
});

const id = (n) => '00000000-0000-4000-8000-00000000000' + n;
const traffic = (n, percentage = 100) => ({ version_id: id(n), percentage });

function publicSites(snapshot, stale = [], missing = []) {
  return async (target, options) => {
    const url = new URL(target);
    assert.equal(options.cache, 'no-store');
    assert.ok(url.searchParams.has('run'));
    if (url.hostname === hosts.www) {
      assert.equal(options.redirect, 'manual');
      url.hostname = hosts.site;
      if (stale.includes('www')) url.search = '';
      return Response.redirect(url, 308);
    }
    const app = Object.keys(hosts).find((key) => hosts[key] === url.hostname);
    assert.ok(['docs', 'hub'].includes(app));
    assert.equal(url.pathname, '/web-delivery.json');
    assert.equal(options.redirect, 'error');
    if (missing.includes(app)) return new Response(null, { status: 404 });
    return Response.json(siteMarker(app, stale.includes(app) ? previous : snapshot));
  };
}

test('an invalid apex marker or transient request failure cannot start a new release history', async () => {
  assert.equal(await liveSnapshot(async () => new Response(null, { status: 404 })), null);
  assert.deepEqual(await liveSnapshot(async () => Response.json(previous)), previous);
  await assert.rejects(
    liveSnapshot(async () => Response.json(null)),
    /Invalid published/,
  );
  await assert.rejects(
    liveSnapshot(async () => new Response(null, { status: 503 })),
    /503/,
  );
});

test('only matching public origins and a path-preserving 308 qualify as unchanged', async () => {
  const target = { inputs };
  const check = (stale, missing) => inconsistentSites(target, publicSites(target, stale, missing));
  assert.deepEqual(await check(), []);
  assert.deepEqual(await check(['hub']), ['hub']);
  assert.deepEqual(await check(['docs', 'www'], ['hub']), ['docs', 'hub', 'www']);
  await assert.rejects(
    inconsistentSites(target, async () => new Response(null, { status: 503 })),
    /503/,
  );
});

function cloud({
  unbound,
  fail,
  rule = inputs.www,
  active = 'legacy',
  www = '',
  prior = 'bootstrap',
  stale = [],
  independent,
  split = true,
} = {}) {
  const snapshot = { inputs: { ...inputs, www: rule } };
  const initial = {
    docs: split ? [traffic(1, 25), traffic(2, 75)] : [traffic(1)],
    site: [traffic(1)],
    hub: [traffic(1)],
    www: [traffic(1)],
  };
  const live = structuredClone(initial),
    uploads = [],
    writes = [];
  const deployments = Object.fromEntries(Object.keys(initial).map((app) => [app, { id: id(0) }]));
  function checkJournal() {
    for (const [app, versions] of Object.entries(initial)) {
      assert.equal(journal.before[app].id, id(0));
      assert.deepEqual(journal.before[app].versions, versions);
    }
  }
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
        ? { deployments: [{ ...deployments[app], versions: live[app] }] }
        : { annotations: { 'workers/message': app === 'www' ? www : active } };
    assert.equal(resource, 'deployments');
    checkJournal();
    assert.equal(journal.changes.length, uploads.length);
    writes.push(app);
    live[app] = body.versions;
    deployments[app] = { id: id(writes.length), annotations: body.annotations };
    if (app === fail && writes.filter((x) => x === app).length === 1) throw new Error('lost response');
    return deployments[app];
  };
  return {
    initial,
    live,
    uploads,
    writes,
    deployments,
    request,
    publish: () =>
      publish({
        snapshot,
        probe: publicSites(snapshot, stale),
        previous: prior,
        request,
        record: (state) => {
          journal = structuredClone(state);
        },
        stage: (app) => {
          checkJournal();
          if (app === independent) deployments[app] = { id: id(9) };
          uploads.push(app);
          return id(2 + uploads.length);
        },
      }),
    rollback: () => rollback(journal, request),
  };
}

test('an unchanged manual run reads all four bindings, deployments and versions without writes', async () => {
  const snapshot = { inputs };
  const settings = { active: 'web:' + snapshotHash(snapshot), split: false };
  for (const www of ['', 'rule:' + inputs.www]) {
    const deployment = cloud({ ...settings, www });
    const paths = new Set();
    await checkAccess(snapshot, async (path, body) => {
      assert.equal(body, undefined);
      paths.add(path);
      return deployment.request(path);
    });
    for (const [app, host] of Object.entries(hosts)) {
      assert.ok(paths.has('domains?hostname=' + host));
      assert.ok(paths.has('scripts/tunnelde-' + app + '/deployments'));
      assert.ok(paths.has('scripts/tunnelde-' + app + '/versions/' + id(1)));
    }
    assert.deepEqual(deployment.writes, []);
  }
  for (const problem of [
    { unbound: 'hub' },
    { active: 'web:' + sha256('older') },
    { www: 'rule:' + sha256('different') },
    { split: true },
  ]) {
    const deployment = cloud({ ...settings, ...problem });
    await assert.rejects(checkAccess(snapshot, deployment.request), /binding|version|split/);
    assert.deepEqual(deployment.writes, []);
  }
  const deployment = cloud(settings);
  await assert.rejects(
    checkAccess(snapshot, (path) => {
      if (path.includes('tunnelde-www/versions/')) throw new Error('Version read denied');
      return deployment.request(path);
    }),
    /read denied/,
  );
});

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
  const duplicate = cloud({ active: 'web:' + snapshotHash({ inputs }), split: false });
  await duplicate.publish();
  assert.deepEqual(duplicate.uploads, []);
});

test('repairs only stale origins even when the apex already advertises this snapshot', async () => {
  for (const stale of [['docs'], ['hub'], ['docs', 'hub'], ['www']]) {
    const deployment = cloud({ active: 'web:' + snapshotHash({ inputs }), split: false, stale });
    await deployment.publish();
    assert.deepEqual(deployment.writes, stale);
    await deployment.rollback();
    assert.deepEqual(deployment.live, deployment.initial);
  }
});

test('an unrelated deployment of the same version blocks both promotion and rollback', async () => {
  const conflict = cloud({ independent: 'docs' });
  await assert.rejects(conflict.publish(), /Concurrent deployment/);
  assert.deepEqual(conflict.writes, []);
  for (const fail of [undefined, 'hub']) {
    const deployment = cloud({ fail });
    if (fail) await assert.rejects(deployment.publish(), /lost response/);
    else await deployment.publish();
    const hub = deployment.live.hub;
    deployment.deployments.hub = { id: id(9) };
    await assert.rejects(deployment.rollback(), /Incomplete/);
    assert.deepEqual(deployment.live, { ...deployment.initial, hub });
  }
});

test('does not overwrite an independent rollout, still restores other Workers', async () => {
  const deployment = cloud();
  await deployment.publish();
  deployment.live.hub = [traffic(9)];
  await assert.rejects(deployment.rollback(), /Incomplete/);
  assert.deepEqual(deployment.live, { ...deployment.initial, hub: [traffic(9)] });
});
