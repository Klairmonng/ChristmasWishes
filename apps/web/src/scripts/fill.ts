import { date, fmt, loadChildren, t } from './client';

// Fills {organizer} / {email} / {deletionDate} / budget placeholders on the FAQ and privacy pages.
loadChildren().then((r) => {
  if (!r.ok) return;
  const c = r.campaign;
  const values: Record<string, string> = {
    organizer: c.organizerName || t.privacy.fallbackOrganizer,
    email: c.organizerPublicEmail || '—',
    deletionDate: date(c.dataDeletionDate),
  };
  for (const el of document.querySelectorAll<HTMLElement>('[data-fill]')) {
    const key = el.dataset.fill!;
    if (key in values) el.textContent = values[key]!;
  }
  const budget = document.getElementById('budget-hint');
  if (budget && c.giftBudgetHint) budget.textContent = fmt(t.claim.budget, { hint: c.giftBudgetHint });
});
