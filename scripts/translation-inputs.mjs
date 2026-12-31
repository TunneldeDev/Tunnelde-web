import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { langs } from '../packages/ui/languages.mjs';
import { localizeProse, proseText, matchesSlots } from '../packages/ui/prose.mjs';
import { translatedNotes, releaseText } from '../apps/site/src/lib/translated-notes.mjs';
import { compile } from '../apps/docs/src/lib/markdown.ts';
import { renderReadme } from '../apps/hub/src/lib/markdown.mjs';
import { verifySnapshot } from '../apps/hub/scripts/snapshot.mjs';

const parse = (file) => JSON.parse(readFileSync(file, 'utf8'));
const en = new Set(), zh = new Set(), tw = new Set(), mixed = new Set();
const inputs = {'de-de': en, 'zh-cn': zh, 'zh-tw': tw};
function collect(text, locale) {
  inputs[locale].add(text);
  if (locale === 'de-de' && /\p{Script=Han}/u.test(text)) mixed.add(text);
  return text;
}
const documents = compile(parse('apps/docs/.data/sources.json'));
for (const page of documents.values()) {
  const fromEnglish = page.lang === 'en-us';
  const locale = fromEnglish ? 'de-de' : 'zh-tw';
  for (const target of !fromEnglish && page.englishOnly ? [locale, 'zh-cn'] : [locale]) {
    proseText(page.title, target, collect);
    localizeProse(page.html, page.lang, target, collect, {api: page.source === 'sdk/api.md'});
    if (!page.slug || page.slug === 'guide/connection-methods') {
      for (const [, heading, text] of page.search.sections) {
        proseText(heading, target, collect);
        proseText(text, target, collect);
      }
    }
  }
}
const hub = verifySnapshot(parse('apps/hub/.data/hub.json'),parse('apps/hub/scripts/pins.json'));
for (const {id, description, readme} of hub.entries) {
  for (const target of Object.keys(inputs)) {
    const source = target.startsWith('zh-') ? 'zh-cn' : 'en-us';
    const md = id === 'quick-commands' ? hub.quickReadmes[source] : readme;
    const markup = renderReadme(md.replace(/^# [^\r\n]+\r?\n*/, ''), 'https://github.com/TunneldeDev/');
    localizeProse(markup, source, target, collect);
    proseText(description, target, collect);
  }
}
for (const release of parse('packages/content/releases.json').history) {
  for (const target of Object.keys(inputs)) {
    translatedNotes(release.notes, target, collect);
    if (release.highlights[0]) releaseText(release.highlights[0], target, collect);
  }
}
const dir = process.env.TD_TRANSLATION_INPUTS ?? '.tmp';
mkdirSync(dir, { recursive: true });
for (const [name, entries] of Object.entries({en,zh,tw,mixed})) {
  const texts = [...entries].sort();
  writeFileSync(dir + '/translate-'+name+'.json',JSON.stringify(texts));
  console.log(name, texts.length, texts.join('').length, 'characters');
}

if (process.argv.includes('--check')) {
  for (const lang of langs) {
    const terms = lang === 'en-us' ? mixed : inputs[lang] ?? en;
    const translated = parse('apps/docs/translations/'+lang+'.json');
    const missing = [...terms].filter(key => !Object.hasOwn(translated,key) || !matchesSlots(key,translated[key]));
    if(missing.length) {
      console.error(lang,missing.length,'missing or invalid strings. Run pnpm translate.');
      process.exitCode = 1;
    }
  }
}
