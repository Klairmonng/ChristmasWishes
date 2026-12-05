import {
  CATEGORIES,
  CLAIM_STATUSES,
  childState,
  defaultEmailText,
  EMAIL_KINDS,
  EMAIL_PLACEHOLDER_GUIDE,
  emailTextKey,
  FIELD_MODES,
  fillPlaceholders,
  FORM_FIELDS,
  HANDOFF_MODES,
  isWaiting,
  LANGS,
  unknownPlaceholders,
  waitingFor,
  type Claim,
  type ClaimStatus,
  type EmailKind,
  type FormField,
  type Lang,
  type PlaceholderInfo,
  type PlaceholderKey,
  type Settings,
  MAX_AGE_LIMIT,
  MIN_AGE,
} from '@cw/core';
import { LOG_LIMIT, LOG_VIEWS, type AdminSnapshot, type LogView } from '../store/core';
import type { BounceEvent, EmailEvent } from '../store/email-events';

export const esc = (v: unknown) =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const FIELD_LABELS: Record<FormField, string> = {
  phone: 'Phone',
  email: 'Email',
  municipality: 'Municipality (pickup only)',
  address: 'Pickup address (pickup only)',
  pickupWindow: 'Good time to call (pickup only)',
  notes: 'Note',
};

const WAITING_LABEL: Partial<Record<ClaimStatus, string>> = {
  reserved: 'email not confirmed yet',
  pending: 'waiting for approval',
};

const EMAIL_LABELS: Record<EmailKind, string> = {
  reserved: 'Confirm your email (link)',
  pending: 'Offer received, waiting for approval',
  confirmed: 'Gift confirmed',
  reminder: 'Reminder before the deadline',
  shipped: 'Tracking number received',
  collected: 'Gift collected by volunteers',
  delivered: 'Gift given to the child',
  expired: 'Email link expired',
  cancelled: 'Donation cancelled',
  declined: 'Another donor was chosen',
  links: 'Links sent again',
};
const LANG_NAMES: Record<Lang, string> = { bg: 'Bulgarian', mk: 'Macedonian', en: 'English' };

const fmt = (iso?: string) => (iso ? new Date(iso).toLocaleString('bg-BG', { timeZone: 'Europe/Sofia' }) : '');

/** A POST form with the CSRF token. */
const form = (csrf: string, action: string, inner: string, cls = '') =>
  `<form method="post" action="${esc(action)}"${cls ? ` class="${cls}"` : ''}><input type="hidden" name="csrf" value="${esc(csrf)}">${inner}</form>`;

/** Address dropdown: the list from Settings, plus the child's current address if it is no longer listed. */
function addressOptions(list: string[], current = ''): string {
  const all = current && !list.includes(current) ? [...list, current] : list;
  const options = all.map(
    (a) =>
      `<option value="${esc(a)}" ${a === current ? 'selected' : ''}>${esc(a)}${list.includes(a) ? '' : ' (not in the list)'}</option>`,
  );
  return `<option value="">–</option>${options.join('')}`;
}

function shownEmailText(s: Settings, kind: EmailKind, lang: Lang) {
  const saved = s.emailTexts[emailTextKey(kind, lang)];
  const builtIn = defaultEmailText(kind, lang, s);
  return { saved: !!saved, subject: saved?.subject || builtIn.subject, body: saved?.body || builtIn.body };
}

/** The guide at the top of "Email texts": how to use placeholders and what each one becomes. */
function placeholderGuide(examples: AdminSnapshot['placeholderExamples']): string {
  const example = (lang: Lang, key: PlaceholderKey) => {
    const value = examples[lang][key];
    return value ? esc(value).replace(/\n/g, '<br>') : '<span class="muted">(empty)</span>';
  };
  const rows = (Object.keys(EMAIL_PLACEHOLDER_GUIDE) as PlaceholderKey[])
    .map((key) => {
      const info: PlaceholderInfo = EMAIL_PLACEHOLDER_GUIDE[key];
      return `<tr><td><code>{${key}}</code></td><td>${esc(info.meaning)}</td><td>${example('bg', key)}</td><td>${example('en', key)}</td><td class="muted">${esc(info.note)}</td></tr>`;
    })
    .join('');
  const sample = 'Подаръкът за {child} ({age} г.) трябва да е готов до {deadline}.';
  return `<details open id="placeholders" class="guide"><summary><b>Placeholder guide</b> <span class="muted">what {child}, {deadline} and the others become</span></summary>
<ul>
<li>Type a placeholder with its curly brackets, exactly as in the table, for example <code>{child}</code>. Capital letters matter and there are no spaces inside: <code>{Child}</code> and <code>{ child }</code> are sent as typed.</li>
<li>Placeholders work in the subject and in the text, as often as you need.</li>
<li>When an email is sent, each placeholder becomes the detail of that donor and child, in the email's language. Macedonian and English emails use the Macedonian and English wish, budget hint and drop-off place where you have filled them in, otherwise the Bulgarian ones.</li>
<li>A placeholder the system doesn't know is sent exactly as typed. A warning appears under the text when that happens.</li>
<li>To check the result, save the text and press <b>Preview</b>. The preview uses sample details.</li>
</ul>
<p>For example, <code>${esc(sample)}</code> becomes: <i>${esc(fillPlaceholders(sample, examples.bg))}</i></p>
<table><tr><th>Placeholder</th><th>Becomes</th><th>Example (BG)</th><th>Example (EN)</th><th>Good to know</th></tr>${rows}</table>
<p class="muted">Examples use the first child in the list, a sample donor and your current Settings.</p></details>`;
}

function emailTextsSection(s: Settings, csrf: string, examples: AdminSnapshot['placeholderExamples']): string {
  const kinds = EMAIL_KINDS.map((kind) => {
    const edited = LANGS.filter((l) => s.emailTexts[emailTextKey(kind, l)]);
    const fields = LANGS.map((lang) => {
      const t = shownEmailText(s, kind, lang);
      const unknown = unknownPlaceholders(`${t.subject} ${t.body}`);
      return `<fieldset><legend>${LANG_NAMES[lang]} <span class="pill ${t.saved ? 'pending' : ''}">${t.saved ? 'edited' : 'built-in'}</span></legend>
<label>Subject<input type="text" name="subject_${lang}" value="${esc(t.subject)}" maxlength="200"></label>
<label>Text<textarea name="body_${lang}" rows="9">${esc(t.body)}</textarea></label>
${unknown.length ? `<p class="warn">Unknown placeholder ${unknown.map((u) => `{${esc(u)}}`).join(', ')}: sent exactly as typed. See the <a href="#placeholders">placeholder guide</a>.</p>` : ''}
<div class="row"><a href="/admin/email-preview/${kind}/${lang}" target="_blank" rel="noopener">Preview</a>${t.saved ? `<label><input type="checkbox" name="reset_${lang}"> back to the built-in text</label>` : ''}</div>
</fieldset>`;
    }).join('');
    return `<details><summary><b>${esc(EMAIL_LABELS[kind])}</b> <span class="muted">(${kind})</span>${edited.length ? ` <span class="pill pending">edited: ${edited.join(', ')}</span>` : ''}</summary>
${form(csrf, `/admin/emails/${kind}`, `<div class="grid3">${fields}</div><p><button>Save</button></p>`)}</details>`;
  }).join('\n');
  return `<p class="muted">Change what donors read in each email, in each language. A blank line starts a new paragraph.
The greeting, buttons, links, sign-off and footer are added automatically, so links always work.
Words in curly brackets, such as <code>{child}</code>, are placeholders: they are filled in for each donor when the email is sent.</p>
${placeholderGuide(examples)}${kinds}`;
}

function settingsForm(s: Settings, csrf: string): string {
  const check = (name: keyof Settings, label: string, hint = '') =>
    `<label><span><input type="checkbox" name="${name}" ${s[name] ? 'checked' : ''}> ${label}</span>${hint ? `<span class="muted">${hint}</span>` : ''}</label>`;
  const inner = `<div class="grid">
${check('campaignOpen', 'Campaign open')}
<label>Deadline<input type="date" name="deadline" value="${esc(s.deadline)}"></label>
<label>Max children per donor<input type="number" min="0" name="maxClaimsPerDonor" value="${s.maxClaimsPerDonor}"><span class="muted">0 = no limit</span></label>
${check('donorCancellation', 'Donors can cancel online', 'Off: no cancel button on the status page; donors write to you instead.')}
${check('emailConfirmation', 'Donors confirm with an email link', 'Off: no link to press. The offer goes straight to approval (or is confirmed at once).')}
<label>Time to press the email link (hours)<input type="number" min="1" name="confirmWindowHours" value="${s.confirmWindowHours}"></label>
${check('organizerApproval', 'Organizers approve each offer', 'Several people can offer for one child. The queue shows who offered first.')}
<label>Child code prefix<input type="text" name="childCodePrefix" value="${esc(s.childCodePrefix)}" maxlength="6" pattern="[A-Za-z][A-Za-z0-9]{0,5}"><span class="muted">New children get ${esc(s.childCodePrefix)}-001, ${esc(s.childCodePrefix)}-002 and so on. Existing codes stay.</span></label>
<label>Highest age<input type="number" min="${MIN_AGE}" max="${MAX_AGE_LIMIT}" name="maxAge" value="${s.maxAge}"><span class="muted">Highest age you can enter for a child.</span></label>
<label>Reminder days before deadline<input type="number" min="0" name="reminderDaysBeforeDeadline" value="${s.reminderDaysBeforeDeadline}"></label>
<label>Handoff modes<span class="row">${HANDOFF_MODES.map((m) => `<span><input type="checkbox" name="handoffModes" value="${m}" ${s.handoffModes.includes(m) ? 'checked' : ''}> ${m}</span>`).join('')}</span></label>
${check('smsEnabled', 'SMS enabled')}
${check('giftBudgetHintEnabled', 'Show the gift budget hint', 'Shown on the form, in the FAQ and in the confirmation email, exactly as written below.')}
<label>Budget hint (BG)<input type="text" name="budgetBg" value="${esc(s.giftBudgetHint.bg)}" placeholder="Ориентировъчна стойност на подаръка: €20–30."></label>
<label>Budget hint (MK)<input type="text" name="budgetMk" value="${esc(s.giftBudgetHint.mk ?? '')}" placeholder="empty = same as BG"></label>
<label>Budget hint (EN)<input type="text" name="budgetEn" value="${esc(s.giftBudgetHint.en ?? '')}" placeholder="empty = same as BG"></label>
<label>Data deletion date<input type="date" name="dataDeletionDate" value="${esc(s.dataDeletionDate)}"></label>
<label>Organizer name (privacy notice)<input type="text" name="organizerName" value="${esc(s.organizerName)}"></label>
<label>Public contact email<input type="email" name="organizerPublicEmail" value="${esc(s.organizerPublicEmail)}"></label>
<label>Alert email<input type="email" name="organizerAlertEmail" value="${esc(s.organizerAlertEmail)}"></label>
<label>Drop-off location BG<input type="text" name="dropoffBg" value="${esc(s.dropoffLocation.bg)}"></label>
<label>Drop-off location MK<input type="text" name="dropoffMk" value="${esc(s.dropoffLocation.mk ?? '')}"></label>
<label>Drop-off location EN<input type="text" name="dropoffEn" value="${esc(s.dropoffLocation.en ?? '')}"></label>
<label>Pickup municipalities (one per line)<textarea name="pickupMunicipalities" rows="4">${esc(s.pickupMunicipalities.join('\n'))}</textarea></label>
<label>Children's addresses (one per line)<textarea name="childAddresses" rows="4">${esc(s.childAddresses.join('\n'))}</textarea><span class="muted">The address dropdown for children. Internal only. Cleared on the data deletion date.</span></label>
</div>
<fieldset><legend>Donor form fields</legend><div class="grid">
${FORM_FIELDS.map((f) => `<label>${FIELD_LABELS[f]}<select name="field_${f}">${FIELD_MODES.map((m) => `<option value="${m}" ${s.fields[f] === m ? 'selected' : ''}>${m}</option>`).join('')}</select></label>`).join('\n')}
</div><p class="muted">Name and the consent checkbox are always required. Phone and email can't both be off. The SMS checkbox shows only when phone is on and SMS is enabled.</p></fieldset>
<p><button>Save settings</button></p>`;
  return form(csrf, '/admin/settings', inner);
}

const pageLink = (site: string, lang: Lang, page: string, token: string) =>
  `${esc(site)}${lang === 'bg' ? '' : '/' + esc(lang)}/${page}/#${esc(token)}`;

/** The admin page is split into tabs, one area each, chosen with `?tab=`. Tabs are plain links: the CSP allows no script. */
export const ADMIN_TABS = ['claims', 'queue', 'children', 'outbox', 'log', 'settings', 'emails', 'tools'] as const;
export type AdminTab = (typeof ADMIN_TABS)[number];

export interface AdminView {
  tab: AdminTab;
  /** Claims tab: only claims with this status. */
  status?: ClaimStatus;
  /** Log tab: which lines. Left out means warnings and errors. */
  log?: LogView;
  /** Claims tab: only claims whose donor email Brevo could not deliver (`?problem=bounced`). */
  bounced?: boolean;
}

/** Reads the view from the query string. Only known values are kept; anything else falls back to the defaults. */
export function parseAdminView(q: URLSearchParams): AdminView {
  const tab = q.get('tab') as AdminTab;
  const status = q.get('status') as ClaimStatus;
  const log = q.get('log') as LogView;
  const view: AdminView = { tab: ADMIN_TABS.includes(tab) ? tab : 'claims' };
  if (view.tab === 'claims' && CLAIM_STATUSES.includes(status)) view.status = status;
  if (view.tab === 'claims' && !view.status && q.get('problem') === 'bounced') view.bounced = true;
  if (view.tab === 'log' && LOG_VIEWS.includes(log) && log !== 'problems') view.log = log;
  return view;
}

export function adminHref(view: AdminView): string {
  const q = new URLSearchParams({ tab: view.tab });
  if (view.tab === 'claims' && view.status) q.set('status', view.status);
  if (view.tab === 'claims' && view.bounced && !view.status) q.set('problem', 'bounced');
  if (view.tab === 'log' && view.log && view.log !== 'problems') q.set('log', view.log);
  return `/admin?${q}`;
}

/** Where to go after a form POST: the tab the form belongs to, keeping the claims filter it was sent from. */
export function adminRedirect(section: string, query: URLSearchParams): string {
  const q = new URLSearchParams(query);
  q.set('tab', section);
  return adminHref(parseAdminView(q));
}

const TAB_TITLES: Record<AdminTab, string> = {
  claims: 'Claims',
  queue: 'Waiting offers',
  children: 'Children',
  outbox: 'Emails and SMS',
  log: 'Log',
  settings: 'Settings',
  emails: 'Email texts',
  tools: 'Job',
};

/** Brevo's webhook events, in words. */
const BOUNCE_LABELS: Record<BounceEvent, string> = {
  hard_bounce: 'hard bounce: the address does not exist',
  soft_bounce: 'soft bounce: mailbox full or server busy, may still arrive',
  blocked: 'blocked by Brevo (address bounced or complained before)',
  invalid_email: 'invalid address',
  spam: 'delivered, but marked as spam',
  error: 'Brevo error, not sent',
};

const LOG_TITLES: Record<LogView, string> = {
  problems: 'Warnings and errors',
  changes: 'Organizer changes',
  all: 'Everything',
};

const LOG_HINTS: Record<LogView, string> = {
  problems: 'Problems with sending messages and with the job.',
  changes: 'Changes and CSV downloads on this page, with who made them. If you see one nobody remembers, tell the other organizers.',
  all: 'Every line, including offers, emails sent and organizer changes.',
};

export function renderAdminPage(snap: AdminSnapshot, view: AdminView = { tab: 'claims' }): string {
  const { settings: s, claims, children, csrf } = snap;
  const waitingCount = claims.filter(isWaiting).length;
  const counts = snap.outboxCounts;
  const logView: LogView = view.log ?? 'problems';
  const tabTitle = TAB_TITLES[view.tab];

  const link = (label: string, target: AdminView, current: boolean) =>
    `<a href="${esc(adminHref(target))}"${current ? ' aria-current="page"' : ''}>${label}</a>`;
  /** A list in a fixed-height box that scrolls on its own, with the header row kept in view. */
  const scrollTable = (head: string, rows: string, empty: string, cols: number) =>
    `<div class="scroll"><table><thead><tr>${head}</tr></thead><tbody>${rows || `<tr><td colspan="${cols}" class="muted">${empty}</td></tr>`}</tbody></table></div>`;

  // Delivery problems Brevo reported, by address, matched to claims by the donor's email.
  const bouncesByEmail = new Map<string, EmailEvent[]>();
  for (const b of snap.bounces) bouncesByEmail.set(b.email, [...(bouncesByEmail.get(b.email) ?? []), b]);
  const bouncesOf = (c: Claim) => (c.email ? (bouncesByEmail.get(c.email.trim().toLowerCase()) ?? []) : []);
  const bounceNote = (c: Claim) => {
    const list = bouncesOf(c);
    if (!list.length) return '';
    const lines = list.map((b) => `${esc(fmt(b.at))} · ${esc(b.kind || '?')} · ${esc(BOUNCE_LABELS[b.event] ?? b.event)}`).join('<br>');
    return `<br><span class="pill failed">email not delivered</span><br><span class="warn">${lines}</span>`;
  };
  const donorCell = (c: Claim) => `<td>${esc(c.donorName)}<br>${esc(c.phone)}<br>${esc(c.email)}${bounceNote(c)}</td>`;
  const bouncedClaims = claims.filter((c) => bouncesOf(c).length);

  // Sorted by child, then by date: for each child the first donor who offered comes first.
  const byChildThenDate = (a: Claim, b: Claim) => a.childCode.localeCompare(b.childCode) || a.createdAt.localeCompare(b.createdAt);

  const claimsSection = () => {
    const position = new Map<string, string>();
    for (const code of new Set(claims.map((c) => c.childCode))) {
      const own = claims.filter((c) => c.childCode === code).sort(byChildThenDate);
      own.forEach((c, i) => position.set(c.id, `#${i + 1} of ${own.length}`));
    }
    const shown = view.bounced ? bouncedClaims : claims.filter((c) => !view.status || c.status === view.status);
    // The filter rides along on the form, so saving a claim comes back to the same list.
    const action = (id: string) => `/admin/claims/${id}${view.status ? `?status=${view.status}` : ''}`;
    const rows = shown
      .slice()
      .sort(byChildThenDate)
      .map(
        (c) => `<tr>
<td><b>${esc(c.id)}</b><br><span class="muted">${esc(fmt(c.createdAt))}</span></td>
<td>${esc(c.childCode)}<br><span class="muted">${esc(position.get(c.id) ?? '')}</span></td>
<td>${form(
          csrf,
          action(c.id),
          `<select name="status">${CLAIM_STATUSES.map((st) => `<option ${st === c.status ? 'selected' : ''}>${st}</option>`).join('')}</select>
<label><input type="checkbox" name="resendLinks"> resend links</label>
${c.anonymizedAt ? '' : `<input type="email" name="email" value="${esc(c.email)}" placeholder="donor email" maxlength="254" title="Correct the donor email; the links go out again to the new address">`}
<input type="text" name="organizerNotes" placeholder="organizer notes" value="${esc(c.organizerNotes ?? '')}" maxlength="500">
<button>Save</button>`,
          'row',
        )}
<span class="pill ${esc(c.status)}">${esc(c.status)}</span> <span class="muted">notified: ${esc(c.lastNotifiedStatus ?? '–')}</span></td>
${donorCell(c)}
<td>${esc(c.handoffMode)}<br>${esc(c.municipality)} ${esc(c.address)}<br><span class="muted">${esc(c.pickupWindow)}</span></td>
<td>${esc(c.donorNotes)}${c.trackingNumber ? `<br><span class="muted">${esc(c.courier ?? '')} ${esc(c.trackingNumber)}</span>` : ''}</td>
<td>${c.smsOptIn ? 'yes' : 'no'} · ${esc(c.lang)}</td>
<td class="muted">${c.status === 'reserved' && c.expiresAt ? `link expires ${esc(fmt(c.expiresAt))}` : ''}${c.anonymizedAt ? '<br>anonymized' : ''}</td>
<td>${c.statusToken ? `<a href="${pageLink(snap.siteUrl, c.lang, 'status', c.statusToken)}" target="_blank" rel="noopener noreferrer">status page</a>` : ''}</td>
</tr>`,
      )
      .join('');
    const filters = [
      link(`All (${claims.length})`, { tab: 'claims' }, !view.status && !view.bounced),
      ...CLAIM_STATUSES.map((st) => link(`${esc(st)} (${claims.filter((c) => c.status === st).length})`, { tab: 'claims', status: st }, view.status === st)),
      ...(bouncedClaims.length ? [link(`email not delivered (${bouncedClaims.length})`, { tab: 'claims', bounced: true }, !!view.bounced)] : []),
    ].join('');
    const empty = claims.length ? 'No claims with this status.' : 'No claims yet.';
    return `<section id="claims"><h2>Claims (${view.status ? `${shown.length} ${esc(view.status)} of ` : view.bounced ? `${shown.length} with email not delivered, of ` : ''}${claims.length})</h2>
<nav class="filters" aria-label="Filter claims by status">${filters}</nav>
<p class="muted">Sorted by child, then by date.</p>
${scrollTable('<th>ID</th><th>Child</th><th>Status</th><th>Donor</th><th>Handoff</th><th>Notes</th><th>SMS · lang</th><th>Times</th><th>Links</th>', rows, empty, 9)}</section>`;
  };

  const queueSection = () => {
    const waitingCodes = [...new Set(claims.filter(isWaiting).map((c) => c.childCode))].sort();
    const rows = waitingCodes
      .map((code) => {
        const child = children.find((c) => c.code === code);
        const offers = waitingFor(claims, code);
        const head = `<tr class="group"><th colspan="6">${esc(code)} · ${esc(child?.firstName ?? '?')} · ${esc(child?.wish.bg ?? '')} <span class="muted">(${offers.length} ${offers.length === 1 ? 'offer' : 'offers'})</span></th></tr>`;
        const offerRows = offers
          .map(
            (c, i) => `<tr>
<td>${i === 0 ? '<span class="first">#1 first</span>' : `#${i + 1}`}</td>
<td>${esc(fmt(c.createdAt))}</td>
${donorCell(c)}
<td><span class="pill ${esc(c.status)}">${esc(WAITING_LABEL[c.status] ?? c.status)}</span></td>
<td>${esc(c.handoffMode)} ${esc(c.municipality)} ${esc(c.address)}<br><span class="muted">${esc(c.donorNotes)}</span></td>
<td><div class="row">${form(csrf, `/admin/claims/${c.id}/approve`, '<button>Approve</button>')}
${form(csrf, `/admin/claims/${c.id}/decline`, '<button class="secondary">Decline</button>')}</div></td></tr>`,
          )
          .join('');
        return head + offerRows;
      })
      .join('');
    return `<section id="queue"><h2>Waiting offers (${waitingCount})</h2>
<p class="muted">Grouped by child, oldest first. Approving one offer declines the others for that child and emails those donors.</p>
${scrollTable('<th>Order</th><th>Offered at</th><th>Donor</th><th>Status</th><th>Handoff · notes</th><th></th>', rows, 'No offers waiting.', 6)}</section>`;
  };

  const childrenSection = () => {
    const rows = children
      .map((c) => {
        const waiting = waitingFor(claims, c.code).length;
        return `<tr><td>${form(
          csrf,
          `/admin/children/${c.code}`,
          `<b>${esc(c.code)}</b>
<input type="text" name="firstName" value="${esc(c.firstName)}" size="10">
<input type="text" name="firstNameLatin" value="${esc(c.firstNameLatin ?? '')}" placeholder="latin (optional)" size="10">
<input type="number" name="age" value="${esc(c.age)}" min="${MIN_AGE}" max="${s.maxAge}" class="w4">
<select name="category">${CATEGORIES.map((k) => `<option ${k === c.category ? 'selected' : ''}>${k}</option>`).join('')}</select>
<input type="text" name="wishBg" value="${esc(c.wish.bg)}" size="28">
<input type="text" name="wishMk" value="${esc(c.wish.mk ?? '')}" placeholder="MK" size="22">
<input type="text" name="wishEn" value="${esc(c.wish.en ?? '')}" placeholder="EN" size="22">
<label><input type="checkbox" name="published" ${c.published ? 'checked' : ''}> published</label>
<select name="address" title="address (internal)">${addressOptions(s.childAddresses, c.address ?? '')}</select>
<label><input type="checkbox" name="guardianConsent" ${c.guardianConsent ? 'checked' : ''}> consent</label>
<span class="pill">${esc(childState(claims, c.code, s.organizerApproval))}</span>${waiting ? ` <span class="pill pending">${waiting} waiting</span>` : ''}
<button class="secondary">Save</button>`,
          'row',
        )}</td></tr>`;
      })
      .join('');
    const list = children.length
      ? `<div class="scroll"><table><tbody>${rows}</tbody></table></div>`
      : `<p class="muted">No children yet. Add the first one below.${snap.localTools ? ` To try things out, "Add test children" on the <a href="${esc(adminHref({ tab: 'tools' }))}">Job tab</a> loads 25 made-up children.` : ''}</p>`;
    return `<section id="children"><h2>Children (${children.length})</h2>${list}
${form(
  csrf,
  '/admin/children',
  `<fieldset><legend>Add child</legend><div class="grid">
<label>Code<input type="text" name="code" placeholder="${esc(snap.nextCode)}" size="10"><span class="muted">Leave empty to use ${esc(snap.nextCode)}</span></label>
<label>First name<input type="text" name="firstName" required></label>
<label>First name in Latin (optional)<input type="text" name="firstNameLatin"></label>
<label>Age<input type="number" name="age" min="${MIN_AGE}" max="${s.maxAge}" required></label>
<label>Gift type<select name="category" required><option value="">Choose…</option>${CATEGORIES.map((k) => `<option>${k}</option>`).join('')}</select></label>
<label>Wish (BG)<input type="text" name="wishBg" required></label>
<label>Wish (MK)<input type="text" name="wishMk"></label>
<label>Wish (EN)<input type="text" name="wishEn"></label>
<label>Address (internal, for delivery)<select name="address">${addressOptions(s.childAddresses)}</select>${s.childAddresses.length ? '' : '<span class="muted">Add addresses in Settings first.</span>'}</label>
<label><span><input type="checkbox" name="published" checked> published</span></label>
<label><span><input type="checkbox" name="guardianConsent"> guardian consent received</span></label>
</div><p><button class="secondary">Add child</button></p></fieldset>`,
  'spaced',
)}</section>`;
  };

  const outboxSection = () => {
    const rows = snap.outbox
      .map(
        (o) => `<tr><td class="muted">${esc(fmt(o.createdAt))}</td><td>${o.channel === 'sms' ? 'SMS' : 'email'}</td><td>${esc(o.recipient)}</td><td>${esc(o.kind)}</td>
<td>${esc(o.subject)}</td>
<td><span class="pill ${o.status === 'failed' ? 'failed' : o.status === 'sent' ? 'confirmed' : 'pending'}">${esc(o.status)}</span>${o.attempts ? ` <span class="muted">${o.attempts} tries</span>` : ''}${o.lastError ? `<br><span class="warn">${esc(o.lastError)}</span>` : ''}</td>
<td>${o.status === 'failed' ? form(csrf, `/admin/outbox/${o.id}/retry`, '<button class="secondary">Send again</button>') : ''}${o.hasContent && snap.localTools ? `<a href="/admin/outbox/${o.id}" target="_blank" rel="noopener">view</a>` : ''}</td></tr>`,
      )
      .join('');
    return `<section id="outbox"><h2>Emails and SMS</h2>
<div class="row spaced-bottom">${form(csrf, '/admin/tick', '<button>Run job now</button>')}<span class="muted">Waiting: ${counts.queued + counts.sending} · sent: ${counts.sent} · failed: ${counts.failed}.</span></div>
<p class="muted">Newest first, the last 100 messages. Failed messages are tried again for about two hours. Sent messages keep only a shortened address and are removed after 30 days.</p>
${scrollTable('<th>Time</th><th>Channel</th><th>To</th><th>Kind</th><th>Subject</th><th>Status</th><th></th>', rows, 'Nothing sent yet.', 7)}
${bouncesTable()}</section>`;
  };

  const bouncesTable = () => {
    const rows = snap.bounces
      .map((b) => {
        const own = claims.filter((c) => c.email && c.email.trim().toLowerCase() === b.email);
        const claimList = own.map((c) => `${esc(c.id)} · ${esc(c.childCode)} · ${esc(c.status)}${c.phone ? ` · ${esc(c.phone)}` : ''}`).join('<br>');
        return `<tr><td class="muted nowrap">${esc(fmt(b.at))}</td><td>${esc(b.email)}</td><td>${esc(b.kind)}</td><td>${esc(BOUNCE_LABELS[b.event] ?? b.event)}${b.reason ? `<br><span class="muted">${esc(b.reason)}</span>` : ''}</td><td>${claimList || '<span class="muted">no claim with this address</span>'}</td></tr>`;
      })
      .join('');
    return `<h3>Not delivered (reported by Brevo)</h3>
<p class="muted">Brevo accepted these emails but could not deliver them. The donor did not get the email: call or text them, or fix the address if it has a typo. Claims with such an address show "email not delivered" on the Claims tab. ${snap.bounces.length || snap.bounceWebhook ? '' : "Nothing shows here until Brevo's webhook is set up (see docs/website.md, BREVO_WEBHOOK_SECRET)."}</p>
${scrollTable('<th>Time</th><th>Address</th><th>Email</th><th>What happened</th><th>Claims</th>', rows, 'None reported.', 5)}`;
  };

  const logSection = () => {
    const rows = snap.log
      .map(
        (e) =>
          `<tr class="log-${esc(e.level)}"><td class="muted nowrap">${esc(fmt(e.at))}</td><td>${esc(e.level)}</td><td>${esc(e.event)}</td><td>${esc(e.claimId ?? '')}</td><td><pre>${esc(e.detail ?? '')}</pre></td></tr>`,
      )
      .join('');
    const filters = LOG_VIEWS.map((v) => link(`${LOG_TITLES[v]} (${snap.logCounts[v]})`, { tab: 'log', log: v }, v === logView)).join('');
    return `<section id="log"><h2>Log</h2>
<nav class="filters" aria-label="Which log lines">${filters}</nav>
<p class="muted">${esc(LOG_HINTS[logView])} Newest first, up to ${LOG_LIMIT} lines.</p>
${scrollTable('<th>Time</th><th>Level</th><th>Event</th><th>Claim</th><th>Detail</th>', rows, logView === 'changes' ? 'None yet.' : 'None.', 5)}</section>`;
  };

  const settingsSection = () => `<section id="settings"><h2>Settings</h2>${settingsForm(s, csrf)}</section>`;

  const emailsSection = () => `<section id="emails"><h2>Email texts</h2>${emailTextsSection(s, csrf, snap.placeholderExamples)}</section>`;

  const toolsSection = () => {
    const localTools = snap.localTools
      ? `${form(csrf, '/admin/clock', '<input type="hidden" name="add" value="1"><button class="secondary">+1 hour</button>')}
${form(csrf, '/admin/clock', '<input type="hidden" name="add" value="25"><button class="secondary">+25 hours</button>')}
${form(csrf, '/admin/clock', '<input type="hidden" name="add" value="72"><button class="secondary">+3 days</button>')}
${form(csrf, '/admin/clock', '<input type="hidden" name="reset" value="1"><button class="secondary">Reset clock</button>')}
${form(csrf, '/admin/test-data', '<button class="secondary">Add test children</button>')}
${form(csrf, '/admin/delete-all', '<label><input type="checkbox" name="confirm" required> yes, delete everything</label> <button class="danger">Delete all data on this computer</button>', 'row local-only')}`
      : '';
    return `<section id="tools"><h2>Job</h2><div class="row">
${form(csrf, '/admin/tick', '<button>Run job now</button>')}
${localTools}
</div><p class="muted">The job runs every few minutes on its own, and right after every change here. Emails go out right away.</p>
${snap.localTools ? '<p class="muted">Test tools (only on this computer, never on the live site): a simulated clock, made-up test children, and a button that deletes all children, offers, settings and messages stored on this computer.</p>' : ''}</section>`;
  };

  const sections: Record<AdminTab, () => string> = {
    claims: claimsSection,
    queue: queueSection,
    children: childrenSection,
    outbox: outboxSection,
    log: logSection,
    settings: settingsSection,
    emails: emailsSection,
    tools: toolsSection,
  };

  const badge: Partial<Record<AdminTab, string>> = {
    claims: `<span class="count">${claims.length}</span>`,
    queue: waitingCount ? `<span class="alert" title="offers waiting">${waitingCount}</span>` : '',
    children: `<span class="count">${children.length}</span>`,
    outbox: counts.failed ? `<span class="alert" title="messages that failed">${counts.failed}</span>` : '',
    log: snap.logCounts.problems ? `<span class="alert" title="warnings and errors">${snap.logCounts.problems}</span>` : '',
  };
  const nav = ADMIN_TABS.map((t) => link(`${TAB_TITLES[t]}${badge[t] ? ` ${badge[t]}` : ''}`, { tab: t }, t === view.tab)).join('');
  const offsetH = Math.round(snap.clockOffsetMs / 360_000) / 10;
  const warnings = snap.warnings.map((w) => `<p class="banner">${esc(w)}</p>`).join('');

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>${esc(tabTitle)} · Admin · Christmas Wishes</title><link rel="stylesheet" href="/admin/admin.css"></head><body>
<header><h1>Christmas Wishes admin</h1>
<a href="${esc(snap.siteUrl || '/')}" target="_blank" rel="noopener">Open the site</a>
<a href="/admin/export/children.csv">Children CSV</a> <a href="/admin/export/claims.csv">Claims CSV</a>
<span>Signed in as <b>${esc(snap.identity)}</b>${snap.identity === 'local' ? '' : ' <a href="/cdn-cgi/access/logout">Sign out</a>'}</span>
<span>Time: <b>${esc(fmt(snap.now))}</b>${offsetH ? ` (+${offsetH} h, simulated)` : ''}</span></header>
<nav class="tabs" aria-label="Admin sections">${nav}</nav>
<main>${warnings}
${sections[view.tab]()}
</main></body></html>`;
}

export const ADMIN_CSS = `
body{font:14px/1.4 system-ui,sans-serif;margin:0;background:#f6f1e7;color:#3A2E25}
header{background:#C0392B;color:#fff;padding:12px 20px;display:flex;gap:16px;align-items:center;flex-wrap:wrap}
header h1{font-size:18px;margin:0}header a{color:#fff}
nav.tabs{background:#a83226;padding:6px 20px 0;display:flex;gap:4px;flex-wrap:wrap;position:sticky;top:0;z-index:3}
nav.tabs a{color:#fff;text-decoration:none;padding:7px 14px;border-radius:6px 6px 0 0}
nav.tabs a:hover{background:#b8473a}
nav.tabs a[aria-current=page]{background:#f6f1e7;color:#3A2E25;font-weight:600}
nav.tabs .count{opacity:.75;font-size:12px}
nav.tabs .alert{background:#fff3b0;color:#3A2E25;border-radius:8px;padding:0 6px;font-size:12px}
main{padding:16px 20px;display:grid;gap:20px}
section{background:#fff;border:1px solid #e2d6c3;border-radius:8px;padding:14px;overflow-x:auto}
h2{margin:0 0 10px;font-size:16px}
.scroll{max-height:calc(100vh - 240px);min-height:200px;overflow:auto;border:1px solid #eee4d4;border-radius:6px}
table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #eee4d4;padding:4px 6px;text-align:left;vertical-align:top}
th{background:#faf6ee}
thead th{position:sticky;top:0;z-index:1}
.filters{margin:0 0 10px}
.filters a{display:inline-block;padding:2px 10px;border-radius:10px;background:#f3ece0;color:#3A2E25;text-decoration:none;margin:0 4px 4px 0}
.filters a[aria-current=page]{background:#3A2E25;color:#fff}
tr.log-warn td{background:#fff6e5}tr.log-error td{background:#fde4e1}
.nowrap{white-space:nowrap}.spaced-bottom{margin-bottom:10px}
input[type=text],input[type=email],input[type=number],input[type=date],select,textarea{font:inherit;padding:3px 4px;border:1px solid #cdbfa8;border-radius:4px;max-width:100%}
textarea{width:100%}
button{font:inherit;padding:4px 10px;border:0;border-radius:4px;background:#C0392B;color:#fff;cursor:pointer}
button.secondary{background:#6B8F71}
.muted{color:#7a6b5f}.pill{display:inline-block;padding:1px 8px;border-radius:10px;background:#eee}
.reserved{background:#fde9c8}.confirmed{background:#d7ecd9}.collected{background:#d4e4f7}.delivered{background:#c9f0c0}.cancelled,.expired{background:#eee}
.failed{background:#f6c9c4}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:8px 16px}
.grid label{display:flex;flex-direction:column;gap:2px}
.row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
pre{white-space:pre-wrap;margin:0;font:12px/1.4 ui-monospace,monospace}
fieldset{border:1px solid #e2d6c3;border-radius:6px;margin:10px 0;padding:8px 12px}
.pending{background:#fff3b0}.declined{background:#eee}
tr.group th{background:#f3eadb;font-weight:600}
.first{color:#C0392B;font-weight:700}
.grid3{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:12px}
.grid3 label{display:flex;flex-direction:column;gap:2px;margin-bottom:6px}
details{border-top:1px solid #eee4d4;padding:6px 0}summary{cursor:pointer;padding:4px 0}
.warn{color:#a33024;margin:4px 0}code{background:#f3eadb;padding:0 3px;border-radius:3px}
.banner{background:#fff3b0;border:1px solid #e5cf6a;border-radius:6px;padding:8px 12px;margin:0}
.w4{width:4em}.spaced{margin-top:14px}
.guide ul{margin:6px 0 10px;padding-left:20px}.guide li{margin:3px 0}.guide table{margin:8px 0}
.guide td:first-child{white-space:nowrap}
button.danger{background:#7a1f16}.local-only{border:1px dashed #c9a9a4;border-radius:6px;padding:2px 8px}
`;
