import { mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const stagingDirectory = join(import.meta.dirname, '.data');
const source = /^src\/(?:[\w-]+\/)*[\w-]+(?:\.[\w-]+)*\.(?:css|tsx?|json|svg)$/;

// Only first-party browser sources enter the compiler. Never use release build
// scripts, native code, package manifests, Vite configuration or debug fixtures.
export async function writeFrontend(sha, files, data = stagingDirectory) {
  if (!/^[a-f0-9]{40}$/.test(sha)) throw new Error('Invalid desktop commit');
  await mkdir(data, { recursive: true });
  const stage = await mkdtemp(join(data, 'source-'));
  const names = new Set();
  try {
    for (const [name, bytes] of files) {
      const extra = [
        'THIRD_PARTY_NOTICES.md',
        'assets/brand/favicon.png',
        'assets/brand/mark-256.png',
      ].includes(name);
      if (!extra && (!name.startsWith('src/') || name.startsWith('src/debugger/'))) continue;
      if ((!extra && !source.test(name)) || names.has(name.toLowerCase()) || bytes.length > 2 ** 21)
        throw new Error('Invalid desktop source entry');
      names.add(name.toLowerCase());
      const file = join(stage, name);
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, bytes, { flag: 'wx' });
    }
    if (!names.has('src/components/layout/appshell.tsx')) throw new Error('Desktop shell missing');
    const dest = join(data, sha);
    await rm(dest, { recursive: true, force: true });
    await rename(stage, dest);
    console.log('Desktop frontend', sha, names.size, 'source files');
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
}
