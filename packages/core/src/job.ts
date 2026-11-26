import { anonymizePatch, MAX_NOTIFY_ATTEMPTS, notifyClaim, sendClaimEmail } from './notify';
import type { Deps } from './ports';
import { renderOrganizerDigest } from './render';
import { HOLDING_STATUSES, STATUS_TIMESTAMP, WAITING_STATUSES } from './types';

const DAY = 86_400_000;
/** End of a YYYY-MM-DD day in Sofia (UTC+2 in winter). */
const endOfDaySofia = (date: string) => Date.parse(`${date}T23:59:59+02:00`);
const startOfDaySofia = (date: string) => Date.parse(`${date}T00:00:00+02:00`);

export interface TickReport {
  expired: number;
  synced: number;
  declined: number;
  notified: number;
  reminded: number;
  resent: number;
  anonymized: number;
  digestSent: boolean;
  failedSteps: string[];
}

/** The scheduled job (every 5 min in Apps Script, every 30 s locally). Each step is isolated. */
export function tick(deps: Deps): TickReport {
  const report: TickReport = {
    expired: 0,
    synced: 0,
    declined: 0,
    notified: 0,
    reminded: 0,
    resent: 0,
    anonymized: 0,
    digestSent: false,
    failedSteps: [],
  };
  const steps: [string, () => void][] = [
    ['expire', () => (report.expired = expireReservations(deps))],
    ['sync', () => (report.synced = syncOrganizerEdits(deps))],
    ['decline', () => (report.declined = declineOtherOffers(deps))],
    ['notify', () => (report.notified = sendPendingNotifications(deps))],
    ['remind', () => (report.reminded = sendReminders(deps))],
    ['resend', () => (report.resent = resendLinks(deps))],
    ['delete', () => (report.anonymized = deleteDataIfDue(deps))],
    ['digest', () => (report.digestSent = sendDigest(deps))],
  ];
  for (const [name, run] of steps) {
    try {
      run();
    } catch (e) {
      report.failedSteps.push(name);
      try {
        deps.repo.log({
          at: deps.clock.now().toISOString(),
          level: 'error',
          event: 'job_step_failed',
          detail: `${name}: ${e instanceof Error ? e.message : String(e)}`.slice(0, 200),
        });
      } catch {
        /* nothing else we can do */
      }
    }
  }
  return report;
}

export function expireReservations(deps: Deps): number {
  return deps.lock.run(() => {
    const now = deps.clock.now();
    let count = 0;
    for (const c of deps.repo.listClaims()) {
      if (c.status === 'reserved' && now.getTime() > Date.parse(c.expiresAt)) {
        deps.repo.updateClaim(c.id, { status: 'expired', expiredAt: now.toISOString(), notifyAttempts: 0 });
        deps.repo.log({ at: now.toISOString(), level: 'info', event: 'claim_expired', claimId: c.id });
        count++;
      }
    }
    return count;
  });
}

/** Status changes made by organizers in the Sheet: fill the timestamp and reset notification attempts. */
export function syncOrganizerEdits(deps: Deps): number {
  return deps.lock.run(() => {
    const at = deps.clock.now().toISOString();
    let count = 0;
    for (const c of deps.repo.listClaims()) {
      if (c.anonymizedAt) continue;
      const field = STATUS_TIMESTAMP[c.status];
      if (!c[field]) {
        deps.repo.updateClaim(c.id, { [field]: at, notifyAttempts: 0 });
        deps.repo.log({ at, level: 'info', event: 'status_set_by_organizer', claimId: c.id, detail: c.status });
        count++;
      }
    }
    return count;
  });
}

/**
 * Once a child has its donor (an organizer approved one offer), the other waiting offers for that
 * child are declined. Those donors get an email and can choose another wish.
 */
export function declineOtherOffers(deps: Deps): number {
  return deps.lock.run(() => {
    const at = deps.clock.now().toISOString();
    const claims = deps.repo.listClaims();
    const held = new Map<string, number>();
    for (const c of claims) if (HOLDING_STATUSES.includes(c.status)) held.set(c.childCode, (held.get(c.childCode) ?? 0) + 1);
    let count = 0;
    for (const c of claims) {
      if (WAITING_STATUSES.includes(c.status) && held.has(c.childCode)) {
        deps.repo.updateClaim(c.id, { status: 'declined', declinedAt: at, notifyAttempts: 0 });
        deps.repo.log({ at, level: 'info', event: 'claim_declined', claimId: c.id, detail: 'another donor was approved' });
        count++;
      }
    }
    const warned = new Set((deps.repo.getMeta('doubleDonorWarned') ?? '').split(',').filter(Boolean));
    for (const [code, n] of held) {
      if (n > 1 && !warned.has(code)) {
        deps.repo.log({ at, level: 'error', event: 'child_has_two_donors', detail: code });
        warned.add(code);
        deps.repo.setMeta('doubleDonorWarned', [...warned].join(','));
      }
    }
    return count;
  });
}

export function sendPendingNotifications(deps: Deps): number {
  const pending = deps.repo
    .listClaims()
    .filter((c) => !c.anonymizedAt && c.status !== c.lastNotifiedStatus && c.notifyAttempts < MAX_NOTIFY_ATTEMPTS)
    .map((c) => c.id);
  let sent = 0;
  for (const id of pending) {
    // One lock per claim so requests aren't blocked while emails go out.
    deps.lock.run(() => notifyClaim(deps, id));
    const after = deps.repo.listClaims().find((c) => c.id === id);
    if (after && (after.lastNotifiedStatus === after.status || after.anonymizedAt)) sent++;
  }
  return sent;
}

export function sendReminders(deps: Deps): number {
  const settings = deps.repo.getSettings();
  const now = deps.clock.now().getTime();
  const end = endOfDaySofia(settings.deadline);
  if (Number.isNaN(end) || now > end || now < end - settings.reminderDaysBeforeDeadline * DAY) return 0;
  const due = deps.repo
    .listClaims()
    .filter((c) => c.status === 'confirmed' && !c.reminderSentAt && !c.anonymizedAt && c.email);
  let count = 0;
  for (const c of due) {
    deps.lock.run(() => {
      try {
        sendClaimEmail(deps, c, 'reminder');
        deps.repo.updateClaim(c.id, { reminderSentAt: deps.clock.now().toISOString() });
        count++;
      } catch (e) {
        deps.repo.log({
          at: deps.clock.now().toISOString(),
          level: 'warn',
          event: 'reminder_failed',
          claimId: c.id,
          detail: e instanceof Error ? e.message.slice(0, 200) : 'error',
        });
      }
    });
  }
  return count;
}

export function resendLinks(deps: Deps): number {
  const due = deps.repo.listClaims().filter((c) => c.resendLinks);
  let count = 0;
  for (const c of due) {
    deps.lock.run(() => {
      if (c.anonymizedAt || !c.email) {
        deps.repo.updateClaim(c.id, { resendLinks: false });
        return;
      }
      try {
        sendClaimEmail(deps, c, 'links');
        deps.repo.updateClaim(c.id, { resendLinks: false });
        deps.repo.log({ at: deps.clock.now().toISOString(), level: 'info', event: 'links_resent', claimId: c.id });
        count++;
      } catch (e) {
        deps.repo.log({
          at: deps.clock.now().toISOString(),
          level: 'warn',
          event: 'resend_failed',
          claimId: c.id,
          detail: e instanceof Error ? e.message.slice(0, 200) : 'error',
        });
      }
    });
  }
  return count;
}

/** On/after the deletion date, anonymize every remaining claim and clear the children's addresses. */
export function deleteDataIfDue(deps: Deps): number {
  const settings = deps.repo.getSettings();
  const start = startOfDaySofia(settings.dataDeletionDate);
  const now = deps.clock.now();
  if (Number.isNaN(start) || now.getTime() < start) return 0;
  return deps.lock.run(() => {
    let count = 0;
    const at = now.toISOString();
    for (const c of deps.repo.listClaims()) {
      if (!c.anonymizedAt) {
        deps.repo.updateClaim(c.id, anonymizePatch(at));
        count++;
      }
    }
    let addresses = 0;
    for (const child of deps.repo.listChildren()) {
      if (child.address) {
        deps.repo.updateChild(child.code, { address: '' });
        addresses++;
      }
    }
    // The address list in Settings holds the same data.
    const list = deps.repo.getSettings().childAddresses.length;
    if (list) deps.repo.updateSettings({ childAddresses: [] });
    if (count || addresses || list) {
      deps.repo.setMeta('dataDeletedAt', at);
      deps.repo.log({
        at,
        level: 'info',
        event: 'data_deleted',
        detail: `${count} claims anonymized, ${addresses} child addresses and ${list} listed addresses cleared`,
      });
    }
    return count;
  });
}

/** At most once a day: email organizers the errors logged since the last digest. */
export function sendDigest(deps: Deps): boolean {
  const { repo, clock } = deps;
  const now = clock.now();
  const last = repo.getMeta('lastDigestAt');
  if (!last) {
    repo.setMeta('lastDigestAt', now.toISOString());
    return false;
  }
  if (now.getTime() - Date.parse(last) < DAY) return false;
  const errors = repo.listLog().filter((e) => e.level === 'error' && e.at > last);
  const to = repo.getSettings().organizerAlertEmail;
  if (errors.length && to) {
    deps.mailer.send({ to, kind: 'organizer_digest', ...renderOrganizerDigest(errors.slice(-100)) });
  }
  repo.setMeta('lastDigestAt', now.toISOString());
  return errors.length > 0 && !!to;
}
