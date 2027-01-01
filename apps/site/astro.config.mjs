import { appendFile, stat } from 'node:fs/promises';
import { defineConfig } from 'astro/config';
import { origins } from '../../packages/ui/origins.mjs';
import { desktopCors, desktopDevelopment, desktopHeaders } from '../../packages/desktop/asset-headers.mjs';
import { discovery } from '../../packages/ui/discovery.mjs';

// The Workers asset binding can omit Content-Length. Pass the actual build
// sizes to the range handler without buffering either film in the Worker.
const filmLengths = {
  name: 'film-lengths',
  hooks: {
    'astro:build:done': async ({ dir }) => {
      const rules = [];
      for (const shape of ['wide', 'tall']) {
        const path = 'media/encore-' + shape + '.mp4';
        const { size } = await stat(new URL(path, dir));
        rules.push('/' + path, '  X-Film-Length: ' + size, '');
      }
      await appendFile(new URL('_headers', dir), '\n' + rules.join('\n'));
    },
  },
};

const site = origins(process.env).site;
export default defineConfig({
  site,
  integrations: [desktopDevelopment(), discovery(site, desktopHeaders), filmLengths],
  trailingSlash: 'always',
  server: { host: '127.0.0.1', port: 4321 },
  devToolbar: { enabled: false },
  vite: {
    build: { assetsInlineLimit: 0 },
    server: { strictPort: true },
    preview: { strictPort: true, cors: desktopCors },
  },
});
