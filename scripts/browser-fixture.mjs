import { readFile, stat } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import { origins } from '../packages/ui/origins.mjs';

export const roots = origins(process.env);

function observe(context) {
  const requests = [];
  const errors = [];
  context.on('request', (request) => requests.push(request.url()));
  context.on('weberror', (event) => errors.push(String(event.error())));
  context.on('console', (message) => {
    if (message.type() !== 'error') return;
    if (message.location().url.endsWith('/__missing__/') && message.text().includes('404')) return;
    errors.push(message.text().slice(0, 220));
  });
  return { requests, errors };
}

export function observeLive(context) {
  const result = observe(context);
  context.on('response', (response) => {
    if (response.status() < 400) return;
    if (response.status() === 404 && response.url().endsWith('/__missing__/')) return;
    result.errors.push(response.status() + ' ' + response.url());
  });
  return result;
}

// Serve the build at its real origins inside this context only. This also tests
// HTTPS builds before DNS is connected, and never uses a running dev server.
export async function mountBuild(context) {
  const sites = new Map();
  const { requests, errors } = observe(context);
  for (const [app, origin] of Object.entries(roots)) {
    const dir = resolve('apps', app, 'dist');
    const rules = (await readFile(join(dir, '_headers'), 'utf8'))
      .trim()
      .split(/\r?\n(?:\r?\n)+/)
      .map((block) => {
        const [pattern, ...lines] = block.split(/\r?\n/);
        const fields = Object.fromEntries(
          lines.filter(Boolean).map((line) => {
            const colon = line.indexOf(':');
            return [line.slice(0, colon).trim().toLowerCase(), line.slice(colon + 1).trim()];
          }),
        );
        return { pattern, fields };
      });
    sites.set(origin, { dir, rules });
  }
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    const site = sites.get(url.origin);
    if (!site) {
      errors.push('Unexpected external request ' + url.href);
      return route.abort();
    }
    const { dir, rules } = site;
    const headers = {};
    for (const { pattern, fields } of rules) {
      if (
        pattern.endsWith('*') ? url.pathname.startsWith(pattern.slice(0, -1)) : url.pathname === pattern
      )
        Object.assign(headers, fields);
    }
    const file = resolve(
      dir,
      '.' + decodeURIComponent(url.pathname),
      url.pathname.endsWith('/') ? 'index.html' : '',
    );
    if (!file.startsWith(dir + sep)) return route.abort();
    const info = await stat(file).catch(() => null);
    if (!info?.isFile()) {
      if (url.pathname !== '/__missing__/') errors.push('Missing file ' + url.href);
      return route.fulfill({ status: 404, path: join(dir, '404.html'), headers });
    }
    const range = /^bytes=(\d+)-(\d*)$/.exec(route.request().headers().range ?? '');
    if (range && file.endsWith('.mp4')) {
      const start = Number(range[1]);
      const end = range[2] ? Math.min(Number(range[2]), info.size - 1) : info.size - 1;
      const body = (await readFile(file)).subarray(start, end + 1);
      return route.fulfill({
        status: 206,
        body,
        contentType: 'video/mp4',
        headers: {
          ...headers,
          'accept-ranges': 'bytes',
          'content-range': 'bytes ' + start + '-' + end + '/' + info.size,
        },
      });
    }
    return route.fulfill({ path: file, headers });
  });
  return { requests, errors };
}
