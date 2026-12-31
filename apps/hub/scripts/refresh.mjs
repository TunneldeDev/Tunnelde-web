import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { githubFile } from './github.mjs';
import { appDirectory, cachePath, dataDirectory, pinsPath, writeAtomically } from './local-files.mjs';
import { registryFile } from './pins.mjs';
import { collectRefresh, verifyExistingVersions } from './refresh-sources.mjs';

async function previousPins() {
  try {
    return JSON.parse(await readFile(pinsPath, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return undefined;
    throw error;
  }
}

async function testCandidate(pins, sources) {
  // Use candidate-only files so a failed test leaves the published inputs untouched.
  await mkdir(dataDirectory, { recursive: true });
  const staging = await mkdtemp(fileURLToPath(new URL('refresh-', dataDirectory)));
  try {
    const stagedPins = join(staging, 'pins.json');
    const stagedSnapshot = join(staging, 'hub.json');
    await Promise.all([writeFile(stagedPins, pins), writeFile(stagedSnapshot, sources)]);
    const tests = (await readdir(new URL('scripts/', appDirectory)))
      .filter((name) => name.endsWith('.test.mjs')).sort().map((name) => 'scripts/' + name);
    execFileSync(process.execPath, ['--test', ...tests], {
      cwd: fileURLToPath(appDirectory),
      stdio: 'inherit',
      env: { ...process.env, TUNNELDE_HUB_TEST_PINS: stagedPins, TUNNELDE_HUB_TEST_SNAPSHOT: stagedSnapshot },
      windowsHide: true,
    });
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

async function main() {
  const checkOnly = process.argv.includes('--check');
  if (process.argv.slice(2).some((arg) => arg !== '--check')) throw new Error('Usage: node scripts/refresh.mjs [--check]');
  const previous = await previousPins();
  const candidate = await collectRefresh();
  if (previous) {
    const file = registryFile(previous);
    const registry = previous.revision === candidate.pins.revision ? candidate.sources.registry
      : await githubFile(file);
    verifyExistingVersions(previous, registry, candidate);
  }
  const pins = JSON.stringify(candidate.pins, null, 2) + '\n';
  const snapshot = JSON.stringify(candidate.sources) + '\n';
  await testCandidate(pins, snapshot);
  if (!checkOnly) {
    // A stale cache is recoverable through sync. Promote pins last.
    await writeAtomically(cachePath, snapshot);
    if (pins !== await readFile(pinsPath, 'utf8').catch((error) => {
      if (error.code === 'ENOENT') return undefined;
      throw error;
    })) await writeAtomically(pinsPath, pins);
  }
  console.log((checkOnly ? 'Validated' : 'Refreshed') + ' Hub ' + candidate.pins.revision +
    ' with ' + Object.keys(candidate.pins.manifests).length + ' release manifests');
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
