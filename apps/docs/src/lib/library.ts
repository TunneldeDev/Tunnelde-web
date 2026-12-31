import { readFileSync } from 'node:fs';
import { localizePages } from './translations.ts';
import { collection } from './collection.ts';
const read = (file: string) => JSON.parse(readFileSync(file, 'utf8'));
export const { pages, tags, allPages, indexName, searchIndex } = collection(
  read('.data/sources.json'),
  read('../../packages/content/releases.json'),
  localizePages,
);
