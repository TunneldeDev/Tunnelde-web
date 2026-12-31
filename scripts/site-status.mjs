import { readFile, writeFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import { sha256 } from '../apps/hub/scripts/snapshot.mjs';

export const hosts = {
  docs: 'docs.tunnelde.dev',
  hub: 'plugins.tunnelde.dev',
  www: 'www.tunnelde.dev',
  site: 'tunnelde.dev',
};
const peers = ['docs', 'hub'];
const marker = 'web-delivery.json';
export const markerPath = (app) => 'apps/' + app + '/dist/' + marker;
export const snapshotHash = (snapshot) => sha256(JSON.stringify(snapshot));
export const siteMarker = (app, snapshot) => ({
  schema: 1,
  app,
  snapshot: snapshotHash(snapshot),
});

// Keep the full release history on the apex only. The other origins identify
// both their role and the exact snapshot that passed the same build.
export async function writeMarkers(snapshot) {
  await writeFile(markerPath('site'), JSON.stringify(snapshot));
  for (const app of peers) {
    await writeFile(markerPath(app), JSON.stringify(siteMarker(app, snapshot)));
  }
}

export async function checkMarkers(snapshot) {
  for (const app of peers) {
    const actual = JSON.parse(await readFile(markerPath(app), 'utf8'));
    if (!isDeepStrictEqual(actual, siteMarker(app, snapshot)))
      throw new Error('Mismatched build marker for ' + app);
  }
}

const requestOptions = () => ({
  redirect: 'error',
  signal: AbortSignal.timeout(20000),
  cache: 'no-store',
});

export async function readMarker(app, request = fetch) {
  const url = 'https://' + hosts[app] + '/' + marker + '?run=' + Date.now();
  const response = await request(url, requestOptions());
  if (response.status === 404) return undefined;
  if (!response.ok) throw new Error('Cannot read ' + app + ' marker (' + response.status + ')');
  return response.json();
}

export async function redirectMatches(request = fetch) {
  const path = '/zh-cn/download/beta/?from=www&path=a%2Fb&run=' + Date.now();
  const response = await request('https://' + hosts.www + path, {
    ...requestOptions(),
    redirect: 'manual',
  });
  await response.body?.cancel();
  if (
    response.status === 401 ||
    response.status === 403 ||
    response.status === 429 ||
    response.status >= 500
  )
    throw new Error('Cannot check www redirect (' + response.status + ')');
  return response.status === 308 && response.headers.get('location') === 'https://' + hosts.site + path;
}

// A successful apex switch alone cannot prove that a rollout (or rollback)
// completed. Check all siblings before skipping work and after changing traffic.
export async function inconsistentSites(snapshot, request = fetch) {
  const results = await Promise.all([
    ...peers.map(async (app) => {
      const actual = await readMarker(app, request);
      return isDeepStrictEqual(actual, siteMarker(app, snapshot)) ? null : app;
    }),
    redirectMatches(request).then((ok) => (ok ? null : 'www')),
  ]);
  return results.filter(Boolean);
}
