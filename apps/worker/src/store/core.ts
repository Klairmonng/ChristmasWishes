import {
  buildEmailData,
  dispatchRpc,
  EMAIL_KINDS,
  emailPlaceholderValues,
  emailTextKey,
  isLang,
  LANGS,
  nextChildCode,
  renderEmail,
  tick,
  type Child,
  type Claim,
  type Deps,
  type EmailData,
  type EmailKind,
  type HandoffMode,
  type Lang,
  type LogEntry,
  type PlaceholderKey,
  type Result,
  type Settings,
  type TickReport,
} from '@cw/core';
import { EmailEvents, type EmailEvent } from './email-events';
import { Outbox, type OutboxRow, type OutboxStatus } from './outbox';
import { emailAllowed, keepsContent, sendRow, smsConfigured, type SendConfig } from './senders';
import { migrate, type Sql } from './sql';
import { SqlRepo } from './sql-repo';
import { testData } from './seed';

export interface StoreConfig {
  environment: string;
  /** Public site origin for email links, e.g. https://example.org */
  siteUrl: string;
  /** Local only: clock offset and test data on the admin page. */
  localTools: boolean;
  send: SendConfig;
  /** Live-site settings that are missing or still a PASTE- placeholder (see `setupProblems`). */
  setupProblems?: string[];
  /** BREVO_WEBHOOK_SECRET is set, so Brevo can report bounces. */
  bounceWebhook?: boolean;
}

export interface OutboxView {
  id: number;
  createdAt: string;
  channel: 'email' | 'sms';
  recipient: string;
  kind: string;
  subject: string;
  status: OutboxStatus;
  attempts: number;
  lastError: string;
  sentAt: string;
  hasContent: boolean;
}

export interface AdminSnapshot {
  identity: string;
  csrf: string;
  now: string;
  siteUrl: string;
  localTools: boolean;
  clockOffsetMs: number;
  settings: Settings;
  children: Child[];
  claims: Claim[];
  /** The log lines asked for with `SnapshotOptions.log`, newest first, at most `LOG_LIMIT`. */
  log: LogEntry[];
  /** All log lines kept, warnings and errors, and organizer changes and downloads (`AUDIT_EVENTS`). */
  logCounts: Record<LogView, number>;
  outbox: OutboxView[];
  outboxCounts: Record<OutboxStatus, number>;
  /** Emails Brevo reported as not delivered (webhook), newest first. */
  bounces: EmailEvent[];
  bounceWebhook: boolean;
  nextCode: string;
  warnings: string[];
  /** What each email placeholder becomes, per language, with sample details (the guide on /admin). */
  placeholderExamples: Record<Lang, Record<PlaceholderKey, string>>;
}

const DAY = 86_400_000;
const hex = (bytes: ArrayBuffer | Uint8Array) =>
  [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');

/** Log events written by organizer actions on /admin (see `applyAdminAction`), shown as "Organizer changes" on the Log tab. */
export const AUDIT_EVENTS = [
  'settings_changed',
  'child_added',
  'child_changed',
  'claim_status_by_admin',
  'claim_email_by_admin',
  'email_text_changed',
  'message_retry',
  'data_exported',
] as const;

/**
 * What the Log tab on /admin shows: warnings and errors, organizer changes and downloads, or every line.
 * Organizer changes are info lines, so they are left out of "problems".
 */
export const LOG_VIEWS = ['problems', 'changes', 'all'] as const;
export type LogView = (typeof LOG_VIEWS)[number];
/** The most log lines the Log tab shows at once. */
export const LOG_LIMIT = 300;

export interface SnapshotOptions {
  /** The snapshot is for a CSV download, which is written to the audit log. */
  exported?: 'children' | 'claims';
  /** Which log lines to include. None when left out: only the Log tab shows them. */
  log?: LogView;
}

/**
 * Provider errors can repeat the recipient. The log outlives the data deletion date, so email
 * addresses and phone numbers are taken out before an error is stored.
 */
export const redactContacts = (s: string) =>
  s.replace(/[^\s"'<>,;:()[\]]+@[^\s"'<>,;:()[\]]+/g, '[address]').replace(/\+?\d[\d\s-]{6,}\d/g, '[number]');

/**
 * Everything the Durable Object does, without the Durable Object itself (so it runs in Node tests).
 * All rule calls are synchronous: the object runs them one at a time, which is the "one donor per child" lock.
 */
export class StoreCore {
  readonly repo: SqlRepo;
  readonly outbox: Outbox;
  readonly emailEvents: EmailEvents;
  readonly deps: Deps;

  constructor(
    sql: Sql,
    readonly cfg: StoreConfig,
    private readonly realNow: () => number = () => Date.now(),
  ) {
    migrate(sql);
    this.repo = new SqlRepo(sql);
    this.outbox = new Outbox(sql);
    this.emailEvents = new EmailEvents(sql);
    const log = (event: string, detail: string) =>
      this.repo.log({ at: new Date(this.realNow()).toISOString(), level: 'warn', event, detail });
    this.deps = {
      repo: this.repo,
      lock: { run: (fn) => fn() },
      clock: { now: () => new Date(this.now()) },
      mailer: {
        send: (m) => {
          if (!emailAllowed(cfg.send, m.to)) return log('email_skipped', `${m.kind}: recipient not in EMAIL_ALLOWLIST`);
          this.outbox.addEmail(m, this.realNow());
        },
      },
      sms: {
        send: (m) => {
          if (!smsConfigured(cfg.send)) return log('sms_skipped', `${m.kind}: no SMS provider configured`);
          this.outbox.addSms(m, this.realNow());
        },
      },
      ids: { uuid: () => crypto.randomUUID() },
      siteUrl: cfg.siteUrl,
    };
    // A new store starts empty, also on this computer: organizers add children by hand.
    // Local testing can load made-up children with the "Add test children" button.
  }

  /** Real time, plus the simulated offset when local tools are on. */
  now(): number {
    return this.realNow() + this.clockOffsetMs();
  }

  clockOffsetMs(): number {
    return this.cfg.localTools ? Number(this.repo.getMeta('clockOffsetMs') ?? 0) || 0 : 0;
  }

  loadTestData(): void {
    const data = testData(this.repo.getSettings());
    this.repo.updateSettings(data.settings);
    const have = new Set(this.repo.listChildren().map((c) => c.code));
    for (const child of data.children) if (!have.has(child.code)) this.repo.insertChild(child);
    this.repo.setMeta('seeded', new Date(this.realNow()).toISOString());
  }

  /**
   * Local testing only: deletes every child, offer, setting, message and log line, as on a new store.
   * The CSRF key stays, so the open admin page keeps working.
   */
  deleteAllLocalData(): void {
    if (!this.cfg.localTools) throw new Error('only for local testing');
    this.outbox.clear();
    this.emailEvents.clear();
    this.repo.clearAll(['csrfKey']);
  }

  /** One public API operation (the same ones the signed RPC offers). */
  call(op: unknown, payload: unknown): Result<unknown> {
    const p = payload && typeof payload === 'object' && !Array.isArray(payload) ? (payload as Record<string, unknown>) : {};
    return dispatchRpc(op, p, this.deps, this.realNow);
  }

  /** The scheduled job: core's tick plus clean-up of the outbox and log. */
  runJob(): TickReport {
    const report = tick(this.deps);
    try {
      this.outbox.prune(this.realNow(), this.repo.getMeta('dataDeletedAt'));
      this.emailEvents.prune(this.realNow(), this.repo.getMeta('dataDeletedAt'));
      this.repo.trimLog();
    } catch (e) {
      report.failedSteps.push('cleanup');
      this.repo.log({
        at: new Date(this.realNow()).toISOString(),
        level: 'error',
        event: 'job_step_failed',
        detail: `cleanup: ${e instanceof Error ? e.message : String(e)}`.slice(0, 200),
      });
    }
    return report;
  }

  /**
   * Bounces and other delivery problems Brevo reported (webhook). Each new one gets a warning in the log,
   * without the address, tied to the donor's newest claim when there is one. Returns how many were new.
   */
  recordEmailEvents(events: EmailEvent[]): number {
    const fresh = events.filter((e) => this.emailEvents.add([e], this.realNow()) > 0);
    if (!fresh.length) return 0;
    const claims = this.repo.listClaims();
    for (const e of fresh) {
      const email = e.email.toLowerCase();
      const claim = claims.filter((c) => c.email && c.email.trim().toLowerCase() === email).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
      this.repo.log({
        at: new Date(this.realNow()).toISOString(),
        level: 'warn',
        event: 'email_bounced',
        ...(claim ? { claimId: claim.id } : {}),
        detail: redactContacts(`${e.event} ${e.kind || '?'}${claim ? '' : ' (no claim with this address)'}: ${e.reason}`).slice(0, 200),
      });
    }
    return fresh.length;
  }

  /** Sends due outbox rows one by one. Returns how many were sent. */
  async deliver(fetchFn: typeof fetch, limit = 40): Promise<number> {
    let sent = 0;
    for (let i = 0; i < limit; i++) {
      const row = this.outbox.takeNext(this.realNow());
      if (!row) break;
      try {
        await sendRow(this.cfg.send, row, fetchFn);
        this.outbox.markSent(row.id, this.realNow(), keepsContent(this.cfg.send, row));
        sent++;
      } catch (e) {
        const message = redactContacts(e instanceof Error ? e.message : String(e));
        const attempts = row.attempts + 1;
        const last = this.outbox.markFailed(row.id, attempts, message, this.realNow());
        this.repo.log({
          at: new Date(this.realNow()).toISOString(),
          level: last ? 'error' : 'warn',
          event: row.channel === 'email' ? 'email_send_failed' : 'sms_send_failed',
          detail: `${row.kind} #${row.id} attempt ${attempts}${last ? ' (gave up)' : ''}: ${message}`.slice(0, 200),
        });
      }
    }
    return sent;
  }

  // CSRF: an HMAC of the organizer's identity and the day, with a random key kept in this object only.
  private async hmac(data: string): Promise<string> {
    let keyHex = this.repo.getMeta('csrfKey');
    if (!keyHex) {
      keyHex = hex(crypto.getRandomValues(new Uint8Array(32)));
      this.repo.setMeta('csrfKey', keyHex);
    }
    const raw = new Uint8Array(keyHex.match(/../g)!.map((h) => parseInt(h, 16)));
    const key = await crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    return hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data)));
  }

  csrfToken(identity: string, daysAgo = 0): Promise<string> {
    const day = Math.floor(this.realNow() / DAY) - daysAgo;
    return this.hmac(`admin|${identity}|${day}`);
  }

  /** Tokens stay valid for two to three days, so a page left open over a weekend still works. */
  async checkCsrf(identity: string, token: unknown): Promise<boolean> {
    if (typeof token !== 'string' || token.length !== 64) return false;
    for (const daysAgo of [0, 1, 2]) {
      const expected = await this.csrfToken(identity, daysAgo);
      let diff = 0;
      for (let i = 0; i < 64; i++) diff |= expected.charCodeAt(i) ^ token.charCodeAt(i);
      if (diff === 0) return true;
    }
    return false;
  }

  /** Problems with the setup that organizers should see at the top of the admin page. */
  configWarnings(): string[] {
    const s = this.cfg.send;
    const out: string[] = [...(this.cfg.setupProblems ?? [])];
    if (!this.cfg.siteUrl) out.push('SITE_URL is not set: links in emails will not work.');
    if (s.emailProvider === 'log') out.push('Emails are not sent (EMAIL_PROVIDER=log). They are only shown below.');
    else if (s.emailProvider !== 'brevo') out.push('EMAIL_PROVIDER is not set: emails wait in the queue and are not sent.');
    else if (!s.brevoApiKey || !s.emailFrom) out.push('BREVO_API_KEY or EMAIL_FROM is not set: emails are not sent.');
    if (s.emailAllowlist.length) out.push(`Test mode: emails go only to ${s.emailAllowlist.join(', ')} (EMAIL_ALLOWLIST).`);
    if (!this.repo.getSettings().organizerAlertEmail.trim()) {
      out.push('Alert email is empty in Settings: organizers get no email about new offers to approve.');
    }
    if (this.repo.getSettings().smsEnabled && !smsConfigured(s)) out.push('SMS is on in Settings, but no SMS provider is set up: SMS are skipped.');
    return out;
  }

  /** `exported`: the snapshot is for a CSV download of donor data, which goes into the audit log. */
  async snapshot(identity: string, opts: SnapshotOptions | SnapshotOptions['exported'] | null = {}): Promise<AdminSnapshot> {
    // During a deploy the Worker and this object can run different versions for a moment, and an older Worker
    // sends the CSV name as a plain string. Accept it, so every download still reaches the audit log.
    const { exported, log } = typeof opts === 'string' ? { exported: opts, log: undefined } : (opts ?? {});
    if (exported === 'children' || exported === 'claims') {
      this.repo.log({ at: new Date(this.now()).toISOString(), level: 'info', event: 'data_exported', detail: `${exported}.csv (${identity})`.slice(0, 200) });
    }
    // The value comes over RPC from the query string: anything unknown gets no lines.
    const logView = LOG_VIEWS.includes(log as LogView) ? (log as LogView) : undefined;
    const counts = this.repo.logCounts(AUDIT_EVENTS);
    const csrf = await this.csrfToken(identity);
    const settings = this.repo.getSettings();
    const children = this.repo.listChildren();
    return {
      identity,
      csrf,
      now: new Date(this.now()).toISOString(),
      siteUrl: this.cfg.siteUrl,
      localTools: this.cfg.localTools,
      clockOffsetMs: this.clockOffsetMs(),
      settings,
      children,
      claims: this.repo.listClaims(),
      log:
        logView === 'changes'
          ? this.repo.recentEvents(AUDIT_EVENTS, LOG_LIMIT)
          : logView
            ? this.repo.recentLog(logView === 'all' ? ['info', 'warn', 'error'] : ['warn', 'error'], LOG_LIMIT)
            : [],
      logCounts: { problems: counts.problems, changes: counts.events, all: counts.all },
      outbox: this.outbox.recent(100).map(toView),
      outboxCounts: this.outbox.counts(),
      bounceWebhook: !!this.cfg.bounceWebhook,
      bounces: this.emailEvents.recent(1000).map(({ email, event, kind, reason, at }) => ({ email, event, kind, reason, at })),
      nextCode: nextChildCode(children, settings.childCodePrefix),
      warnings: this.configWarnings(),
      placeholderExamples: this.placeholderExamples(settings),
    };
  }

  /** Sample details for previews and the placeholder guide: the first child, a sample donor, the current Settings. */
  private sampleEmailData(s: Settings, kind: string, lang: Lang, opts: { handoffMode?: HandoffMode; donorName?: string } = {}): EmailData {
    const child = this.repo.listChildren()[0];
    const sample = {
      childCode: child?.code ?? `${s.childCodePrefix}-001`,
      status: kind === 'reserved' ? 'reserved' : 'confirmed',
      handoffMode: opts.handoffMode ?? s.handoffModes[0] ?? 'pickup',
      donorName: opts.donorName ?? (lang === 'en' ? 'Ivan Petrov (sample)' : 'Иван Петров (пример)'),
      lang,
      statusToken: 'preview',
      confirmToken: 'preview',
      expiresAt: new Date(this.now() + s.confirmWindowHours * 3_600_000).toISOString(),
      trackingNumber: '1234567890',
    } as unknown as Claim;
    return buildEmailData(this.cfg.siteUrl, sample, child, s);
  }

  /** The email as a donor would get it, with sample details. */
  emailPreview(kind: string, lang: string): string | null {
    if (!(EMAIL_KINDS as readonly string[]).includes(kind) || !isLang(lang)) return null;
    const s = this.repo.getSettings();
    return renderEmail(kind as EmailKind, lang, this.sampleEmailData(s, kind, lang), s.emailTexts[emailTextKey(kind, lang)]).html;
  }

  /** What each placeholder becomes in each language. {handoff} shows the sentence for every handoff mode in use. */
  placeholderExamples(s: Settings = this.repo.getSettings()): Record<Lang, Record<PlaceholderKey, string>> {
    const out = {} as Record<Lang, Record<PlaceholderKey, string>>;
    for (const lang of LANGS) {
      const donorName = lang === 'en' ? 'Ivan Petrov' : 'Иван Петров';
      const values = emailPlaceholderValues(lang, this.sampleEmailData(s, 'confirmed', lang, { donorName }));
      const modes: HandoffMode[] = s.handoffModes.length ? s.handoffModes : ['pickup'];
      values.handoff = modes
        .map((handoffMode) => `${handoffMode}: ${emailPlaceholderValues(lang, this.sampleEmailData(s, 'confirmed', lang, { handoffMode })).handoff}`)
        .join('\n');
      out[lang] = values;
    }
    return out;
  }

  /** A kept message (local testing only). */
  outboxContent(id: number): { html: string; text: string } | null {
    const row = this.outbox.get(id);
    if (!row || !keepsContent(this.cfg.send, row)) return null;
    return { html: row.html, text: row.body };
  }
}

function toView(r: OutboxRow): OutboxView {
  return {
    id: r.id,
    createdAt: r.created_at,
    channel: r.channel,
    recipient: r.recipient,
    kind: r.kind,
    subject: r.subject,
    status: r.status,
    attempts: r.attempts,
    lastError: r.last_error,
    sentAt: r.sent_at,
    hasContent: !!(r.html || r.body),
  };
}
