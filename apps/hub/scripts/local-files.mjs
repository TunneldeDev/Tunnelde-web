import { randomUUID } from 'node:crypto';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';

export const appDirectory = new URL('../', import.meta.url);
export const dataDirectory = new URL('.data/', appDirectory);
export const cachePath = new URL('hub.json', dataDirectory);
export const pinsPath = new URL('scripts/pins.json', appDirectory);

export async function writeAtomically(path, contents) {
  await mkdir(new URL('./', path), { recursive: true });
  const temporary = new URL('hub-' + randomUUID() + '.tmp', path);
  try {
    await writeFile(temporary, contents, { flag: 'wx' });
    await rename(temporary, path);
  } finally {
    await rm(temporary, { force: true });
  }
}
