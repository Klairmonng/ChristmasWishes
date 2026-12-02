import { bg, organizer } from './messages/bg';
import { en } from './messages/en';
import { mk } from './messages/mk';
import type { Catalog, EmailContent, EmailData, EmailKind } from './messages/types';
import { transliterate } from './normalize';
import { DEFAULT_FIELDS } from './settings';
import { FORM_FIELDS, type Child, type Claim, type EmailText, type FormField, type Lang, type Settings } from './types';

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
  // No `URL` here: Apps Script doesn't have it.
  const host = /^[a-z][a-z0-9+.-]*:\/\/([^/?#]+)/i.exec(siteUrl)?.[1] ?? siteUrl;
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
    budgetHint: settings.giftBudgetHintEnabled ? localized(settings.giftBudgetHint, claim.lang).trim() : '',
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
  const p = (text: string, style = '') =>
    `<p style="margin:0 0 14px;line-height:1.5;${style}">${esc(text).replace(/\n/g, '<br>')}</p>`;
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

/** One placeholder organizers can use in their own email texts. */
export interface PlaceholderInfo {
  /** A few words, for short lists. */
  short: string;
  /** What it becomes when the email is sent. */
  meaning: string;
  /** When it is empty, where it fits, what else to know. */
  note: string;
}

/** The placeholders organizers can use in their own email texts, with the guide shown on the admin page. */
export const EMAIL_PLACEHOLDER_GUIDE = {
  name: {
    short: "donor's name",
    meaning: 'The donor\'s name, as they typed it on the form.',
    note: 'Every email already starts with a greeting that has the name in it, so the text rarely needs it.',
  },
  child: {
    short: "child's first name",
    meaning: 'The child\'s first name. English emails use the Latin spelling ("First name in Latin", or spelled out automatically).',
    note: 'Used in every built-in email.',
  },
  age: {
    short: "child's age",
    meaning: 'The age as a number only, for example 7.',
    note: 'Add the word yourself, for example "{age} years old" or "на {age} години".',
  },
  wish: {
    short: "child's wish",
    meaning: 'The child\'s wish in the email\'s language. Without a Macedonian or English wish, the Bulgarian one is used.',
    note: '',
  },
  code: {
    short: 'gift code',
    meaning: 'The child\'s code, for example CW-001. Donors write it on the package.',
    note: 'The built-in texts show it only once the gift is confirmed ("Gift confirmed", "Reminder"), so nobody labels a gift before it is approved.',
  },
  deadline: {
    short: 'deadline for the gift',
    meaning: 'The deadline from Settings, as a day and month.',
    note: '{handoff} already contains it.',
  },
  confirmBy: {
    short: 'time limit for pressing the email link',
    meaning: 'The date and time until which the donor must press the link in the email.',
    note: 'Use it only in "Confirm your email (link)". In other emails it can be empty or out of date.',
  },
  handoff: {
    short: 'how the gift reaches the volunteers (pickup, drop-off or courier sentence)',
    meaning: 'One sentence that tells the donor what to do next. It depends on how they chose to give the gift: pickup, drop-off or courier.',
    note: 'Already contains the deadline, and for drop-off the drop-off place.',
  },
  budget: {
    short: 'budget hint (if switched on) and "new items only"',
    meaning: 'Your budget hint from Settings, followed by the sentence "New toys and items only, please."',
    note: 'When the budget hint is switched off, only the "new items only" sentence.',
  },
  dropoff: {
    short: 'drop-off place',
    meaning: 'The drop-off place from Settings, in the email\'s language.',
    note: 'Only useful for donors who bring the gift themselves. Empty when no drop-off place is set.',
  },
  tracking: {
    short: 'courier tracking number',
    meaning: 'The tracking number the donor entered on their status page.',
    note: 'Use it only in "Tracking number received". Empty before the donor enters one.',
  },
  organizerEmail: {
    short: 'public contact email',
    meaning: 'The public contact email from Settings.',
    note: 'The footer of every email already shows it.',
  },
} as const satisfies Record<string, PlaceholderInfo>;

export type PlaceholderKey = keyof typeof EMAIL_PLACEHOLDER_GUIDE;

/** Placeholder → a few words. */
export const EMAIL_PLACEHOLDERS: Record<string, string> = Object.fromEntries(
  Object.entries(EMAIL_PLACEHOLDER_GUIDE).map(([key, info]) => [key, info.short]),
);

function placeholderValues(cat: Catalog, d: EmailData): Record<PlaceholderKey, string> {
  return {
    name: d.donorName,
    child: d.childName,
    age: String(d.age),
    wish: d.wish,
    code: d.code,
    deadline: d.deadline,
    confirmBy: d.confirmBy,
    handoff: cat.handoff(d),
    budget: cat.budget(d),
    dropoff: d.dropoffLocation,
    tracking: d.trackingNumber,
    organizerEmail: d.organizerEmail,
  };
}

/** What each placeholder becomes in an email in `lang` with these details (for previews and the guide). */
export const emailPlaceholderValues = (lang: Lang, data: EmailData): Record<PlaceholderKey, string> =>
  placeholderValues(CATALOGS[lang], data);

export const fillPlaceholders = (text: string, values: Record<string, string>) =>
  text.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? values[key]! : match));

/** Placeholders in a text that the system doesn't know (they would be sent as typed). */
export const unknownPlaceholders = (text: string) =>
  [...new Set([...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!))].filter((k) => !(k in EMAIL_PLACEHOLDERS));

/**
 * The built-in text of an email as an editable template: the same words with placeholders instead of
 * the donor's and child's details. Texts that depend on Settings use the current Settings.
 */
export function defaultEmailText(kind: EmailKind, lang: Lang, settings: Settings): EmailText {
  const cat = CATALOGS[lang];
  const tokens: EmailData = {
    status: 'confirmed',
    donorName: '{name}',
    childName: '{child}',
    age: '{age}' as unknown as number,
    wish: '{wish}',
    code: '{code}',
    confirmUrl: '',
    statusUrl: '',
    wishesUrl: '',
    confirmBy: '{confirmBy}',
    deadline: '{deadline}',
    budgetHint: '',
    organizerEmail: '{organizerEmail}',
    handoffMode: 'pickup',
    dropoffLocation: '{dropoff}',
    trackingNumber: '{tracking}',
    siteHost: '',
    organizerApproval: settings.organizerApproval,
    donorCancellation: settings.donorCancellation,
  };
  const content = cat.email[kind](tokens);
  const handoff = cat.handoff(tokens);
  const budget = cat.budget(tokens);
  const body = content.paragraphs.map((p) => (p === handoff ? '{handoff}' : p === budget ? '{budget}' : p)).join('\n\n');
  return { subject: content.subject, body };
}

/**
 * Renders a donor email. With `custom` (organizers' own text), its subject and paragraphs replace the
 * built-in ones; the greeting, buttons, links, sign-off and footer always stay, so links can't break.
 */
export function renderEmail(kind: EmailKind, lang: Lang, data: EmailData, custom?: EmailText) {
  const cat = CATALOGS[lang];
  let content = cat.email[kind](data);
  if (custom && (custom.subject.trim() || custom.body.trim())) {
    const values = placeholderValues(cat, data);
    const paragraphs = custom.body.trim()
      ? fillPlaceholders(custom.body, values)
          .split(/\n\s*\n/)
          .map((part) => part.trim())
          .filter(Boolean)
      : content.paragraphs;
    const subject = custom.subject.trim()
      ? fillPlaceholders(custom.subject, values).replace(/\s+/g, ' ').trim()
      : content.subject;
    content = { ...content, subject, paragraphs };
  }
  return { subject: content.subject, html: layoutHtml(cat, lang, content, data), text: layoutText(cat, content, data) };
}

/** SMS text, guaranteed to fit one Cyrillic segment; drops the child's name if it would not fit. */
export function renderSms(kind: 'confirmed' | 'delivered', lang: Lang, childName: string, code: string): string {
  const cat = CATALOGS[lang];
  const full = cat.sms[kind](childName, code);
  if (full.length <= SMS_MAX) return full;
  return cat.sms[kind](code, code).replace(` (${code})`, '').slice(0, SMS_MAX);
}

/**
 * Organizer alert for a confirmed donation: the child's details and the donor's details, so organizers can act
 * without opening the admin page. Donor fields follow Settings → Donor form: a field switched off is never listed.
 */
export function renderOrganizerConfirmed(
  claim: Pick<Claim, 'childCode' | 'handoffMode'> &
    Partial<Pick<Claim, 'donorName' | 'phone' | 'email' | 'municipality' | 'address' | 'pickupWindow' | 'donorNotes'>>,
  child?: Child,
  settings?: Partial<Pick<Settings, 'deadline' | 'dataDeletionDate' | 'fields'>>,
) {
  const code = claim.childCode;
  const L = organizer.confirmedLabels;
  const rows: [string, string][] = [[L.code, code]];
  if (child) {
    rows.push([L.child, organizer.childLine(child.firstName, child.age)]);
    const wish = localized(child.wish, 'bg');
    if (wish) rows.push([L.wish, wish]);
    rows.push([L.category, organizer.categories[child.category] ?? child.category]);
  }
  rows.push([L.handoff, organizer.handoffModes[claim.handoffMode] ?? claim.handoffMode]);
  const deadline = settings?.deadline ? formatDate(settings.deadline, 'bg-BG') : '';
  if (deadline) rows.push([L.deadline, deadline]);
  if (child?.address?.trim()) rows.push([L.address, child.address.trim()]);
  if (child?.internalNotes?.trim()) rows.push([L.notes, child.internalNotes.trim()]);
  // Donor: the name, then every form field switched on in Settings → Donor form, in form order.
  if (claim.donorName?.trim()) rows.push([L.donor, claim.donorName.trim()]);
  const fields = settings?.fields ?? DEFAULT_FIELDS;
  const donorValue: Record<FormField, string | undefined> = {
    phone: claim.phone,
    email: claim.email,
    municipality: claim.municipality,
    address: claim.address,
    pickupWindow: claim.pickupWindow ? (organizer.pickupWindows[claim.pickupWindow] ?? claim.pickupWindow) : '',
    notes: claim.donorNotes,
  };
  for (const f of FORM_FIELDS) {
    const v = donorValue[f]?.trim();
    if ((fields[f] ?? DEFAULT_FIELDS[f]) !== 'off' && v) rows.push([organizer.donorFieldLabels[f], v]);
  }

  const intro = organizer.confirmedIntro(code);
  const footer = organizer.confirmedFooter(
    settings?.dataDeletionDate ? formatDate(settings.dataDeletionDate, 'bg-BG') : '',
  );
  const text = [intro, '', ...rows.map(([k, v]) => `${k}: ${v}`), '', footer].join('\n');
  const table = rows
    .map(
      ([k, v]) =>
        `<tr><td style="padding:4px 12px 4px 0;color:#6B5D52;vertical-align:top;white-space:nowrap">${esc(k)}</td><td style="padding:4px 0;font-weight:600">${esc(v).replace(/\n/g, '<br>')}</td></tr>`,
    )
    .join('');
  const html =
    `<p>${esc(intro)}</p>` +
    `<table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:8px 0 14px">${table}</table>` +
    `<p style="color:#6B5D52">${esc(footer)}</p>`;
  const subject = organizer.confirmedSubject(code, child ? { name: child.firstName, age: child.age } : undefined);
  return { subject, text, html };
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
