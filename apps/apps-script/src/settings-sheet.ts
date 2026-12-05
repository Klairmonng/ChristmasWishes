import {
  EMAIL_KINDS,
  emailTextKey,
  FORM_FIELDS,
  HANDOFF_MODES,
  isLang,
  type EmailText,
  type FormField,
  type FormFields,
  type HandoffMode,
  type Localized,
  type Settings,
} from '@cw/core';
import { cellBool, cellDate, cellInt, cellText } from './schema';

type Kind = 'bool' | 'int' | 'date' | 'text' | 'list' | 'lines' | 'mode';

/** Settings tab keys for the donor form fields. */
export const FIELD_KEYS: Record<FormField, string> = {
  phone: 'field_phone',
  email: 'field_email',
  municipality: 'field_municipality',
  address: 'field_address',
  pickupWindow: 'field_pickup_window',
  notes: 'field_notes',
};

/** Every Settings key in the order setup writes them, with its type and the note shown to organizers. */
export const SETTING_KEYS: readonly (readonly [key: string, kind: Kind, note: string])[] = [
  ['campaign_open', 'bool', 'Отметнато: сайтът приема нови предложения.'],
  ['deadline', 'date', 'Краен срок за подаръците (ГГГГ-ММ-ДД).'],
  ['max_claims_per_donor', 'int', 'Най-много деца за един дарител. 0 = без ограничение.'],
  ['donor_cancellation', 'bool', 'Дарителите могат сами да се откажат от страницата за статус.'],
  ['email_confirmation', 'bool', 'Дарителят потвърждава с линк в имейл.'],
  ['confirm_window_hours', 'int', 'Часове за натискане на линка в имейла.'],
  ['organizer_approval', 'bool', 'Организаторите одобряват всяко предложение: status = confirmed в Claims.'],
  ...FORM_FIELDS.map((f) => [FIELD_KEYS[f], 'mode', 'required / optional / off'] as const),
  ['child_code_prefix', 'text', 'Начало на кода за нови деца, напр. CW дава CW-001. 1–6 латински букви или цифри.'],
  ['max_age', 'int', 'Най-голямата възраст, която може да се въведе за участник.'],
  ['reminder_days_before_deadline', 'int', 'Колко дни преди крайния срок пращаме напомняне.'],
  ['handoff_modes', 'list', 'pickup, dropoff, courier (разделени със запетая).'],
  ['pickup_municipalities', 'list', 'Общини за взимане на подаръци, разделени със запетая.'],
  ['dropoff_location_bg', 'text', 'Място за оставяне на подаръци (само при dropoff).'],
  ['dropoff_location_mk', 'text', 'Същото на македонски. Празно = BG.'],
  ['dropoff_location_en', 'text', 'Същото на английски. Празно = BG.'],
  ['sms_enabled', 'bool', 'SMS до дарителите, които са се съгласили.'],
  ['gift_budget_hint_enabled', 'bool', 'Показва текста за стойността на подаръка.'],
  ['gift_budget_hint_bg', 'text', 'Текстът за стойността точно както го виждат дарителите.'],
  ['gift_budget_hint_mk', 'text', 'Същото на македонски. Празно = BG.'],
  ['gift_budget_hint_en', 'text', 'Същото на английски. Празно = BG.'],
  [
    'child_addresses',
    'lines',
    'Адреси за падащия списък в Children.address. Един адрес на ред (Ctrl+Enter) или нов ред със същия ключ. Изтриват се на data_deletion_date.',
  ],
  ['data_deletion_date', 'date', 'На тази дата личните данни се изтриват (ГГГГ-ММ-ДД).'],
  ['organizer_name', 'text', 'Име на организатора (за известието за поверителност).'],
  ['organizer_public_email', 'text', 'Имейл за връзка, показан на сайта.'],
  ['organizer_alert_email', 'text', 'Тук идват известия за нови предложения и обобщения на грешки.'],
];

const KIND_OF = new Map(SETTING_KEYS.map(([k, kind]) => [k, kind]));
export const settingKind = (key: string) => KIND_OF.get(key);

export interface SettingRow {
  key: unknown;
  value: unknown;
}

/**
 * Settings tab rows → the settings they set. Empty or unreadable values are left out, so the
 * defaults apply (`resolveSettings` fills them in). A key may repeat; list keys collect every row.
 */
export function parseSettings(rows: SettingRow[]): Partial<Settings> {
  const byKey = new Map<string, unknown[]>();
  for (const r of rows) {
    const key = cellText(r.key).toLowerCase();
    if (!key) continue;
    byKey.set(key, [...(byKey.get(key) ?? []), r.value]);
  }
  const first = (key: string) => byKey.get(key)?.find((v) => cellText(v) !== '' || typeof v === 'boolean');
  const has = (key: string) => first(key) !== undefined;
  const text = (key: string) => cellText(first(key));
  const items = (key: string, separator: RegExp) =>
    (byKey.get(key) ?? []).flatMap((v) => cellText(v).split(separator)).map((s) => s.trim()).filter(Boolean);

  const out: Partial<Settings> = {};
  const bool = (key: string, set: (v: boolean) => void) => {
    const v = cellBool(first(key));
    if (has(key) && v !== undefined) set(v);
  };
  const int = (key: string, set: (v: number) => void) => {
    const v = cellInt(first(key));
    if (v !== undefined) set(v);
  };
  const date = (key: string, set: (v: string) => void) => {
    const v = cellDate(first(key));
    if (v) set(v);
  };

  bool('campaign_open', (v) => (out.campaignOpen = v));
  date('deadline', (v) => (out.deadline = v));
  int('max_claims_per_donor', (v) => (out.maxClaimsPerDonor = v));
  bool('donor_cancellation', (v) => (out.donorCancellation = v));
  bool('email_confirmation', (v) => (out.emailConfirmation = v));
  int('confirm_window_hours', (v) => v > 0 && (out.confirmWindowHours = v));
  bool('organizer_approval', (v) => (out.organizerApproval = v));

  const fields: Partial<FormFields> = {};
  for (const f of FORM_FIELDS) if (has(FIELD_KEYS[f])) fields[f] = text(FIELD_KEYS[f]).toLowerCase() as FormFields[FormField];
  if (Object.keys(fields).length) out.fields = fields as FormFields;

  if (has('child_code_prefix')) out.childCodePrefix = text('child_code_prefix');
  int('max_age', (v) => (out.maxAge = v));
  int('reminder_days_before_deadline', (v) => (out.reminderDaysBeforeDeadline = v));

  const modes = items('handoff_modes', /[\n,;]/)
    .map((m) => m.toLowerCase())
    .filter((m): m is HandoffMode => (HANDOFF_MODES as readonly string[]).includes(m));
  if (modes.length) out.handoffModes = [...new Set(modes)];
  const municipalities = items('pickup_municipalities', /[\n,;]/);
  if (municipalities.length) out.pickupMunicipalities = [...new Set(municipalities)];

  out.dropoffLocation = localizedSetting(text, 'dropoff_location');
  bool('sms_enabled', (v) => (out.smsEnabled = v));
  bool('gift_budget_hint_enabled', (v) => (out.giftBudgetHintEnabled = v));
  out.giftBudgetHint = localizedSetting(text, 'gift_budget_hint');
  // Addresses may contain commas, so only line breaks (or separate rows) split them.
  out.childAddresses = items('child_addresses', /\n/);
  date('data_deletion_date', (v) => (out.dataDeletionDate = v));
  out.organizerName = text('organizer_name');
  out.organizerPublicEmail = text('organizer_public_email');
  out.organizerAlertEmail = text('organizer_alert_email');
  return out;
}

function localizedSetting(text: (key: string) => string, prefix: string): Localized {
  const out: Localized = { bg: text(`${prefix}_bg`) };
  const mk = text(`${prefix}_mk`);
  const en = text(`${prefix}_en`);
  if (mk) out.mk = mk;
  if (en) out.en = en;
  return out;
}

/** Settings → Settings tab values by key. Only keys present in `s` are returned. Email texts live in Messages. */
export function settingsCells(s: Partial<Settings>): Map<string, unknown> {
  const out = new Map<string, unknown>();
  const put = (key: string, v: unknown) => v !== undefined && out.set(key, v);
  put('campaign_open', s.campaignOpen);
  put('deadline', s.deadline);
  put('max_claims_per_donor', s.maxClaimsPerDonor);
  put('donor_cancellation', s.donorCancellation);
  put('email_confirmation', s.emailConfirmation);
  put('confirm_window_hours', s.confirmWindowHours);
  put('organizer_approval', s.organizerApproval);
  if (s.fields) for (const f of FORM_FIELDS) put(FIELD_KEYS[f], s.fields[f]);
  put('child_code_prefix', s.childCodePrefix);
  put('max_age', s.maxAge);
  put('reminder_days_before_deadline', s.reminderDaysBeforeDeadline);
  put('handoff_modes', s.handoffModes?.join(', '));
  put('pickup_municipalities', s.pickupMunicipalities?.join(', '));
  if (s.dropoffLocation) {
    put('dropoff_location_bg', s.dropoffLocation.bg);
    put('dropoff_location_mk', s.dropoffLocation.mk ?? '');
    put('dropoff_location_en', s.dropoffLocation.en ?? '');
  }
  put('sms_enabled', s.smsEnabled);
  put('gift_budget_hint_enabled', s.giftBudgetHintEnabled);
  if (s.giftBudgetHint) {
    put('gift_budget_hint_bg', s.giftBudgetHint.bg);
    put('gift_budget_hint_mk', s.giftBudgetHint.mk ?? '');
    put('gift_budget_hint_en', s.giftBudgetHint.en ?? '');
  }
  put('child_addresses', s.childAddresses?.join('\n'));
  put('data_deletion_date', s.dataDeletionDate);
  put('organizer_name', s.organizerName);
  put('organizer_public_email', s.organizerPublicEmail);
  put('organizer_alert_email', s.organizerAlertEmail);
  return out;
}

export interface MessageRow {
  kind: unknown;
  lang: unknown;
  subject: unknown;
  body: unknown;
}

const KINDS = new Set<string>(EMAIL_KINDS);

/** Messages tab rows → organizers' email texts. Empty cells mean "use the built-in text". */
export function parseMessages(rows: MessageRow[]): Record<string, EmailText> {
  const out: Record<string, EmailText> = {};
  for (const r of rows) {
    const kind = cellText(r.kind).toLowerCase();
    const lang = cellText(r.lang).toLowerCase();
    if (!KINDS.has(kind) || !isLang(lang)) continue;
    const subject = cellText(r.subject);
    const body = cellText(r.body);
    if (subject || body) out[emailTextKey(kind, lang)] = { subject, body };
  }
  return out;
}
