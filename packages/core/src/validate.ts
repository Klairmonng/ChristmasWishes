import { err, ok, type FieldErrors, type Result } from './errors';
import { cleanText, normalizeEmail, normalizePhone } from './normalize';
import { COURIERS, HANDOFF_MODES, PICKUP_WINDOWS, isLang, type HandoffMode, type Lang, type Settings } from './types';

export interface ClaimInput {
  childCode: string;
  name: string;
  phone: string;
  email: string;
  handoffMode: HandoffMode;
  municipality: string;
  address: string;
  pickupWindow: string;
  notes: string;
  lang: Lang;
  smsOptIn: boolean;
  consentVersion: string;
  idempotencyKey: string;
}

export type ValidationSettings = Pick<Settings, 'handoffModes' | 'pickupMunicipalities'>;

const CHILD_CODE = /^[A-Z]{2,4}-\d{3,4}$/;
const NAME = /^\p{L}[\p{L}\p{M}\s'’.-]*$/u;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const KEY = /^[A-Za-z0-9-]{8,64}$/;

export const isChildCode = (v: unknown): v is string => typeof v === 'string' && CHILD_CODE.test(v);
export const isToken = (v: unknown): v is string => typeof v === 'string' && /^[a-f0-9]{32,80}$/.test(v);

/** Validates and normalizes a claim form. Used by the Worker (fast feedback) and the backend (authoritative). */
export function validateClaimInput(raw: unknown, settings: ValidationSettings): Result<ClaimInput> {
  if (!raw || typeof raw !== 'object') return err('bad_request');
  const r = raw as Record<string, unknown>;
  const fields: FieldErrors = {};

  const childCode = typeof r.childCode === 'string' ? r.childCode.trim().toUpperCase() : '';
  if (!CHILD_CODE.test(childCode)) fields.childCode = 'invalid';

  const name = cleanText(r.name);
  if (!name) fields.name = 'required';
  else if (name.length > 80) fields.name = 'too_long';
  else if (name.length < 2 || !NAME.test(name)) fields.name = 'invalid';

  const phoneRaw = cleanText(r.phone);
  const phone = phoneRaw ? normalizePhone(phoneRaw) : null;
  if (!phoneRaw) fields.phone = 'required';
  else if (!phone) fields.phone = 'invalid';

  const email = normalizeEmail(cleanText(r.email));
  if (!email) fields.email = 'required';
  else if (email.length > 254) fields.email = 'too_long';
  else if (!EMAIL.test(email)) fields.email = 'invalid';

  const enabled = settings.handoffModes.length ? settings.handoffModes : (['pickup'] as HandoffMode[]);
  const requested = typeof r.handoffMode === 'string' && r.handoffMode ? r.handoffMode : enabled[0];
  const handoffMode = (HANDOFF_MODES as readonly string[]).includes(requested as string)
    ? (requested as HandoffMode)
    : undefined;
  if (!handoffMode || !enabled.includes(handoffMode)) fields.handoffMode = 'invalid';

  let municipality = cleanText(r.municipality);
  let address = cleanText(r.address);
  let pickupWindow = cleanText(r.pickupWindow);
  if (handoffMode === 'pickup') {
    if (!municipality) fields.municipality = 'required';
    else if (!settings.pickupMunicipalities.includes(municipality)) fields.municipality = 'invalid';
    if (!address) fields.address = 'required';
    else if (address.length > 200) fields.address = 'too_long';
    else if (address.length < 5) fields.address = 'invalid';
    if (!pickupWindow) fields.pickupWindow = 'required';
    else if (!(PICKUP_WINDOWS as readonly string[]).includes(pickupWindow)) fields.pickupWindow = 'invalid';
  } else {
    // Address is only collected when organizers pick the gift up (data minimization).
    municipality = '';
    address = '';
    pickupWindow = '';
  }

  const notes = cleanText(r.notes, true);
  if (notes.length > 500) fields.notes = 'too_long';

  const lang = isLang(r.lang) ? r.lang : 'bg';
  const smsOptIn = r.smsOptIn === true;

  if (r.consent !== true) fields.consent = 'required';
  const consentVersion = typeof r.consentVersion === 'string' ? r.consentVersion.trim() : '';
  if (!consentVersion || consentVersion.length > 20) fields.consentVersion = 'invalid';

  const idempotencyKey = typeof r.idempotencyKey === 'string' ? r.idempotencyKey : '';
  if (!KEY.test(idempotencyKey)) fields.idempotencyKey = 'invalid';

  if (Object.keys(fields).length > 0) return err('validation', fields);
  return ok({
    childCode,
    name,
    phone: phone as string,
    email,
    handoffMode: handoffMode as HandoffMode,
    municipality,
    address,
    pickupWindow,
    notes,
    lang,
    smsOptIn,
    consentVersion,
    idempotencyKey,
  });
}

export interface TrackingInput {
  courier: string;
  trackingNumber: string;
}

export function validateTracking(raw: unknown): Result<TrackingInput> {
  const r = (raw ?? {}) as Record<string, unknown>;
  const fields: FieldErrors = {};
  const courier = typeof r.courier === 'string' ? r.courier : '';
  if (!(COURIERS as readonly string[]).includes(courier)) fields.courier = 'invalid';
  const trackingNumber = cleanText(r.trackingNumber).replace(/\s/g, '');
  if (!trackingNumber) fields.trackingNumber = 'required';
  else if (!/^[A-Za-z0-9-]{5,30}$/.test(trackingNumber)) fields.trackingNumber = 'invalid';
  if (Object.keys(fields).length) return err('validation', fields);
  return ok({ courier, trackingNumber });
}
