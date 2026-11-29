import type { EmailMessage, SmsMessage } from '@cw/core';
import type { Sql } from './sql';

/**
 * Emails and SMS waiting to be sent. Core sends synchronously, but a Worker can only call Brevo with an
 * async fetch, so core's Mailer just adds a row here and the Durable Object sends the rows right after
 * the request (an alarm), with retries.
 */
export type OutboxStatus = 'queued' | 'sending' | 'sent' | 'failed';

export interface OutboxRow {
  id: number;
  created_at: string;
  channel: 'email' | 'sms';
  recipient: string;
  kind: string;
  subject: string;
  html: string;
  body: string;
  status: OutboxStatus;
  attempts: number;
  next_at: number;
  last_error: string;
  sent_at: string;
}

export const MAX_SEND_ATTEMPTS = 8;
/** A row being sent is retried after this long if the object restarted in between. */
const LEASE_MS = 120_000;
const KEEP_DAYS = 30;

/** Minutes until the next try: 1, 2, 4 ... 64 (about two hours in total). */
export const retryDelayMs = (attempts: number) => 60_000 * 2 ** Math.min(attempts - 1, 6);

/** "d***@example.org": enough to see who got it, without keeping the whole address. */
export function maskAddress(to: string): string {
  const at = to.lastIndexOf('@');
  if (at > 0) return `${to[0]}***${to.slice(at)}`;
  return to.length > 4 ? `${'*'.repeat(to.length - 3)}${to.slice(-3)}` : '***';
}

export class Outbox {
  constructor(private readonly sql: Sql) {}

  addEmail(m: EmailMessage, now: number): void {
    this.sql.exec(
      `INSERT INTO outbox (created_at, channel, recipient, kind, subject, html, body, status, next_at)
       VALUES (?, 'email', ?, ?, ?, ?, ?, 'queued', ?)`,
      new Date(now).toISOString(),
      m.to,
      m.kind,
      m.subject,
      m.html,
      m.text,
      now,
    );
  }

  addSms(m: SmsMessage, now: number): void {
    this.sql.exec(
      `INSERT INTO outbox (created_at, channel, recipient, kind, body, status, next_at) VALUES (?, 'sms', ?, ?, ?, 'queued', ?)`,
      new Date(now).toISOString(),
      m.to,
      m.kind,
      m.text,
      now,
    );
  }

  /** Takes the next row that is due and marks it as being sent. Synchronous, so no row is taken twice. */
  takeNext(now: number): OutboxRow | null {
    const [row] = this.sql
      .exec<Record<string, never>>(
        `SELECT * FROM outbox WHERE status IN ('queued', 'sending') AND next_at <= ? ORDER BY next_at, id LIMIT 1`,
        now,
      )
      .toArray() as unknown as OutboxRow[];
    if (!row) return null;
    this.sql.exec(`UPDATE outbox SET status = 'sending', next_at = ? WHERE id = ?`, now + LEASE_MS, row.id);
    return row;
  }

  /** After sending, the text is dropped and the address shortened, unless the content is kept for local testing. */
  markSent(id: number, now: number, keepContent: boolean): void {
    if (keepContent) {
      this.sql.exec(`UPDATE outbox SET status = 'sent', sent_at = ?, last_error = '' WHERE id = ?`, new Date(now).toISOString(), id);
      return;
    }
    const [row] = this.sql.exec<{ recipient: string }>('SELECT recipient FROM outbox WHERE id = ?', id).toArray();
    this.sql.exec(
      `UPDATE outbox SET status = 'sent', sent_at = ?, last_error = '', html = '', body = '', recipient = ? WHERE id = ?`,
      new Date(now).toISOString(),
      maskAddress(row?.recipient ?? ''),
      id,
    );
  }

  /** Returns true when this was the last attempt. */
  markFailed(id: number, attempts: number, error: string, now: number): boolean {
    const last = attempts >= MAX_SEND_ATTEMPTS;
    this.sql.exec(
      `UPDATE outbox SET status = ?, attempts = ?, last_error = ?, next_at = ? WHERE id = ?`,
      last ? 'failed' : 'queued',
      attempts,
      error.slice(0, 300),
      last ? 0 : now + retryDelayMs(attempts),
      id,
    );
    return last;
  }

  /** An organizer pressed "Send again" on a failed message. */
  retry(id: number, now: number): boolean {
    const rows = this.sql.exec(`SELECT id FROM outbox WHERE id = ? AND status = 'failed'`, id).toArray();
    if (!rows.length) return false;
    this.sql.exec(`UPDATE outbox SET status = 'queued', attempts = 0, next_at = ? WHERE id = ?`, now, id);
    return true;
  }

  /** When the next row is due (epoch ms), or null when nothing is waiting. */
  nextDueAt(): number | null {
    const [row] = this.sql
      .exec<{ at: number | null }>(`SELECT MIN(next_at) AS at FROM outbox WHERE status IN ('queued', 'sending')`)
      .toArray();
    return row?.at ?? null;
  }

  get(id: number): OutboxRow | null {
    const [row] = this.sql.exec('SELECT * FROM outbox WHERE id = ?', id).toArray() as unknown as OutboxRow[];
    return row ?? null;
  }

  /** Newest first. */
  recent(limit: number): OutboxRow[] {
    return this.sql.exec('SELECT * FROM outbox ORDER BY id DESC LIMIT ?', limit).toArray() as unknown as OutboxRow[];
  }

  counts(): Record<OutboxStatus, number> {
    const out: Record<OutboxStatus, number> = { queued: 0, sending: 0, sent: 0, failed: 0 };
    for (const r of this.sql.exec<{ status: OutboxStatus; n: number }>('SELECT status, COUNT(*) AS n FROM outbox GROUP BY status').toArray()) {
      out[r.status] = r.n;
    }
    return out;
  }

  /** Deletes every message, sent or not (local testing: "Delete all data on this computer"). */
  clear(): void {
    this.sql.exec('DELETE FROM outbox');
  }

  /**
   * Removes sent and failed rows older than 30 days, and every sent or failed row from before the data
   * deletion, so no donor address stays behind.
   */
  prune(now: number, dataDeletedAt?: string): void {
    const cutoff = new Date(now - KEEP_DAYS * 86_400_000).toISOString();
    this.sql.exec(`DELETE FROM outbox WHERE status IN ('sent', 'failed') AND created_at < ?`, cutoff);
    if (dataDeletedAt) this.sql.exec(`DELETE FROM outbox WHERE status IN ('sent', 'failed') AND created_at <= ?`, dataDeletedAt);
  }
}
