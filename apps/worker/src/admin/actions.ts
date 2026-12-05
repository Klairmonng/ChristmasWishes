import {
  CATEGORIES,
  CLAIM_STATUSES,
  defaultEmailText,
  EMAIL_KINDS,
  emailTextKey,
  FIELD_MODES,
  FORM_FIELDS,
  HANDOFF_MODES,
  isChildCode,
  isEmail,
  isWaiting,
  LANGS,
  nextChildCode,
  normalizeEmail,
  resolveSettings,
  type Category,
  type ClaimStatus,
  type EmailKind,
  type FieldMode,
  type FormField,
  type HandoffMode,
  type Settings,
  clampAge,
  MIN_AGE,
} from '@cw/core';
import type { StoreCore } from '../store/core';

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Only addresses from the list (or the one already saved) are accepted, like a dropdown in the Sheet. */
function pickAddress(value: string, list: string[], current?: string): string | undefined {
  if (!value) return undefined;
  return list.includes(value) || value === current ? value : current;
}

/**
 * Applies an admin form POST inside the store. Returns the tab to go back to (see `ADMIN_TABS` in page.ts).
 * Changes to claims work like an organizer editing the Sheet: the job fills in times and sends emails.
 */
export function applyAdminAction(core: StoreCore, path: string, form: URLSearchParams, identity: string): string {
  const { repo, deps } = core;
  const bool = (k: string) => form.has(k);
  const num = (k: string, fallback: number) => {
    const raw = form.get(k);
    const n = Number(raw);
    return raw !== null && raw.trim() !== '' && Number.isFinite(n) && n >= 0 ? n : fallback;
  };
  // Length limits keep one mistyped paste from filling the store or the public children list.
  const str = (k: string, max = 500) => (form.get(k) ?? '').trim().slice(0, max);
  const at = () => new Date(core.now()).toISOString();
  const audit = (event: string, detail: string, claimId?: string) =>
    repo.log({ at: at(), level: 'info', event, detail: `${detail} (${identity})`.slice(0, 200), ...(claimId ? { claimId } : {}) });

  if (path === '/admin/settings') {
    const s = repo.getSettings();
    const handoffModes = (form.getAll('handoffModes') as HandoffMode[]).filter((m) => HANDOFF_MODES.includes(m));
    const lines = (k: string) =>
      (form.get(k) ?? '')
        .split(/\r?\n/)
        .map((x) => x.trim().slice(0, 200))
        .filter(Boolean)
        .slice(0, 500);
    const next: Partial<Settings> = {
      campaignOpen: bool('campaignOpen'),
      deadline: DATE.test(str('deadline')) ? str('deadline') : s.deadline,
      maxClaimsPerDonor: num('maxClaimsPerDonor', s.maxClaimsPerDonor),
      donorCancellation: bool('donorCancellation'),
      emailConfirmation: bool('emailConfirmation'),
      confirmWindowHours: Math.max(1, num('confirmWindowHours', s.confirmWindowHours)),
      organizerApproval: bool('organizerApproval'),
      childCodePrefix: str('childCodePrefix') || s.childCodePrefix,
      fields: Object.fromEntries(
        FORM_FIELDS.map((f) => {
          const m = str(`field_${f}`) as FieldMode;
          return [f, FIELD_MODES.includes(m) ? m : s.fields[f]];
        }),
      ) as Record<FormField, FieldMode>,
      maxAge: num('maxAge', s.maxAge),
      reminderDaysBeforeDeadline: num('reminderDaysBeforeDeadline', s.reminderDaysBeforeDeadline),
      handoffModes: handoffModes.length ? handoffModes : ['pickup'],
      smsEnabled: bool('smsEnabled'),
      giftBudgetHintEnabled: bool('giftBudgetHintEnabled'),
      giftBudgetHint: { bg: str('budgetBg'), mk: str('budgetMk'), en: str('budgetEn') },
      childAddresses: lines('childAddresses'),
      dataDeletionDate: DATE.test(str('dataDeletionDate')) ? str('dataDeletionDate') : s.dataDeletionDate,
      organizerName: str('organizerName'),
      organizerPublicEmail: str('organizerPublicEmail'),
      organizerAlertEmail: str('organizerAlertEmail'),
      dropoffLocation: { bg: str('dropoffBg'), mk: str('dropoffMk'), en: str('dropoffEn') },
      pickupMunicipalities: lines('pickupMunicipalities'),
    };
    // Store the values as core reads them (fixed prefix, field combinations and so on).
    const resolved = resolveSettings({ ...s, ...next });
    repo.updateSettings(Object.fromEntries(Object.keys(next).map((k) => [k, resolved[k as keyof Settings]])));
    audit('settings_changed', 'settings saved');
    core.runJob();
    return 'settings';
  }

  if (path === '/admin/children') {
    const s = repo.getSettings();
    const children = repo.listChildren();
    const typed = str('code').toUpperCase();
    // An empty, invalid or already used code gets the next free number for the prefix.
    const code =
      isChildCode(typed) && !children.some((c) => c.code === typed) ? typed : nextChildCode(children, s.childCodePrefix);
    const category = str('category') as Category;
    if (str('firstName') && str('wishBg')) {
      repo.insertChild({
        code,
        firstName: str('firstName'),
        firstNameLatin: str('firstNameLatin') || undefined,
        age: clampAge(num('age', MIN_AGE), s),
        category: CATEGORIES.includes(category) ? category : 'other',
        wish: { bg: str('wishBg'), mk: str('wishMk') || undefined, en: str('wishEn') || undefined },
        address: pickAddress(str('address'), s.childAddresses),
        published: bool('published'),
        guardianConsent: bool('guardianConsent'),
      });
      audit('child_added', code);
    }
    return 'children';
  }

  const childMatch = path.match(/^\/admin\/children\/([A-Z0-9-]+)$/);
  if (childMatch) {
    const child = repo.listChildren().find((c) => c.code === childMatch[1]);
    if (child) {
      const cat = str('category') as Category;
      repo.updateChild(child.code, {
        firstName: str('firstName') || child.firstName,
        firstNameLatin: str('firstNameLatin') || undefined,
        age: clampAge(num('age', child.age), repo.getSettings()),
        category: CATEGORIES.includes(cat) ? cat : child.category,
        wish: { bg: str('wishBg') || child.wish.bg, mk: str('wishMk') || undefined, en: str('wishEn') || undefined },
        address: pickAddress(str('address'), repo.getSettings().childAddresses, child.address),
        published: bool('published'),
        guardianConsent: bool('guardianConsent'),
      });
      audit('child_changed', child.code);
    }
    return 'children';
  }

  const actionMatch = path.match(/^\/admin\/claims\/([A-Za-z0-9-]+)\/(approve|decline)$/);
  if (actionMatch) {
    const claim = repo.listClaims().find((c) => c.id === actionMatch[1]);
    if (claim && isWaiting(claim)) {
      const status: ClaimStatus = actionMatch[2] === 'approve' ? 'confirmed' : 'declined';
      repo.updateClaim(claim.id, { status });
      audit('claim_status_by_admin', status, claim.id);
      core.runJob();
    }
    return 'queue';
  }

  const claimMatch = path.match(/^\/admin\/claims\/([A-Za-z0-9-]+)$/);
  if (claimMatch) {
    const claim = repo.listClaims().find((c) => c.id === claimMatch[1]);
    if (claim) {
      const status = str('status') as ClaimStatus;
      // A corrected donor address: the links go out again to it. Empty or invalid keeps the old one.
      const email = normalizeEmail(str('email', 300));
      const newEmail = !claim.anonymizedAt && isEmail(email) && email !== claim.email ? email : undefined;
      const patch = {
        ...(CLAIM_STATUSES.includes(status) ? { status } : {}),
        organizerNotes: str('organizerNotes').slice(0, 500),
        ...(newEmail ? { email: newEmail } : {}),
        ...(bool('resendLinks') || newEmail ? { resendLinks: true } : {}),
      };
      repo.updateClaim(claim.id, patch);
      if (patch.status && patch.status !== claim.status) audit('claim_status_by_admin', patch.status, claim.id);
      if (newEmail) audit('claim_email_by_admin', 'donor email corrected, links sent again', claim.id);
      core.runJob();
    }
    return 'claims';
  }

  const emailMatch = path.match(/^\/admin\/emails\/([a-z_]+)$/);
  if (emailMatch && (EMAIL_KINDS as readonly string[]).includes(emailMatch[1]!)) {
    const kind = emailMatch[1] as EmailKind;
    const current = repo.getSettings();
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
      const subject = str(`subject_${lang}`, 200).replace(/\s+/g, ' ');
      const body = (form.get(`body_${lang}`) ?? '').replace(/\r\n?/g, '\n').trim().slice(0, 10_000);
      const text = { subject: subject === builtIn.subject ? '' : subject, body: body === builtIn.body ? '' : body };
      if (text.subject || text.body) texts[key] = text;
      else delete texts[key];
    }
    repo.updateSettings({ emailTexts: resolveSettings({ ...current, emailTexts: texts }).emailTexts });
    audit('email_text_changed', kind);
    return 'emails';
  }

  const retryMatch = path.match(/^\/admin\/outbox\/(\d+)\/retry$/);
  if (retryMatch) {
    if (core.outbox.retry(Number(retryMatch[1]), Date.now())) audit('message_retry', `#${retryMatch[1]}`);
    return 'outbox';
  }

  if (path === '/admin/tick') {
    core.runJob();
    return 'outbox';
  }

  // Local testing only.
  if (core.cfg.localTools && path === '/admin/clock') {
    repo.setMeta('clockOffsetMs', form.has('reset') ? '0' : String(core.clockOffsetMs() + num('add', 0) * 3_600_000));
    core.runJob();
    return 'tools';
  }
  if (core.cfg.localTools && path === '/admin/test-data') {
    core.loadTestData();
    return 'children';
  }
  if (core.cfg.localTools && path === '/admin/delete-all') {
    if (bool('confirm')) core.deleteAllLocalData();
    return 'tools';
  }

  void deps;
  return 'tools';
}
