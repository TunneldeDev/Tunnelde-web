const searchFields = ['plugin', 'id', 'name', 'author', 'tag', 'runtime'] as const;
type SearchField = (typeof searchFields)[number];

export type SearchEntry = {
  id: string;
  names: string[];
  descriptions: string[];
  author: string;
  tags: string[];
  tagNames: string[];
  category: string;
  runtime: string;
};

export type SearchState = { q: string; category: string; tag: string; runtime: string };
export const emptyState: SearchState = { q: '', category: '', tag: '', runtime: '' };

const normalize = (value: string) => value.normalize('NFKC').toLowerCase().trim();

export function parseSearch(query: string) {
  const tokens = query.matchAll(/(@[a-z-]+):(?=\s|$)|(?:(@[a-z-]+):)?(?:"([^"]*)"?|“([^”]*)”?|([^\s"“”]+))/gi);
  return Array.from(tokens).flatMap(([, emptyQualifier, qualifier, straight, curly, word]) => {
    if (emptyQualifier) return [];
    const field = normalize(qualifier?.slice(1) ?? '') as SearchField;
    const known = searchFields.includes(field);
    const term = normalize((qualifier && !known ? qualifier + ':' : '') + (straight ?? curly ?? word ?? ''));
    return term ? [{ field: known ? field : null, term }] : [];
  });
}

export function matchesSearch(entry: SearchEntry, state: SearchState, tokens = parseSearch(state.q)) {
  if (state.category && state.category !== entry.category) return false;
  if (state.tag && !entry.tags.includes(state.tag)) return false;
  if (state.runtime && state.runtime !== entry.runtime) return false;
  const fields = {
    plugin: [entry.id, ...entry.names],
    id: [entry.id],
    name: entry.names,
    author: [entry.author],
    tag: [...entry.tags, ...entry.tagNames],
    runtime: [entry.runtime],
  };
  const all = [...fields.plugin, ...fields.tag, ...fields.author, ...fields.runtime, ...entry.descriptions];
  return tokens.every(({ field, term }) => (field ? fields[field] : all)
    .some((value) => normalize(value).includes(term)));
}

export function readSearch(params: URLSearchParams, choices: Record<'category' | 'tag' | 'runtime', string[]>): SearchState {
  const choice = (key: keyof typeof choices) => {
    const value = normalize(params.get(key) ?? '');
    return choices[key].includes(value) ? value : '';
  };
  return { q: (params.get('q') ?? '').slice(0, 300), category: choice('category'),
    tag: choice('tag'), runtime: choice('runtime') };
}

export function writeSearch(params: URLSearchParams, state: SearchState) {
  const result = new URLSearchParams(params);
  for (const [key, value] of Object.entries(state)) {
    if (value.trim()) result.set(key, value.trim());
    else result.delete(key);
  }
  return result;
}
