import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { maxSourceBytes } from './github.mjs';
import { matchesDigest, matchesId, registryFile, supportingFiles, quickId, studioId } from './pins.mjs';

const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const version = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const color = /^#[0-9a-f]{6}$/i;
const runtimes = ['theme', 'node', 'frontend', 'declarative'];
export const sha256 = (value) => createHash('sha256').update(value).digest('hex');

/**
 * @typedef {object} RegistryEntry
 * @property {string} id
 * @property {string} name
 * @property {string} author
 * @property {string} description
 * @property {string} readme
 * @property {string} runtime
 * @property {number} apiVersion
 * @property {{tunnelde?: string, node?: string}} [engines]
 * @property {string[]} tags
 * @property {string} url
 * @property {string} sha256
 * @property {string} version
 * @property {string} repository
 */

/**
 * @typedef {object} Theme
 * @property {string} id
 * @property {string} name
 * @property {'dark'|'light'} appearance
 * @property {string} accent
 * @property {Record<'background'|'editor'|'sidebar'|'terminalBackground'|'terminalForeground', string>} colors
 */

function check(condition, field) {
  if (!condition) throw new Error('Invalid Hub snapshot field: ' + field);
}

function record(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function string(value, max) {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= max;
}

/** @returns {RegistryEntry[]} */
export function validateRegistry(registry) {
  check(record(registry) && registry.version === 1 && Array.isArray(registry.plugins)
    && registry.plugins.length > 0 && registry.plugins.length <= 1024, 'registry');
  const ids = new Set();
  const repositories = new Set();
  return registry.plugins.map((entry) => {
    check(record(entry) && matchesId(entry.id) && !ids.has(entry.id), 'id');
    ids.add(entry.id);
    const prefix = entry.id + '.';
    check(string(entry.name, 160) && string(entry.author, 120)
      && string(entry.description, 1000) && string(entry.readme, 64 * 1024), prefix + 'text');
    check(string(entry.version, 80) && version.test(entry.version) && runtimes.includes(entry.runtime)
      && entry.apiVersion === 1, prefix + 'version, runtime or API');
    check(Array.isArray(entry.tags) && entry.tags.length <= 32
      && entry.tags.every((tag) => string(tag, 60) && slug.test(tag))
      && new Set(entry.tags).size === entry.tags.length, prefix + 'tags');
    check(entry.engines === undefined || (record(entry.engines) && Object.entries(entry.engines)
      .every(([key, range]) => ['node', 'tunnelde'].includes(key) && string(range, 120))), prefix + 'engines');
    check(matchesDigest(entry.sha256), prefix + 'sha256');
    check(string(entry.url, 512), prefix + 'url');
    const release = /^https:\/\/github\.com\/([a-z0-9][a-z0-9-]*\/[\w.-]+)\/releases\/download\/([^/?#]+)\/([^/?#]+)$/i.exec(entry.url);
    check(release && release[0] === entry.url && !release[1].split('/').some((segment) => segment === '.' || segment === '..')
      && release[2] === 'v' + entry.version && release[3] === entry.id + '-' + entry.version + '.zip',
    prefix + 'release');
    const repositoryKey = release[1].toLowerCase();
    check(!repositories.has(repositoryKey), prefix + 'duplicate repository');
    repositories.add(repositoryKey);
    // Whitelist projected fields. Registry README is handled by a Markdown sanitizer.
    const { id, name, author, description, readme, runtime, apiVersion, engines, tags, url, sha256 } = entry;
    return { id, name, author, description, readme, runtime, apiVersion, engines, tags, url, sha256,
      version: entry.version, repository: release[1] };
  });
}

function verifySource(contents, { key, sha256: digest }) {
  check(string(contents, maxSourceBytes) && Buffer.byteLength(contents) <= maxSourceBytes
    && sha256(contents) === digest, key + '.digest');
}

export function verifyRegistry(contents, pins) {
  verifySource(contents, registryFile(pins));
  return validateRegistry(JSON.parse(contents));
}

const manifestFields = ['id', 'version', 'runtime', 'apiVersion', 'name', 'author', 'description', 'engines', 'tags'];

export function validateManifest(source, entry) {
  const manifest = JSON.parse(source);
  check(record(manifest) && manifestFields.every((key) => isDeepStrictEqual(manifest[key], entry[key])),
    entry.id + '.manifest');
  check(Array.isArray(manifest.permissions) && manifest.permissions.length <= 64
    && manifest.permissions.every((permission) => string(permission, 80) && /^[a-zA-Z][\w.]*$/.test(permission))
    && new Set(manifest.permissions).size === manifest.permissions.length, entry.id + '.permissions');
  return manifest;
}

function studioPalettes(studio) {
  check(Array.isArray(studio.themes) && studio.themes.length > 0 && studio.themes.length <= 32,
    'studio-themes.palettes');
  const themeIds = new Set();
  return studio.themes.map(({ id, name, appearance, accent, colors }) => {
    check(string(id, 80) && slug.test(id) && !themeIds.has(id) && string(name, 120)
      && ['dark', 'light'].includes(appearance) && color.test(accent) && record(colors), 'theme palette');
    themeIds.add(id);
    const palette = {};
    for (const field of ['background', 'sidebar', 'editor', 'terminalBackground', 'terminalForeground']) {
      check(typeof colors[field] === 'string' && color.test(colors[field]), 'theme palette color');
      palette[field] = colors[field];
    }
    return { id, name, appearance, accent, colors: palette };
  });
}

/**
 * @returns {{entries: RegistryEntry[], themes: Theme[], permissions: Record<string, string[]>,
 * manifestRevisions: Record<string, string>,
 * quickReadmes?: {'en-us': string, 'zh-cn': string}}}
 */
export function verifySnapshot(sources, pins) {
  check(record(sources), 'sources');
  const entries = verifyRegistry(sources.registry, pins);
  const targets = supportingFiles(pins, entries);
  check(Object.keys(sources).length === targets.length + 1, 'sources');
  for (const target of targets) verifySource(sources[target.key], target);
  const manifests = new Map(
    entries.map((entry) => [entry.id, validateManifest(sources['manifest/' + entry.id], entry)]),
  );
  const studio = manifests.get(studioId);
  return {
    entries,
    themes: studio ? studioPalettes(studio) : [],
    permissions: Object.fromEntries([...manifests].map(([id, manifest]) => [id, manifest.permissions])),
    manifestRevisions: Object.fromEntries(entries.map(({ id }) => [id, pins.manifests[id].commit])),
    quickReadmes: manifests.has(quickId)
      ? { 'en-us': sources['quickReadme/en-us'], 'zh-cn': sources['quickReadme/zh-cn'] }
      : undefined,
  };
}
