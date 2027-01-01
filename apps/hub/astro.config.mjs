import { defineConfig } from 'astro/config';
import { origins } from '../../packages/ui/origins.mjs';

import { desktopCors, desktopDevelopment, desktopHeaders } from '../../packages/desktop/asset-headers.mjs';
import { discovery } from '../../packages/ui/discovery.mjs';

const site = origins(process.env).hub;
export default defineConfig({
  site,
  integrations: [desktopDevelopment(), discovery(site, desktopHeaders)],
  trailingSlash: 'always',
  server: { host: '127.0.0.1', port: 4323 },
  devToolbar: { enabled: false },
  vite: {
    build: { assetsInlineLimit: 0 },
    server: { strictPort: true },
    preview: { strictPort: true, cors: desktopCors },
  },
});
