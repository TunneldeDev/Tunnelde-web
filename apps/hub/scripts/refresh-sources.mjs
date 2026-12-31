import semver from 'semver';
import { hubRepository, matchesCommit, quickId, readmeLocales } from './pins.mjs';
import { githubFile, githubJson, inBatches } from './github.mjs';
import { sha256, validateManifest, validateRegistry, verifySnapshot } from './snapshot.mjs';

export function verifyRelease(entry, release) {
  const tag = 'v' + entry.version;
  const assets = Array.isArray(release?.assets)
    ? release.assets.filter((asset) => asset?.browser_download_url === entry.url) : [];
  if (release?.tag_name !== tag || release.draft !== false
    || assets.length !== 1 || assets[0].state !== 'uploaded' || assets[0].digest !== 'sha256:' + entry.sha256) {
    throw new Error('Published ZIP does not match the Hub registry for ' + entry.id + ' ' + tag);
  }
}

export async function collectRefresh(getJson = githubJson, getFile = githubFile) {
  const branch = await getJson('repos/' + hubRepository + '/branches/main');
  const revision = branch?.commit?.sha;
  if (!matchesCommit(revision)) throw new Error('GitHub returned an invalid Hub main commit');

  const registry = await getFile({ repo: hubRepository, commit: revision, file: 'registry.json' });
  const entries = validateRegistry(JSON.parse(registry));
  entries.sort((left, right) => left.id < right.id ? -1 : 1);
  const pins = { revision, registry: sha256(registry), manifests: {}, quickReadmes: {} };
  const sources = { registry };
  const manifests = await inBatches(entries, async (entry) => {
    const repo = entry.repository;
    const api = 'repos/' + repo;
    const tag = encodeURIComponent('v' + entry.version);
    const [release, resolved] = await Promise.all([
      getJson(api + '/releases/tags/' + tag),
      getJson(api + '/commits/' + encodeURIComponent('refs/tags/v' + entry.version)),
    ]);
    verifyRelease(entry, release);
    const commit = resolved?.sha;
    if (!matchesCommit(commit)) throw new Error('GitHub returned an invalid release commit for ' + entry.id);
    const manifest = await getFile({ repo, commit, file: 'tunnelde-plugin.json' });
    validateManifest(manifest, entry);
    return { id: entry.id, commit, manifest };
  });
  for (const { id, commit, manifest } of manifests) {
    sources['manifest/' + id] = manifest;
    pins.manifests[id] = { commit, sha256: sha256(manifest) };
  }
  const quick = entries.find(({ id }) => id === quickId);
  if (!quick) throw new Error('Quick Commands is missing from the Hub registry');
  for (const lang of readmeLocales) {
    const file = 'README.' + lang + '.md';
    const readme = await getFile({ repo: quick.repository, commit: pins.manifests[quickId].commit, file });
    sources['quickReadme/' + lang] = readme;
    pins.quickReadmes[lang] = sha256(readme);
  }
  verifySnapshot(sources, pins);
  return { pins, sources };
}

export function verifyExistingVersions(previousPins, previousRegistry, candidate) {
  if (sha256(previousRegistry) !== previousPins.registry) throw new Error('Previously pinned registry digest did not match');
  const previous = new Map(validateRegistry(JSON.parse(previousRegistry)).map((entry) => [entry.id, entry]));
  for (const entry of validateRegistry(JSON.parse(candidate.sources.registry))) {
    const old = previous.get(entry.id);
    if (!old) continue;
    if (semver.lt(entry.version, old.version)) throw new Error('Refusing Hub downgrade for ' + entry.id);
    if (entry.version !== old.version) continue;
    const oldManifest = previousPins.manifests[entry.id];
    const newManifest = candidate.pins.manifests[entry.id];
    if (old.url !== entry.url || old.sha256 !== entry.sha256 || !oldManifest
      || oldManifest.commit !== newManifest.commit || oldManifest.sha256 !== newManifest.sha256
      || (entry.id === quickId && readmeLocales.some((lang) =>
        previousPins.quickReadmes?.[lang] !== candidate.pins.quickReadmes[lang]))) {
      throw new Error('Existing release changed without a new version: ' + entry.id + ' v' + entry.version);
    }
  }
}
