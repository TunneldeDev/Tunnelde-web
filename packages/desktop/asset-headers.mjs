// Sandbox documents have an opaque origin. Allow only the emitted desktop
// assets, never the dev server's source, dependency or transform endpoints.
const staticAsset = /^\/desktop\/(?:assets\/)?[\w-]+\.(?:css|js|json|svg|png|webp|woff2?)$/;
export function desktopCors(request, done) {
  const read = request.method === 'GET' || request.method === 'HEAD';
  done(null, { origin: read && staticAsset.test(request.url) ? '*' : false });
}

// Astro dev protects its source tree against cross-site subrequests. Give
// opaque preview frames a loopback origin containing only the built assets.
// Production and astro preview already serve static output exclusively.
export function desktopDevelopment() {
  let server;
  return {
    name: 'tunnelde-desktop-assets',
    hooks: {
      'astro:config:setup': async ({ command, updateConfig }) => {
        if (command !== 'dev') return;
        const { preview } = await import('vite');
        server = await preview({
          configFile: false,
          envFile: false,
          root: import.meta.dirname,
          base: '/desktop/',
          appType: 'mpa',
          preview: { host: '127.0.0.1', port: 0, cors: true },
        });
        const origin = 'http://127.0.0.1:' + server.httpServer.address().port;
        updateConfig({ vite: { define: { __PREVIEW_ASSET_ORIGIN__: JSON.stringify(origin) } } });
      },
      'astro:server:done': async () => {
        await server?.close();
      },
    },
  };
}

export const desktopHeaders = [
  '/desktop/*',
  '  Access-Control-Allow-Origin: *',
  '',
  '/desktop/assets/*',
  '  Cache-Control: public, max-age=31536000, immutable',
  '',
];
