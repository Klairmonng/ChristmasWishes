import {
  CATEGORIES,
  CLAIM_STATUSES,
  HANDOFF_MODES,
  childState,
  tick,
  type Category,
  type ClaimStatus,
  type Deps,
  type HandoffMode,
} from '@cw/core';
import type { FileStore } from './store';

const esc = (v: unknown) =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const fmt = (iso?: string) => (iso ? new Date(iso).toLocaleString('bg-BG', { timeZone: 'Europe/Sofia' }) : '');

const STYLE = `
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
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:8px 16px}
.grid label{display:flex;flex-direction:column;gap:2px}
.row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
pre{white-space:pre-wrap;margin:0;font:12px/1.4 ui-monospace,monospace}
`;

export function renderAdmin(store: FileStore, deps: Deps): string {
  const d = store.data;
  const s = d.settings;
  const now = deps.clock.now();
  const offsetH = Math.round(store.clockOffsetMs / 360_000) / 10;

  const settingsForm = `
<form method="post" action="/admin/settings">
<div class="grid">
<label><span><input type="checkbox" name="campaignOpen" ${s.campaignOpen ? 'checked' : ''}> Campaign open</span></label>
<label>Deadline<input type="date" name="deadline" value="${esc(s.deadline)}"></label>
<label>Max children per donor<input type="number" min="1" name="maxClaimsPerDonor" value="${s.maxClaimsPerDonor}"></label>
<label>Confirm window (hours)<input type="number" min="1" name="confirmWindowHours" value="${s.confirmWindowHours}"></label>
<label>Reminder days before deadline<input type="number" min="0" name="reminderDaysBeforeDeadline" value="${s.reminderDaysBeforeDeadline}"></label>
<label>Handoff modes<span class="row">${HANDOFF_MODES.map((m) => `<span><input type="checkbox" name="handoffModes" value="${m}" ${s.handoffModes.includes(m) ? 'checked' : ''}> ${m}</span>`).join('')}</span></label>
<label><span><input type="checkbox" name="smsEnabled" ${s.smsEnabled ? 'checked' : ''}> SMS enabled</span></label>
<label>Gift budget hint<input type="text" name="giftBudgetHint" value="${esc(s.giftBudgetHint)}"></label>
<label>Data deletion date<input type="date" name="dataDeletionDate" value="${esc(s.dataDeletionDate)}"></label>
<label>Organizer name (privacy notice)<input type="text" name="organizerName" value="${esc(s.organizerName)}"></label>
<label>Public contact email<input type="email" name="organizerPublicEmail" value="${esc(s.organizerPublicEmail)}"></label>
<label>Alert email<input type="email" name="organizerAlertEmail" value="${esc(s.organizerAlertEmail)}"></label>
<label>Drop-off location BG<input type="text" name="dropoffBg" value="${esc(s.dropoffLocation.bg)}"></label>
<label>Drop-off location MK<input type="text" name="dropoffMk" value="${esc(s.dropoffLocation.mk ?? '')}"></label>
<label>Drop-off location EN<input type="text" name="dropoffEn" value="${esc(s.dropoffLocation.en ?? '')}"></label>
<label>Pickup municipalities (one per line)<textarea name="pickupMunicipalities" rows="4">${esc(s.pickupMunicipalities.join('\n'))}</textarea></label>
</div>
<p><button>Save settings</button></p>
</form>`;

  const claimRows = d.claims
    .slice()
    .reverse()
    .map(
      (c) => `<tr>
<td><b>${esc(c.id)}</b><br><span class="muted">${esc(fmt(c.createdAt))}</span></td>
<td>${esc(c.childCode)}</td>
<td><form method="post" action="/admin/claims/${esc(c.id)}" class="row">
<select name="status">${CLAIM_STATUSES.map((st) => `<option ${st === c.status ? 'selected' : ''}>${st}</option>`).join('')}</select>
<label><input type="checkbox" name="resendLinks"> resend links</label>
<input type="text" name="organizerNotes" placeholder="organizer notes" value="${esc(c.organizerNotes ?? '')}">
<button>Save</button></form>
<span class="pill ${esc(c.status)}">${esc(c.status)}</span> <span class="muted">notified: ${esc(c.lastNotifiedStatus ?? '–')}, attempts ${c.notifyAttempts}</span></td>
<td>${esc(c.donorName)}<br>${esc(c.phone)}<br>${esc(c.email)}</td>
<td>${esc(c.handoffMode)}<br>${esc(c.municipality)} ${esc(c.address)}<br><span class="muted">${esc(c.pickupWindow)}</span></td>
<td>${esc(c.donorNotes)}</td>
<td>${c.smsOptIn ? 'yes' : 'no'} · ${esc(c.lang)}</td>
<td class="muted">exp ${esc(fmt(c.expiresAt))}${c.anonymizedAt ? '<br>anonymized' : ''}</td>
<td><a href="${esc(deps.siteUrl)}${c.lang === 'bg' ? '' : '/' + c.lang}/status/#${esc(c.statusToken)}" target="_blank">status page</a>${c.confirmToken ? `<br><a href="${esc(deps.siteUrl)}${c.lang === 'bg' ? '' : '/' + c.lang}/confirm/#${esc(c.confirmToken)}" target="_blank">confirm page</a>` : ''}</td>
</tr>`,
    )
    .join('');

  const childRows = d.children
    .map(
      (c) => `<tr><td colspan="9"><form method="post" action="/admin/children/${esc(c.code)}" class="row">
<b>${esc(c.code)}</b>
<input type="text" name="firstName" value="${esc(c.firstName)}" size="10">
<input type="text" name="firstNameLatin" value="${esc(c.firstNameLatin ?? '')}" placeholder="latin (optional)" size="10">
<input type="number" name="age" value="${c.age}" min="0" max="18" style="width:4em">
<select name="category">${CATEGORIES.map((k) => `<option ${k === c.category ? 'selected' : ''}>${k}</option>`).join('')}</select>
<input type="text" name="wishBg" value="${esc(c.wish.bg)}" size="28">
<input type="text" name="wishMk" value="${esc(c.wish.mk ?? '')}" placeholder="MK" size="22">
<input type="text" name="wishEn" value="${esc(c.wish.en ?? '')}" placeholder="EN" size="22">
<label><input type="checkbox" name="published" ${c.published ? 'checked' : ''}> published</label>
<label><input type="checkbox" name="guardianConsent" ${c.guardianConsent ? 'checked' : ''}> consent</label>
<span class="pill">${childState(d.claims, c.code)}</span>
<button class="secondary">Save</button></form></td></tr>`,
    )
    .join('');

  const outboxRows = d.outbox
    .slice()
    .reverse()
    .slice(0, 100)
    .map(
      (o) => `<tr><td class="muted">${esc(fmt(o.at))}</td><td>${o.channel === 'sms' ? '📱 SMS' : '✉️ email'}</td><td>${esc(o.to)}</td><td>${esc(o.kind)}</td>
<td>${o.subject ? `<b>${esc(o.subject)}</b><br>` : ''}<pre>${esc(o.text.slice(0, 400))}</pre></td>
<td>${o.html ? `<a href="/admin/outbox/${o.id}" target="_blank">view</a>` : ''}</td></tr>`,
    )
    .join('');

  const errors = d.log.filter((l) => l.level !== 'info').slice(-15).reverse();

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Local admin — Christmas Wishes</title><style>${STYLE}</style></head><body>
<header><h1>🎁 Local admin (stands in for the Google Sheet)</h1>
<a href="${esc(deps.siteUrl)}/" target="_blank">Open the site ↗</a>
<span>Simulated time: <b>${esc(fmt(now.toISOString()))}</b>${offsetH ? ` (+${offsetH} h)` : ''}</span></header>
<main>
<section id="tools"><h2>Test tools</h2><div class="row">
<form method="post" action="/admin/tick"><button>Run job now</button></form>
<form method="post" action="/admin/clock"><input type="hidden" name="add" value="1"><button class="secondary">+1 hour</button></form>
<form method="post" action="/admin/clock"><input type="hidden" name="add" value="25"><button class="secondary">+25 hours</button></form>
<form method="post" action="/admin/clock"><input type="hidden" name="add" value="72"><button class="secondary">+3 days</button></form>
<form method="post" action="/admin/clock"><input type="hidden" name="reset" value="1"><button class="secondary">Reset clock</button></form>
<form method="post" action="/admin/sim" class="row">
<label><input type="checkbox" name="failEmail" ${store.flag('failEmail') ? 'checked' : ''}> fail emails</label>
<label><input type="checkbox" name="failSms" ${store.flag('failSms') ? 'checked' : ''}> fail SMS</label><button class="secondary">Apply</button></form>
<form method="post" action="/admin/reset" onsubmit="return confirm('Delete all claims and reset data?')"><button>Reset all data</button></form>
</div><p class="muted">The job also runs automatically every 30 seconds and after every change here.</p></section>
<section id="claims"><h2>Claims (${d.claims.length})</h2><table><tr><th>ID</th><th>Child</th><th>Status</th><th>Donor</th><th>Handoff</th><th>Notes</th><th>SMS · lang</th><th>Times</th><th>Links</th></tr>${claimRows || '<tr><td colspan="9" class="muted">No claims yet — pick a wish on the site.</td></tr>'}</table></section>
<section id="outbox"><h2>Outbox — emails and SMS (${d.outbox.length})</h2><table><tr><th>Time</th><th>Channel</th><th>To</th><th>Kind</th><th>Message</th><th></th></tr>${outboxRows || '<tr><td colspan="6" class="muted">Nothing sent yet.</td></tr>'}</table></section>
<section id="log"><h2>Warnings and errors</h2>${errors.length ? `<pre>${esc(errors.map((e) => `${fmt(e.at)}  ${e.level}  ${e.event}  ${e.claimId ?? ''}  ${e.detail ?? ''}`).join('\n'))}</pre>` : '<p class="muted">None.</p>'}</section>
<section id="settings"><h2>Settings</h2>${settingsForm}</section>
<section id="children"><h2>Children (${d.children.length})</h2><table>${childRows}</table>
<form method="post" action="/admin/children" class="row" style="margin-top:10px"><b>Add child</b>
<input type="text" name="code" placeholder="CW-026" required size="7"><input type="text" name="firstName" placeholder="First name" required>
<input type="number" name="age" placeholder="age" min="0" max="18" required style="width:4em"><input type="text" name="wishBg" placeholder="Wish (BG)" required>
<button class="secondary">Add</button></form></section>
</main></body></html>`;
}

/** Applies an admin form POST. Returns the section to jump back to. */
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
      maxClaimsPerDonor: Math.max(1, num('maxClaimsPerDonor', d.settings.maxClaimsPerDonor)),
      confirmWindowHours: Math.max(1, num('confirmWindowHours', d.settings.confirmWindowHours)),
      reminderDaysBeforeDeadline: num('reminderDaysBeforeDeadline', d.settings.reminderDaysBeforeDeadline),
      handoffModes: (form.getAll('handoffModes') as HandoffMode[]).filter((m) => HANDOFF_MODES.includes(m)),
      smsEnabled: bool('smsEnabled'),
      giftBudgetHint: str('giftBudgetHint'),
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
    store.save();
    return 'settings';
  }

  if (path === '/admin/children') {
    const code = str('code').toUpperCase();
    if (/^[A-Z]{2,4}-\d{3,4}$/.test(code) && !d.children.some((c) => c.code === code)) {
      d.children.push({
        code,
        firstName: str('firstName'),
        age: num('age', 0),
        category: 'other',
        wish: { bg: str('wishBg') },
        published: false,
        guardianConsent: false,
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
      child.age = num('age', child.age);
      const cat = str('category') as Category;
      if (CATEGORIES.includes(cat)) child.category = cat;
      child.wish = { bg: str('wishBg') || child.wish.bg, mk: str('wishMk') || undefined, en: str('wishEn') || undefined };
      child.published = bool('published');
      child.guardianConsent = bool('guardianConsent');
      store.save();
    }
    return 'children';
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
