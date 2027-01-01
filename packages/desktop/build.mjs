import { cp, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { build } from 'vite';
import { format } from 'prettier';
import { prepareQuickCommands } from './quick-commands.mjs';
import { verifySnapshots } from '../../apps/docs/scripts/sources.mjs';
import { verifySnapshot } from '../../apps/hub/scripts/snapshot.mjs';

const json = async (path) => JSON.parse(await readFile(path, 'utf8'));
const docs = await json('../../apps/docs/.data/sources.json');
verifySnapshots(docs, await json('../../packages/content/releases.json'));
const { tag, sha } = docs.find((source) => source.channel === 'stable');
const snapshot = await json('../../apps/hub/.data/hub.json');
const pins = await json('../../apps/hub/scripts/pins.json');
const { entries: plugins, themes } = verifySnapshot(snapshot, pins);
const catalogue = plugins.map(
  ({ id, name, version, author, description, tags, runtime, apiVersion }) => {
    const manifest = JSON.parse(snapshot['manifest/' + id]);
    return {
      id,
      name,
      version,
      author,
      description,
      tags,
      runtime,
      apiVersion,
      permissions: manifest.permissions,
      commands: manifest.commands,
      views: manifest.views,
      filePreviews: manifest.filePreviews,
      fileIconThemes: manifest.fileIconThemes,
    };
  },
);
const quickCommands = await prepareQuickCommands();
// Format the real example once at build time, without shipping the engine.
const original =
  '{ "name":"atlas",\n"host":"atlas.example",\n "port":22, "target":\n"localhost:3000" }';
const formatted = (await format(original, { parser: 'json', printWidth: 36 })).trimEnd();
const require = createRequire(import.meta.url);
const desktop = resolve('.data', sha, 'src');
const local = (file) => resolve('src', file);
await build({
  configFile: false,
  envFile: false,
  publicDir: false,
  plugins: [
    {
      name: 'browser-only-views',
      enforce: 'pre',
      resolveId(source, importer) {
        if (
          source === './components/MonitorDashboard' &&
          importer?.endsWith('/monitor/MonitorPage.tsx')
        )
          return local('monitor.jsx');
        if (source === './PdfPreview' && importer?.endsWith('/preview/PreviewRenderer.tsx'))
          return local('unavailable.jsx');
      },
    },
  ],
  base: '/desktop/',
  esbuild: { jsx: 'automatic' },
  define: {
    __DOCUMENT__: JSON.stringify({ original, formatted }),
    __DESKTOP_VERSION__: JSON.stringify(tag.slice(1)),
    __PICTURE_SIZE__: String((await readFile('src/atlas.webp')).length),
    __CATALOGUE__: JSON.stringify(catalogue),
    __PALETTES__: JSON.stringify(themes),
  },
  resolve: {
    alias: [
      { find: '@/features/vnc/VncDesktopPage', replacement: local('unavailable.jsx') },
      { find: '@/lib/preferences/mapping.gen', replacement: local('offline.mjs') },
      { find: '@/debugger/contracts', replacement: local('offline.mjs') },
      { find: /^@tauri-apps\/api\/.+$/, replacement: local('offline.mjs') },
      { find: /^@xterm\/xterm$/, replacement: local('terminal.mjs') },
      { find: 'native-xterm', replacement: require.resolve('@xterm/xterm') },
      { find: '@', replacement: desktop },
    ],
  },
  build: {
    target: 'es2022',
    cssCodeSplit: false,
    assetsInlineLimit: 0,
    outDir: 'dist',
    emptyOutDir: true,
    modulePreload: false,
    rollupOptions: {
      input: local('main.jsx'),
      output: {
        entryFileNames: 'entry.js',
        // Keep the heavy, stable runtimes cacheable across desktop releases.
        manualChunks(id) {
          if (id.includes('/node_modules/@xterm/xterm/')) return 'xterm';
          if (/\/node_modules\/(?:react|react-dom|scheduler)\//.test(id)) return 'react';
        },
        assetFileNames: (asset) =>
          asset.names[0]?.endsWith('.css') ? 'style.css' : 'assets/[name]-[hash][extname]',
      },
    },
  },
});
const web = /^[0-9a-f]{40}$/.test(process.env.GITHUB_SHA) ? process.env.GITHUB_SHA : 'dev';
const source = {
  tag,
  sha,
  repository: 'TunneldeDev/Tunnelde',
  quickCommands,
  license: 'GPL-3.0-only',
  desktopSource: 'https://github.com/TunneldeDev/Tunnelde/tree/' + sha,
  pluginSource: 'https://github.com/TunneldeDev/Tunnelde-plugin-quick-commands/tree/' + quickCommands,
  webSource: 'https://github.com/TunneldeDev/Tunnelde-web/tree/' + web + '/packages/desktop',
};
await writeFile('dist/source.json', JSON.stringify(source, null, 2) + '\n');
const notices = await Promise.all(
  [
    '../../LICENSE',
    join(desktop, '..', 'THIRD_PARTY_NOTICES.md'),
    'node_modules/@fontsource/ibm-plex-sans/LICENSE',
  ].map((file) => readFile(file, 'utf8')),
);
await writeFile(
  'dist/notices.txt',
  [
    'Tunnelde ' + tag + ' · GPL-3.0-only · Read-only website adaptation',
    source.desktopSource,
    source.pluginSource,
    source.webSource,
    ...notices,
  ].join('\n\n'),
);
for (const site of ['site', 'hub']) {
  const dest = join('../../apps', site, 'public/desktop');
  await rm(dest, { recursive: true, force: true });
  await cp('dist', dest, { recursive: true });
}
