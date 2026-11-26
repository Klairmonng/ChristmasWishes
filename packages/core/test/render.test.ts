import { describe, expect, it } from 'vitest';
import { CATALOGS, EMAIL_KINDS, LANGS, renderEmail, renderSms, SMS_MAX, type EmailData } from '../src';

const data: EmailData = {
  status: 'confirmed',
  donorName: 'Георги <script>alert(1)</script>',
  childName: 'Мария',
  age: 7,
  wish: 'LEGO комплект',
  code: 'CW-001',
  confirmUrl: 'https://x.org/confirm/#abc',
  statusUrl: 'https://x.org/status/#def',
  wishesUrl: 'https://x.org/wishes/',
  confirmBy: '2 декември, 10:00',
  deadline: '15 декември',
  budgetHint: '€20–30',
  organizerEmail: 'hi@x.org',
  handoffMode: 'pickup',
  dropoffLocation: '',
  trackingNumber: '',
  siteHost: 'x.org',
  organizerApproval: true,
  donorCancellation: true,
};

describe('renderEmail', () => {
  for (const lang of LANGS) {
    for (const kind of EMAIL_KINDS) {
      it(`${lang} ${kind}`, () => {
        const e = renderEmail(kind, lang, data);
        expect(e.subject.length).toBeGreaterThan(5);
        for (const out of [e.subject, e.html, e.text]) {
          expect(out).not.toMatch(/undefined|NaN|\[object/);
        }
        expect(e.html).not.toContain('<script>');
        expect(e.html).toContain('&lt;script&gt;');
      });
    }
  }

  it('every catalog has every email kind', () => {
    for (const lang of LANGS) expect(Object.keys(CATALOGS[lang].email).sort()).toEqual([...EMAIL_KINDS].sort());
  });
});

describe('renderSms', () => {
  for (const lang of LANGS) {
    it(`${lang} fits one segment even with a long name`, () => {
      for (const kind of ['confirmed', 'delivered'] as const) {
        expect(renderSms(kind, lang, 'Мария', 'CW-001').length).toBeLessThanOrEqual(SMS_MAX);
        const long = renderSms(kind, lang, 'Александра-Магдалена', 'CW-1234');
        expect(long.length).toBeLessThanOrEqual(SMS_MAX);
        expect(long).toContain('CW-1234');
      }
    });
  }
});
