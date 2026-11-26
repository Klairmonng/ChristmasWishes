import { sheetSafe, type Claim } from '@cw/core';

export const TAB = {
  children: 'Children',
  claims: 'Claims',
  queue: 'Queue',
  settings: 'Settings',
  messages: 'Messages',
  log: 'Log',
} as const;

export const CHILD_HEADERS = [
  'code',
  'first_name',
  'first_name_latin',
  'age',
  'category',
  'wish_bg',
  'wish_mk',
  'wish_en',
  'published',
  'guardian_consent',
  'address',
  'state',
  'internal_notes',
] as const;

/** text: always a string; opt: string or undefined when empty; bool: checkbox; int: whole number. */
export type ColType = 'text' | 'opt' | 'bool' | 'int';

export const CLAIM_COLUMNS: readonly (readonly [header: string, field: keyof Claim, type: ColType])[] = [
  ['claim_id', 'id', 'text'],
  ['created_at', 'createdAt', 'text'],
  ['child_code', 'childCode', 'text'],
  ['status', 'status', 'text'],
  ['handoff_mode', 'handoffMode', 'text'],
  ['donor_name', 'donorName', 'text'],
  ['phone', 'phone', 'text'],
  ['email', 'email', 'text'],
  ['municipality', 'municipality', 'text'],
  ['address', 'address', 'text'],
  ['pickup_window', 'pickupWindow', 'text'],
  ['donor_notes', 'donorNotes', 'text'],
  ['lang', 'lang', 'text'],
  ['sms_opt_in', 'smsOptIn', 'bool'],
  ['consent_at', 'consentAt', 'text'],
  ['consent_version', 'consentVersion', 'text'],
  ['status_token', 'statusToken', 'text'],
  ['confirm_token', 'confirmToken', 'text'],
  ['idempotency_key', 'idempotencyKey', 'text'],
  ['expires_at', 'expiresAt', 'text'],
  ['pending_at', 'pendingAt', 'opt'],
  ['confirmed_at', 'confirmedAt', 'opt'],
  ['shipped_at', 'shippedAt', 'opt'],
  ['collected_at', 'collectedAt', 'opt'],
  ['delivered_at', 'deliveredAt', 'opt'],
  ['cancelled_at', 'cancelledAt', 'opt'],
  ['expired_at', 'expiredAt', 'opt'],
  ['declined_at', 'declinedAt', 'opt'],
  ['courier', 'courier', 'opt'],
  ['tracking_number', 'trackingNumber', 'opt'],
  ['last_notified_status', 'lastNotifiedStatus', 'opt'],
  ['notify_attempts', 'notifyAttempts', 'int'],
  ['reminder_sent_at', 'reminderSentAt', 'opt'],
  ['resend_links', 'resendLinks', 'bool'],
  ['organizer_notes', 'organizerNotes', 'opt'],
  ['anonymized_at', 'anonymizedAt', 'opt'],
];
export const CLAIM_HEADERS = CLAIM_COLUMNS.map((c) => c[0]);
export const CLAIM_HEADER_OF = Object.fromEntries(CLAIM_COLUMNS.map(([h, f]) => [f, h])) as Record<keyof Claim, string>;

/** Claims columns organizers are expected to edit; the rest are protected with a warning. */
export const CLAIM_EDITABLE = ['status', 'organizer_notes', 'resend_links', 'courier', 'tracking_number'];

/** Columns of the read-only Queue view (waiting offers, by child, oldest first). */
export const QUEUE_COLUMNS = [
  'child_code',
  'created_at',
  'status',
  'donor_name',
  'phone',
  'email',
  'municipality',
  'pickup_window',
  'donor_notes',
  'claim_id',
];

export const SETTINGS_HEADERS = ['key', 'value', 'note'] as const;
export const MESSAGES_HEADERS = ['kind', 'lang', 'subject', 'body'] as const;
export const LOG_HEADERS = ['at', 'level', 'event', 'claim_id', 'detail'] as const;

export const normalizeHeader = (h: unknown) => String(h ?? '').trim().toLowerCase();

/** Header name → 0-based column index. Throws on duplicates or missing required columns. */
export function headerIndex(tab: string, headerRow: unknown[], required: readonly string[]): Map<string, number> {
  const index = new Map<string, number>();
  headerRow.forEach((h, i) => {
    const name = normalizeHeader(h);
    if (!name) return;
    if (index.has(name)) throw new Error(`Sheet "${tab}" has the column "${name}" twice.`);
    index.set(name, i);
  });
  const missing = required.filter((h) => !index.has(h));
  if (missing.length) throw new Error(`Sheet "${tab}" is missing columns: ${missing.join(', ')}. Run Setup.`);
  return index;
}

const FORMULA_ESCAPE = /^'(?=[=+\-@\t\r])/;

/**
 * A cell as text. Dates become ISO timestamps. The apostrophe `sheetSafe` adds before formula
 * characters is removed, in case Sheets kept it as part of the value.
 */
export function cellText(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? '' : v.toISOString();
  return String(v).replace(FORMULA_ESCAPE, '').trim();
}

const TRUE_WORDS = new Set(['true', 'yes', 'y', '1', 'x', '✓', 'да', 'д', 'on']);
const FALSE_WORDS = new Set(['false', 'no', 'n', '0', '', 'не', 'н', 'off']);

/** Checkbox or typed yes/no. Undefined when the value can't be read as either. */
export function cellBool(v: unknown): boolean | undefined {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  const s = cellText(v).toLowerCase();
  if (TRUE_WORDS.has(s)) return true;
  if (FALSE_WORDS.has(s)) return false;
  return undefined;
}

/** Whole number ≥ 0, or undefined. */
export function cellInt(v: unknown): number | undefined {
  const n = typeof v === 'number' ? v : Number(cellText(v).replace(',', '.'));
  return Number.isFinite(n) && n >= 0 && cellText(v) !== '' ? Math.floor(n) : undefined;
}

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * A date as YYYY-MM-DD. Accepts date cells (read in the script's time zone, which setup makes the
 * same as the Sheet's), `2026-12-15` and the Bulgarian `15.12.2026`.
 */
export function cellDate(v: unknown): string | undefined {
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return undefined;
    return `${v.getFullYear()}-${pad(v.getMonth() + 1)}-${pad(v.getDate())}`;
  }
  const s = cellText(v);
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (m) return `${m[1]}-${pad(Number(m[2]))}-${pad(Number(m[3]))}`;
  m = /^(\d{1,2})[./](\d{1,2})[./](\d{4})(?:\s*г\.?)?$/.exec(s);
  if (m) return `${m[3]}-${pad(Number(m[2]))}-${pad(Number(m[1]))}`;
  return undefined;
}

/** A value ready to write: strings go through `sheetSafe` (formula injection), the rest as is. */
export function toCell(v: unknown): unknown {
  if (v === undefined || v === null) return '';
  if (typeof v === 'string') return sheetSafe(v);
  return v;
}

/** Column letter for a 0-based index (0 → A, 26 → AA). */
export function columnLetter(index: number): string {
  let n = index + 1;
  let s = '';
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

/**
 * Formula for the Queue tab: waiting offers (reserved, pending) sorted by child code, then by when
 * they were made, so the first donor for each child is on top. `col` maps Claims headers to indexes.
 */
export function queueFormula(col: Map<string, number>): string {
  const ref = (h: string) => {
    const i = col.get(h);
    if (i === undefined) throw new Error(`Claims has no column "${h}"`);
    const l = columnLetter(i);
    return `${TAB.claims}!${l}2:${l}`;
  };
  const status = ref('status');
  const cols = QUEUE_COLUMNS.map(ref).join(',');
  return `=IFERROR(SORT(FILTER({${cols}}, (${status}="pending")+(${status}="reserved")), 1, TRUE, 2, TRUE), "")`;
}
