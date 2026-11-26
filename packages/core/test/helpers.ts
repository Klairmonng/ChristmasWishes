import { randomUUID } from 'node:crypto';
import {
  createMemoryRepo,
  DEFAULT_SETTINGS,
  type Child,
  type Deps,
  type EmailMessage,
  type RepoData,
  type Settings,
  type SmsMessage,
} from '../src';

export const CHILDREN: Child[] = [
  { code: 'CW-001', firstName: 'Мария', age: 7, category: 'toy', wish: { bg: 'LEGO комплект', en: 'A LEGO set' }, published: true, guardianConsent: true, internalNotes: 'secret note' },
  { code: 'CW-002', firstName: 'Иван', age: 5, category: 'book', wish: { bg: 'Книжка с приказки' }, published: true, guardianConsent: true },
  { code: 'CW-003', firstName: 'Ана', age: 10, category: 'sport', wish: { bg: 'Футболна топка' }, published: true, guardianConsent: false },
  { code: 'CW-004', firstName: 'Петър', age: 12, category: 'creative', wish: { bg: 'Комплект за рисуване' }, published: false, guardianConsent: true },
];

export const START = Date.parse('2026-12-01T10:00:00Z');

export function makeDeps(settings: Partial<Settings> = {}) {
  const data: RepoData = {
    settings: {
      ...DEFAULT_SETTINGS,
      // Most tests cover the one-donor-per-child flow; approval tests switch this on.
      organizerApproval: false,
      organizerAlertEmail: 'org@example.org',
      organizerPublicEmail: 'hi@example.org',
      ...settings,
    },
    children: CHILDREN.map((c) => ({ ...c })),
    claims: [],
    log: [],
    meta: {},
  };
  let now = START;
  const emails: EmailMessage[] = [];
  const sms: SmsMessage[] = [];
  const ctl = { failEmail: false, failSms: false };
  const deps: Deps = {
    repo: createMemoryRepo(data),
    lock: { run: (fn) => fn() },
    clock: { now: () => new Date(now) },
    mailer: {
      send(m) {
        if (ctl.failEmail) throw new Error('mail down');
        emails.push(m);
      },
    },
    sms: {
      send(m) {
        if (ctl.failSms) throw new Error('sms down');
        sms.push(m);
      },
    },
    ids: { uuid: () => randomUUID() },
    siteUrl: 'https://wishes.example.org',
  };
  return {
    deps,
    data,
    emails,
    sms,
    ctl,
    advance: (ms: number) => (now += ms),
    setNow: (ms: number) => (now = ms),
  };
}

let seq = 0;
export function input(overrides: Record<string, unknown> = {}) {
  seq++;
  return {
    childCode: 'CW-001',
    name: 'Георги Петров',
    phone: '0888 123 456',
    email: 'Georgi@Example.com',
    municipality: 'Благоевград',
    address: 'ул. Тодор Александров 1',
    pickupWindow: 'weekend',
    notes: '',
    lang: 'bg',
    smsOptIn: true,
    consent: true,
    consentVersion: '2026-11-25',
    idempotencyKey: `key-${seq}-${randomUUID()}`,
    ...overrides,
  };
}

export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;
