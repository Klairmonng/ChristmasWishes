import { FIELD_MODES, FORM_FIELDS, type EmailText, type FormFields, type Localized, type Settings } from './types';

/** The 14 municipalities of Blagoevgrad Province. */
export const BLAGOEVGRAD_MUNICIPALITIES = [
  'Банско',
  'Белица',
  'Благоевград',
  'Гоце Делчев',
  'Гърмен',
  'Кресна',
  'Петрич',
  'Разлог',
  'Сандански',
  'Сатовча',
  'Симитли',
  'Струмяни',
  'Хаджидимово',
  'Якоруда',
];

export const DEFAULT_FIELDS: FormFields = {
  phone: 'required',
  email: 'required',
  municipality: 'required',
  address: 'required',
  pickupWindow: 'required',
  notes: 'optional',
};

/** Lowest age organizers can enter for a child. Fixed, not a setting. */
export const MIN_AGE = 1;
/** Highest age organizers can enter for a child, unless the maxAge setting says otherwise. */
export const DEFAULT_MAX_AGE = 18;
/** Upper bound for the maxAge setting, so a typo can't allow absurd ages. */
export const MAX_AGE_LIMIT = 120;

export const DEFAULT_SETTINGS: Settings = {
  campaignOpen: true,
  deadline: '2026-12-15',
  maxClaimsPerDonor: 0,
  donorCancellation: false,
  emailConfirmation: true,
  confirmWindowHours: 24,
  organizerApproval: true,
  fields: DEFAULT_FIELDS,
  childCodePrefix: 'CW',
  maxAge: DEFAULT_MAX_AGE,
  reminderDaysBeforeDeadline: 3,
  handoffModes: ['pickup'],
  pickupMunicipalities: BLAGOEVGRAD_MUNICIPALITIES,
  dropoffLocation: { bg: '' },
  smsEnabled: true,
  giftBudgetHintEnabled: true,
  giftBudgetHint: { bg: '' },
  childAddresses: [],
  emailTexts: {},
  dataDeletionDate: '2027-01-31',
  organizerName: '',
  organizerPublicEmail: '',
  organizerAlertEmail: '',
};

/** Privacy notice version recorded with each consent. Bump when the notice text changes. */
export const CONSENT_VERSION = '2026-12-05';

const CODE_PREFIX = /^[A-Z][A-Z0-9]{0,5}$/;
export const isCodePrefix = (v: unknown): v is string => typeof v === 'string' && CODE_PREFIX.test(v);

/**
 * Fills in missing settings with defaults and fixes impossible combinations.
 * Settings come from a spreadsheet, so any value may be missing or mistyped.
 */
export function resolveSettings(raw: Partial<Settings>): Settings {
  const s = { ...DEFAULT_SETTINGS, ...raw };
  const fields = { ...DEFAULT_FIELDS };
  for (const f of FORM_FIELDS) {
    const mode = raw.fields?.[f];
    if (mode && (FIELD_MODES as readonly string[]).includes(mode)) fields[f] = mode;
  }
  // Organizers must be able to reach the donor somehow.
  if (fields.phone === 'off' && fields.email === 'off') fields.phone = 'required';
  const prefix = String(s.childCodePrefix ?? '').trim().toUpperCase();
  const limit = Number(s.maxClaimsPerDonor);
  const maxAge = Number(s.maxAge);
  return {
    ...s,
    fields,
    giftBudgetHint: budgetHint(raw.giftBudgetHint),
    childAddresses: lines(raw.childAddresses),
    emailTexts: emailTexts(raw.emailTexts),
    childCodePrefix: isCodePrefix(prefix) ? prefix : DEFAULT_SETTINGS.childCodePrefix,
    maxClaimsPerDonor: Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : 0,
    maxAge: Number.isFinite(maxAge) && maxAge >= MIN_AGE ? Math.min(MAX_AGE_LIMIT, Math.floor(maxAge)) : DEFAULT_MAX_AGE,
  };
}

/** Trimmed, non-empty, unique entries of a list setting. */
function lines(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map((v) => String(v ?? '').trim()).filter(Boolean))];
}

/**
 * The budget hint used to be just a value such as "€20–30" that the site wrapped in a fixed sentence.
 * Old values are turned into those sentences so donors keep seeing the same text.
 */
function budgetHint(value: unknown): Localized {
  if (typeof value === 'string') {
    const v = value.trim();
    if (!v) return { bg: '' };
    return {
      bg: `Ориентировъчна стойност на подаръка: ${v}.`,
      mk: `Ориентациона вредност на подарокот: ${v}.`,
      en: `Suggested gift value: ${v}.`,
    };
  }
  if (value && typeof value === 'object') {
    const o = value as Partial<Localized>;
    return { bg: String(o.bg ?? '').trim(), mk: String(o.mk ?? '').trim(), en: String(o.en ?? '').trim() };
  }
  return { bg: '' };
}

const EMAIL_TEXT_KEY = /^[a-z_]+\.(bg|mk|en)$/;
const MAX_EMAIL_TEXT = 5000;

/** Keeps well-formed, non-empty email texts; line endings become \n. */
function emailTexts(value: unknown): Record<string, EmailText> {
  const out: Record<string, EmailText> = {};
  if (!value || typeof value !== 'object') return out;
  for (const [key, v] of Object.entries(value as Record<string, unknown>)) {
    if (!EMAIL_TEXT_KEY.test(key) || !v || typeof v !== 'object') continue;
    const t = v as Partial<EmailText>;
    const subject = String(t.subject ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);
    const body = String(t.body ?? '').replace(/\r\n?/g, '\n').trim().slice(0, MAX_EMAIL_TEXT);
    if (subject || body) out[key] = { subject, body };
  }
  return out;
}

/** A typed age as a whole number between MIN_AGE and the maxAge setting. */
export const clampAge = (age: number, s: Pick<Settings, 'maxAge'>) =>
  Math.max(MIN_AGE, Math.min(s.maxAge, Math.floor(Number.isFinite(age) ? age : MIN_AGE)));

/** Email confirmation only works when the form asks for an email. */
export const emailConfirmationOn = (s: Settings) => s.emailConfirmation && s.fields.email !== 'off';

/** Next free code for the prefix: one more than the highest number already used with it. */
export function nextChildCode(children: { code: string }[], prefix: string): string {
  const p = prefix.trim().toUpperCase();
  let max = 0;
  for (const c of children) {
    const m = /^(.+)-(\d+)$/.exec(c.code);
    if (m && m[1] === p) max = Math.max(max, Number(m[2]));
  }
  return `${p}-${String(max + 1).padStart(3, '0')}`;
}
