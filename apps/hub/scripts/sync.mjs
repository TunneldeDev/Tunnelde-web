import { readFile } from 'node:fs/promises';
import { githubFile, inBatches } from './github.mjs';
import { cachePath, pinsPath, writeAtomically } from './local-files.mjs';
import { registryFile, supportingFiles } from './pins.mjs';
import { verifyRegistry, verifySnapshot } from './snapshot.mjs';

async function main() {
  const pins = JSON.parse(await readFile(pinsPath, 'utf8'));
  const fresh = process.argv.includes('--fresh') || ['1', 'true'].includes(process.env.CI ?? '');
  if (!fresh) {
    try {
      verifySnapshot(JSON.parse(await readFile(cachePath, 'utf8')), pins);
      console.log('Hub snapshot already verified at ' + pins.revision);
      return;
    } catch {
      // Missing, stale, and invalid caches are replaced only after verification.
    }
  }
  const registry = await githubFile(registryFile(pins));
  const entries = verifyRegistry(registry, pins);
  const inputs = await inBatches(supportingFiles(pins, entries), async (source) => [source.key, await githubFile(source)]);
  const sources = { registry, ...Object.fromEntries(inputs) };
  verifySnapshot(sources, pins);
  await writeAtomically(cachePath, JSON.stringify(sources) + '\n');
  console.log('Verified ' + entries.length + ' Hub entries at ' + pins.revision);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
