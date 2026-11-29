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
} from '@cw/core';
import type { AdminSnapshot } from '../store/core';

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

export function renderAdminPage(snap: AdminSnapshot): string {
  const { settings: s, claims, children, csrf } = snap;
  const byChildThenDate = (a: Claim, b: Claim) => a.childCode.localeCompare(b.childCode) || a.createdAt.localeCompare(b.createdAt);
  const position = new Map<string, string>();
  for (const code of new Set(claims.map((c) => c.childCode))) {
    const own = claims.filter((c) => c.childCode === code).sort(byChildThenDate);
    own.forEach((c, i) => position.set(c.id, `#${i + 1} of ${own.length}`));
  }

  const waitingCodes = [...new Set(claims.filter(isWaiting).map((c) => c.childCode))].sort();
  const queueRows = waitingCodes
    .map((code) => {
      const child = children.find((c) => c.code === code);
      const offers = waitingFor(claims, code);
      const head = `<tr class="group"><th colspan="6">${esc(code)} · ${esc(child?.firstName ?? '?')} · ${esc(child?.wish.bg ?? '')} <span class="muted">(${offers.length} ${offers.length === 1 ? 'offer' : 'offers'})</span></th></tr>`;
      const rows = offers
        .map(
          (c, i) => `<tr>
<td>${i === 0 ? '<span class="first">#1 first</span>' : `#${i + 1}`}</td>
<td>${esc(fmt(c.createdAt))}</td>
<td>${esc(c.donorName)}<br>${esc(c.phone)}<br>${esc(c.email)}</td>
<td><span class="pill ${esc(c.status)}">${esc(WAITING_LABEL[c.status] ?? c.status)}</span></td>
<td>${esc(c.handoffMode)} ${esc(c.municipality)} ${esc(c.address)}<br><span class="muted">${esc(c.donorNotes)}</span></td>
<td><div class="row">${form(csrf, `/admin/claims/${c.id}/approve`, '<button>Approve</button>')}
${form(csrf, `/admin/claims/${c.id}/decline`, '<button class="secondary">Decline</button>')}</div></td></tr>`,
        )
        .join('');
      return head + rows;
    })
    .join('');

  const claimRows = claims
    .slice()
    .sort(byChildThenDate)
    .map(
      (c) => `<tr>
<td><b>${esc(c.id)}</b><br><span class="muted">${esc(fmt(c.createdAt))}</span></td>
<td>${esc(c.childCode)}<br><span class="muted">${esc(position.get(c.id) ?? '')}</span></td>
<td>${form(
        csrf,
        `/admin/claims/${c.id}`,
        `<select name="status">${CLAIM_STATUSES.map((st) => `<option ${st === c.status ? 'selected' : ''}>${st}</option>`).join('')}</select>
<label><input type="checkbox" name="resendLinks"> resend links</label>
<input type="text" name="organizerNotes" placeholder="organizer notes" value="${esc(c.organizerNotes ?? '')}" maxlength="500">
<button>Save</button>`,
        'row',
      )}
<span class="pill ${esc(c.status)}">${esc(c.status)}</span> <span class="muted">notified: ${esc(c.lastNotifiedStatus ?? '–')}</span></td>
<td>${esc(c.donorName)}<br>${esc(c.phone)}<br>${esc(c.email)}</td>
<td>${esc(c.handoffMode)}<br>${esc(c.municipality)} ${esc(c.address)}<br><span class="muted">${esc(c.pickupWindow)}</span></td>
<td>${esc(c.donorNotes)}${c.trackingNumber ? `<br><span class="muted">${esc(c.courier ?? '')} ${esc(c.trackingNumber)}</span>` : ''}</td>
<td>${c.smsOptIn ? 'yes' : 'no'} · ${esc(c.lang)}</td>
<td class="muted">${c.status === 'reserved' && c.expiresAt ? `link expires ${esc(fmt(c.expiresAt))}` : ''}${c.anonymizedAt ? '<br>anonymized' : ''}</td>
<td>${c.statusToken ? `<a href="${pageLink(snap.siteUrl, c.lang, 'status', c.statusToken)}" target="_blank" rel="noopener noreferrer">status page</a>` : ''}</td>
</tr>`,
    )
    .join('');

  const childRows = children
    .map((c) => {
      const waiting = waitingFor(claims, c.code).length;
      return `<tr><td>${form(
        csrf,
        `/admin/children/${c.code}`,
        `<b>${esc(c.code)}</b>
<input type="text" name="firstName" value="${esc(c.firstName)}" size="10">
<input type="text" name="firstNameLatin" value="${esc(c.firstNameLatin ?? '')}" placeholder="latin (optional)" size="10">
<input type="number" name="age" value="${esc(c.age)}" min="0" max="18" class="w4">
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

  const outboxRows = snap.outbox
    .map(
      (o) => `<tr><td class="muted">${esc(fmt(o.createdAt))}</td><td>${o.channel === 'sms' ? 'SMS' : 'email'}</td><td>${esc(o.recipient)}</td><td>${esc(o.kind)}</td>
<td>${esc(o.subject)}</td>
<td><span class="pill ${o.status === 'failed' ? 'failed' : o.status === 'sent' ? 'confirmed' : 'pending'}">${esc(o.status)}</span>${o.attempts ? ` <span class="muted">${o.attempts} tries</span>` : ''}${o.lastError ? `<br><span class="warn">${esc(o.lastError)}</span>` : ''}</td>
<td>${o.status === 'failed' ? form(csrf, `/admin/outbox/${o.id}/retry`, '<button class="secondary">Send again</button>') : ''}${o.hasContent && snap.localTools ? `<a href="/admin/outbox/${o.id}" target="_blank" rel="noopener">view</a>` : ''}</td></tr>`,
    )
    .join('');

  const offsetH = Math.round(snap.clockOffsetMs / 360_000) / 10;
  const localTools = snap.localTools
    ? `${form(csrf, '/admin/clock', '<input type="hidden" name="add" value="1"><button class="secondary">+1 hour</button>')}
${form(csrf, '/admin/clock', '<input type="hidden" name="add" value="25"><button class="secondary">+25 hours</button>')}
${form(csrf, '/admin/clock', '<input type="hidden" name="add" value="72"><button class="secondary">+3 days</button>')}
${form(csrf, '/admin/clock', '<input type="hidden" name="reset" value="1"><button class="secondary">Reset clock</button>')}
${form(csrf, '/admin/test-data', '<button class="secondary">Add test children</button>')}
${form(csrf, '/admin/delete-all', '<label><input type="checkbox" name="confirm" required> yes, delete everything</label> <button class="danger">Delete all data on this computer</button>', 'row local-only')}`
    : '';
  const counts = snap.outboxCounts;
  const warnings = snap.warnings.map((w) => `<p class="banner">${esc(w)}</p>`).join('');

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>Admin · Christmas Wishes</title><link rel="stylesheet" href="/admin/admin.css"></head><body>
<header><h1>Christmas Wishes admin</h1>
<a href="${esc(snap.siteUrl || '/')}" target="_blank" rel="noopener">Open the site</a>
<a href="/admin/export/children.csv">Children CSV</a> <a href="/admin/export/claims.csv">Claims CSV</a>
<span>Signed in as <b>${esc(snap.identity)}</b>${snap.identity === 'local' ? '' : ' <a href="/cdn-cgi/access/logout">Sign out</a>'}</span>
<span>Time: <b>${esc(fmt(snap.now))}</b>${offsetH ? ` (+${offsetH} h, simulated)` : ''}</span></header>
<main>${warnings}
<section id="tools"><h2>Job</h2><div class="row">
${form(csrf, '/admin/tick', '<button>Run job now</button>')}
${localTools}
</div><p class="muted">The job runs every few minutes on its own, and right after every change here. Emails go out right away.</p>
${snap.localTools ? '<p class="muted">Test tools (only on this computer, never on the live site): a simulated clock, made-up test children, and a button that deletes all children, offers, settings and messages stored on this computer.</p>' : ''}</section>
<section id="queue"><h2>Waiting offers (${claims.filter(isWaiting).length})</h2>
<p class="muted">Grouped by child, oldest first. Approving one offer declines the others for that child and emails those donors.</p>
<table><tr><th>Order</th><th>Offered at</th><th>Donor</th><th>Status</th><th>Handoff · notes</th><th></th></tr>${queueRows || '<tr><td colspan="6" class="muted">No offers waiting.</td></tr>'}</table></section>
<section id="claims"><h2>Claims (${claims.length})</h2><p class="muted">Sorted by child, then by date.</p><table><tr><th>ID</th><th>Child</th><th>Status</th><th>Donor</th><th>Handoff</th><th>Notes</th><th>SMS · lang</th><th>Times</th><th>Links</th></tr>${claimRows || '<tr><td colspan="9" class="muted">No claims yet.</td></tr>'}</table></section>
<section id="outbox"><h2>Emails and SMS</h2><p class="muted">Waiting: ${counts.queued + counts.sending} · sent: ${counts.sent} · failed: ${counts.failed}. Failed messages are tried again for about two hours. Sent messages keep only a shortened address and are removed after 30 days.</p>
<table><tr><th>Time</th><th>Channel</th><th>To</th><th>Kind</th><th>Subject</th><th>Status</th><th></th></tr>${outboxRows || '<tr><td colspan="7" class="muted">Nothing sent yet.</td></tr>'}</table></section>
<section id="log"><h2>Warnings and errors</h2>${snap.log.length ? `<pre>${esc(snap.log.map((e) => `${fmt(e.at)}  ${e.level}  ${e.event}  ${e.claimId ?? ''}  ${e.detail ?? ''}`).join('\n'))}</pre>` : '<p class="muted">None.</p>'}</section>
<section id="audit"><h2>Recent changes</h2><p class="muted">Changes and CSV downloads on this page, with who made them. If you see one nobody remembers, tell the other organizers.</p>${snap.audit.length ? `<pre>${esc(snap.audit.map((e) => `${fmt(e.at)}  ${e.event}  ${e.claimId ?? ''}  ${e.detail ?? ''}`).join('\n'))}</pre>` : '<p class="muted">None yet.</p>'}</section>
<section id="settings"><h2>Settings</h2>${settingsForm(s, csrf)}</section>
<section id="emails"><h2>Email texts</h2>${emailTextsSection(s, csrf, snap.placeholderExamples)}</section>
<section id="children"><h2>Children (${children.length})</h2>${children.length ? `<table>${childRows}</table>` : `<p class="muted">No children yet. Add the first one below.${snap.localTools ? ' To try things out, "Add test children" under Job loads 25 made-up children.' : ''}</p>`}
${form(
    csrf,
    '/admin/children',
    `<fieldset><legend>Add child</legend><div class="grid">
<label>Code<input type="text" name="code" placeholder="${esc(snap.nextCode)}" size="10"><span class="muted">Leave empty to use ${esc(snap.nextCode)}</span></label>
<label>First name<input type="text" name="firstName" required></label>
<label>First name in Latin (optional)<input type="text" name="firstNameLatin"></label>
<label>Age<input type="number" name="age" min="0" max="18" required></label>
<label>Gift type<select name="category" required><option value="">Choose…</option>${CATEGORIES.map((k) => `<option>${k}</option>`).join('')}</select></label>
<label>Wish (BG)<input type="text" name="wishBg" required></label>
<label>Wish (MK)<input type="text" name="wishMk"></label>
<label>Wish (EN)<input type="text" name="wishEn"></label>
<label>Address (internal, for delivery)<select name="address">${addressOptions(s.childAddresses)}</select>${s.childAddresses.length ? '' : '<span class="muted">Add addresses in Settings first.</span>'}</label>
<label><span><input type="checkbox" name="published" checked> published</span></label>
<label><span><input type="checkbox" name="guardianConsent"> guardian consent received</span></label>
</div><p><button class="secondary">Add child</button></p></fieldset>`,
    'spaced',
  )}</section>
</main></body></html>`;
}

export const ADMIN_CSS = `
body{font:14px/1.4 system-ui,sans-serif;margin:0;background:#f6f1e7;color:#3A2E25}
header{background:#C0392B;color:#fff;padding:12px 20px;display:flex;gap:16px;align-items:center;flex-wrap:wrap}
header h1{font-size:18px;margin:0}header a{color:#fff}
main{padding:16px 20px;display:grid;gap:20px}
section{background:#fff;border:1px solid #e2d6c3;border-radius:8px;padding:14px;overflow-x:auto}
h2{margin:0 0 10px;font-size:16px}
table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #eee4d4;padding:4px 6px;text-align:left;vertical-align:top}
th{background:#faf6ee;position:sticky;top:0}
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
