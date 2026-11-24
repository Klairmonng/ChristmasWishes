import bg from './bg.json';
import en from './en.json';
import mk from './mk.json';
import type { Lang } from '../lib/text';

export type Dict = typeof bg;
export const DICTS: Record<Lang, Dict> = { bg, mk: mk as Dict, en: en as Dict };

export { LANGS, fmt, prefix, href, type Lang } from '../lib/text';

/** getStaticPaths for pages under src/pages/[...locale]/ — Bulgarian at the root. */
export function localePaths() {
  return [
    { params: { locale: undefined }, props: { lang: 'bg' as Lang } },
    { params: { locale: 'mk' }, props: { lang: 'mk' as Lang } },
    { params: { locale: 'en' }, props: { lang: 'en' as Lang } },
  ];
}

/** Splits "a {organizer} b" into parts so placeholders can become <span data-fill> elements. */
export function splitPlaceholders(text: string): { text?: string; key?: string }[] {
  return text.split(/(\{\w+\})/).filter(Boolean).map((part) => {
    const m = part.match(/^\{(\w+)\}$/);
    return m ? { key: m[1] } : { text: part };
  });
}
