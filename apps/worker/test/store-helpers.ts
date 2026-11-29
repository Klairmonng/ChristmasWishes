import type { AdminStore } from '../src/admin/handler';
import { applyAdminAction } from '../src/admin/actions';
import { StoreCore, type StoreConfig } from '../src/store/core';
import type { SendConfig } from '../src/store/senders';
import { nodeSql } from './node-sql';

export const SEND: SendConfig = {
  emailProvider: 'brevo',
  brevoApiKey: 'test-brevo-key',
  emailFrom: 'noreply@example.org',
  emailFromName: 'Christmas Wishes',
  emailReplyTo: '',
  emailAllowlist: [],
  smsProvider: '',
  smsSender: '',
};

/**
 * A store on an in-memory SQLite database and a clock the test controls, with the local test children
 * unless `seed` is false.
 */
export function newCore(over: Partial<StoreConfig> = {}, send: Partial<SendConfig> = {}, { seed = true } = {}) {
  const clock = { now: Date.UTC(2026, 11, 1, 9, 0, 0) };
  const sql = nodeSql();
  const core = new StoreCore(
    sql,
    { environment: 'production', siteUrl: 'https://wishes.example.org', localTools: false, ...over, send: { ...SEND, ...send } },
    () => clock.now,
  );
  if (seed) core.loadTestData();
  return { core, sql, clock };
}

let n = 0;
/** A valid donor offer for the public API. */
export function offerPayload(core: StoreCore, over: Record<string, unknown> = {}) {
  n++;
  return {
    childCode: core.repo.listChildren()[0]!.code,
    name: 'Test Donor',
    // A different donor each time: the same phone or email counts as the same donor.
    phone: `08881${String(n).padStart(5, '0')}`,
    email: `donor${n}@example.org`,
    handoffMode: 'pickup',
    municipality: core.repo.getSettings().pickupMunicipalities[0],
    address: 'ул. Тестова 10, Благоевград',
    pickupWindow: 'any',
    idempotencyKey: `key-${n}-${'x'.repeat(10)}`,
    notes: '',
    lang: 'bg',
    consent: true,
    consentVersion: 'v1',
    ...over,
  };
}

/** The admin side of the Durable Object (`WishesStore`) without the Durable Object runtime. */
export function adminStore(core: StoreCore): AdminStore {
  return {
    adminSnapshot: (identity, exported) => core.snapshot(identity, exported),
    async adminAction(identity, csrf, path, form) {
      if (!(await core.checkCsrf(identity, csrf))) return { ok: false, error: 'csrf' };
      return { ok: true, section: applyAdminAction(core, path, new URLSearchParams(form), identity) };
    },
    emailPreview: async (kind, lang) => core.emailPreview(kind, lang),
    outboxContent: async (id) => core.outboxContent(id),
  };
}
