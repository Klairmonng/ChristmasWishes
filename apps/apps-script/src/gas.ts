/// <reference types="google-apps-script" />
import type { Deps, Lock, Mailer, RpcSecurity, Sms } from '@cw/core';
import { createSheetRepo, type SheetRepo } from './sheet-repo';
import type { MetaStore, SheetTab, Workbook } from './workbook';

/** How long a request waits for another one to finish before answering "try again". */
const LOCK_WAIT_MS = 20_000;
const NONCE_TTL_S = 600;

/** Script Properties (Project Settings → Script properties). Secrets never live in the repo. */
export interface Config {
  backendSecret: string;
  siteUrl: string;
  /** `brevo` or `gmail` (MailApp, for staging before the domain is set up). */
  emailProvider: string;
  brevoApiKey: string;
  emailFrom: string;
  emailFromName: string;
  emailReplyTo: string;
  /** Staging: only these addresses or @domains get email. Empty = everyone. */
  emailAllowlist: string[];
  /** `brevo`, or empty to skip SMS until a provider is chosen. */
  smsProvider: string;
  smsSender: string;
}

export function readConfig(): Config {
  const p = PropertiesService.getScriptProperties();
  const get = (k: string) => (p.getProperty(k) ?? '').trim();
  return {
    backendSecret: get('BACKEND_SECRET'),
    siteUrl: get('SITE_URL'),
    emailProvider: get('EMAIL_PROVIDER').toLowerCase(),
    brevoApiKey: get('BREVO_API_KEY'),
    emailFrom: get('EMAIL_FROM'),
    emailFromName: get('EMAIL_FROM_NAME') || 'Christmas Wishes',
    emailReplyTo: get('EMAIL_REPLY_TO'),
    emailAllowlist: get('EMAIL_ALLOWLIST')
      .split(/[\s,;]+/)
      .map((s) => s.toLowerCase())
      .filter(Boolean),
    smsProvider: get('SMS_PROVIDER').toLowerCase(),
    smsSender: get('SMS_SENDER'),
  };
}

/** The script is bound to the Sheet (Extensions → Apps Script), so it only needs access to that one file. */
export function openSpreadsheet(): GoogleAppsScript.Spreadsheet.Spreadsheet {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('No spreadsheet: create the script from the Sheet (Extensions → Apps Script).');
  return ss;
}

export function gasWorkbook(ss: GoogleAppsScript.Spreadsheet.Spreadsheet): Workbook {
  return {
    tab(name) {
      const sheet = ss.getSheetByName(name);
      if (!sheet) return null;
      const tab: SheetTab = {
        read: () => sheet.getDataRange().getValues(),
        readRow: (row) => {
          const width = sheet.getLastColumn();
          return width ? sheet.getRange(row, 1, 1, width).getValues()[0]! : [];
        },
        readCell: (row, col) => sheet.getRange(row, col).getValue(),
        write: (row, col, value) => {
          sheet.getRange(row, col).setValue(value);
        },
        append: (values) => {
          sheet.appendRow(values);
        },
      };
      return tab;
    },
  };
}

export function scriptMeta(): MetaStore {
  const p = PropertiesService.getScriptProperties();
  return {
    get: (key) => p.getProperty(key) ?? undefined,
    set: (key, value) => {
      p.setProperty(key, value);
    },
  };
}

/**
 * LockService script lock. Re-entrant, because core rules may notify inside a locked section.
 * Taking the lock drops the repo's cached rows so the rules see what is in the Sheet right now.
 */
export function gasLock(onAcquire: () => void): Lock {
  let depth = 0;
  return {
    run(fn) {
      if (depth > 0) return fn();
      const lock = LockService.getScriptLock();
      if (!lock.tryLock(LOCK_WAIT_MS)) {
        const e = new Error('lock timeout');
        e.name = 'LockTimeout';
        throw e;
      }
      depth++;
      try {
        onAcquire();
        return fn();
      } finally {
        depth--;
        SpreadsheetApp.flush();
        lock.releaseLock();
      }
    },
  };
}

const allowed = (cfg: Config, to: string) => {
  if (!cfg.emailAllowlist.length) return true;
  const addr = to.toLowerCase();
  return cfg.emailAllowlist.some((a) => (a.startsWith('@') ? addr.endsWith(a) : addr === a));
};

export function gasMailer(cfg: Config, onSkip: (detail: string) => void): Mailer {
  return {
    send(m) {
      if (!allowed(cfg, m.to)) {
        onSkip(`${m.kind}: recipient not in EMAIL_ALLOWLIST`);
        return;
      }
      if (cfg.emailProvider === 'gmail') {
        MailApp.sendEmail({
          to: m.to,
          subject: m.subject,
          body: m.text,
          htmlBody: m.html,
          name: cfg.emailFromName,
          ...(cfg.emailReplyTo ? { replyTo: cfg.emailReplyTo } : {}),
        });
        return;
      }
      if (cfg.emailProvider !== 'brevo') throw new Error('EMAIL_PROVIDER is not set (brevo or gmail)');
      if (!cfg.brevoApiKey || !cfg.emailFrom) throw new Error('BREVO_API_KEY or EMAIL_FROM is not set');
      const res = UrlFetchApp.fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'post',
        contentType: 'application/json',
        headers: { 'api-key': cfg.brevoApiKey, accept: 'application/json' },
        muteHttpExceptions: true,
        payload: JSON.stringify({
          sender: { name: cfg.emailFromName, email: cfg.emailFrom },
          to: [{ email: m.to }],
          ...(cfg.emailReplyTo ? { replyTo: { email: cfg.emailReplyTo } } : {}),
          subject: m.subject,
          htmlContent: m.html,
          textContent: m.text,
          tags: [m.kind],
        }),
      });
      const code = res.getResponseCode();
      if (code >= 300) throw new Error(`Brevo email ${code}: ${res.getContentText().slice(0, 150)}`);
    },
  };
}

/** Brevo transactional SMS. Provisional until the provider decision (T16); without one, SMS are skipped. */
export function gasSms(cfg: Config, onSkip: (detail: string) => void): Sms {
  return {
    send(m) {
      if (cfg.smsProvider !== 'brevo' || !cfg.brevoApiKey || !cfg.smsSender) {
        onSkip(`${m.kind}: no SMS provider configured`);
        return;
      }
      const res = UrlFetchApp.fetch('https://api.brevo.com/v3/transactionalSMS/sms', {
        method: 'post',
        contentType: 'application/json',
        headers: { 'api-key': cfg.brevoApiKey, accept: 'application/json' },
        muteHttpExceptions: true,
        payload: JSON.stringify({
          sender: cfg.smsSender,
          recipient: m.to.replace(/^\+/, ''),
          content: m.text,
          type: 'transactional',
          tag: m.kind,
        }),
      });
      const code = res.getResponseCode();
      if (code >= 300) throw new Error(`Brevo SMS ${code}: ${res.getContentText().slice(0, 150)}`);
    },
  };
}

export function gasSecurity(secret: string): RpcSecurity {
  const cache = CacheService.getScriptCache();
  return {
    secret,
    hmacHex: (key, data) =>
      Utilities.computeHmacSha256Signature(data, key, Utilities.Charset.UTF_8)
        .map((b) => (b & 0xff).toString(16).padStart(2, '0'))
        .join(''),
    rememberNonce(nonce) {
      const key = `nonce:${nonce}`.slice(0, 250);
      if (cache.get(key)) return false;
      cache.put(key, '1', NONCE_TTL_S);
      return true;
    },
    realNow: () => Date.now(),
  };
}

export interface GasContext {
  cfg: Config;
  ss: GoogleAppsScript.Spreadsheet.Spreadsheet;
  repo: SheetRepo;
  deps: Deps;
}

export function gasContext(): GasContext {
  const cfg = readConfig();
  const ss = openSpreadsheet();
  const repo = createSheetRepo(gasWorkbook(ss), scriptMeta());
  const skipped = (event: string) => (detail: string) => {
    try {
      repo.log({ at: new Date().toISOString(), level: 'warn', event, detail });
    } catch {
      /* logging must not break sending */
    }
  };
  const deps: Deps = {
    repo,
    lock: gasLock(() => repo.refresh()),
    clock: { now: () => new Date() },
    mailer: gasMailer(cfg, skipped('email_skipped')),
    sms: gasSms(cfg, skipped('sms_skipped')),
    ids: { uuid: () => Utilities.getUuid() },
    siteUrl: cfg.siteUrl,
  };
  return { cfg, ss, repo, deps };
}
