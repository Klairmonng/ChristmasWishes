export type Lang = 'bg' | 'mk' | 'en';
export const LANGS: Lang[] = ['bg', 'mk', 'en'];
export const LOCALES: Record<Lang, string> = { bg: 'bg-BG', mk: 'mk-MK', en: 'en-GB' };

export const prefix = (lang: Lang) => (lang === 'bg' ? '' : `/${lang}`);
/** href('mk', 'wishes/') → '/mk/wishes/' */
export const href = (lang: Lang, slug = '') => `${prefix(lang)}/${slug}`;

export function fmt(text: string, vars: Record<string, string | number> = {}): string {
  return text.replace(/\{(\w+)\}/g, (whole, key: string) => (key in vars ? String(vars[key]) : whole));
}

export function formatDate(value: string, lang: Lang, withTime = false): string {
  if (!value) return '';
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00Z`) : new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const opts: Intl.DateTimeFormatOptions = withTime
    ? { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Sofia' }
    : { day: 'numeric', month: 'long', timeZone: 'Europe/Sofia' };
  try {
    return new Intl.DateTimeFormat(LOCALES[lang], opts).format(date);
  } catch {
    return new Intl.DateTimeFormat('en-GB', opts).format(date);
  }
}
