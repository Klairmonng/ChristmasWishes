export const LANGS = ['bg', 'mk', 'en'] as const;
export type Lang = (typeof LANGS)[number];

export const CLAIM_STATUSES = [
  'reserved',
  'confirmed',
  'shipped',
  'collected',
  'delivered',
  'cancelled',
  'expired',
] as const;
export type ClaimStatus = (typeof CLAIM_STATUSES)[number];

/** A child is "taken" while it has a claim in one of these statuses. */
export const ACTIVE_STATUSES: readonly ClaimStatus[] = ['reserved', 'confirmed', 'shipped', 'collected', 'delivered'];
/** Donors may cancel online only in these statuses. */
export const CANCELLABLE_STATUSES: readonly ClaimStatus[] = ['reserved', 'confirmed'];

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
  expiresAt: string;
  confirmedAt?: string;
  shippedAt?: string;
  collectedAt?: string;
  deliveredAt?: string;
  cancelledAt?: string;
  expiredAt?: string;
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
  maxClaimsPerDonor: number;
  confirmWindowHours: number;
  reminderDaysBeforeDeadline: number;
  handoffModes: HandoffMode[];
  pickupMunicipalities: string[];
  dropoffLocation: Localized;
  smsEnabled: boolean;
  giftBudgetHint: string;
  /** YYYY-MM-DD */
  dataDeletionDate: string;
  organizerName: string;
  organizerPublicEmail: string;
  organizerAlertEmail: string;
}

export interface LogEntry {
  at: string;
  level: 'info' | 'warn' | 'error';
  event: string;
  claimId?: string;
  detail?: string;
}

export const STATUS_TIMESTAMP: Record<ClaimStatus, keyof Claim> = {
  reserved: 'createdAt',
  confirmed: 'confirmedAt',
  shipped: 'shippedAt',
  collected: 'collectedAt',
  delivered: 'deliveredAt',
  cancelled: 'cancelledAt',
  expired: 'expiredAt',
};

export const isLang = (v: unknown): v is Lang => typeof v === 'string' && (LANGS as readonly string[]).includes(v);
export const isStatus = (v: unknown): v is ClaimStatus =>
  typeof v === 'string' && (CLAIM_STATUSES as readonly string[]).includes(v);
