import { spawn } from 'node:child_process';
import { syncReleases } from './releases.mjs';

function run(app) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['scripts/sync.mjs', ...(app === 'docs' ? ['--desktop'] : [])], {
      cwd: new URL('../apps/' + app + '/', import.meta.url),
      stdio: 'inherit',
    });
    child.on('error', reject);
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error('Sync failed for ' + app))));
  });
}
await syncReleases();
await Promise.all([run('docs'), run('hub')]);
