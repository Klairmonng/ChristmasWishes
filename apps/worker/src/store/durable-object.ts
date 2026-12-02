import { DurableObject } from 'cloudflare:workers';
import type { Env } from '../env';
import { applyAdminAction } from '../admin/actions';
import { storeConfig } from './config';
import { StoreCore, type SnapshotOptions } from './core';
import type { EmailEvent } from './email-events';

/**
 * All data lives in this one SQLite-backed Durable Object. It handles one call at a time and every rule
 * runs synchronously, so two donors can never take the same child.
 * Messages are queued during a call and sent right after it by an alarm.
 */
export class WishesStore extends DurableObject<Env> {
  private readonly core: StoreCore;
  private delivering: Promise<unknown> | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.core = new StoreCore(ctx.storage.sql, storeConfig(env));
  }

  async call(op: string, payload: Record<string, unknown>) {
    const result = this.core.call(op, payload);
    await this.scheduleDelivery();
    return result;
  }

  async runJob() {
    const report = this.core.runJob();
    await this.scheduleDelivery();
    return report;
  }

  adminSnapshot(identity: string, opts?: SnapshotOptions) {
    return this.core.snapshot(identity, opts);
  }

  /** An organizer's form on /admin. Emails it causes go out before the page reloads. */
  async adminAction(identity: string, csrf: string, path: string, form: [string, string][]) {
    if (!(await this.core.checkCsrf(identity, csrf))) return { ok: false as const, error: 'csrf' };
    const section = applyAdminAction(this.core, path, new URLSearchParams(form), identity);
    await this.deliver();
    return { ok: true as const, section };
  }

  /** Bounces from Brevo's webhook (see `handleBrevoEvents`). */
  recordEmailEvents(events: EmailEvent[]) {
    return this.core.recordEmailEvents(events);
  }

  emailPreview(kind: string, lang: string) {
    return this.core.emailPreview(kind, lang);
  }

  outboxContent(id: number) {
    return this.core.outboxContent(id);
  }

  async alarm() {
    await this.deliver();
  }

  /** One delivery at a time; a second caller waits for the running one and then sends what is left. */
  private async deliver() {
    while (this.delivering) await this.delivering;
    this.delivering = this.core.deliver((...a) => fetch(...a));
    try {
      await this.delivering;
    } finally {
      this.delivering = null;
    }
    await this.scheduleDelivery();
  }

  private async scheduleDelivery() {
    const due = this.core.outbox.nextDueAt();
    if (due === null) return;
    const current = await this.ctx.storage.getAlarm();
    if (current === null || current > due) await this.ctx.storage.setAlarm(Math.max(due, Date.now()));
  }
}
