import { describe, expect, it } from 'vitest';
import {
  CATALOGS,
  EMAIL_KINDS,
  LANGS,
  renderEmail,
  renderOrganizerConfirmed,
  renderSms,
  SMS_MAX,
  type Child,
  type EmailData,
} from '../src';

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

describe('renderOrganizerConfirmed', () => {
  const child: Child = {
    code: 'CW-007',
    firstName: 'Ива <b>',
    age: 9,
    category: 'book',
    wish: { bg: 'Енциклопедия за космоса', en: 'A space encyclopedia' },
    published: true,
    guardianConsent: true,
    address: 'с. Падеш, ул. Първа 3',
    internalNotes: 'Носи размер 134',
  };

  it("lists the child's details in subject, text and html", () => {
    const e = renderOrganizerConfirmed({ childCode: 'CW-007', handoffMode: 'dropoff' }, child, { deadline: '2026-12-15' });
    expect(e.subject).toBe('Ново потвърдено дарение: CW-007 – Ива <b>, 9 г.');
    for (const s of [
      'Код: CW-007',
      'Дете: Ива <b>, 9 г.',
      'Желание: Енциклопедия за космоса',
      'Вид подарък: Книга',
      'Предаване: Дарителят ще го донесе на мястото за събиране',
      'Краен срок: 15 декември',
      'Адрес за доставка: с. Падеш, ул. Първа 3',
      'Вътрешни бележки: Носи размер 134',
    ]) {
      expect(e.text).toContain(s);
    }
    expect(e.html).toContain('Енциклопедия за космоса');
    expect(e.html).toContain('Ива &lt;b&gt;');
    expect(e.html).not.toContain('Ива <b>');
    for (const out of [e.subject, e.html, e.text]) expect(out).not.toMatch(/undefined|NaN|\[object/);
  });

  it('skips empty optional fields and falls back to the code when the child is missing', () => {
    const bare = renderOrganizerConfirmed(
      { childCode: 'CW-007', handoffMode: 'pickup' },
      { ...child, address: '', internalNotes: undefined },
    );
    expect(bare.text).not.toContain('Адрес за доставка');
    expect(bare.text).not.toContain('Вътрешни бележки');
    expect(bare.text).not.toContain('Краен срок');
    expect(bare.text).not.toContain('Дарител:');
    expect(bare.text).not.toContain('Телефон');
    expect(bare.text).not.toContain('най-късно');

    const none = renderOrganizerConfirmed({ childCode: 'CW-999', handoffMode: 'courier' });
    expect(none.subject).toBe('Ново потвърдено дарение: CW-999');
    expect(none.text).toContain('Код: CW-999');
    expect(none.text).toContain('Предаване: Дарителят ще го изпрати с куриер');
    for (const out of [none.subject, none.html, none.text]) expect(out).not.toMatch(/undefined|NaN|\[object/);
  });

  const donor = {
    donorName: 'Георги <i>',
    phone: '+359888123456',
    email: 'g@example.com',
    municipality: 'Благоевград',
    address: 'ул. Тодор Александров 1',
    pickupWindow: 'weekday_evenings',
    donorNotes: 'Звънете след 18 ч.',
  };

  it('lists every donor form field that is on, escaped, with the deletion reminder', () => {
    const e = renderOrganizerConfirmed({ childCode: 'CW-007', handoffMode: 'pickup', ...donor }, child, {
      dataDeletionDate: '2027-01-31',
    });
    for (const s of [
      'Дарител: Георги <i>',
      'Телефон: +359888123456',
      'Имейл: g@example.com',
      'Община: Благоевград',
      'Адрес на дарителя: ул. Тодор Александров 1',
      'Удобно време за връзка: Делнични вечери',
      'Бележка от дарителя: Звънете след 18 ч.',
      'най-късно на 31 януари',
    ]) {
      expect(e.text).toContain(s);
    }
    expect(e.html).toContain('Георги &lt;i&gt;');
    expect(e.html).not.toContain('Георги <i>');
    expect(e.subject).not.toContain('Георги');
  });

  it('leaves out donor fields switched off in Settings, even if old claims still hold them', () => {
    const e = renderOrganizerConfirmed({ childCode: 'CW-007', handoffMode: 'pickup', ...donor }, child, {
      fields: { phone: 'required', email: 'off', municipality: 'off', address: 'off', pickupWindow: 'optional', notes: 'off' },
    });
    expect(e.text).toContain('Дарител: Георги <i>');
    expect(e.text).toContain('Телефон: +359888123456');
    expect(e.text).toContain('Удобно време за връзка: Делнични вечери');
    for (const s of ['g@example.com', 'Благоевград', 'Тодор Александров', 'Звънете']) {
      expect(e.text).not.toContain(s);
      expect(e.html).not.toContain(s);
    }
  });
});
