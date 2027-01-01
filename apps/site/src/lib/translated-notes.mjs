import { localizeProse, proseText } from '@tunnelde/ui/prose';
import { releaseNotes } from './notes.mjs';

// The published notes are bilingual headings followed by commit descriptions.
// Keep scopes, contributor handles, PR references and dependency coordinates exact.
export function releaseText(raw, lang, lookup) {
  const heading = /^(\p{Script=Han}+) \| ([A-Za-z ]+)( \(\d+\))?$/u.exec(raw.trim());
  if (heading) {
    const title = lang.startsWith('zh-') ? heading[1] : heading[2];
    return (lang === 'en-us' ? title : proseText(title, lang, lookup)) + (heading[3] ?? '');
  }
  if (/^[a-f0-9]{7,40}$/i.test(raw.trim())) return raw;
  if (lang === 'en-us' && !/\p{Script=Han}/u.test(raw)) return raw;
  if (/^[a-z0-9-]+:$/i.test(raw.trim()) || /^\s*@[\w-]+\s*$/.test(raw)) return raw;
  const parts =
    /^(\s*(?:\[\d+\]\s*|[a-z0-9-]+: )?)(.*?)(\s*(?:\(\[\d+\]\))?(?:\s+@[\w-]+)*\s*)$/su.exec(raw);
  if (!parts) return raw;
  const [, prefix, message, tail] = parts;
  const bump = /^bump (\S+) from (\S+) to (\S+)(?: in (\S+))?(?: in the [\w-]+ group.*)?$/.exec(
    message,
  );
  if (bump)
    return prefix + bump[1] + ' ' + bump[2] + ' → ' + bump[3] + (bump[4] ? ' · ' + bump[4] : '') + tail;
  const group =
    /^bump the ([\w-]+) group (?:in (\S+)|across \d+ director(?:y|ies)) with (\d+) updates$/.exec(
      message,
    );
  if (group) return prefix + group[1] + (group[2] ? ' · ' + group[2] : '') + ' × ' + group[3] + tail;
  return prefix + proseText(message, lang, lookup) + tail;
}

// Beta releases often repeat the same cumulative highlights. Prefer a change
// that distinguishes this row from the previous published build. The text
// comes only from this release, with the original highlight as a fallback.
export function releaseSummary(release, previous) {
  const fallback = release.highlights[0];
  if (!previous) return fallback;
  const changes = ({ notes, highlights }) => [
    ...highlights,
    ...Array.from(
      notes.matchAll(/^- \*\*([a-z0-9-]+:)\*\* (.+?) \(\[#\d+\]\(/gim),
      ([, scope, message]) => scope + ' ' + message,
    ),
  ];
  const prior = new Set(changes(previous));
  return changes(release).find((item) => !prior.has(item)) ?? fallback;
}

export function translatedNotes(markdown, lang, lookup) {
  return localizeProse(releaseNotes(markdown), 'en-us', lang, lookup, { text: releaseText });
}
