import { defineConfig } from 'astro/config';
import { origins } from '../../packages/ui/origins.mjs';

import { discovery } from '../../packages/ui/discovery.mjs';

const site = origins(process.env).site;
export default defineConfig({
  site,
  integrations: [discovery(site)],
  trailingSlash: 'always',
  server: { host: '127.0.0.1', port: 4321 },
  devToolbar: { enabled: false },
  vite: {
    build: { assetsInlineLimit: 0 },
    server: { strictPort: true },
    preview: { strictPort: true },
  },
});
