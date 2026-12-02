import type { ClaimStatus, HandoffMode } from '../types';

export interface EmailData {
  status: ClaimStatus;
  donorName: string;
  childName: string;
  age: number;
  wish: string;
  code: string;
  confirmUrl: string;
  statusUrl: string;
  wishesUrl: string;
  /** Formatted date + time */
  confirmBy: string;
  /** Formatted date */
  deadline: string;
  /** Organizers' budget text in the donor's language; empty when switched off. */
  budgetHint: string;
  organizerEmail: string;
  handoffMode: HandoffMode;
  dropoffLocation: string;
  trackingNumber: string;
  siteHost: string;
  /** Organizers approve each offer by hand. */
  organizerApproval: boolean;
  /** Donors may cancel online from their status page. */
  donorCancellation: boolean;
}

export interface EmailContent {
  subject: string;
  paragraphs: string[];
  button?: { label: string; url: string };
  links?: { label: string; url: string }[];
}

export const EMAIL_KINDS = [
  'reserved',
  'pending',
  'confirmed',
  'reminder',
  'shipped',
  'collected',
  'delivered',
  'expired',
  'cancelled',
  'declined',
  'links',
] as const;
export type EmailKind = (typeof EMAIL_KINDS)[number];

export interface Catalog {
  locale: string;
  siteName: string;
  greeting(name: string): string;
  signoff: string[];
  footer(siteHost: string, organizerEmail: string): string;
  /** What the donor does next, depending on how the gift reaches the organizers. */
  handoff(d: EmailData): string;
  /** The budget hint (if on) plus "new items only". */
  budget(d: EmailData): string;
  email: Record<EmailKind, (d: EmailData) => EmailContent>;
  /** Each SMS must fit one Cyrillic segment (70 characters). */
  sms: {
    confirmed(name: string, code: string): string;
    delivered(name: string, code: string): string;
  };
}
