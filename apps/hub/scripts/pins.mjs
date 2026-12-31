export const hubRepository = 'TunneldeDev/Tunnelde-hub';
export const quickId = 'quick-commands';
export const studioId = 'studio-themes';
export const readmeLocales = ['en-us', 'zh-cn'];

export const matchesId = (value) => typeof value === 'string'
  && value.length <= 80 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
export const matchesCommit = (value) => typeof value === 'string' && /^[0-9a-f]{40}$/.test(value);
export const matchesDigest = (value) => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
export function registryFile(pins) {
  if (!matchesCommit(pins?.revision) || !matchesDigest(pins.registry)) {
    throw new Error('Invalid Hub source pins');
  }
  return { key: 'registry', repo: hubRepository, commit: pins.revision, file: 'registry.json', sha256: pins.registry };
}

export function supportingFiles(pins, entries) {
  if (!pins.manifests || typeof pins.manifests !== 'object' || Array.isArray(pins.manifests)
    || Object.keys(pins.manifests).length !== entries.length
    || !entries.every(({ id }) => Object.hasOwn(pins.manifests, id))) {
    throw new Error('Invalid Hub manifest coverage');
  }
  const sources = [];
  for (const { id, repository } of entries) {
    const pin = pins.manifests[id];
    if (!matchesCommit(pin?.commit) || !matchesDigest(pin.sha256)) {
      throw new Error('Invalid Hub manifest pin: ' + id);
    }
    sources.push({ key: 'manifest/' + id, repo: repository, commit: pin.commit,
      file: 'tunnelde-plugin.json', sha256: pin.sha256 });
  }
  const quick = entries.find(({ id }) => id === quickId);
  const readmes = pins.quickReadmes;
  if (
    readmes !== undefined &&
    (!readmes ||
      typeof readmes !== 'object' ||
      Array.isArray(readmes) ||
      Object.keys(readmes).length !== (quick ? readmeLocales.length : 0))
  ) {
    throw new Error('Invalid Quick Commands README coverage');
  }
  if (!quick) return sources;
  for (const lang of readmeLocales) {
    const sha256 = pins.quickReadmes?.[lang];
    if (!matchesDigest(sha256)) throw new Error('Invalid Quick Commands README pin: ' + lang);
    sources.push({ key: 'quickReadme/' + lang, repo: quick.repository, commit: pins.manifests[quickId].commit,
      file: 'README.' + lang + '.md', sha256 });
  }
  return sources;
}
