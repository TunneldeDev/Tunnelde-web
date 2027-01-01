import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { isLanguage } from './languages.mjs';
import { isPublicOrigin } from './origins.mjs';

/**
 * Derive the sitemap from rendered, localized pages. Exclude language selectors,
 * error documents and JSON search indexes. A preview should never be indexed.
 * @param {string} origin
 * @param {{pathname:string}[]} pages
 */
export function discoveryFiles(origin, pages) {
  if (!isPublicOrigin(origin)) return { 'robots.txt': 'User-agent: *\nDisallow: /\n' };
  const urls = new Set();
  for (const { pathname } of pages) {
    const route = pathname.replace(/^\/+|\/+$/g, '');
    if (!isLanguage(route.split('/')[0])) continue;
    const url = new URL('/' + route + '/', origin);
    urls.add(url.href.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;'));
  }
  if (!urls.size) throw new Error('No localized pages to index');
  const rows = [...urls].sort().map((url) => '  <url><loc>' + url + '</loc></url>');
  return {
    'robots.txt': 'User-agent: *\nAllow: /\nSitemap: ' + origin + '/sitemap.xml\n',
    'sitemap.xml': [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      ...rows,
      '</urlset>',
      '',
    ].join('\n'),
  };
}

async function notices(desktop) {
  const files = ['manrope-web.txt', 'jetbrains-mono-web.txt', 'lucide.txt'];
  const text = await Promise.all(
    files.map((name) => readFile(new URL('../../LICENSES/' + name, import.meta.url), 'utf8')),
  );
  if (desktop) text.push('Desktop preview · /desktop/source.json · /desktop/notices.txt');
  return ['Tunnelde web · https://github.com/TunneldeDev/Tunnelde-web', ...text].join('\n\n');
}

// Hash the two trusted sources, never arbitrary scripts found in downloaded content.
async function headers(assetHeaders) {
  const trusted = await Promise.all(
    ['restore-theme.js', 'pick-language.js'].map(async (file) => {
      const source = await readFile(new URL(file, import.meta.url), 'utf8');
      return (
        "'sha256-" + createHash('sha256').update(source.replaceAll('\r\n', '\n')).digest('base64') + "'"
      );
    }),
  );
  return [
    '/*',
    '  X-Content-Type-Options: nosniff',
    '  Referrer-Policy: strict-origin-when-cross-origin',
    '  X-Frame-Options: DENY',
    '  Permissions-Policy: geolocation=(), microphone=(), camera=()',
    "  Content-Security-Policy: default-src 'self'; script-src 'self' " +
      trusted.join(' ') +
      "; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; media-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'",
    '',
    ...assetHeaders,
    '/_astro/*',
    '  Cache-Control: public, max-age=31536000, immutable',
    '',
    '/media/*',
    '  Cache-Control: public, max-age=86400',
    '',
  ].join('\n');
}

/**
 * @param {string} origin
 * @param {string[]} assetHeaders
 */
export function discovery(origin, assetHeaders = []) {
  return {
    name: 'tunnelde-discovery',
    hooks: {
      'astro:build:done': async ({ dir, pages }) => {
        const files = {
          ...discoveryFiles(origin, pages),
          _headers: await headers(assetHeaders),
          'notices.txt': await notices(assetHeaders.length > 0),
        };
        await Promise.all(
          Object.entries(files).map(([name, body]) => writeFile(new URL(name, dir), body)),
        );
      },
    },
  };
}
