import { childState, sheetSafe, waitingFor, isHolding, type Claim } from '@cw/core';
import type { AdminSnapshot } from '../store/core';

/** One CSV cell: formula characters are neutralized (like Sheet writes), quotes doubled. */
function cell(v: unknown): string {
  const s = sheetSafe(v === undefined || v === null ? '' : String(v));
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** UTF-8 with a BOM so Excel shows Cyrillic correctly. */
const csv = (rows: unknown[][]) => '﻿' + rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';

export function childrenCsv(snap: AdminSnapshot): string {
  const head = ['code', 'first_name', 'first_name_latin', 'age', 'category', 'wish_bg', 'wish_mk', 'wish_en', 'published',
    'guardian_consent', 'address', 'state', 'waiting_offers', 'claim_id', 'claim_status', 'donor_name', 'donor_phone',
    'donor_email', 'handoff'];
  const rows = snap.children.map((c) => {
    const donor: Claim | undefined = snap.claims.find((k) => k.childCode === c.code && isHolding(k));
    return [c.code, c.firstName, c.firstNameLatin, c.age, c.category, c.wish.bg, c.wish.mk, c.wish.en, c.published ? 'yes' : 'no',
      c.guardianConsent ? 'yes' : 'no', c.address, childState(snap.claims, c.code, snap.settings.organizerApproval),
      waitingFor(snap.claims, c.code).length, donor?.id, donor?.status, donor?.donorName, donor?.phone, donor?.email,
      donor?.handoffMode];
  });
  return csv([head, ...rows]);
}

/** Every claim field except the secret tokens, which would let anyone act as the donor. */
const CLAIM_COLUMNS: (keyof Claim)[] = ['id', 'createdAt', 'childCode', 'status', 'handoffMode', 'donorName', 'phone', 'email',
  'municipality', 'address', 'pickupWindow', 'donorNotes', 'lang', 'smsOptIn', 'consentAt', 'consentVersion', 'expiresAt',
  'pendingAt', 'confirmedAt', 'shippedAt', 'collectedAt', 'deliveredAt', 'cancelledAt', 'expiredAt', 'declinedAt', 'courier',
  'trackingNumber', 'lastNotifiedStatus', 'reminderSentAt', 'organizerNotes', 'anonymizedAt'];

export function claimsCsv(snap: AdminSnapshot): string {
  const names = new Map(snap.children.map((c) => [c.code, c.firstName]));
  // Delivery problems Brevo reported for the donor's address, e.g. "hard_bounce confirmed".
  const bounces = new Map<string, string[]>();
  for (const b of snap.bounces ?? []) bounces.set(b.email, [...(bounces.get(b.email) ?? []), `${b.event} ${b.kind}`.trim()]);
  const head = [...CLAIM_COLUMNS.map((k) => k.replace(/[A-Z]/g, (m) => `_${m.toLowerCase()}`)), 'child_first_name', 'email_not_delivered'];
  const rows = snap.claims.map((c) => [
    ...CLAIM_COLUMNS.map((k) => (typeof c[k] === 'boolean' ? (c[k] ? 'yes' : 'no') : c[k])),
    names.get(c.childCode),
    (c.email ? bounces.get(c.email.trim().toLowerCase()) : undefined)?.join('; '),
  ]);
  return csv([head, ...rows]);
}
