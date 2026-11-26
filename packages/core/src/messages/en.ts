import type { Catalog, EmailData } from './types';
import { asSentence } from './util';

const budget = (d: EmailData) =>
  d.budgetHint
    ? `${asSentence(d.budgetHint)} New toys and items only, please.`
    : 'New toys and items only, please.';

export const en: Catalog = {
  locale: 'en-GB',
  siteName: 'Christmas Wishes',
  greeting: (name) => `Hello ${name},`,
  signoff: ['With thanks,', 'the Christmas Wishes team'],
  footer: (host, email) =>
    `You're receiving this email because you chose a wish on ${host}.` + (email ? ` Questions: ${email}` : ''),
  budget,
  handoff: (d) => {
    if (d.handoffMode === 'dropoff') return `Please bring the gift by ${d.deadline} to: ${d.dropoffLocation}.`;
    if (d.handoffMode === 'courier')
      return `Please send the gift by ${d.deadline} and enter the tracking number on your status page.`;
    return `One of our volunteers will call you to arrange picking up the gift. Please have it ready by ${d.deadline}.`;
  },
  email: {
    reserved: (d) => ({
      subject: `Please confirm your gift for ${d.childName}`,
      paragraphs: [
        `Thank you for choosing ${d.childName}'s wish (age ${d.age}): "${d.wish}".`,
        d.organizerApproval
          ? `Please confirm your email with the button below by ${d.confirmBy}. After that, the organizers will review your offer.`
          : `The wish is held for you until ${d.confirmBy}. Confirm with the button below, or it will be released for another donor.`,
      ],
      button: { label: 'Confirm my gift', url: d.confirmUrl },
      links: [{ label: 'Donation status', url: d.statusUrl }],
    }),
    pending: (d) => ({
      subject: `We received your offer for ${d.childName}`,
      paragraphs: [
        `Thank you for offering to make ${d.childName}'s wish come true (age ${d.age}): "${d.wish}".`,
        'The organizers confirm every donor in person. We will email you as soon as your gift is confirmed.',
        'If several people offered for the same child, the first one has priority.',
      ],
      button: { label: 'Donation status', url: d.statusUrl },
    }),
    confirmed: (d) => ({
      subject: `Thank you! Your gift for ${d.childName} is confirmed`,
      paragraphs: [
        `You are ${d.childName}'s donor (age ${d.age}). Wish: "${d.wish}".`,
        `Please write this on the package: ${d.childName}, age ${d.age}, gift code ${d.code}.`,
        en.handoff(d),
        budget(d),
        d.donorCancellation
          ? 'If you need to cancel, you can do so from your status page.'
          : "If you can't give the gift after all, please let us know as soon as possible.",
      ],
      button: { label: 'Donation status', url: d.statusUrl },
    }),
    reminder: (d) => ({
      subject: `Reminder: the gift for ${d.childName} by ${d.deadline}`,
      paragraphs: [`The deadline is coming up: ${d.deadline}.`, en.handoff(d), `Remember to write on the package: ${d.childName}, age ${d.age}, gift code ${d.code}.`],
      button: { label: 'Donation status', url: d.statusUrl },
    }),
    shipped: (d) => ({
      subject: `We got the tracking number for ${d.childName}'s gift`,
      paragraphs: [`Tracking number: ${d.trackingNumber}. We'll email you when the gift reaches us.`],
      button: { label: 'Donation status', url: d.statusUrl },
    }),
    collected: (d) => ({
      subject: `We have the gift for ${d.childName}`,
      paragraphs: [`Thank you! The gift is with our volunteers and will reach ${d.childName} soon.`],
      button: { label: 'Donation status', url: d.statusUrl },
    }),
    delivered: (d) => ({
      subject: `${d.childName} received your gift 🎁`,
      paragraphs: [`Your gift was handed to ${d.childName}.`, 'Thank you for making a child\'s Christmas brighter!'],
      button: { label: 'Donation status', url: d.statusUrl },
    }),
    expired: (d) => ({
      subject: `Your reservation for ${d.childName} expired`,
      paragraphs: [
        `We didn't get a confirmation in time, so ${d.childName}'s wish is open for another donor again.`,
        'If you still want to help, please choose a wish again.',
      ],
      button: { label: 'See the wishes', url: d.wishesUrl },
    }),
    cancelled: (d) => ({
      subject: 'Your donation was cancelled',
      paragraphs: [`The donation for ${d.childName} is cancelled and the wish is open again.`, 'Thank you for wanting to help.'],
      button: { label: 'See the wishes', url: d.wishesUrl },
    }),
    declined: (d) => ({
      subject: `${d.childName}'s wish already has a donor`,
      paragraphs: [
        `Thank you for wanting to help! Another donor offered earlier and was confirmed for ${d.childName}.`,
        'Other children are still waiting for a donor. You can choose another wish.',
      ],
      button: { label: 'See the wishes', url: d.wishesUrl },
    }),
    links: (d) => ({
      subject: `Your link for the gift for ${d.childName}`,
      paragraphs: ['Here is the link to your donation again.'],
      button:
        d.status === 'reserved'
          ? { label: 'Confirm my gift', url: d.confirmUrl }
          : { label: 'Donation status', url: d.statusUrl },
      links: d.status === 'reserved' ? [{ label: 'Donation status', url: d.statusUrl }] : undefined,
    }),
  },
  sms: {
    confirmed: (name, code) => `Thank you! Your gift for ${name} (${code}) is confirmed.`,
    delivered: (name, code) => `${name} received your gift (${code}). Thank you so much!`,
  },
};
