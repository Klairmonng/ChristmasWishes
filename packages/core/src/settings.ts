import { FIELD_MODES, FORM_FIELDS, type FormFields, type Settings } from './types';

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
  reminderDaysBeforeDeadline: 3,
  handoffModes: ['pickup'],
  pickupMunicipalities: BLAGOEVGRAD_MUNICIPALITIES,
  dropoffLocation: { bg: '' },
  smsEnabled: true,
  giftBudgetHint: '',
  dataDeletionDate: '2027-01-31',
  organizerName: '',
  organizerPublicEmail: '',
  organizerAlertEmail: '',
};

/** Privacy notice version recorded with each consent. Bump when the notice text changes. */
export const CONSENT_VERSION = '2026-11-26';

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
  return {
    ...s,
    fields,
    childCodePrefix: isCodePrefix(prefix) ? prefix : DEFAULT_SETTINGS.childCodePrefix,
    maxClaimsPerDonor: Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : 0,
  };
}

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
