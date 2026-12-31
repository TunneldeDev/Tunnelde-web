import type { Lang } from './links';
type Lookup = (text:string, lang:Lang) => string | undefined;
export function matchesSlots(original:string, translated: unknown):boolean;
export function proseText(text:string, locale:Lang, lookup: Lookup):string;
export function localizeProse(html:string, source:Lang, locale:Lang, lookup: Lookup,
  options?: {api?: boolean;text?:typeof proseText;link?:(value:string)=>string}):string;
