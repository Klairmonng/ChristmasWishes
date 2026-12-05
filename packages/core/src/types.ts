export const LANGS = ['bg', 'mk', 'en'] as const;
export type Lang = (typeof LANGS)[number];

export const CLAIM_STATUSES = [
  'reserved',
  'pending',
  'confirmed',
  'shipped',
  'collected',
  'delivered',
  'cancelled',
  'expired',
  'declined',
] as const;
export type ClaimStatus = (typeof CLAIM_STATUSES)[number];

/**
 * reserved: waiting for the donor to press the link in the email.
 * pending: waiting for an organizer to approve the offer (several donors may wait for one child).
 */
export const WAITING_STATUSES: readonly ClaimStatus[] = ['reserved', 'pending'];
/** The child has its donor while one of its claims is in these statuses. */
export const HOLDING_STATUSES: readonly ClaimStatus[] = ['confirmed', 'shipped', 'collected', 'delivered'];
/** Claims that count toward the per-donor limit. */
export const ACTIVE_STATUSES: readonly ClaimStatus[] = [...WAITING_STATUSES, ...HOLDING_STATUSES];
/** Final statuses. The donor's data is deleted once they are notified. */
export const ENDED_STATUSES: readonly ClaimStatus[] = ['cancelled', 'expired', 'declined'];
/** Donors may cancel online only in these statuses. */
export const CANCELLABLE_STATUSES: readonly ClaimStatus[] = ['reserved', 'pending', 'confirmed'];

/** Donor form fields organizers can switch on or off. Name and consent are always required. */
export const FORM_FIELDS = ['phone', 'email', 'municipality', 'address', 'pickupWindow', 'notes'] as const;
export type FormField = (typeof FORM_FIELDS)[number];
export const FIELD_MODES = ['required', 'optional', 'off'] as const;
export type FieldMode = (typeof FIELD_MODES)[number];
export type FormFields = Record<FormField, FieldMode>;

export const HANDOFF_MODES = ['pickup', 'dropoff', 'courier'] as const;
export type HandoffMode = (typeof HANDOFF_MODES)[number];

export const CATEGORIES = ['toy', 'book', 'creative', 'sport', 'clothing', 'other'] as const;
export type Category = (typeof CATEGORIES)[number];

export const PICKUP_WINDOWS = ['weekday_evenings', 'weekend', 'any'] as const;
export type PickupWindow = (typeof PICKUP_WINDOWS)[number];

export const COURIERS = ['speedy', 'econt'] as const;
export type Courier = (typeof COURIERS)[number];

export interface Localized {
  bg: string;
  mk?: string;
  en?: string;
}

export interface Child {
  code: string;
  firstName: string;
  firstNameLatin?: string;
  age: number;
  category: Category;
  wish: Localized;
  published: boolean;
  guardianConsent: boolean;
  /** Where organizers deliver the gift. Internal only, never shown on the site. */
  address?: string;
  internalNotes?: string;
}

export interface Claim {
  id: string;
  createdAt: string;
  childCode: string;
  status: ClaimStatus;
  handoffMode: HandoffMode;
  donorName: string;
  phone: string;
  email: string;
  municipality: string;
  address: string;
  pickupWindow: string;
  donorNotes: string;
  lang: Lang;
  smsOptIn: boolean;
  consentAt: string;
  consentVersion: string;
  statusToken: string;
  confirmToken: string;
  idempotencyKey: string;
  /** Empty when the claim skipped email confirmation. */
  expiresAt: string;
  pendingAt?: string;
  confirmedAt?: string;
  shippedAt?: string;
  collectedAt?: string;
  deliveredAt?: string;
  cancelledAt?: string;
  expiredAt?: string;
  declinedAt?: string;
  courier?: string;
  trackingNumber?: string;
  lastNotifiedStatus?: ClaimStatus;
  notifyAttempts: number;
  reminderSentAt?: string;
  resendLinks: boolean;
  organizerNotes?: string;
  anonymizedAt?: string;
}

export interface Settings {
  campaignOpen: boolean;
  /** YYYY-MM-DD */
  deadline: string;
  /** Most children one donor may take at once. 0 means no limit. */
  maxClaimsPerDonor: number;
  /** Donors may cancel online from their status page. Off: they write to the organizers instead. */
  donorCancellation: boolean;
  /** Donors confirm with a link in an email. Off: the offer goes straight to the next step. */
  emailConfirmation: boolean;
  confirmWindowHours: number;
  /** Organizers approve every offer by hand. Several donors may offer for one child meanwhile. */
  organizerApproval: boolean;
  /** Which donor form fields are shown and whether they must be filled in. */
  fields: FormFields;
  /** Prefix for new child codes, e.g. CW gives CW-001, CW-002, ... */
  childCodePrefix: string;
  /** Highest age organizers can enter for a child (participants may be young people or adults too). */
  maxAge: number;
  reminderDaysBeforeDeadline: number;
  handoffModes: HandoffMode[];
  pickupMunicipalities: string[];
  dropoffLocation: Localized;
  smsEnabled: boolean;
  /** Show the gift budget hint on the form, in the FAQ and in the confirmation email. */
  giftBudgetHintEnabled: boolean;
  /** The budget hint exactly as donors see it, written by organizers (MK/EN fall back to BG). */
  giftBudgetHint: Localized;
  /** Addresses organizers pick from when adding a child. Internal only; cleared on the deletion date. */
  childAddresses: string[];
  /** Organizers' own email texts, keyed by `emailTextKey(kind, lang)`. Missing keys use the built-in text. */
  emailTexts: Record<string, EmailText>;
  /** YYYY-MM-DD */
  dataDeletionDate: string;
  organizerName: string;
  organizerPublicEmail: string;
  organizerAlertEmail: string;
}

/** An email text written by organizers. Placeholders like {child} are filled in when the email is sent. */
export interface EmailText {
  subject: string;
  /** Plain text; a blank line starts a new paragraph. */
  body: string;
}

export const emailTextKey = (kind: string, lang: Lang) => `${kind}.${lang}`;

export interface LogEntry {
  at: string;
  level: 'info' | 'warn' | 'error';
  event: string;
  claimId?: string;
  detail?: string;
}

export const STATUS_TIMESTAMP: Record<ClaimStatus, keyof Claim> = {
  reserved: 'createdAt',
  pending: 'pendingAt',
  confirmed: 'confirmedAt',
  shipped: 'shippedAt',
  collected: 'collectedAt',
  delivered: 'deliveredAt',
  cancelled: 'cancelledAt',
  expired: 'expiredAt',
  declined: 'declinedAt',
};

export const isLang = (v: unknown): v is Lang => typeof v === 'string' && (LANGS as readonly string[]).includes(v);
export const isStatus = (v: unknown): v is ClaimStatus =>
  typeof v === 'string' && (CLAIM_STATUSES as readonly string[]).includes(v);
