import type { Sql } from './sql';

/**
 * Emails that Brevo could not deliver, as Brevo reports them to /api/brevo-events (webhook).
 * Matched to claims by the address, so /admin can show which donors did not get their email.
 * The address is kept until the data deletion date, like the claim itself.
 */
export const BOUNCE_EVENTS = ['hard_bounce', 'soft_bounce', 'blocked', 'invalid_email', 'spam', 'error'] as const;
export type BounceEvent = (typeof BOUNCE_EVENTS)[number];

/** One event from Brevo, already checked. */
export interface EmailEvent {
  email: string;
  event: BounceEvent;
  /** Which of our emails it was (the Brevo tag, e.g. `confirmed`), or empty. */
  kind: string;
  reason: string;
  /** When it happened, ISO. */
  at: string;
}

export interface BounceRow extends EmailEvent {
  id: number;
  received_at: string;
}

/** Rows are removed after this long, and also on the data deletion date. */
const KEEP_DAYS = 60;
/** At most this many rows, so a flood of webhook calls cannot fill the store. */
const MAX_ROWS = 5000;

export class EmailEvents {
  constructor(private readonly sql: Sql) {}

  /** Adds new events; one Brevo sends twice is kept once. Returns how many were new. */
  add(events: EmailEvent[], now: number): number {
    let added = 0;
    for (const e of events) {
      const email = e.email.trim().toLowerCase();
      const dup = this.sql
        .exec(`SELECT id FROM email_bounces WHERE email = ? AND event = ? AND kind = ? AND at = ? LIMIT 1`, email, e.event, e.kind, e.at)
        .toArray();
      if (dup.length) continue;
      this.sql.exec(
        `INSERT INTO email_bounces (received_at, at, email, event, kind, reason) VALUES (?, ?, ?, ?, ?, ?)`,
        new Date(now).toISOString(),
        e.at,
        email,
        e.event,
        e.kind.slice(0, 40),
        e.reason.slice(0, 300),
      );
      added++;
    }
    if (added) {
      this.sql.exec(
        `DELETE FROM email_bounces WHERE id NOT IN (SELECT id FROM email_bounces ORDER BY id DESC LIMIT ?)`,
        MAX_ROWS,
      );
    }
    return added;
  }

  /** Newest first. */
  recent(limit: number): BounceRow[] {
    return this.sql.exec('SELECT * FROM email_bounces ORDER BY at DESC, id DESC LIMIT ?', limit).toArray() as unknown as BounceRow[];
  }

  clear(): void {
    this.sql.exec('DELETE FROM email_bounces');
  }

  /** Removes rows older than 60 days, and every row received before the data deletion. */
  prune(now: number, dataDeletedAt?: string): void {
    const cutoff = new Date(now - KEEP_DAYS * 86_400_000).toISOString();
    this.sql.exec('DELETE FROM email_bounces WHERE received_at < ?', cutoff);
    if (dataDeletedAt) this.sql.exec('DELETE FROM email_bounces WHERE received_at <= ?', dataDeletedAt);
  }
}

const MAX_EVENTS = 100;

/**
 * Brevo's webhook body: one event object, or a list of them. Returns the bounce-like events with a valid
 * address; delivered, opened and the rest are left out.
 */
export function parseBrevoEvents(body: unknown, now: number): EmailEvent[] {
  const list = Array.isArray(body) ? body.slice(0, MAX_EVENTS) : [body];
  const out: EmailEvent[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    const event = typeof o.event === 'string' ? o.event : '';
    if (!(BOUNCE_EVENTS as readonly string[]).includes(event)) continue;
    const email = typeof o.email === 'string' ? o.email.trim() : '';
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+$/.test(email)) continue;
    out.push({ email, event: event as BounceEvent, kind: kindOf(o), reason: typeof o.reason === 'string' ? o.reason : '', at: whenOf(o, now) });
  }
  return out;
}

/** We send each email with one tag, its kind. Brevo gives it back as `tags` (a list) or `tag` (text, sometimes JSON). */
function kindOf(o: Record<string, unknown>): string {
  const first = (v: unknown) => (Array.isArray(v) && typeof v[0] === 'string' ? v[0] : '');
  if (first(o.tags)) return first(o.tags);
  if (typeof o.tag === 'string') {
    try {
      return first(JSON.parse(o.tag)) || o.tag;
    } catch {
      return o.tag;
    }
  }
  return '';
}

function whenOf(o: Record<string, unknown>, now: number): string {
  for (const [key, scale] of [['ts_epoch', 1], ['ts_event', 1000], ['ts', 1000]] as const) {
    const v = o[key];
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
      const ms = v * scale;
      if (ms > now - 365 * 86_400_000 && ms < now + 86_400_000) return new Date(ms).toISOString();
    }
  }
  return new Date(now).toISOString();
}
