import { appendFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { githubJson } from '../apps/hub/scripts/github.mjs';
import { regularFiles } from '../packages/content/github-archive.mjs';
import { snapshotHash } from './site-status.mjs';

const repository = 'TunneldeDev/Tunnelde-web';
const api = 'repos/' + repository + '/actions/';
const inventory = 'site/dist/retained-assets.json';
const eligible =
  /^(?:site|hub|docs)\/dist\/(?:_astro\/[\w.-]+\.[\w-]{8}|desktop\/assets\/[\w.-]+-[\w-]{8})\.(?:js|css|woff2?|webp|svg|png|avif)$/;
const events = new Set(['push', 'schedule', 'workflow_dispatch', 'repository_dispatch']);

// Only an upstream dev run that passed live acceptance may supply old chunks.
// The tar must additionally match the entire active snapshot, not just its SHA.
export async function findArtifact(previous, request = githubJson) {
  if (!previous) return;
  const sha = previous.inputs.commit;
  const { artifacts } = await request(api + 'artifacts?per_page=100');
  for (const { id, name, expired, workflow_run: run } of artifacts) {
    if (
      expired ||
      !Number.isSafeInteger(id) ||
      !Number.isSafeInteger(run?.id) ||
      run.head_repository_id !== run.repository_id ||
      run.head_branch !== 'dev' ||
      run.head_sha !== sha ||
      !/^tunnelde-static-sites-\d+$/.test(name)
    )
      continue;
    const info = await request(api + 'runs/' + run.id);
    if (
      info.conclusion === 'success' &&
      events.has(info.event) &&
      info.path === '.github/workflows/website-delivery.yml' &&
      info.head_branch === 'dev' &&
      info.head_sha === sha &&
      info.head_repository?.full_name === repository &&
      name === 'tunnelde-static-sites-' + info.run_attempt
    )
      return { id, run: run.id };
  }
}

// Do not extract the archive. Never overlay HTML, scripts with stable names,
// Worker configuration, the current build or any files retained from an older run.
export async function retain(previous, archive, root = 'apps') {
  const files = new Map(regularFiles(archive, 'website'));
  const marker = files.get('site/dist/web-delivery.json');
  if (!marker || snapshotHash(JSON.parse(marker)) !== snapshotHash(previous))
    throw new Error('The prior build does not match the published snapshot');
  const carried = new Set(JSON.parse(files.get(inventory) ?? '[]'));
  const added = [];
  let bytes = 0;
  for (const [path, contents] of files) {
    if (!eligible.test(path) || carried.has(path)) continue;
    const dest = join(root, path);
    try {
      await stat(dest);
      continue;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    bytes += contents.length;
    if (contents.length > 25 * 1024 ** 2 || bytes > 64 * 1024 ** 2 || added.length >= 1024)
      throw new Error('Previous static assets exceed the handoff budget');
    await mkdir(dirname(dest), { recursive: true });
    await writeFile(dest, contents, { flag: 'wx' });
    added.push(path);
  }
  await writeFile(join(root, inventory), JSON.stringify(added.sort()));
  return added;
}

if (import.meta.main) {
  const { previous } = JSON.parse(await readFile('.tmp/sync-plan.json', 'utf8'));
  if (process.argv[2] === 'find') {
    const artifact = await findArtifact(previous);
    if (artifact)
      await appendFile(process.env.GITHUB_OUTPUT, 'id=' + artifact.id + '\nrun=' + artifact.run + '\n');
    else console.log('No prior verified archive available within retention.');
  } else if (process.argv[2] === 'retain') {
    const file = '.tmp/previous/sites.tar';
    if ((await stat(file)).size > 512 * 1024 ** 2) throw new Error('Previous archive too large');
    const added = await retain(previous, await readFile(file));
    console.log('Retaining', added.length, 'immutable assets for existing tabs');
  } else throw new Error('Expected find or retain');
}
