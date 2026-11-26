import type { OutboxRow } from './outbox';

/** Email and SMS settings, from Worker vars and secrets. */
export interface SendConfig {
  /** `brevo`, or `log` (local: nothing is sent, the admin page shows the message). */
  emailProvider: string;
  brevoApiKey: string;
  emailFrom: string;
  emailFromName: string;
  emailReplyTo: string;
  /** Testing: only these addresses or @domains get email. Empty = everyone. */
  emailAllowlist: string[];
  /** `brevo`, `log`, or empty to skip SMS until a provider is chosen (T16). */
  smsProvider: string;
  smsSender: string;
}

export const listFromVar = (v: string | undefined) =>
  (v ?? '')
    .split(/[\s,;]+/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

export function emailAllowed(cfg: SendConfig, to: string): boolean {
  if (!cfg.emailAllowlist.length) return true;
  const addr = to.toLowerCase();
  return cfg.emailAllowlist.some((a) => (a.startsWith('@') ? addr.endsWith(a) : addr === a));
}

export const smsConfigured = (cfg: SendConfig) =>
  cfg.smsProvider === 'log' || (cfg.smsProvider === 'brevo' && !!cfg.brevoApiKey && !!cfg.smsSender);

/** Local testing keeps the whole message so the admin page can show it. */
export const keepsContent = (cfg: SendConfig, row: Pick<OutboxRow, 'channel'>) =>
  (row.channel === 'email' ? cfg.emailProvider : cfg.smsProvider) === 'log';

const TIMEOUT_MS = 10_000;

/** Sends one outbox row. Same Brevo payloads as the Apps Script version. Throws on failure. */
export async function sendRow(cfg: SendConfig, row: OutboxRow, fetchFn: typeof fetch): Promise<void> {
  const provider = row.channel === 'email' ? cfg.emailProvider : cfg.smsProvider;
  if (provider === 'log') return;
  if (provider !== 'brevo') throw new Error(`${row.channel === 'email' ? 'EMAIL' : 'SMS'}_PROVIDER is not set`);
  if (!cfg.brevoApiKey) throw new Error('BREVO_API_KEY is not set');

  let url: string;
  let payload: unknown;
  if (row.channel === 'email') {
    if (!cfg.emailFrom) throw new Error('EMAIL_FROM is not set');
    url = 'https://api.brevo.com/v3/smtp/email';
    payload = {
      sender: { name: cfg.emailFromName, email: cfg.emailFrom },
      to: [{ email: row.recipient }],
      ...(cfg.emailReplyTo ? { replyTo: { email: cfg.emailReplyTo } } : {}),
      subject: row.subject,
      htmlContent: row.html,
      textContent: row.body,
      tags: [row.kind],
    };
  } else {
    if (!cfg.smsSender) throw new Error('SMS_SENDER is not set');
    url = 'https://api.brevo.com/v3/transactionalSMS/sms';
    payload = {
      sender: cfg.smsSender,
      recipient: row.recipient.replace(/^\+/, ''),
      content: row.body,
      type: 'transactional',
      tag: row.kind,
    };
  }
  const res = await fetchFn(url, {
    method: 'POST',
    headers: { 'api-key': cfg.brevoApiKey, accept: 'application/json', 'content-type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (res.status >= 300) {
    const text = await res.text().catch(() => '');
    throw new Error(`Brevo ${row.channel} ${res.status}: ${text.slice(0, 150)}`);
  }
}
