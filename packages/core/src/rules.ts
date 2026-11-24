import { err, ok, type Result } from './errors';
import { notifySafely } from './notify';
import type { Deps } from './ports';
import { CANCELLABLE_STATUSES, type Claim } from './types';
import { isToken, type ClaimInput, type TrackingInput } from './validate';
import { activeClaimFor, childrenView, isActive, isVisible, statusView, type ChildrenView, type StatusView } from './views';

const HOUR = 3_600_000;

export function newToken(deps: Deps): string {
  return (deps.ids.uuid() + deps.ids.uuid()).replace(/-/g, '').toLowerCase();
}

export function listChildren(deps: Deps): ChildrenView {
  const { repo } = deps;
  return childrenView(repo.listChildren(), repo.listClaims(), repo.getSettings());
}

/** Creates a reserved claim. All checks and the write happen inside the lock. */
export function createClaim(deps: Deps, input: ClaimInput): Result<{ statusToken: string }> {
  const { repo, clock } = deps;
  const result = deps.lock.run((): Result<{ claim: Claim; fresh: boolean }> => {
    const now = clock.now();
    const claims = repo.listClaims();

    const duplicate = claims.find((c) => c.idempotencyKey && c.idempotencyKey === input.idempotencyKey);
    if (duplicate) return ok({ claim: duplicate, fresh: false });

    const settings = repo.getSettings();
    if (!settings.campaignOpen) return err('campaign_closed');

    const child = repo.listChildren().find((c) => c.code === input.childCode && isVisible(c));
    if (!child) return err('child_not_found');
    if (activeClaimFor(claims, child.code)) return err('child_taken');

    const donorActive = claims.filter((c) => isActive(c) && (c.phone === input.phone || c.email === input.email));
    if (donorActive.length >= settings.maxClaimsPerDonor) return err('donor_limit');

    const at = now.toISOString();
    const claim: Claim = {
      id: `C-${deps.ids.uuid().slice(0, 8).toUpperCase()}`,
      createdAt: at,
      childCode: child.code,
      status: 'reserved',
      handoffMode: input.handoffMode,
      donorName: input.name,
      phone: input.phone,
      email: input.email,
      municipality: input.municipality,
      address: input.address,
      pickupWindow: input.pickupWindow,
      donorNotes: input.notes,
      lang: input.lang,
      smsOptIn: input.smsOptIn,
      consentAt: at,
      consentVersion: input.consentVersion,
      statusToken: newToken(deps),
      confirmToken: newToken(deps),
      idempotencyKey: input.idempotencyKey,
      expiresAt: new Date(now.getTime() + settings.confirmWindowHours * HOUR).toISOString(),
      notifyAttempts: 0,
      resendLinks: false,
    };
    repo.insertClaim(claim);
    repo.log({ at, level: 'info', event: 'claim_created', claimId: claim.id, detail: claim.childCode });
    return ok({ claim, fresh: true });
  });

  if (!result.ok) return result;
  if (result.value.fresh) notifySafely(deps, result.value.claim.id);
  return ok({ statusToken: result.value.claim.statusToken });
}

function viewFor(deps: Deps, statusToken: string): Result<StatusView> {
  const { repo } = deps;
  const claim = repo.listClaims().find((c) => c.statusToken && c.statusToken === statusToken);
  if (!claim) return err('not_found');
  const child = repo.listChildren().find((c) => c.code === claim.childCode);
  return ok(statusView(claim, child, repo.getSettings()));
}

export function getStatus(deps: Deps, statusToken: unknown): Result<StatusView> {
  if (!isToken(statusToken)) return err('not_found');
  return viewFor(deps, statusToken);
}

export function confirmClaim(deps: Deps, confirmToken: unknown): Result<StatusView & { statusToken: string }> {
  if (!isToken(confirmToken)) return err('not_found');
  const { repo, clock } = deps;
  const outcome = deps.lock.run((): Result<{ id: string; statusToken: string; changed: boolean }> => {
    const claim = repo.listClaims().find((c) => c.confirmToken && c.confirmToken === confirmToken);
    if (!claim) return err('not_found');
    if (claim.status === 'expired') return err('expired');
    const now = clock.now();
    if (claim.status === 'reserved') {
      if (now.getTime() > Date.parse(claim.expiresAt)) {
        repo.updateClaim(claim.id, { status: 'expired', expiredAt: now.toISOString(), notifyAttempts: 0 });
        repo.log({ at: now.toISOString(), level: 'info', event: 'claim_expired', claimId: claim.id });
        return ok({ id: claim.id, statusToken: claim.statusToken, changed: true });
      }
      repo.updateClaim(claim.id, { status: 'confirmed', confirmedAt: now.toISOString(), notifyAttempts: 0 });
      repo.log({ at: now.toISOString(), level: 'info', event: 'claim_confirmed', claimId: claim.id });
      return ok({ id: claim.id, statusToken: claim.statusToken, changed: true });
    }
    return ok({ id: claim.id, statusToken: claim.statusToken, changed: false });
  });
  if (!outcome.ok) return outcome;
  if (outcome.value.changed) notifySafely(deps, outcome.value.id);
  const view = viewFor(deps, outcome.value.statusToken);
  if (!view.ok) return view;
  if (view.value.status === 'expired') return err('expired');
  return ok({ ...view.value, statusToken: outcome.value.statusToken });
}

export function cancelClaim(deps: Deps, statusToken: unknown): Result<StatusView> {
  if (!isToken(statusToken)) return err('not_found');
  const { repo, clock } = deps;
  const outcome = deps.lock.run((): Result<string> => {
    const claim = repo.listClaims().find((c) => c.statusToken && c.statusToken === statusToken);
    if (!claim) return err('not_found');
    if (!CANCELLABLE_STATUSES.includes(claim.status)) return err('not_cancellable');
    const at = clock.now().toISOString();
    repo.updateClaim(claim.id, { status: 'cancelled', cancelledAt: at, notifyAttempts: 0 });
    repo.log({ at, level: 'info', event: 'claim_cancelled', claimId: claim.id, detail: 'donor' });
    return ok(claim.id);
  });
  if (!outcome.ok) return outcome;
  notifySafely(deps, outcome.value);
  return viewFor(deps, statusToken);
}

export function setTracking(deps: Deps, statusToken: unknown, input: TrackingInput): Result<StatusView> {
  if (!isToken(statusToken)) return err('not_found');
  const { repo, clock } = deps;
  const outcome = deps.lock.run((): Result<string> => {
    const claim = repo.listClaims().find((c) => c.statusToken && c.statusToken === statusToken);
    if (!claim) return err('not_found');
    const settings = repo.getSettings();
    const allowed =
      settings.handoffModes.includes('courier') && claim.handoffMode === 'courier' && claim.status === 'confirmed';
    if (!allowed) return err('not_allowed');
    const at = clock.now().toISOString();
    repo.updateClaim(claim.id, {
      status: 'shipped',
      shippedAt: at,
      courier: input.courier,
      trackingNumber: input.trackingNumber,
      notifyAttempts: 0,
    });
    repo.log({ at, level: 'info', event: 'claim_shipped', claimId: claim.id });
    return ok(claim.id);
  });
  if (!outcome.ok) return outcome;
  notifySafely(deps, outcome.value);
  return viewFor(deps, statusToken);
}
