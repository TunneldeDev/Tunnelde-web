import { mainEditorPageServices } from '@/features/editor/runtime/mainEditorPageServices';

export const { original, formatted } = __DOCUMENT__;

// Only the two fixed versions of routes.json are ever opened. The native
// syntax provider normally sends these ranges via IPC. CodeMirror still
// owns painting, line layout, selections and the desktop color scheme.
function syntax(text) {
  const tokens = [];
  for (const match of text.matchAll(/"[^"]*"|\d+/g)) {
    const start = match.index;
    const end = start + match[0].length;
    const type =
      match[0][0] !== '"'
        ? 'number'
        : text.slice(end).trimStart().startsWith(':')
          ? 'property'
          : 'string';
    tokens.push({ start, end, type });
  }
  return tokens;
}
const documents = new Map([original, formatted].map((text) => [text, syntax(text)]));
const settled = () => {};

export function seedEditor() {
  mainEditorPageServices.useSyntax = (document) => ({
    tokens: documents.get(document?.content) ?? [],
    tokensDocumentId: document?.documentId ?? null,
    tokensVersion: document?.version ?? null,
    onVisibleRangeSettled: settled,
  });
}
