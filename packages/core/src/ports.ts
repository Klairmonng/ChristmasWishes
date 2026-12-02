import type { Child, Claim, LogEntry, Settings } from './types';

/**
 * Storage. Synchronous on purpose: Apps Script services are synchronous and `doPost` can't
 * await a Promise. The Node adapter uses synchronous file I/O.
 */
export interface Repo {
  getSettings(): Settings;
  updateSettings(patch: Partial<Settings>): void;
  listChildren(): Child[];
  updateChild(code: string, patch: Partial<Child>): void;
  listClaims(): Claim[];
  insertClaim(claim: Claim): void;
  updateClaim(id: string, patch: Partial<Claim>): void;
  log(entry: LogEntry): void;
  listLog(): LogEntry[];
  getMeta(key: string): string | undefined;
  setMeta(key: string, value: string): void;
}

/** Serializes critical sections (Apps Script LockService; a no-op in single-threaded Node). */
export interface Lock {
  run<T>(fn: () => T): T;
}

export interface Clock {
  now(): Date;
}

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** For logs and the local Outbox only. */
  kind: string;
}

export interface SmsMessage {
  to: string;
  text: string;
  kind: string;
}

/** Both throw on failure; the job retries. */
export interface Mailer {
  send(message: EmailMessage): void;
}
export interface Sms {
  send(message: SmsMessage): void;
}

export interface Ids {
  /** Random v4 UUID. */
  uuid(): string;
}

export interface Deps {
  repo: Repo;
  lock: Lock;
  clock: Clock;
  mailer: Mailer;
  sms: Sms;
  ids: Ids;
  /** Public site origin used in email links, e.g. https://example.org */
  siteUrl: string;
}
