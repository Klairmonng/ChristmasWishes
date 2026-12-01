import type { FormField } from '../types';
import type { Catalog, EmailData } from './types';
import { asSentence } from './util';

const budget = (d: EmailData) =>
  d.budgetHint
    ? `${asSentence(d.budgetHint)} Моля, само нови играчки и вещи.`
    : 'Моля, само нови играчки и вещи.';

export const bg: Catalog = {
  locale: 'bg-BG',
  siteName: 'Коледни желания',
  greeting: (name) => `Здравейте, ${name}!`,
  signoff: ['С благодарност,', 'екипът на „Коледни желания“'],
  footer: (host, email) =>
    `Получавате този имейл, защото избрахте желание в ${host}.` + (email ? ` Въпроси: ${email}` : ''),
  budget,
  handoff: (d) => {
    if (d.handoffMode === 'dropoff') return `Моля, донесете подаръка до ${d.deadline} на: ${d.dropoffLocation}.`;
    if (d.handoffMode === 'courier')
      return `Моля, изпратете подаръка до ${d.deadline} и въведете номера на пратката на страницата за статус.`;
    return `Наш доброволец ще ви се обади, за да уговорите кога да вземе подаръка. Моля, подгответе го до ${d.deadline}.`;
  },
  email: {
    reserved: (d) => ({
      subject: `Потвърдете подаръка за ${d.childName}`,
      paragraphs: [
        `Благодарим, че избрахте желанието на ${d.childName} (${d.age} г.): „${d.wish}“.`,
        d.organizerApproval
          ? `Моля, потвърдете имейла си с бутона по-долу до ${d.confirmBy}. След това организаторите ще прегледат предложението ви.`
          : `Желанието е запазено за вас до ${d.confirmBy}. Потвърдете с бутона по-долу, иначе то ще се освободи за друг дарител.`,
      ],
      button: { label: 'Потвърждавам подаръка', url: d.confirmUrl },
      links: [{ label: 'Статус на дарението', url: d.statusUrl }],
    }),
    pending: (d) => ({
      subject: `Получихме предложението ви за ${d.childName}`,
      paragraphs: [
        `Благодарим, че искате да изпълните желанието на ${d.childName} (${d.age} г.): „${d.wish}“.`,
        'Организаторите потвърждават всеки дарител лично. Ще ви пишем веднага щом подаръкът ви бъде потвърден.',
        'Ако за същото дете са се записали няколко души, предимство има първият.',
      ],
      button: { label: 'Статус на дарението', url: d.statusUrl },
    }),
    confirmed: (d) => ({
      subject: `Благодарим! Подаръкът за ${d.childName} е потвърден`,
      paragraphs: [
        `Вие сте дарителят на ${d.childName} (${d.age} г.). Желание: „${d.wish}“.`,
        `Моля, напишете върху опаковката: ${d.childName}, ${d.age} г., код ${d.code}.`,
        bg.handoff(d),
        budget(d),
        d.donorCancellation
          ? 'Ако се наложи да се откажете, можете да го направите от страницата за статус.'
          : 'Ако все пак не можете да дадете подаръка, моля, кажете ни възможно най-скоро.',
      ],
      button: { label: 'Статус на дарението', url: d.statusUrl },
    }),
    reminder: (d) => ({
      subject: `Напомняне: подаръкът за ${d.childName} до ${d.deadline}`,
      paragraphs: [
        `Наближава крайният срок – ${d.deadline}.`,
        bg.handoff(d),
        `Не забравяйте да напишете върху опаковката: ${d.childName}, ${d.age} г., код ${d.code}.`,
      ],
      button: { label: 'Статус на дарението', url: d.statusUrl },
    }),
    shipped: (d) => ({
      subject: `Получихме номера на пратката за ${d.childName}`,
      paragraphs: [`Номер на пратката: ${d.trackingNumber}. Ще ви пишем, когато подаръкът пристигне при нас.`],
      button: { label: 'Статус на дарението', url: d.statusUrl },
    }),
    collected: (d) => ({
      subject: `Подаръкът за ${d.childName} е при нас`,
      paragraphs: [`Благодарим! Подаръкът вече е при доброволците и скоро ще стигне до ${d.childName}.`],
      button: { label: 'Статус на дарението', url: d.statusUrl },
    }),
    delivered: (d) => ({
      subject: `${d.childName} получи вашия подарък 🎁`,
      paragraphs: [
        `Подаръкът беше предаден на ${d.childName}.`,
        'Благодарим ви, че направихте Коледата на едно дете по-светла!',
      ],
      button: { label: 'Статус на дарението', url: d.statusUrl },
    }),
    expired: (d) => ({
      subject: `Резервацията за ${d.childName} изтече`,
      paragraphs: [
        `Не получихме потвърждение навреме, затова желанието на ${d.childName} е освободено за друг дарител.`,
        'Ако все още искате да помогнете, изберете желание отново.',
      ],
      button: { label: 'Към желанията', url: d.wishesUrl },
    }),
    cancelled: (d) => ({
      subject: 'Дарението е отменено',
      paragraphs: [
        `Дарението за ${d.childName} е отменено и желанието отново е свободно.`,
        'Благодарим ви за желанието да помогнете.',
      ],
      button: { label: 'Към желанията', url: d.wishesUrl },
    }),
    declined: (d) => ({
      subject: `Желанието на ${d.childName} вече има дарител`,
      paragraphs: [
        `Благодарим ви, че искахте да помогнете! Друг дарител се записа по-рано и беше потвърден за ${d.childName}.`,
        'Други деца все още чакат дарител. Изберете друго желание, ако искате.',
      ],
      button: { label: 'Към желанията', url: d.wishesUrl },
    }),
    links: (d) => ({
      subject: `Вашата връзка за дарението за ${d.childName}`,
      paragraphs: ['Изпращаме ви отново връзката към вашето дарение.'],
      button:
        d.status === 'reserved'
          ? { label: 'Потвърждавам подаръка', url: d.confirmUrl }
          : { label: 'Статус на дарението', url: d.statusUrl },
      links: d.status === 'reserved' ? [{ label: 'Статус на дарението', url: d.statusUrl }] : undefined,
    }),
  },
  sms: {
    confirmed: (name, code) => `Благодарим! Подаръкът за ${name} (${code}) е потвърден.`,
    delivered: (name, code) => `${name} получи подаръка ви (${code}). Благодарим от сърце!`,
  },
};

/**
 * Organizer-facing messages (Bulgarian only). Only the "confirmed" alert carries donor data: the name plus the
 * donor form fields switched on in Settings, so organizers can reach the donor; they delete these emails after
 * the campaign.
 */
export const organizer = {
  confirmedSubject: (code: string, child?: { name: string; age: number }) =>
    child ? `Ново потвърдено дарение: ${code} – ${child.name}, ${child.age} г.` : `Ново потвърдено дарение: ${code}`,
  confirmedIntro: (code: string) => `Дарението за ${code} е потвърдено.`,
  confirmedLabels: {
    code: 'Код',
    child: 'Дете',
    wish: 'Желание',
    category: 'Вид подарък',
    handoff: 'Предаване',
    deadline: 'Краен срок',
    address: 'Адрес за доставка',
    notes: 'Вътрешни бележки',
    donor: 'Дарител',
  },
  /** Labels for the donor form fields (Settings → Donor form), in the organizer alert. */
  donorFieldLabels: {
    phone: 'Телефон',
    email: 'Имейл',
    municipality: 'Община',
    address: 'Адрес на дарителя',
    pickupWindow: 'Удобно време за връзка',
    notes: 'Бележка от дарителя',
  } as Record<FormField, string>,
  pickupWindows: {
    weekday_evenings: 'Делнични вечери',
    weekend: 'Събота и неделя',
    any: 'По всяко време',
  } as Record<string, string>,
  childLine: (name: string, age: number) => `${name}, ${age} г.`,
  categories: {
    toy: 'Играчка',
    book: 'Книга',
    creative: 'Творчество',
    sport: 'Спорт',
    clothing: 'Дрехи',
    other: 'Друго',
  } as Record<string, string>,
  handoffModes: {
    pickup: 'Доброволец ще вземе подаръка от дарителя',
    dropoff: 'Дарителят ще го донесе на мястото за събиране',
    courier: 'Дарителят ще го изпрати с куриер',
  } as Record<string, string>,
  confirmedFooter: (deletionDate: string) =>
    'Имейлът съдържа лични данни на дарителя. Използвайте ги само за това дарение и изтрийте имейла след края на кампанията' +
    (deletionDate ? `, най-късно на ${deletionDate}.` : '.'),
  pendingSubject: (code: string) => `Ново предложение за ${code} чака одобрение`,
  pendingBody: (code: string) =>
    `Някой предложи подарък за ${code}. Одобрете го в таблицата: сменете статуса на confirmed. Предложенията са подредени по дата.`,
  digestSubject: (count: number) => `Коледни желания: ${count} грешки за последното денонощие`,
  digestIntro: 'Следните събития се нуждаят от внимание (подробности в раздел Log):',
};
