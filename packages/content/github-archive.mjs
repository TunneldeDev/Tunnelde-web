import { gunzipSync } from 'node:zlib';
import { setTimeout as delay } from 'node:timers/promises';

// Public archives never receive the API token used to resolve a release.
export async function githubArchive(repo, sha, limit) {
  if (!/^TunneldeDev\/[a-zA-Z0-9-]+$/.test(repo) || !/^[a-f0-9]{40}$/.test(sha)) {
    throw new Error('Invalid archive reference');
  }
  const url = 'https://codeload.github.com/' + repo + '/tar.gz/' + sha;
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(url, {
      headers: { Accept: 'application/octet-stream' },
      redirect: 'error',
      signal: AbortSignal.timeout(90000),
    }).catch((error) => {
      if (attempt >= 2) throw error;
      return null;
    });
    if (!response || (response.status >= 500 && attempt < 2)) {
      await response?.body?.cancel();
      await delay(500 * (attempt + 1));
      continue;
    }
    if (!response.ok) throw new Error('GitHub archive download failed (' + response.status + ')');
    const chunks = [];
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > limit) throw new Error('Archive exceeds size limit');
      chunks.push(chunk);
    }
    return gunzipSync(Buffer.concat(chunks), { maxOutputLength: limit });
  }
}

// Expose regular files only. Each consumer also validates its own path allowlist.
export function* regularFiles(archive, kind = 'source') {
  for (let offset = 0; offset < archive.length;) {
    const header = archive.subarray(offset, offset + 512);
    if (header.length !== 512) throw new Error('Short archive header');
    if (!header[0]) break;
    const field = (start, length) => header.toString('utf8', start, start + length).split('\0')[0];
    const sizeField = field(124, 12).trim();
    if (!/^[0-7]+$/.test(sizeField)) throw new Error('Invalid entry size');
    const size = parseInt(sizeField, 8);
    const start = offset + 512;
    offset = start + Math.ceil(size / 512) * 512;
    if (offset > archive.length) throw new Error('Short archive entry');
    if (header[156] !== 48 && header[156] !== 0) continue;
    const name = [field(345, 155), field(0, 100)].filter(Boolean).join('/');
    const path = name.slice(name.indexOf('/') + 1);
    if (
      !name.includes('/') ||
      !path ||
      /[\\:\0]/.test(path) ||
      path.split('/').some((part) => !part || part === '.' || part === '..')
    )
      throw new Error('Invalid ' + kind + ' archive path');
    yield [path, archive.subarray(start, start + size)];
  }
}
