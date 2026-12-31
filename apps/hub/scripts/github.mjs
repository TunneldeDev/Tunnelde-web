import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

export const maxSourceBytes = 512 * 1024;
const maxMetadataBytes = 2 * 1024 * 1024;
const run = promisify(execFile);
const sourceAccept = 'application/vnd.github.raw+json';
const metadataAccept = 'application/vnd.github+json';

async function readBounded(response, limit) {
  if (!response.ok || !response.body) throw new Error('GitHub returned HTTP ' + response.status);
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.byteLength;
    if (size > limit) throw new Error('GitHub response exceeded its size limit');
    chunks.push(chunk);
  }
  return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(Buffer.concat(chunks));
}

async function request(endpoint, accept, limit, rawUrl) {
  const token = process.env.GITHUB_TOKEN;
  const api = () => get('https://api.github.com/' + endpoint, {
    Accept: accept, ...(token ? { Authorization: 'Bearer ' + token } : {}),
  });
  const get = async (url, headers) => readBounded(await fetch(url, {
    headers,
    redirect: 'error',
    signal: AbortSignal.timeout(12_000),
  }), limit);
  const raw = () => get(rawUrl);
  const attempts = !rawUrl ? [api] : (token ? [api, raw] : [raw, api]);
  for (const attempt of attempts) {
    try {
      return await attempt();
    } catch {
      // Try the other GitHub endpoint or an existing local gh login.
    }
  }
  try {
    const { stdout } = await run('gh', ['api', endpoint, '-H', 'Accept: ' + accept], {
      timeout: 20_000,
      maxBuffer: limit,
      windowsHide: true,
    });
    return stdout;
  } catch {
    throw new Error('Could not read GitHub source ' + endpoint);
  }
}

export async function githubJson(endpoint) {
  return JSON.parse(await request(endpoint, metadataAccept, maxMetadataBytes));
}

export function githubFile({ repo, commit, file }) {
  return request('repos/' + repo + '/contents/' + file + '?ref=' + commit, sourceAccept, maxSourceBytes,
    'https://raw.githubusercontent.com/' + repo + '/' + commit + '/' + file);
}

export async function inBatches(items, fn) {
  const results = [];
  for (let start = 0; start < items.length; start += 4) {
    results.push(...await Promise.all(items.slice(start, start + 4).map(fn)));
  }
  return results;
}
