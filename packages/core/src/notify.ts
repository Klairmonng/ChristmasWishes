import type { EmailKind } from './messages/types';
import type { Deps } from './ports';
import {
  buildEmailData,
  childDisplayName,
  renderEmail,
  renderOrganizerConfirmed,
  renderOrganizerPending,
  renderSms,
} from './render';
import { emailTextKey, ENDED_STATUSES, type Claim, type ClaimStatus } from './types';

export const MAX_NOTIFY_ATTEMPTS = 5;
const SMS_STATUSES: readonly ClaimStatus[] = ['confirmed', 'delivered'];

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 200);

/** Fields cleared when a claim is anonymized (cancelled/expired/declined claims, or after the deletion date). */
export function anonymizePatch(at: string): Partial<Claim> {
  return {
    donorName: '',
    phone: '',
    email: '',
    address: '',
    donorNotes: '',
    confirmToken: '',
    idempotencyKey: '',
    organizerNotes: '',
    anonymizedAt: at,
  };
}

/** Sends one email for a claim using its current data. Throws on failure. */
export function sendClaimEmail(deps: Deps, claim: Claim, kind: EmailKind): void {
  const settings = deps.repo.getSettings();
  const child = deps.repo.listChildren().find((c) => c.code === claim.childCode);
  const data = buildEmailData(deps.siteUrl, claim, child, settings);
  const email = renderEmail(kind, claim.lang, data, settings.emailTexts[emailTextKey(kind, claim.lang)]);
  deps.mailer.send({ to: claim.email, kind, ...email });
}

/**
 * Sends the notification for the claim's current status if it hasn't been sent yet.
 * Idempotent: records `lastNotifiedStatus` on success, counts attempts on failure.
 * Call inside the lock.
 */
export function notifyClaim(deps: Deps, claimId: string): void {
  const { repo, clock } = deps;
  const claim = repo.listClaims().find((c) => c.id === claimId);
  if (!claim || claim.anonymizedAt) return;
  if (claim.status === claim.lastNotifiedStatus) return;
  if (claim.notifyAttempts >= MAX_NOTIFY_ATTEMPTS) return;
  const now = clock.now().toISOString();
  const status = claim.status;
  const releasing = ENDED_STATUSES.includes(status);

  // The email field may be switched off or left empty; then the donor follows the status page (and SMS).
  if (claim.email) {
    try {
      sendClaimEmail(deps, claim, status);
    } catch (e) {
      const attempts = claim.notifyAttempts + 1;
      const gaveUp = attempts >= MAX_NOTIFY_ATTEMPTS;
      repo.updateClaim(claim.id, { notifyAttempts: attempts, ...(gaveUp && releasing ? anonymizePatch(now) : {}) });
      repo.log({
        at: now,
        level: gaveUp ? 'error' : 'warn',
        event: 'email_failed',
        claimId: claim.id,
        detail: `${status} attempt ${attempts}: ${errText(e)}`,
      });
      return;
    }
  }

  const settings = repo.getSettings();
  if (SMS_STATUSES.includes(status) && claim.smsOptIn && settings.smsEnabled && claim.phone) {
    try {
      const child = repo.listChildren().find((c) => c.code === claim.childCode);
      const name = child ? childDisplayName(child, claim.lang) : claim.childCode;
      deps.sms.send({
        to: claim.phone,
        kind: status,
        text: renderSms(status as 'confirmed' | 'delivered', claim.lang, name, claim.childCode),
      });
    } catch (e) {
      repo.log({ at: now, level: 'error', event: 'sms_failed', claimId: claim.id, detail: `${status}: ${errText(e)}` });
    }
  }

  // Tell organizers about new offers to approve, or about donations confirmed without them.
  const alert =
    status === 'pending'
      ? { kind: 'organizer_pending', ...renderOrganizerPending(claim.childCode) }
      : status === 'confirmed' && !claim.pendingAt
        ? {
            kind: 'organizer_confirmed',
            ...renderOrganizerConfirmed(
              claim,
              repo.listChildren().find((c) => c.code === claim.childCode),
              settings,
            ),
          }
        : null;
  if (alert && settings.organizerAlertEmail) {
    try {
      deps.mailer.send({ to: settings.organizerAlertEmail, ...alert });
    } catch (e) {
      repo.log({ at: now, level: 'warn', event: 'organizer_alert_failed', claimId: claim.id, detail: errText(e) });
    }
  }

  repo.updateClaim(claim.id, {
    lastNotifiedStatus: status,
    notifyAttempts: 0,
    ...(releasing ? anonymizePatch(now) : {}),
  });
  repo.log({ at: now, level: 'info', event: 'notified', claimId: claim.id, detail: status });
}

/** notifyClaim inside the lock, never throwing (used right after a request changed a claim). */
export function notifySafely(deps: Deps, claimId: string): void {
  try {
    deps.lock.run(() => notifyClaim(deps, claimId));
  } catch (e) {
    try {
      deps.repo.log({ at: deps.clock.now().toISOString(), level: 'warn', event: 'notify_deferred', claimId, detail: errText(e) });
    } catch {
      /* the job will retry */
    }
  }
}
