import { spawnSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
const required = [
  'packages/content/releases.json',
  'apps/docs/.data/sources.json',
  'apps/hub/.data/hub.json',
];
for (const file of required) {
  if (!statSync(file, { throwIfNoEntry: false })?.isFile())
    throw new Error('Missing synced data. Run pnpm sync before pnpm test.');
}
for (const dir of ['.', 'apps/site', 'apps/hub', 'apps/docs']) {
  const cwd = new URL('../' + dir + '/', import.meta.url);
  const scripts = new URL('scripts/', cwd);
  const tests = readdirSync(scripts)
    .sort()
    .filter((name) => name.endsWith('.test.mjs'))
    .map((file) => 'scripts/' + file);
  if (!tests.length) throw new Error('No tests found in ' + dir);
  const result = spawnSync(process.execPath, ['--test', ...tests], { cwd, stdio: 'inherit' });
  if (result.status !== 0) process.exit(result.status ?? 1);
}
