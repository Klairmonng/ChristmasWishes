import type { Settings } from './types';

/** The 14 municipalities of Blagoevgrad Province. */
export const BLAGOEVGRAD_MUNICIPALITIES = [
  'Банско',
  'Белица',
  'Благоевград',
  'Гоце Делчев',
  'Гърмен',
  'Кресна',
  'Петрич',
  'Разлог',
  'Сандански',
  'Сатовча',
  'Симитли',
  'Струмяни',
  'Хаджидимово',
  'Якоруда',
];

export const DEFAULT_SETTINGS: Settings = {
  campaignOpen: true,
  deadline: '2026-12-15',
  maxClaimsPerDonor: 1,
  confirmWindowHours: 24,
  reminderDaysBeforeDeadline: 3,
  handoffModes: ['pickup'],
  pickupMunicipalities: BLAGOEVGRAD_MUNICIPALITIES,
  dropoffLocation: { bg: '' },
  smsEnabled: true,
  giftBudgetHint: '',
  dataDeletionDate: '2027-01-31',
  organizerName: '',
  organizerPublicEmail: '',
  organizerAlertEmail: '',
};

/** Privacy notice version recorded with each consent. Bump when the notice text changes. */
export const CONSENT_VERSION = '2026-11-25';
