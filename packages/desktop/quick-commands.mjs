import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { githubArchive, regularFiles } from '../content/github-archive.mjs';

// Only the audited presentation layer. Never download or run a registry entry point.
const revision = 'a028938b4799dd43e25140dbb894dc3e94f3f1bf';
const files = {
  'render.mjs': 'a9aec62ec6b6021aeea7b6f49e13f924c05c66a6b443016584466052c5729efc',
  'model.mjs': 'c9ab121f99793dfa5085b06ea3fea00d46885d76cbbbdde703cedd9da6331834',
  'translations.mjs': '2a7e17779e2f1431583c8e28d7ca13f2538b5463f35b61489ba859d8c0b66a71',
  'index.css': '6e2fb289c960756c19ebb5b777856536adb6ca15f23466d2d1146b0326cb4184',
};
const matches = (name, bytes) =>
  bytes && createHash('sha256').update(bytes).digest('hex') === files[name];

export async function prepareQuickCommands() {
  const dir = '.data/quick-commands/';
  await mkdir(dir, { recursive: true });
  const names = Object.keys(files);
  const cached = await Promise.all(names.map((name) => readFile(dir + name).catch(() => null)));
  if (cached.every((data, index) => matches(names[index], data))) return revision;
  const archive = await githubArchive(
    'TunneldeDev/Tunnelde-plugin-quick-commands',
    revision,
    8 * 1024 * 1024,
  );
  const entries = new Map(regularFiles(archive));
  for (const name of names) {
    const data = entries.get('ui/' + name);
    if (!matches(name, data)) throw new Error('Quick Commands source mismatch: ' + name);
    await writeFile(dir + name, data);
  }
  return revision;
}
