export const ERROR_CODES = [
  'validation',
  'campaign_closed',
  'child_not_found',
  'child_taken',
  'donor_limit',
  'already_applied',
  'not_found',
  'expired',
  'not_cancellable',
  'not_allowed',
  'bad_request',
  'bad_signature',
  'stale_request',
  'replayed_request',
  'rate_limited',
  'turnstile_failed',
  'backend_unavailable',
  'internal',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export type FieldErrors = Record<string, 'required' | 'invalid' | 'too_long'>;

export type Result<T> = { ok: true; value: T } | { ok: false; error: ErrorCode; fields?: FieldErrors };

export const ok = <T>(value: T): Result<T> => ({ ok: true, value });
export const err = <T = never>(error: ErrorCode, fields?: FieldErrors): Result<T> =>
  fields ? { ok: false, error, fields } : { ok: false, error };

/** HTTP status the public API uses for each error code. */
export const HTTP_STATUS: Record<ErrorCode, number> = {
  validation: 400,
  bad_request: 400,
  turnstile_failed: 400,
  campaign_closed: 403,
  not_allowed: 403,
  bad_signature: 403,
  stale_request: 403,
  replayed_request: 403,
  child_not_found: 404,
  not_found: 404,
  child_taken: 409,
  donor_limit: 409,
  already_applied: 409,
  not_cancellable: 409,
  expired: 410,
  rate_limited: 429,
  internal: 500,
  backend_unavailable: 503,
};
