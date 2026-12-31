export type SearchDoc = {
  title: string;
  url: string;
  sections: [id: string, heading: string, text: string][];
};
export type Result = { url: string; title: string; heading: string; excerpt: string; score: number };

const fold = (value: string) => value.normalize('NFKC').toLowerCase();

export function prepare(index: SearchDoc[], section = 'guide') {
  const rows = index.map((doc) => ({
    doc,
    title: fold(doc.title),
    preferred: doc.url.includes('/' + section + '/'),
    sections: doc.sections.map(([id, heading, text]) => ({
      id,
      heading,
      text,
      caption: fold(heading),
      body: fold(text),
    })),
  }));

  return function find(input: string, limit = 24): Result[] {
    const query = fold(input.trim().slice(0, 128));
    if (!query) return [];
    const terms = Array.from(new Set(query.split(/\s+/))).slice(0, 10);
    const hits: Result[] = [];
    for (const { title, doc, sections, preferred } of rows) {
      const byTitle = terms.map((term) => title.includes(term));
      let best: Result | undefined;
      for (const { id, heading, text, caption, body } of sections) {
        const titleScore =
          title === query ? 180 : title.startsWith(query) ? 85 : title.includes(query) ? 65 : 0;
        const headingScore =
          caption === query ? 100 : caption.startsWith(query) ? 80 : caption.includes(query) ? 55 : 0;
        let score = Math.max(titleScore, headingScore) + (preferred ? 35 : 0);
        let pos = Infinity;
        let match = true;
        for (let i = 0; i < terms.length; i++) {
          if (byTitle[i]) score += 12;
          else if (caption.includes(terms[i])) score += 8;
          else {
            const index = body.indexOf(terms[i]);
            if (index === -1) {
              match = false;
              break;
            }
            pos = Math.min(pos, index);
            score += 1;
          }
        }
        if (!match || (best && best.score >= score)) continue;
        const from = Number.isFinite(pos) ? Math.max(0, pos - 38) : 0;
        const excerpt =
          (from ? '…' : '') + text.slice(from, from + 140) + (text.length > from + 140 ? '…' : '');
        best = {
          url: doc.url + (id ? '#' + encodeURIComponent(id) : ''),
          title: doc.title,
          heading,
          excerpt,
          score,
        };
      }
      if (best) hits.push(best);
    }
    return hits.sort((a, b) => b.score - a.score).slice(0, limit);
  };
}
