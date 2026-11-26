import type { Catalog, EmailData } from './types';
import { asSentence } from './util';

// Draft translation — needs review by a native Macedonian speaker before launch.

const budget = (d: EmailData) =>
  d.budgetHint
    ? `${asSentence(d.budgetHint)} Ве молиме, само нови играчки и предмети.`
    : 'Ве молиме, само нови играчки и предмети.';

export const mk: Catalog = {
  locale: 'mk-MK',
  siteName: 'Божиќни желби',
  greeting: (name) => `Здраво, ${name}!`,
  signoff: ['Со благодарност,', 'тимот на „Божиќни желби“'],
  footer: (host, email) =>
    `Го добивате овој имејл бидејќи избравте желба на ${host}.` + (email ? ` Прашања: ${email}` : ''),
  budget,
  handoff: (d) => {
    if (d.handoffMode === 'dropoff') return `Ве молиме донесете го подарокот до ${d.deadline} на: ${d.dropoffLocation}.`;
    if (d.handoffMode === 'courier')
      return `Ве молиме испратете го подарокот до ${d.deadline} и внесете го бројот на пратката на страницата за статус.`;
    return `Наш волонтер ќе ви се јави за да договорите кога да го подигне подарокот. Ве молиме подгответе го до ${d.deadline}.`;
  },
  email: {
    reserved: (d) => ({
      subject: `Потврдете го подарокот за ${d.childName}`,
      paragraphs: [
        `Ви благодариме што ја избравте желбата на ${d.childName} (${d.age} год.): „${d.wish}“.`,
        d.organizerApproval
          ? `Ве молиме потврдете ја вашата е-пошта со копчето подолу до ${d.confirmBy}. Потоа организаторите ќе ја прегледаат вашата понуда.`
          : `Желбата е резервирана за вас до ${d.confirmBy}. Потврдете со копчето подолу, инаку ќе се ослободи за друг дарител.`,
      ],
      button: { label: 'Го потврдувам подарокот', url: d.confirmUrl },
      links: [{ label: 'Статус на донацијата', url: d.statusUrl }],
    }),
    pending: (d) => ({
      subject: `Ја добивме вашата понуда за ${d.childName}`,
      paragraphs: [
        `Ви благодариме што сакате да ја исполните желбата на ${d.childName} (${d.age} год.): „${d.wish}“.`,
        'Организаторите го потврдуваат секој дарител лично. Ќе ви пишеме штом вашиот подарок биде потврден.',
        'Ако повеќе луѓе се пријавиле за истото дете, предност има првиот.',
      ],
      button: { label: 'Статус на донацијата', url: d.statusUrl },
    }),
    confirmed: (d) => ({
      subject: `Ви благодариме! Подарокот за ${d.childName} е потврден`,
      paragraphs: [
        `Вие сте дарителот на ${d.childName} (${d.age} год.). Желба: „${d.wish}“.`,
        `Ве молиме напишете на пакувањето: ${d.childName}, ${d.age} год., код ${d.code}.`,
        mk.handoff(d),
        budget(d),
        d.donorCancellation
          ? 'Ако треба да се откажете, можете тоа да го направите на страницата за статус.'
          : 'Ако сепак не можете да го дадете подарокот, ве молиме кажете ни што побрзо.',
      ],
      button: { label: 'Статус на донацијата', url: d.statusUrl },
    }),
    reminder: (d) => ({
      subject: `Потсетник: подарокот за ${d.childName} до ${d.deadline}`,
      paragraphs: [
        `Се приближува рокот – ${d.deadline}.`,
        mk.handoff(d),
        `Не заборавајте да напишете на пакувањето: ${d.childName}, ${d.age} год., код ${d.code}.`,
      ],
      button: { label: 'Статус на донацијата', url: d.statusUrl },
    }),
    shipped: (d) => ({
      subject: `Го добивме бројот на пратката за ${d.childName}`,
      paragraphs: [`Број на пратката: ${d.trackingNumber}. Ќе ви пишеме кога подарокот ќе пристигне кај нас.`],
      button: { label: 'Статус на донацијата', url: d.statusUrl },
    }),
    collected: (d) => ({
      subject: `Подарокот за ${d.childName} е кај нас`,
      paragraphs: [`Ви благодариме! Подарокот веќе е кај волонтерите и наскоро ќе стигне до ${d.childName}.`],
      button: { label: 'Статус на донацијата', url: d.statusUrl },
    }),
    delivered: (d) => ({
      subject: `${d.childName} го доби вашиот подарок 🎁`,
      paragraphs: [
        `Подарокот беше предаден на ${d.childName}.`,
        'Ви благодариме што го направивте Божиќот на едно дете посветол!',
      ],
      button: { label: 'Статус на донацијата', url: d.statusUrl },
    }),
    expired: (d) => ({
      subject: `Резервацијата за ${d.childName} истече`,
      paragraphs: [
        `Не добивме потврда навреме, па желбата на ${d.childName} е ослободена за друг дарител.`,
        'Ако сè уште сакате да помогнете, изберете желба повторно.',
      ],
      button: { label: 'Кон желбите', url: d.wishesUrl },
    }),
    cancelled: (d) => ({
      subject: 'Донацијата е откажана',
      paragraphs: [
        `Донацијата за ${d.childName} е откажана и желбата повторно е слободна.`,
        'Ви благодариме за желбата да помогнете.',
      ],
      button: { label: 'Кон желбите', url: d.wishesUrl },
    }),
    declined: (d) => ({
      subject: `Желбата на ${d.childName} веќе има дарител`,
      paragraphs: [
        `Ви благодариме што сакавте да помогнете! Друг дарител се пријави порано и беше потврден за ${d.childName}.`,
        'Други деца сè уште чекаат дарител. Можете да изберете друга желба.',
      ],
      button: { label: 'Кон желбите', url: d.wishesUrl },
    }),
    links: (d) => ({
      subject: `Вашата врска за донацијата за ${d.childName}`,
      paragraphs: ['Повторно ви ја испраќаме врската до вашата донација.'],
      button:
        d.status === 'reserved'
          ? { label: 'Го потврдувам подарокот', url: d.confirmUrl }
          : { label: 'Статус на донацијата', url: d.statusUrl },
      links: d.status === 'reserved' ? [{ label: 'Статус на донацијата', url: d.statusUrl }] : undefined,
    }),
  },
  sms: {
    confirmed: (name, code) => `Ви благодариме! Подарокот за ${name} (${code}) е потврден.`,
    delivered: (name, code) => `${name} го доби вашиот подарок (${code}). Ви благодариме!`,
  },
};
