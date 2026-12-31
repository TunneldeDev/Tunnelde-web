import { readFile, readdir, stat } from 'node:fs/promises';
import { relative, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'parse5';
import { origins } from '../packages/ui/origins.mjs';

const limit = 25 * 1024 * 1024;
import { langs as locales } from '../packages/ui/languages.mjs';
const excluded = new Set(['/robots.txt', '/sitemap.xml']);
const apps = fileURLToPath(new URL('../apps/', import.meta.url));

// Keep reads bounded. Each document is parsed once and only its small link index survives.
async function* files(app) {
  const dir = join(apps, app, 'dist');
  let entries;
  try {
    entries = (await readdir(dir, { recursive: true, withFileTypes: true })).filter((d) => d.isFile());
  } catch (error) {
    if (error.code === 'ENOENT') return; // The required documents will be reported as missing.
    throw error;
  }
  async function load(d) {
    const file = join(d.parentPath, d.name);
    const path = '/' + relative(dir, file).split(sep).join('/');
    if (excluded.has(path)) return { path };
    const { size } = await stat(file);
    const text = size <= limit && /\.(?:html|css|m?js)$/.test(path) ? await readFile(file, 'utf8') : '';
    return { path, size, text };
  }
  for (let i = 0; i < entries.length; i += 24)
    yield* await Promise.all(entries.slice(i, i + 24).map(load));
}

function css(text, add) {
  for (const m of text.matchAll(/(?:url\(\s*|@import\s+(?=["']))(?:"([^"]+)"|'([^']+)'|([^\s'")]+))/gi))
    add(m[1] ?? m[2] ?? m[3]);
}

function script(text, add) {
  // Only literal module paths and root-relative media. Never run application scripts.
  for (const [, path] of text.matchAll(
    /["'`]((?:\/|\.\.?\/)[\w./-]+\.(?:m?js|css|woff2?|png|svg|webp|avif|jpe?g|mp4|webm|vtt))["'`]/g,
  ))
    add(path);
}

function inspect(page, text) {
  const { path, origin, route, ids, add, fail } = page;
  const locale = locales.find((lang) => route.startsWith('/' + lang + '/'));
  const errorPage = path === '/404.html';
  const publicPage = locale && origin.startsWith('https:');
  const meta = new Map();
  const alternates = new Map();
  const anchors = new Set();
  let lang, title, canonical;
  const switches = new Map();
  page.others = new Set();
  let hasHeading = false;
  let noindex = false;
  const bodyText = (node) =>
    node.childNodes
      .map((child) => child.value ?? '')
      .join('')
      .trim();
  function walk(node) {
    const tag = node.tagName;
    if (tag) {
      const a = Object.fromEntries(node.attrs.map((attr) => [attr.name, attr.value]));
      const rel = a.rel?.toLowerCase().split(/\s+/) ?? [];
      if (a.id !== undefined) {
        if (ids.has(a.id)) fail('duplicate id #' + a.id);
        ids.add(a.id);
      }
      if (tag === 'html') lang = a.lang?.toLowerCase();
      if (tag === 'title' && node.parentNode.tagName === 'head') title = bodyText(node);
      if (tag === 'h1') hasHeading = true;
      if (tag === 'a') {
        if (a.name) page.named.add(a.name);
        if (!locale && a.href) anchors.add(URL.parse(a.href, origin + route)?.href);
        if (a['data-language']) {
          const name = a['data-language'];
          if (switches.has(name)) fail('duplicate language switch ' + name);
          switches.set(name, a);
        }
      }
      if (tag === 'link' && rel.includes('canonical')) {
        if (canonical !== undefined) fail('multiple canonicals');
        canonical = a.href ?? '';
      }
      if (tag === 'link' && rel.includes('alternate') && a.hreflang) {
        const language = a.hreflang.toLowerCase();
        if (alternates.has(language)) fail('duplicate alternate ' + language);
        alternates.set(language, a.href);
      }
      if (tag === 'meta') {
        const key = (a.name ?? a.property)?.toLowerCase();
        if (key) meta.set(key, a.content?.trim() ?? '');
        if (key === 'robots' && /(?:^|[\s,])(noindex|none)(?:$|[\s,])/i.test(a.content)) noindex = true;
        if (key === 'og:image') add(a.content);
        if (a['http-equiv']?.toLowerCase() === 'refresh') {
          const target = a.content?.match(/;\s*url\s*=\s*['"]?([^'"]+)/i)?.[1];
          if (target) add(target);
          else fail('missing refresh destination');
        }
      }
      for (const key of ['href', 'src', 'poster', 'action', 'formaction']) {
        if (a[key] !== undefined) add(a[key]);
      }
      if (tag === 'dialog' && a['data-index'] !== undefined) add(a['data-index']);
      if (tag === 'object' && a.data !== undefined) add(a.data);
      for (const set of [a.srcset, a.imagesrcset]) {
        if (set) for (const [, url] of set.matchAll(/(?:^|,)\s*(data:\S+|[^,\s]+)/gi)) add(url);
      }
      if (tag === 'style') css(bodyText(node), add);
      if (a.style) css(a.style, add);
      if (tag === 'script') script(bodyText(node), add);
    }
    for (const child of node.childNodes ?? []) walk(child);
  }
  walk(parse(text));
  if (!title || !meta.get('viewport') || !hasHeading || !locales.includes(lang))
    fail('missing title, viewport, h1 or valid document language');
  if (publicPage ? noindex : !noindex) fail(publicPage ? 'unexpected noindex' : 'missing noindex');
  const expected = origin + route;
  if (publicPage ? canonical !== expected : canonical !== undefined)
    fail('invalid canonical for ' + expected);
  if (locale) {
    if (lang !== locale) fail('wrong document language');
    for (const key of ['description', 'og:title', 'og:description', 'og:type', 'og:image'])
      if (!meta.get(key)) fail('missing ' + key);
    if (meta.get('og:url') !== expected) fail('incorrect og:url, expected ' + expected);
    for (const other of locales) {
      const switchLang = switches.get(other);
      const target = URL.parse(switchLang?.href ?? '', expected);
      if (switchLang?.hreflang?.toLowerCase() !== other || target?.origin !== origin ||
         !target.pathname.startsWith('/' + other + '/') || (other === locale && target.href !== expected)) {
        fail('invalid language switch to ' + other);
      } else page.others.add(target.href);
      if (publicPage && (alternates.get(other) !== target?.href || !alternates.has(other))) fail('incorrect hreflang alternates');
    }
    if (locale === locales[0]) page.alias = route.slice(locale.length + 1);
  } else {
    page.redirect = !errorPage;
    for (const language of locales) {
      const target = '/' + language + (errorPage ? '/' : route);
      if (!errorPage && URL.parse(alternates.get(language) ?? '', expected)?.href !== origin + target)
        fail('incorrect redirect alternate ' + target);
      if (!anchors.has(origin + target)) fail('missing fallback link to ' + target);
    }
  }
}

// The reader is injectable so tests can exercise complete tiny sites without disk writes.
export async function verify(env = process.env, read = files) {
  const sites = origins(env);
  const roots = new Set(Object.values(sites));
  const hosts = new Set(['127.0.0.1', 'localhost', '[::1]']);
  for (const root of roots) hosts.add(new URL(root).hostname);
  if (roots.size !== Object.keys(sites).length) throw new Error('Each app needs a distinct origin');
  const errors = [];
  const targets = new Map();
  const documents = [];
  let count = 0,
    links = 0;
  for (const [app, origin] of Object.entries(sites)) {
    for await (const { path, size, text } of read(app)) {
      if (excluded.has(path)) continue;
      count++;
      const fail = (message) => errors.push(app + path + ' — ' + message);
      if (size > limit) {
        fail('larger than 25 MiB');
        continue;
      }
      const route = path.replace(/\/index\.html$/, '/');
      const refs = new Set();
      const add = (value) => {
        if (value?.trim()) refs.add(value.trim());
        else fail('empty URL');
      };
      const html = path.endsWith('.html');
      const page = { origin, path, route, html, refs, add, fail, ids: new Set(), named: new Set() };
      targets.set(origin + path, page);
      targets.set(origin + route, page);
      if (html) inspect(page, text);
      else if (path.endsWith('.css')) css(text, add);
      else if (/\.m?js$/.test(path)) script(text, add);
      if (html || refs.size) documents.push(page);
    }
    if (!targets.has(origin + '/')) errors.push(app + ' — missing root document');
    if (!targets.has(origin + '/404.html')) errors.push(app + ' — missing 404.html');
  }
  for (const page of documents) {
    const base = page.origin + page.route;
    if (page.alias && !targets.has(page.origin + page.alias))
      page.fail('missing redirect ' + page.alias);
    for (const ref of page.refs) {
      links++;
      try {
        const url = new URL(ref, base);
        if (['mailto:', 'tel:', 'data:'].includes(url.protocol)) continue;
        if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
          page.fail('unsafe URL ' + ref);
          continue;
        }
        if (!roots.has(url.origin)) {
          if (hosts.has(url.hostname)) page.fail('unexpected origin ' + ref);
          continue;
        }
        const path = decodeURIComponent(url.pathname);
        if (excluded.has(path)) continue;
        const dest = targets.get(url.origin + path) ?? targets.get(url.origin + path + '/');
        if (!dest) {
          page.fail('missing target ' + ref);
          continue;
        }
        if (page.others?.has(url.href) && !dest.others?.has(base))
          page.fail('nonreciprocal language switch ' + ref);
        // Alias pages forward the hash to a language chosen at runtime.
        if (!url.hash || !dest.html || dest.redirect) continue;
        const id = decodeURIComponent(url.hash.slice(1).split(':~:')[0]);
        if (id && id.toLowerCase() !== 'top' && !dest.ids.has(id) && !dest.named.has(id))
          page.fail('missing fragment ' + ref);
      } catch {
        page.fail('invalid URL ' + ref);
      }
    }
  }
  return { errors, files: count, pages: documents.filter((p) => p.html).length, links };
}

if (import.meta.main) {
  const { errors, files, pages, links } = await verify();
  console.log(
    `Checked ${files} files, ${pages} HTML pages and ${links} references. ${errors.length} errors.`,
  );
  if (errors.length) {
    for (const error of errors.slice(0, 50)) console.error(error);
    if (errors.length > 50) console.error('Additional errors omitted:', errors.length - 50);
    process.exitCode = 1;
  }
}
