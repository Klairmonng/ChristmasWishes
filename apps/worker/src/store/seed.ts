import type { Child, Settings } from '@cw/core';
import { seedChildren } from '../../../local-backend/src/seed';

// Made-up addresses for local testing only.
const TEST_ADDRESSES = [
  'Благоевград, ул. Тестова 1 (тест)',
  'Симитли, ул. Примерна 2 (тест)',
  'Разлог, ул. Измислена 3 (тест)',
  'Петрич, ул. Тестова 4 (тест)',
  'Сандански, ул. Примерна 5 (тест)',
  'Гоце Делчев, ул. Измислена 6 (тест)',
];

/** The same fictional children and settings as the local backend. Local only. */
export function testData(current: Settings): { settings: Partial<Settings>; children: Child[] } {
  return {
    settings: {
      giftBudgetHint: current.giftBudgetHint.bg
        ? current.giftBudgetHint
        : { bg: 'Ориентировъчна стойност на подаръка: €20–30.', mk: 'Ориентациона вредност на подарокот: €20–30.', en: 'Suggested gift value: €20–30.' },
      childAddresses: [...new Set([...current.childAddresses, ...TEST_ADDRESSES])],
      organizerName: current.organizerName || 'Доброволци „Коледни желания“ (тест)',
      organizerPublicEmail: current.organizerPublicEmail || 'contact@example.org',
      organizerAlertEmail: current.organizerAlertEmail || 'organizers@example.org',
      dropoffLocation: current.dropoffLocation.bg
        ? current.dropoffLocation
        : { bg: 'Благоевград, пл. „Македония“ 1 (тест)', mk: 'Благоевград, пл. „Македонија“ 1 (тест)', en: 'Blagoevgrad, 1 Makedonia Sq. (test)' },
    },
    children: seedChildren().map((c, i) => ({ ...c, address: TEST_ADDRESSES[i % TEST_ADDRESSES.length] })),
  };
}
