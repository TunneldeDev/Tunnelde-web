import { mkdir, rename, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { pathToFileURL } from 'node:url';
import semver from 'semver';

const repo = 'TunneldeDev/Tunnelde';
const releaseBase = 'https://github.com/' + repo + '/releases';
export const filenames = Object.freeze({
  windows: 'x64-setup.exe',
  armMac: 'aarch64.dmg',
  intelMac: 'x64.dmg',
  linux: 'amd64.AppImage',
  deb: 'amd64.deb',
});
const platforms = Object.keys(filenames);

export function hasCompleteInstallers(assets) {
  return (
    !!assets &&
    Object.keys(assets).length === platforms.length &&
    platforms.every((platform) => {
      const digest = assets[platform]?.digest;
      return Object.hasOwn(assets, platform) && typeof digest === 'string' && /^[a-f0-9]{64}$/.test(digest);
    })
  );
}

export function release(row) {
  const tag = row?.tag_name;
  if (
    !row ||
    row.draft !== false ||
    !/^v\d+\.\d+\.\d+(?:-beta\.\d+)?$/.test(tag) ||
    !semver.valid(tag) ||
    row.prerelease !== tag.includes('-beta.') ||
    row.html_url !== releaseBase + '/tag/' + tag ||
    !Number.isFinite(Date.parse(row.published_at))
  )
    return null;
  const version = tag.slice(1);
  const assets = {};
  for (const [key, suffix] of Object.entries(filenames)) {
    const name = 'Tunnelde_' + version + '_' + suffix;
    const matches = row.assets.filter((a) => a.name === name);
    if (matches.length > 1) throw new Error('Duplicate installer ' + name);
    const [asset] = matches;
    if (!asset) continue;
    const url = releaseBase + '/download/' + tag + '/' + name;
    if (
      asset.state !== 'uploaded' ||
      !Number.isSafeInteger(asset.size) ||
      asset.size < 1 ||
      asset.browser_download_url !== url
    )
      throw new Error('Unexpected download metadata for ' + name);
    const digest = /^sha256:[a-f0-9]{64}$/.test(asset.digest) ? asset.digest.slice(7) : null;
    assets[key] = { name, url, size: asset.size, digest };
  }
  const highlights = (row.body ?? '')
    .split(/<details|\n## /)[0]
    .split(/\r?\n/)
    .filter((line) => /^[-*] /.test(line))
    .slice(0, 5)
    .map((line) =>
      line
        .slice(2)
        .replaceAll('**', '')
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .slice(0, 240),
    );
  const notes = (row.body ?? '').slice(0, 100_000);
  return {
    tag,
    version,
    beta: row.prerelease,
    date: row.published_at,
    url: row.html_url,
    highlights,
    assets,
    notes,
  };
}

export function collect(latest, recent) {
  const stable = release(latest);
  if (!stable || stable.beta || !hasCompleteInstallers(stable.assets))
    throw new Error('The stable release is missing required installers or SHA-256');
  const releases = [
    ...new Map(
      [...recent, latest]
        .map(release)
        .filter(Boolean)
        .map((row) => [row.tag, row]),
    ).values(),
  ].sort((a, b) => semver.rcompare(a.version, b.version));
  const beta = releases.find((r) => r.beta && semver.gt(r.version, stable.version)) ?? null;
  if (beta && !hasCompleteInstallers(beta.assets))
    throw new Error('Beta assets are incomplete (missing installer or SHA-256) for ' + beta.tag);
  const history = releases.slice(0, 30);
  for (const channel of [beta, stable])
    if (channel && !history.some(({ tag }) => tag === channel.tag)) history.push(channel);
  return { stable, beta, history };
}

async function api(path) {
  const headers = { Accept: 'application/vnd.github+json' };
  if (process.env.GITHUB_TOKEN) headers.Authorization = 'Bearer ' + process.env.GITHUB_TOKEN;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch('https://api.github.com/repos/' + repo + '/releases' + path, {
        headers,
        signal: AbortSignal.timeout(30000),
        redirect: 'error',
      });
      if (!response.ok) throw new Error('GitHub Releases returned ' + response.status);
      return await response.json();
    } catch (error) {
      if (attempt === 2) throw error;
      await new Promise((resolve) => setTimeout(resolve, (attempt + 1) * 1500));
    }
  }
}

export async function readReleases() {
  const [latest, recent] = await Promise.all([api('/latest'), api('?per_page=100')]);
  return collect(latest, recent);
}

export async function syncReleases() {
  const data = await readReleases();
  const dir = new URL('../packages/content/', import.meta.url);
  await mkdir(dir, { recursive: true });
  const tmp = fileURLToPath(new URL('releases.json.' + process.pid + '.tmp', dir));
  await writeFile(tmp, JSON.stringify(data, null, 2) + '\n');
  await rename(tmp, new URL('releases.json', dir));
  console.log('Tunnelde', data.stable.tag, data.beta?.tag ?? '(no upcoming beta)');
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) await syncReleases();
