import { $, date, fmt, loadChildren, t } from './client';

loadChildren().then((r) => {
  if (!r.ok) return;
  const { total, taken, delivered } = r.stats;
  const progress = $('#progress');
  if (progress && total > 0) {
    progress.hidden = false;
    const done = taken + delivered;
    $('#progress-fill')!.style.width = `${Math.round((done / total) * 100)}%`;
    $('#progress-text')!.textContent = fmt(t.home.progress, { taken: done, total });
    if (delivered > 0) $('#progress-delivered')!.textContent = fmt(t.home.progressDelivered, { delivered });
  }
  // Step 2 depends on how offers get confirmed (Settings).
  const c = r.campaign;
  const flow = c.emailConfirmation
    ? c.organizerApproval
      ? 'emailOrganizer'
      : 'email'
    : c.organizerApproval
      ? 'organizer'
      : 'instant';
  const step = $('[data-step="1"]');
  if (step) {
    step.querySelector('h3')!.textContent = t.home.confirmStep[flow].title;
    step.querySelector('p')!.textContent = t.home.confirmStep[flow].text;
  }
  const deadline = $('#deadline');
  if (deadline && r.campaign.deadline) deadline.textContent = fmt(t.common.deadline, { date: date(r.campaign.deadline) });
});
