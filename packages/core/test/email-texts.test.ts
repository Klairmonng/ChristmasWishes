import { describe, expect, it } from 'vitest';
import {
  createClaim,
  DEFAULT_SETTINGS,
  defaultEmailText,
  EMAIL_KINDS,
  EMAIL_PLACEHOLDER_GUIDE,
  EMAIL_PLACEHOLDERS,
  emailPlaceholderValues,
  LANGS,
  renderEmail,
  resolveSettings,
  unknownPlaceholders,
  validateClaimInput,
  type EmailData,
} from '../src';
import { input, makeDeps } from './helpers';

const data: EmailData = {
  status: 'confirmed',
  donorName: 'Георги',
  childName: 'Мария',
  age: 7,
  wish: 'LEGO комплект',
  code: 'CW-001',
  confirmUrl: 'https://x.org/confirm/#abc',
  statusUrl: 'https://x.org/status/#def',
  wishesUrl: 'https://x.org/wishes/',
  confirmBy: '2 декември, 10:00',
  deadline: '15 декември',
  budgetHint: 'Около €25',
  organizerEmail: 'hi@x.org',
  handoffMode: 'pickup',
  dropoffLocation: 'пл. Македония 1',
  trackingNumber: '123456',
  siteHost: 'x.org',
  organizerApproval: true,
  donorCancellation: false,
};

describe('editable email texts', () => {
  it('the built-in text as a template gives back exactly the built-in email', () => {
    const settings = resolveSettings({ organizerApproval: true, donorCancellation: false });
    for (const lang of LANGS) {
      for (const kind of EMAIL_KINDS) {
        const template = defaultEmailText(kind, lang, settings);
        expect(renderEmail(kind, lang, data, template), `${kind} ${lang}`).toEqual(renderEmail(kind, lang, data));
      }
    }
  });

  it('templates use placeholders, not one donor or child', () => {
    const t = defaultEmailText('confirmed', 'en', DEFAULT_SETTINGS);
    expect(t.subject).toContain('{child}');
    expect(t.body).toContain('{handoff}');
    expect(t.body).toContain('{budget}');
    expect(t.body).toContain('{code}');
    expect(unknownPlaceholders(t.subject + t.body)).toEqual([]);
  });

  it('uses the organizers\' text and keeps the buttons, greeting and footer', () => {
    const custom = { subject: 'Благодарим за {child}!', body: 'Код: {code}.\n\nПредайте до {deadline}.\nНов ред.\n\n{budget}' };
    const e = renderEmail('confirmed', 'bg', data, custom);
    expect(e.subject).toBe('Благодарим за Мария!');
    expect(e.text).toContain('Код: CW-001.\n\nПредайте до 15 декември.\nНов ред.\n\nОколо €25. Моля, само нови играчки и вещи.');
    expect(e.html).toContain('Предайте до 15 декември.<br>Нов ред.');
    expect(e.text).toContain('Здравейте, Георги!');
    expect(e.html).toContain('https://x.org/status/#def'); // the button is still there
  });

  it('escapes HTML typed by organizers and leaves unknown placeholders as typed', () => {
    const e = renderEmail('confirmed', 'en', data, { subject: '', body: '<b>Hi</b> {nope} {child}' });
    expect(e.html).toContain('&lt;b&gt;Hi&lt;/b&gt; {nope} Мария');
    expect(e.subject).toBe(renderEmail('confirmed', 'en', data).subject); // empty subject: built-in one
    expect(unknownPlaceholders('{nope} {child} {nope}')).toEqual(['nope']);
  });

  it('is used when emails are sent, per language', () => {
    const t = makeDeps({
      emailConfirmation: false,
      emailTexts: { 'confirmed.bg': { subject: 'Здравей, {name}', body: 'Нашият текст за {child} ({age}).' } },
    });
    const v = validateClaimInput(input(), t.deps.repo.getSettings());
    if (!v.ok) throw new Error();
    createClaim(t.deps, v.value);
    const mail = t.emails.find((e) => e.kind === 'confirmed')!;
    expect(mail.subject).toBe('Здравей, Георги Петров');
    expect(mail.text).toContain('Нашият текст за Мария (7).');
  });

  it('drops malformed or empty saved texts', () => {
    const s = resolveSettings({
      emailTexts: {
        'confirmed.bg': { subject: ' A ', body: 'B\r\nC' },
        'confirmed.xx': { subject: 'x', body: 'y' },
        'pending.en': { subject: ' ', body: '' },
      },
    });
    expect(s.emailTexts).toEqual({ 'confirmed.bg': { subject: 'A', body: 'B\nC' } });
  });
});

describe('placeholder guide', () => {
  it('documents every placeholder the emails fill in, and nothing else', () => {
    for (const lang of LANGS) {
      expect(Object.keys(emailPlaceholderValues(lang, data)).sort()).toEqual(Object.keys(EMAIL_PLACEHOLDER_GUIDE).sort());
    }
    for (const [key, info] of Object.entries(EMAIL_PLACEHOLDER_GUIDE)) {
      expect(info.meaning, key).not.toBe('');
      expect(EMAIL_PLACEHOLDERS[key]).toBe(info.short);
    }
  });

  it('gives the values a donor would get', () => {
    const bg = emailPlaceholderValues('bg', data);
    expect(bg).toMatchObject({ name: 'Георги', child: 'Мария', age: '7', code: 'CW-001', deadline: '15 декември', tracking: '123456' });
    expect(bg.budget).toContain('Около €25');
    expect(bg.handoff).toContain('15 декември');
  });
});
