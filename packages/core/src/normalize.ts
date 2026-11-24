import { parsePhoneNumberFromString } from 'libphonenumber-js/min';

/** Returns the number in E.164 (e.g. +359888123456), Bulgarian by default, or null if invalid. */
export function normalizePhone(raw: string): string | null {
  const input = raw.trim();
  if (!input || input.length > 32) return null;
  const parsed = parsePhoneNumberFromString(input.replace(/^00/, '+'), 'BG');
  return parsed && parsed.isValid() ? parsed.number : null;
}

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

/** Trim, drop control characters; for single-line values also collapse whitespace. */
export function cleanText(raw: unknown, multiline = false): string {
  if (typeof raw !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  const noControl = raw.replace(multiline ? /[\u0000-\u0009\u000B-\u001F\u007F]/g : /[\u0000-\u001F\u007F]/g, ' ');
  return multiline ? noControl.replace(/[ \t]+/g, ' ').trim() : noControl.replace(/\s+/g, ' ').trim();
}

const LATIN: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm',
  н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh',
  щ: 'sht', ъ: 'a', ь: 'y', ю: 'yu', я: 'ya',
  // Macedonian
  ѓ: 'gj', ќ: 'kj', ѕ: 'dz', ј: 'j', љ: 'lj', њ: 'nj', џ: 'dzh',
};

/** Bulgarian streamlined transliteration (plus Macedonian letters), e.g. "Мария" → "Mariya". */
export function transliterate(text: string): string {
  let out = '';
  for (const ch of text) {
    const lower = ch.toLowerCase();
    const mapped = LATIN[lower];
    if (mapped === undefined) {
      out += ch;
    } else if (ch !== lower) {
      out += mapped.charAt(0).toUpperCase() + mapped.slice(1);
    } else {
      out += mapped;
    }
  }
  return out;
}

/**
 * Makes a user-entered value safe to write into a spreadsheet cell: values starting with
 * = + - @ (or tab / CR) would be interpreted as formulas, so they get a leading apostrophe.
 */
export function sheetSafe(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}
