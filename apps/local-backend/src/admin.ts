import {
  CATEGORIES,
  CLAIM_STATUSES,
  FIELD_MODES,
  FORM_FIELDS,
  HANDOFF_MODES,
  childState,
  isChildCode,
  isWaiting,
  nextChildCode,
  resolveSettings,
  tick,
  waitingFor,
  type Category,
  type Claim,
  type ClaimStatus,
  type Deps,
  type FieldMode,
  type FormField,
  type HandoffMode,
  buildEmailData,
  defaultEmailText,
  EMAIL_KINDS,
  EMAIL_PLACEHOLDERS,
  emailTextKey,
  isLang,
  LANGS,
  renderEmail,
  unknownPlaceholders,
  type EmailKind,
  type Lang,
  type Settings,
  MAX_AGE_LIMIT,
  MIN_AGE,
  clampAge,
} from '@cw/core';
import type { FileStore } from './store';

const esc = (v: unknown) =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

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

/** Address dropdown: the list from Settings, plus the child's current address if it is no longer listed. */
function addressOptions(list: string[], current = ''): string {
  const all = current && !list.includes(current) ? [...list, current] : list;
  const options = all.map(
    (a) =>
      `<option value="${esc(a)}" ${a === current ? 'selected' : ''}>${esc(a)}${list.includes(a) ? '' : ' (not in the list)'}</option>`,
  );
  return `<option value="">–</option>${options.join('')}`;
}

/** Only addresses from the list (or the one already saved) are accepted, like a dropdown in the Sheet. */
function pickAddress(value: string, list: string[], current?: string): string | undefined {
  if (!value) return undefined;
  return list.includes(value) || value === current ? value : current;
}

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

/** Organizers' text, or the built-in one. An empty saved part means "use the built-in part". */
function shownEmailText(s: Settings, kind: EmailKind, lang: Lang) {
  const saved = s.emailTexts[emailTextKey(kind, lang)];
  const builtIn = defaultEmailText(kind, lang, s);
  return { saved: !!saved, subject: saved?.subject || builtIn.subject, body: saved?.body || builtIn.body };
}

function emailTextsSection(s: Settings): string {
  const placeholders = Object.entries(EMAIL_PLACEHOLDERS)
    .map(([k, v]) => `<code>{${k}}</code> ${esc(v)}`)
    .join(' · ');
  const kinds = EMAIL_KINDS.map((kind) => {
    const edited = LANGS.filter((l) => s.emailTexts[emailTextKey(kind, l)]);
    const fields = LANGS.map((lang) => {
      const t = shownEmailText(s, kind, lang);
      const unknown = unknownPlaceholders(`${t.subject} ${t.body}`);
      return `<fieldset><legend>${LANG_NAMES[lang]} <span class="pill ${t.saved ? 'pending' : ''}">${t.saved ? 'edited' : 'built-in'}</span></legend>
<label>Subject<input type="text" name="subject_${lang}" value="${esc(t.subject)}" maxlength="200"></label>
<label>Text<textarea name="body_${lang}" rows="9">${esc(t.body)}</textarea></label>
${unknown.length ? `<p class="warn">Unknown placeholder ${unknown.map((u) => `{${esc(u)}}`).join(', ')}: sent exactly as typed.</p>` : ''}
<div class="row"><a href="/admin/email-preview/${kind}/${lang}" target="_blank">Preview</a>${t.saved ? `<label><input type="checkbox" name="reset_${lang}"> back to the built-in text</label>` : ''}</div>
</fieldset>`;
    }).join('');
    return `<details><summary><b>${esc(EMAIL_LABELS[kind])}</b> <span class="muted">(${kind})</span>${edited.length ? ` <span class="pill pending">edited: ${edited.join(', ')}</span>` : ''}</summary>
<form method="post" action="/admin/emails/${kind}"><div class="grid3">${fields}</div><p><button>Save</button></p></form></details>`;
  }).join('\n');
  return `<p class="muted">Change what donors read in each email, in each language. A blank line starts a new paragraph.
The greeting, buttons, links, sign-off and footer are added automatically, so links always work.
Placeholders are filled in when the email is sent: ${placeholders}</p>${kinds}`;
}

/** The email as a donor would get it, with sample details. */
export function renderEmailPreview(deps: Deps, kind: string, lang: string): string | null {
  if (!(EMAIL_KINDS as readonly string[]).includes(kind) || !isLang(lang)) return null;
  const s = deps.repo.getSettings();
  const child = deps.repo.listChildren()[0];
  const now = deps.clock.now();
  const sample = {
    childCode: child?.code ?? 'CW-001',
    status: kind === 'reserved' ? 'reserved' : 'confirmed',
    handoffMode: s.handoffModes[0] ?? 'pickup',
    donorName: lang === 'en' ? 'Ivan Petrov (sample)' : 'Иван Петров (пример)',
    lang,
    statusToken: 'preview',
    confirmToken: 'preview',
    expiresAt: new Date(now.getTime() + s.confirmWindowHours * 3_600_000).toISOString(),
    trackingNumber: '1234567890',
  } as unknown as Claim;
  const data = buildEmailData(deps.siteUrl, sample, child, s);
  return renderEmail(kind as EmailKind, lang, data, s.emailTexts[emailTextKey(kind, lang)]).html;
}

const fmt = (iso?: string) => (iso ? new Date(iso).toLocaleString('bg-BG', { timeZone: 'Europe/Sofia' }) : '');

/** The admin page is split into tabs, one area each, chosen with `?tab=`. */
export const ADMIN_TABS = ['claims', 'queue', 'children', 'outbox', 'log', 'settings', 'emails', 'tools'] as const;
export type AdminTab = (typeof ADMIN_TABS)[number];

export interface AdminView {
  tab: AdminTab;
  /** Claims tab: only claims with this status. */
  status?: ClaimStatus;
  /** Log tab: every entry, not only warnings and errors. */
  allLog?: boolean;
}

/** Reads the view from the query string. Unknown values fall back to the defaults. */
export function parseAdminView(q: URLSearchParams): AdminView {
  const tab = q.get('tab') as AdminTab;
  const status = q.get('status') as ClaimStatus;
  return {
    tab: ADMIN_TABS.includes(tab) ? tab : 'claims',
    status: CLAIM_STATUSES.includes(status) ? status : undefined,
    allLog: q.get('log') === 'all',
  };
}

export function adminHref(view: AdminView): string {
  const q = new URLSearchParams({ tab: view.tab });
  if (view.tab === 'claims' && view.status) q.set('status', view.status);
  if (view.tab === 'log' && view.allLog) q.set('log', 'all');
  return `/admin?${q}`;
}

/** Where to go after a form POST: the tab the form belongs to, keeping the claims filter it was sent from. */
export function adminRedirect(section: string, query: URLSearchParams): string {
  const q = new URLSearchParams(query);
  q.set('tab', section);
  return adminHref(parseAdminView(q));
}

const LOG_LIMIT = 300;

const TAB_TITLES: Record<AdminTab, string> = {
  claims: 'Claims',
  queue: 'Waiting offers',
  children: 'Children',
  outbox: 'Outbox',
  log: 'Log',
  settings: 'Settings',
  emails: 'Email texts',
  tools: 'Test tools',
};

const STYLE = `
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
th{background:#faf6ee;position:sticky;top:0;z-index:1}
input[type=text],input[type=email],input[type=number],input[type=date],select,textarea{font:inherit;padding:3px 4px;border:1px solid #cdbfa8;border-radius:4px;max-width:100%}
textarea{width:100%}
button{font:inherit;padding:4px 10px;border:0;border-radius:4px;background:#C0392B;color:#fff;cursor:pointer}
button.secondary{background:#6B8F71}
.muted{color:#7a6b5f}.pill{display:inline-block;padding:1px 8px;border-radius:10px;background:#eee}
.reserved{background:#fde9c8}.confirmed{background:#d7ecd9}.collected{background:#d4e4f7}.delivered{background:#c9f0c0}.cancelled,.expired{background:#eee}
.filters{margin:0 0 10px}
.filters a{display:inline-block;padding:2px 10px;border-radius:10px;background:#f3ece0;color:#3A2E25;text-decoration:none;margin:0 4px 4px 0}
.filters a[aria-current=page]{background:#3A2E25;color:#fff}
tr.log-warn td{background:#fff6e5}tr.log-error td{background:#fde4e1}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:8px 16px}
.grid label{display:flex;flex-direction:column;gap:2px}
.row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
pre{white-space:pre-wrap;margin:0;font:12px/1.4 ui-monospace,monospace}
fieldset{border:1px solid #e2d6c3;border-radius:6px;margin:10px 0;padding:8px 12px}
.pending{background:#fff3b0}.declined{background:#eee}
tr.group th{background:#f3eadb;font-weight:600;position:static}
.first{color:#C0392B;font-weight:700}
.grid3{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:12px}
.grid3 label{display:flex;flex-direction:column;gap:2px;margin-bottom:6px}
details{border-top:1px solid #eee4d4;padding:6px 0}summary{cursor:pointer;padding:4px 0}
.warn{color:#a33024;margin:4px 0}code{background:#f3eadb;padding:0 3px;border-radius:3px}
`;

export function renderAdmin(store: FileStore, deps: Deps, view: AdminView = { tab: 'claims' }): string {
  const d = store.data;
  const s = d.settings;
  const maxAge = resolveSettings(s).maxAge;
  const now = deps.clock.now();
  const offsetH = Math.round(store.clockOffsetMs / 360_000) / 10;
  const waitingCount = d.claims.filter(isWaiting).length;
  const problems = d.log.filter((l) => l.level !== 'info');

  const link = (label: string, target: AdminView, current: boolean) =>
    `<a href="${esc(adminHref(target))}"${current ? ' aria-current="page"' : ''}>${label}</a>`;

  const settingsSection = () => `<section id="settings"><h2>Settings</h2>
<form method="post" action="/admin/settings">
<div class="grid">
<label><span><input type="checkbox" name="campaignOpen" ${s.campaignOpen ? 'checked' : ''}> Campaign open</span></label>
<label>Deadline<input type="date" name="deadline" value="${esc(s.deadline)}"></label>
<label>Max children per donor<input type="number" min="0" name="maxClaimsPerDonor" value="${s.maxClaimsPerDonor}"><span class="muted">0 = no limit</span></label>
<label><span><input type="checkbox" name="donorCancellation" ${s.donorCancellation ? 'checked' : ''}> Donors can cancel online</span><span class="muted">Off: no cancel button on the status page; donors write to you instead.</span></label>
<label><span><input type="checkbox" name="emailConfirmation" ${s.emailConfirmation ? 'checked' : ''}> Donors confirm with an email link</span><span class="muted">Off: no link to press. The offer goes straight to approval (or is confirmed at once).</span></label>
<label>Time to press the email link (hours)<input type="number" min="1" name="confirmWindowHours" value="${s.confirmWindowHours}"></label>
<label><span><input type="checkbox" name="organizerApproval" ${s.organizerApproval ? 'checked' : ''}> Organizers approve each offer</span><span class="muted">Several people can offer for one child. The queue shows who offered first.</span></label>
<label>Child code prefix<input type="text" name="childCodePrefix" value="${esc(s.childCodePrefix)}" maxlength="6" pattern="[A-Za-z][A-Za-z0-9]{0,5}"><span class="muted">New children get ${esc(s.childCodePrefix)}-001, ${esc(s.childCodePrefix)}-002 and so on. Existing codes stay.</span></label>
<label>Highest age<input type="number" min="${MIN_AGE}" max="${MAX_AGE_LIMIT}" name="maxAge" value="${maxAge}"><span class="muted">Highest age you can enter for a child.</span></label>
<label>Reminder days before deadline<input type="number" min="0" name="reminderDaysBeforeDeadline" value="${s.reminderDaysBeforeDeadline}"></label>
<label>Handoff modes<span class="row">${HANDOFF_MODES.map((m) => `<span><input type="checkbox" name="handoffModes" value="${m}" ${s.handoffModes.includes(m) ? 'checked' : ''}> ${m}</span>`).join('')}</span></label>
<label><span><input type="checkbox" name="smsEnabled" ${s.smsEnabled ? 'checked' : ''}> SMS enabled</span></label>
<label><span><input type="checkbox" name="giftBudgetHintEnabled" ${s.giftBudgetHintEnabled ? 'checked' : ''}> Show the gift budget hint</span><span class="muted">Shown on the form, in the FAQ and in the confirmation email, exactly as written below.</span></label>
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
<p><button>Save settings</button></p>
</form></section>`;

  // Sorted by child, then by date: for each child the first donor who offered comes first.
  const byChildThenDate = (a: Claim, b: Claim) =>
    a.childCode.localeCompare(b.childCode) || a.createdAt.localeCompare(b.createdAt);

  const queueSection = () => {
    const waitingCodes = [...new Set(d.claims.filter(isWaiting).map((c) => c.childCode))].sort();
    const rows = waitingCodes
      .map((code) => {
        const child = d.children.find((c) => c.code === code);
        const offers = waitingFor(d.claims, code);
        const head = `<tr class="group"><th colspan="6">${esc(code)} · ${esc(child?.firstName ?? '?')} · ${esc(child?.wish.bg ?? '')} <span class="muted">(${offers.length} ${offers.length === 1 ? 'offer' : 'offers'})</span></th></tr>`;
        const offerRows = offers
          .map(
            (c, i) => `<tr>
<td>${i === 0 ? '<span class="first">#1 first</span>' : `#${i + 1}`}</td>
<td>${esc(fmt(c.createdAt))}</td>
<td>${esc(c.donorName)}<br>${esc(c.phone)}<br>${esc(c.email)}</td>
<td><span class="pill ${esc(c.status)}">${esc(WAITING_LABEL[c.status] ?? c.status)}</span></td>
<td>${esc(c.handoffMode)} ${esc(c.municipality)} ${esc(c.address)}<br><span class="muted">${esc(c.donorNotes)}</span></td>
<td><div class="row"><form method="post" action="/admin/claims/${esc(c.id)}/approve"><button>Approve</button></form>
<form method="post" action="/admin/claims/${esc(c.id)}/decline"><button class="secondary">Decline</button></form></div></td></tr>`,
          )
          .join('');
        return head + offerRows;
      })
      .join('');
    return `<section id="queue"><h2>Waiting offers (${waitingCount})</h2>
<p class="muted">Grouped by child, oldest first. Approving one offer declines the others for that child and emails those donors.</p>
<div class="scroll"><table><tr><th>Order</th><th>Offered at</th><th>Donor</th><th>Status</th><th>Handoff · notes</th><th></th></tr>${rows || '<tr><td colspan="6" class="muted">No offers waiting.</td></tr>'}</table></div></section>`;
  };

  const claimsSection = () => {
    const position = new Map<string, string>();
    for (const code of new Set(d.claims.map((c) => c.childCode))) {
      const own = d.claims.filter((c) => c.childCode === code).sort(byChildThenDate);
      own.forEach((c, i) => position.set(c.id, `#${i + 1} of ${own.length}`));
    }
    const shown = d.claims.filter((c) => !view.status || c.status === view.status);
    // The filter rides along on the form, so saving a claim comes back to the same list.
    const action = (id: string) => `/admin/claims/${esc(id)}${view.status ? `?status=${esc(view.status)}` : ''}`;
    const rows = shown
      .slice()
      .sort(byChildThenDate)
      .map(
        (c) => `<tr>
<td><b>${esc(c.id)}</b><br><span class="muted">${esc(fmt(c.createdAt))}</span></td>
<td>${esc(c.childCode)}<br><span class="muted">${esc(position.get(c.id) ?? '')}</span></td>
<td><form method="post" action="${action(c.id)}" class="row">
<select name="status">${CLAIM_STATUSES.map((st) => `<option ${st === c.status ? 'selected' : ''}>${st}</option>`).join('')}</select>
<label><input type="checkbox" name="resendLinks"> resend links</label>
<input type="text" name="organizerNotes" placeholder="organizer notes" value="${esc(c.organizerNotes ?? '')}">
<button>Save</button></form>
<span class="pill ${esc(c.status)}">${esc(c.status)}</span> <span class="muted">notified: ${esc(c.lastNotifiedStatus ?? '–')}, attempts ${c.notifyAttempts}</span></td>
<td>${esc(c.donorName)}<br>${esc(c.phone)}<br>${esc(c.email)}</td>
<td>${esc(c.handoffMode)}<br>${esc(c.municipality)} ${esc(c.address)}<br><span class="muted">${esc(c.pickupWindow)}</span></td>
<td>${esc(c.donorNotes)}</td>
<td>${c.smsOptIn ? 'yes' : 'no'} · ${esc(c.lang)}</td>
<td class="muted">${c.status === 'reserved' && c.expiresAt ? `link expires ${esc(fmt(c.expiresAt))}` : ''}${c.anonymizedAt ? '<br>anonymized' : ''}</td>
<td><a href="${esc(deps.siteUrl)}${c.lang === 'bg' ? '' : '/' + c.lang}/status/#${esc(c.statusToken)}" target="_blank">status page</a>${c.confirmToken ? `<br><a href="${esc(deps.siteUrl)}${c.lang === 'bg' ? '' : '/' + c.lang}/confirm/#${esc(c.confirmToken)}" target="_blank">confirm page</a>` : ''}</td>
</tr>`,
      )
      .join('');
    const filters = [
      link(`All (${d.claims.length})`, { tab: 'claims' }, !view.status),
      ...CLAIM_STATUSES.map((st) =>
        link(`${esc(st)} (${d.claims.filter((c) => c.status === st).length})`, { tab: 'claims', status: st }, view.status === st),
      ),
    ].join('');
    const empty = d.claims.length ? 'No claims with this status.' : 'No claims yet — pick a wish on the site.';
    return `<section id="claims"><h2>Claims (${view.status ? `${shown.length} ${esc(view.status)} of ` : ''}${d.claims.length})</h2>
<nav class="filters" aria-label="Filter claims by status">${filters}</nav>
<p class="muted">Sorted by child, then by date.</p>
<div class="scroll"><table><tr><th>ID</th><th>Child</th><th>Status</th><th>Donor</th><th>Handoff</th><th>Notes</th><th>SMS · lang</th><th>Times</th><th>Links</th></tr>${rows || `<tr><td colspan="9" class="muted">${empty}</td></tr>`}</table></div></section>`;
  };

  const childrenSection = () => {
    const nextCode = nextChildCode(d.children, s.childCodePrefix);
    const rows = d.children
      .map(
        (c) => `<tr><td><form method="post" action="/admin/children/${esc(c.code)}" class="row">
<b>${esc(c.code)}</b>
<input type="text" name="firstName" value="${esc(c.firstName)}" size="10">
<input type="text" name="firstNameLatin" value="${esc(c.firstNameLatin ?? '')}" placeholder="latin (optional)" size="10">
<input type="number" name="age" value="${c.age}" min="${MIN_AGE}" max="${maxAge}" style="width:4em">
<select name="category">${CATEGORIES.map((k) => `<option ${k === c.category ? 'selected' : ''}>${k}</option>`).join('')}</select>
<input type="text" name="wishBg" value="${esc(c.wish.bg)}" size="28">
<input type="text" name="wishMk" value="${esc(c.wish.mk ?? '')}" placeholder="MK" size="22">
<input type="text" name="wishEn" value="${esc(c.wish.en ?? '')}" placeholder="EN" size="22">
<label><input type="checkbox" name="published" ${c.published ? 'checked' : ''}> published</label>
<select name="address" title="address (internal)">${addressOptions(s.childAddresses, c.address ?? '')}</select>
<label><input type="checkbox" name="guardianConsent" ${c.guardianConsent ? 'checked' : ''}> consent</label>
<span class="pill">${childState(d.claims, c.code, s.organizerApproval)}</span>${waitingFor(d.claims, c.code).length ? ` <span class="pill pending">${waitingFor(d.claims, c.code).length} waiting</span>` : ''}
<button class="secondary">Save</button></form></td></tr>`,
      )
      .join('');
    return `<section id="children"><h2>Children (${d.children.length})</h2>
<div class="scroll"><table>${rows || '<tr><td class="muted">No children yet.</td></tr>'}</table></div>
<form method="post" action="/admin/children" style="margin-top:14px"><fieldset><legend>Add child</legend><div class="grid">
<label>Code<input type="text" name="code" placeholder="${esc(nextCode)}" size="10"><span class="muted">Leave empty to use ${esc(nextCode)}</span></label>
<label>First name<input type="text" name="firstName" required></label>
<label>First name in Latin (optional)<input type="text" name="firstNameLatin"></label>
<label>Age<input type="number" name="age" min="${MIN_AGE}" max="${maxAge}" required></label>
<label>Gift type<select name="category" required><option value="">Choose…</option>${CATEGORIES.map((k) => `<option>${k}</option>`).join('')}</select></label>
<label>Wish (BG)<input type="text" name="wishBg" required></label>
<label>Wish (MK)<input type="text" name="wishMk"></label>
<label>Wish (EN)<input type="text" name="wishEn"></label>
<label>Address (internal, for delivery)<select name="address">${addressOptions(s.childAddresses)}</select>${s.childAddresses.length ? '' : '<span class="muted">Add addresses in Settings first.</span>'}</label>
<label><span><input type="checkbox" name="published" checked> published</span></label>
<label><span><input type="checkbox" name="guardianConsent"> guardian consent received</span></label>
</div><p><button class="secondary">Add child</button></p></fieldset></form></section>`;
  };

  const outboxSection = () => {
    const rows = d.outbox
      .slice()
      .reverse()
      .slice(0, 100)
      .map(
        (o) => `<tr><td class="muted">${esc(fmt(o.at))}</td><td>${o.channel === 'sms' ? '📱 SMS' : '✉️ email'}</td><td>${esc(o.to)}</td><td>${esc(o.kind)}</td>
<td>${o.subject ? `<b>${esc(o.subject)}</b><br>` : ''}<pre>${esc(o.text.slice(0, 400))}</pre></td>
<td>${o.html ? `<a href="/admin/outbox/${o.id}" target="_blank">view</a>` : ''}</td></tr>`,
      )
      .join('');
    return `<section id="outbox"><h2>Outbox — emails and SMS (${d.outbox.length})</h2>
<div class="row" style="margin-bottom:10px"><form method="post" action="/admin/tick"><button>Run job now</button></form><span class="muted">Newest first, the last 100 messages.</span></div>
<div class="scroll"><table><tr><th>Time</th><th>Channel</th><th>To</th><th>Kind</th><th>Message</th><th></th></tr>${rows || '<tr><td colspan="6" class="muted">Nothing sent yet.</td></tr>'}</table></div></section>`;
  };

  const logSection = () => {
    const entries = (view.allLog ? d.log : problems).slice(-LOG_LIMIT).reverse();
    const rows = entries
      .map(
        (e) =>
          `<tr class="log-${esc(e.level)}"><td class="muted">${esc(fmt(e.at))}</td><td>${esc(e.level)}</td><td>${esc(e.event)}</td><td>${esc(e.claimId ?? '')}</td><td><pre>${esc(e.detail ?? '')}</pre></td></tr>`,
      )
      .join('');
    const filters = [
      link(`Warnings and errors (${problems.length})`, { tab: 'log' }, !view.allLog),
      link(`Everything (${d.log.length})`, { tab: 'log', allLog: true }, !!view.allLog),
    ].join('');
    return `<section id="log"><h2>Log</h2>
<nav class="filters" aria-label="Log level">${filters}</nav>
<p class="muted">Newest first, up to ${LOG_LIMIT} entries.</p>
<div class="scroll"><table><tr><th>Time</th><th>Level</th><th>Event</th><th>Claim</th><th>Detail</th></tr>${rows || '<tr><td colspan="5" class="muted">None.</td></tr>'}</table></div></section>`;
  };

  const emailsSection = () => `<section id="emails"><h2>Email texts</h2>${emailTextsSection(s)}</section>`;

  const toolsSection = () => `<section id="tools"><h2>Test tools</h2><div class="row">
<form method="post" action="/admin/tick"><button>Run job now</button></form>
<form method="post" action="/admin/clock"><input type="hidden" name="add" value="1"><button class="secondary">+1 hour</button></form>
<form method="post" action="/admin/clock"><input type="hidden" name="add" value="25"><button class="secondary">+25 hours</button></form>
<form method="post" action="/admin/clock"><input type="hidden" name="add" value="72"><button class="secondary">+3 days</button></form>
<form method="post" action="/admin/clock"><input type="hidden" name="reset" value="1"><button class="secondary">Reset clock</button></form>
<form method="post" action="/admin/sim" class="row">
<label><input type="checkbox" name="failEmail" ${store.flag('failEmail') ? 'checked' : ''}> fail emails</label>
<label><input type="checkbox" name="failSms" ${store.flag('failSms') ? 'checked' : ''}> fail SMS</label><button class="secondary">Apply</button></form>
<form method="post" action="/admin/reset" onsubmit="return confirm('Delete all claims and reset data?')"><button>Reset all data</button></form>
</div><p class="muted">The job also runs automatically every 30 seconds and after every change here.</p></section>`;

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
    claims: `<span class="count">${d.claims.length}</span>`,
    queue: waitingCount ? `<span class="alert" title="offers waiting">${waitingCount}</span>` : '',
    children: `<span class="count">${d.children.length}</span>`,
    outbox: `<span class="count">${d.outbox.length}</span>`,
    log: problems.length ? `<span class="alert" title="warnings and errors">${problems.length}</span>` : '',
  };
  const nav = ADMIN_TABS.map((t) => link(`${TAB_TITLES[t]}${badge[t] ? ` ${badge[t]}` : ''}`, { tab: t }, t === view.tab)).join('');

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${TAB_TITLES[view.tab]} — Local admin — Christmas Wishes</title><style>${STYLE}</style></head><body>
<header><h1>🎁 Local admin (stands in for the Google Sheet)</h1>
<a href="${esc(deps.siteUrl)}/" target="_blank">Open the site ↗</a>
<span>Simulated time: <b>${esc(fmt(now.toISOString()))}</b>${offsetH ? ` (+${offsetH} h)` : ''}</span></header>
<nav class="tabs" aria-label="Admin sections">${nav}</nav>
<main>
${sections[view.tab]()}
</main></body></html>`;
}

/** Applies an admin form POST. Returns the tab to go back to (see ADMIN_TABS). */
export function handleAdminPost(store: FileStore, deps: Deps, path: string, form: URLSearchParams): string {
  const d = store.data;
  const bool = (k: string) => form.has(k);
  const num = (k: string, fallback: number) => {
    const n = Number(form.get(k));
    return Number.isFinite(n) && n >= 0 ? n : fallback;
  };
  const str = (k: string) => (form.get(k) ?? '').trim();

  if (path === '/admin/settings') {
    d.settings = {
      ...d.settings,
      campaignOpen: bool('campaignOpen'),
      deadline: str('deadline') || d.settings.deadline,
      maxClaimsPerDonor: num('maxClaimsPerDonor', d.settings.maxClaimsPerDonor),
      donorCancellation: bool('donorCancellation'),
      emailConfirmation: bool('emailConfirmation'),
      confirmWindowHours: Math.max(1, num('confirmWindowHours', d.settings.confirmWindowHours)),
      organizerApproval: bool('organizerApproval'),
      childCodePrefix: str('childCodePrefix') || d.settings.childCodePrefix,
      fields: Object.fromEntries(
        FORM_FIELDS.map((f) => {
          const m = str(`field_${f}`) as FieldMode;
          return [f, FIELD_MODES.includes(m) ? m : d.settings.fields[f]];
        }),
      ) as Record<FormField, FieldMode>,
      maxAge: num('maxAge', resolveSettings(d.settings).maxAge),
      reminderDaysBeforeDeadline: num('reminderDaysBeforeDeadline', d.settings.reminderDaysBeforeDeadline),
      handoffModes: (form.getAll('handoffModes') as HandoffMode[]).filter((m) => HANDOFF_MODES.includes(m)),
      smsEnabled: bool('smsEnabled'),
      giftBudgetHintEnabled: bool('giftBudgetHintEnabled'),
      giftBudgetHint: { bg: str('budgetBg'), mk: str('budgetMk'), en: str('budgetEn') },
      childAddresses: str('childAddresses').split(/\r?\n/),
      dataDeletionDate: str('dataDeletionDate') || d.settings.dataDeletionDate,
      organizerName: str('organizerName'),
      organizerPublicEmail: str('organizerPublicEmail'),
      organizerAlertEmail: str('organizerAlertEmail'),
      dropoffLocation: { bg: str('dropoffBg'), mk: str('dropoffMk'), en: str('dropoffEn') },
      pickupMunicipalities: str('pickupMunicipalities')
        .split(/\r?\n/)
        .map((x) => x.trim())
        .filter(Boolean),
    };
    if (!d.settings.handoffModes.length) d.settings.handoffModes = ['pickup'];
    d.settings = resolveSettings(d.settings);
    store.save();
    tick(deps);
    return 'settings';
  }

  if (path === '/admin/children') {
    const typed = str('code').toUpperCase();
    // An empty, invalid or already used code gets the next free number for the prefix.
    const code =
      isChildCode(typed) && !d.children.some((c) => c.code === typed)
        ? typed
        : nextChildCode(d.children, d.settings.childCodePrefix);
    const category = str('category') as Category;
    if (str('firstName') && str('wishBg')) {
      d.children.push({
        code,
        firstName: str('firstName'),
        firstNameLatin: str('firstNameLatin') || undefined,
        age: clampAge(num('age', MIN_AGE), resolveSettings(d.settings)),
        category: CATEGORIES.includes(category) ? category : 'other',
        wish: { bg: str('wishBg'), mk: str('wishMk') || undefined, en: str('wishEn') || undefined },
        address: pickAddress(str('address'), d.settings.childAddresses),
        published: bool('published'),
        guardianConsent: bool('guardianConsent'),
      });
      store.save();
    }
    return 'children';
  }

  const childMatch = path.match(/^\/admin\/children\/([A-Z0-9-]+)$/);
  if (childMatch) {
    const child = d.children.find((c) => c.code === childMatch[1]);
    if (child) {
      child.firstName = str('firstName') || child.firstName;
      child.firstNameLatin = str('firstNameLatin') || undefined;
      child.age = clampAge(num('age', child.age), resolveSettings(d.settings));
      const cat = str('category') as Category;
      if (CATEGORIES.includes(cat)) child.category = cat;
      child.wish = { bg: str('wishBg') || child.wish.bg, mk: str('wishMk') || undefined, en: str('wishEn') || undefined };
      child.address = pickAddress(str('address'), d.settings.childAddresses, child.address);
      child.published = bool('published');
      child.guardianConsent = bool('guardianConsent');
      store.save();
    }
    return 'children';
  }

  const actionMatch = path.match(/^\/admin\/claims\/([A-Za-z0-9-]+)\/(approve|decline)$/);
  if (actionMatch) {
    const claim = d.claims.find((c) => c.id === actionMatch[1]);
    if (claim && isWaiting(claim)) {
      // Same as an organizer typing confirmed or declined in the Sheet; the job does the rest.
      claim.status = actionMatch[2] === 'approve' ? 'confirmed' : 'declined';
      store.save();
      tick(deps);
    }
    return 'queue';
  }

  const claimMatch = path.match(/^\/admin\/claims\/([A-Za-z0-9-]+)$/);
  if (claimMatch) {
    const claim = d.claims.find((c) => c.id === claimMatch[1]);
    if (claim) {
      const status = str('status') as ClaimStatus;
      // Same as an organizer editing the Sheet: change the cell, the job does the rest.
      if (CLAIM_STATUSES.includes(status)) claim.status = status;
      claim.organizerNotes = str('organizerNotes');
      if (bool('resendLinks')) claim.resendLinks = true;
      store.save();
      tick(deps);
    }
    return 'claims';
  }

  const emailMatch = path.match(/^\/admin\/emails\/([a-z_]+)$/);
  if (emailMatch && (EMAIL_KINDS as readonly string[]).includes(emailMatch[1]!)) {
    const kind = emailMatch[1] as EmailKind;
    const current = resolveSettings(d.settings);
    const texts = { ...current.emailTexts };
    for (const lang of LANGS) {
      const key = emailTextKey(kind, lang);
      if (bool(`reset_${lang}`)) {
        delete texts[key];
        continue;
      }
      if (!form.has(`subject_${lang}`)) continue;
      // Only the parts that differ from the built-in text are saved, so the rest keeps following Settings.
      const builtIn = defaultEmailText(kind, lang, current);
      const subject = str(`subject_${lang}`).replace(/\s+/g, ' ');
      const body = (form.get(`body_${lang}`) ?? '').replace(/\r\n?/g, '\n').trim();
      const text = { subject: subject === builtIn.subject ? '' : subject, body: body === builtIn.body ? '' : body };
      if (text.subject || text.body) texts[key] = text;
      else delete texts[key];
    }
    d.settings = resolveSettings({ ...d.settings, emailTexts: texts });
    store.save();
    return 'emails';
  }

  if (path === '/admin/clock') {
    d.meta.clockOffsetMs = form.has('reset') ? '0' : String(store.clockOffsetMs + num('add', 0) * 3_600_000);
    store.save();
    tick(deps);
    return 'tools';
  }

  if (path === '/admin/sim') {
    d.meta.failEmail = String(bool('failEmail'));
    d.meta.failSms = String(bool('failSms'));
    store.save();
    return 'tools';
  }

  if (path === '/admin/tick') {
    tick(deps);
    return 'outbox';
  }

  if (path === '/admin/reset') {
    store.reset();
    return 'tools';
  }

  return 'tools';
}
