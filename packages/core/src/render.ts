import { bg, organizer } from './messages/bg';
import { en } from './messages/en';
import { mk } from './messages/mk';
import type { Catalog, EmailContent, EmailData, EmailKind } from './messages/types';
import { transliterate } from './normalize';
import type { Child, Claim, Lang, Settings } from './types';

export const CATALOGS: Record<Lang, Catalog> = { bg, mk, en };
export { organizer as ORGANIZER_MESSAGES };

const TZ = 'Europe/Sofia';
export const SMS_MAX = 70;

export const langPrefix = (lang: Lang): string => (lang === 'bg' ? '' : `/${lang}`);

export function siteLinks(siteUrl: string, lang: Lang, claim: Pick<Claim, 'statusToken' | 'confirmToken'>) {
  const base = siteUrl.replace(/\/+$/, '') + langPrefix(lang);
  return {
    confirmUrl: `${base}/confirm/#${claim.confirmToken}`,
    statusUrl: `${base}/status/#${claim.statusToken}`,
    wishesUrl: `${base}/wishes/`,
  };
}

/** Formats an ISO timestamp (with time) or a YYYY-MM-DD date in Sofia time. */
export function formatDate(value: string, locale: string, withTime = false): string {
  if (!value) return '';
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00Z`) : new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const options: Intl.DateTimeFormatOptions = withTime
    ? { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: TZ }
    : { day: 'numeric', month: 'long', timeZone: TZ };
  try {
    return new Intl.DateTimeFormat(locale, options).format(date);
  } catch {
    return new Intl.DateTimeFormat('en-GB', options).format(date);
  }
}

export function childDisplayName(child: Pick<Child, 'firstName' | 'firstNameLatin'>, lang: Lang): string {
  return lang === 'en' ? child.firstNameLatin || transliterate(child.firstName) : child.firstName;
}

export function localized(text: { bg: string; mk?: string; en?: string }, lang: Lang): string {
  return text[lang] || text.bg;
}

export function buildEmailData(
  siteUrl: string,
  claim: Claim,
  child: Child | undefined,
  settings: Settings,
): EmailData {
  const cat = CATALOGS[claim.lang];
  let host = siteUrl;
  try {
    host = new URL(siteUrl).host;
  } catch {
    /* keep raw */
  }
  return {
    status: claim.status,
    donorName: claim.donorName,
    childName: child ? childDisplayName(child, claim.lang) : claim.childCode,
    age: child?.age ?? 0,
    wish: child ? localized(child.wish, claim.lang) : '',
    code: claim.childCode,
    ...siteLinks(siteUrl, claim.lang, claim),
    confirmBy: formatDate(claim.expiresAt, cat.locale, true),
    deadline: formatDate(settings.deadline, cat.locale),
    budgetHint: settings.giftBudgetHint,
    organizerEmail: settings.organizerPublicEmail,
    handoffMode: claim.handoffMode,
    dropoffLocation: localized(settings.dropoffLocation, claim.lang),
    trackingNumber: claim.trackingNumber ?? '',
    siteHost: host,
    organizerApproval: settings.organizerApproval,
    donorCancellation: settings.donorCancellation,
  };
}

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

function layoutHtml(cat: Catalog, lang: Lang, content: EmailContent, data: EmailData): string {
  const p = (text: string, style = '') => `<p style="margin:0 0 14px;line-height:1.5;${style}">${esc(text)}</p>`;
  const button = content.button
    ? `<p style="margin:22px 0"><a href="${esc(content.button.url)}" style="display:inline-block;background:#C0392B;color:#ffffff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:8px">${esc(content.button.label)}</a></p>`
    : '';
  const links = (content.links ?? [])
    .map((l) => `<p style="margin:0 0 10px"><a href="${esc(l.url)}" style="color:#C0392B">${esc(l.label)}</a></p>`)
    .join('');
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(content.subject)}</title></head>
<body style="margin:0;padding:0;background:#F3EADB;color:#3A2E25;font-family:Nunito,'Segoe UI',Arial,sans-serif;font-size:16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F3EADB"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#FFFBF2;border:2px dashed #C0392B;border-radius:12px"><tr><td style="padding:28px 24px">
<p style="margin:0 0 18px;font-size:22px;font-weight:700;color:#C0392B">🎁 ${esc(cat.siteName)}</p>
${p(cat.greeting(data.donorName))}
${content.paragraphs.map((t) => p(t)).join('\n')}
${button}
${links}
<p style="margin:18px 0 0;line-height:1.5">${cat.signoff.map(esc).join('<br>')}</p>
</td></tr></table>
<p style="max-width:560px;margin:14px auto 0;font-size:12px;line-height:1.5;color:#6B5D52">${esc(cat.footer(data.siteHost, data.organizerEmail))}</p>
</td></tr></table></body></html>`;
}

function layoutText(cat: Catalog, content: EmailContent, data: EmailData): string {
  const lines = [cat.greeting(data.donorName), '', ...content.paragraphs.flatMap((t) => [t, ''])];
  if (content.button) lines.push(`${content.button.label}: ${content.button.url}`, '');
  for (const l of content.links ?? []) lines.push(`${l.label}: ${l.url}`);
  lines.push('', ...cat.signoff, '', cat.footer(data.siteHost, data.organizerEmail));
  return lines.join('\n');
}

export function renderEmail(kind: EmailKind, lang: Lang, data: EmailData) {
  const cat = CATALOGS[lang];
  const content = cat.email[kind](data);
  return { subject: content.subject, html: layoutHtml(cat, lang, content, data), text: layoutText(cat, content, data) };
}

/** SMS text, guaranteed to fit one Cyrillic segment; drops the child's name if it would not fit. */
export function renderSms(kind: 'confirmed' | 'delivered', lang: Lang, childName: string, code: string): string {
  const cat = CATALOGS[lang];
  const full = cat.sms[kind](childName, code);
  if (full.length <= SMS_MAX) return full;
  return cat.sms[kind](code, code).replace(` (${code})`, '').slice(0, SMS_MAX);
}

export function renderOrganizerConfirmed(code: string) {
  const text = organizer.confirmedBody(code);
  return { subject: organizer.confirmedSubject(code), text, html: `<p>${esc(text)}</p>` };
}

export function renderOrganizerPending(code: string) {
  const text = organizer.pendingBody(code);
  return { subject: organizer.pendingSubject(code), text, html: `<p>${esc(text)}</p>` };
}

export function renderOrganizerDigest(events: { at: string; event: string; claimId?: string; detail?: string }[]) {
  const lines = events.map((e) => `${e.at}  ${e.event}${e.claimId ? `  ${e.claimId}` : ''}${e.detail ? `  ${e.detail}` : ''}`);
  const text = [organizer.digestIntro, '', ...lines].join('\n');
  return {
    subject: organizer.digestSubject(events.length),
    text,
    html: `<p>${esc(organizer.digestIntro)}</p><pre>${esc(lines.join('\n'))}</pre>`,
  };
}
