import { localized, childDisplayName } from './render';
import {
  ACTIVE_STATUSES,
  CANCELLABLE_STATUSES,
  CLAIM_STATUSES,
  HOLDING_STATUSES,
  STATUS_TIMESTAMP,
  WAITING_STATUSES,
  type Category,
  type Child,
  type Claim,
  type ClaimStatus,
  type FormFields,
  type HandoffMode,
  type Settings,
} from './types';
import { transliterate } from './normalize';
import { emailConfirmationOn } from './settings';

export type ChildState = 'available' | 'taken' | 'delivered';

export interface PublicChild {
  code: string;
  firstName: string;
  firstNameLatin: string;
  age: number;
  category: Category;
  wish: { bg: string; mk: string; en: string };
  state: ChildState;
  /** Offers waiting for email confirmation or organizer approval (no donor data). */
  waiting: number;
}

export interface CampaignInfo {
  open: boolean;
  deadline: string;
  handoffModes: HandoffMode[];
  pickupMunicipalities: string[];
  dropoffLocation: { bg: string; mk: string; en: string };
  /** Empty in every language when the hint is switched off. */
  giftBudgetHint: { bg: string; mk: string; en: string };
  organizerName: string;
  organizerPublicEmail: string;
  maxClaimsPerDonor: number;
  donorCancellation: boolean;
  dataDeletionDate: string;
  fields: FormFields;
  emailConfirmation: boolean;
  organizerApproval: boolean;
  smsEnabled: boolean;
}

export interface ChildrenView {
  children: PublicChild[];
  stats: { total: number; available: number; taken: number; delivered: number };
  campaign: CampaignInfo;
}

export interface StatusView {
  childCode: string;
  child: { firstName: string; firstNameLatin: string; age: number; wish: { bg: string; mk: string; en: string } } | null;
  status: ClaimStatus;
  /** The steps this donation goes through, in order. */
  steps: ClaimStatus[];
  timeline: { status: ClaimStatus; at: string }[];
  handoffMode: HandoffMode;
  canCancel: boolean;
  canAddTracking: boolean;
  confirmBy: string | null;
  deadline: string;
  dropoffLocation: { bg: string; mk: string; en: string };
  courier: string | null;
  trackingNumber: string | null;
  organizerPublicEmail: string;
}

export const isActive = (c: Claim) => ACTIVE_STATUSES.includes(c.status);
export const isVisible = (c: Child) => c.published && c.guardianConsent;

export const isWaiting = (c: Claim) => WAITING_STATUSES.includes(c.status);
export const isHolding = (c: Claim) => HOLDING_STATUSES.includes(c.status);

/** The claim that makes this child unavailable to new donors, if any. */
export function blockingClaimFor(claims: Claim[], code: string, organizerApproval: boolean): Claim | undefined {
  const own = claims.filter((c) => c.childCode === code);
  // With organizer approval, waiting offers don't block others: several donors may offer for one child.
  return own.find(isHolding) ?? (organizerApproval ? undefined : own.find(isWaiting));
}

export function childState(claims: Claim[], code: string, organizerApproval: boolean): ChildState {
  const blocking = blockingClaimFor(claims, code, organizerApproval);
  if (!blocking) return 'available';
  return blocking.status === 'delivered' ? 'delivered' : 'taken';
}

/** Waiting offers for a child, oldest first: the first donor who offered comes first. */
export const waitingFor = (claims: Claim[], code: string) =>
  claims.filter((c) => c.childCode === code && isWaiting(c)).sort((a, b) => a.createdAt.localeCompare(b.createdAt));

const all3 = (t: { bg: string; mk?: string; en?: string }) => ({
  bg: t.bg,
  mk: localized(t, 'mk'),
  en: localized(t, 'en'),
});

export function publicChild(child: Child, claims: Claim[], organizerApproval: boolean): PublicChild {
  return {
    code: child.code,
    firstName: child.firstName,
    firstNameLatin: child.firstNameLatin || transliterate(child.firstName),
    age: child.age,
    category: child.category,
    wish: all3(child.wish),
    state: childState(claims, child.code, organizerApproval),
    waiting: waitingFor(claims, child.code).length,
  };
}

export function campaignInfo(s: Settings): CampaignInfo {
  return {
    open: s.campaignOpen,
    deadline: s.deadline,
    handoffModes: s.handoffModes,
    pickupMunicipalities: s.pickupMunicipalities,
    dropoffLocation: all3(s.dropoffLocation),
    giftBudgetHint: s.giftBudgetHintEnabled ? all3(s.giftBudgetHint) : { bg: '', mk: '', en: '' },
    organizerName: s.organizerName,
    organizerPublicEmail: s.organizerPublicEmail,
    maxClaimsPerDonor: s.maxClaimsPerDonor,
    donorCancellation: s.donorCancellation,
    dataDeletionDate: s.dataDeletionDate,
    fields: s.fields,
    emailConfirmation: emailConfirmationOn(s),
    organizerApproval: s.organizerApproval,
    smsEnabled: s.smsEnabled,
  };
}

export function childrenView(children: Child[], claims: Claim[], settings: Settings): ChildrenView {
  const visible = children.filter(isVisible).map((c) => publicChild(c, claims, settings.organizerApproval));
  const count = (state: ChildState) => visible.filter((c) => c.state === state).length;
  return {
    children: visible,
    stats: { total: visible.length, available: count('available'), taken: count('taken'), delivered: count('delivered') },
    campaign: campaignInfo(settings),
  };
}

export function statusView(claim: Claim, child: Child | undefined, settings: Settings): StatusView {
  const timeline = CLAIM_STATUSES.flatMap((status) => {
    const at = claim[STATUS_TIMESTAMP[status]];
    return typeof at === 'string' && at ? [{ status, at }] : [];
  }).sort((a, b) => a.at.localeCompare(b.at));
  const steps: ClaimStatus[] = ['reserved'];
  if (settings.organizerApproval || claim.pendingAt) steps.push('pending');
  steps.push('confirmed');
  if (claim.handoffMode === 'courier') steps.push('shipped');
  steps.push('collected', 'delivered');
  return {
    childCode: claim.childCode,
    child: child
      ? {
          firstName: child.firstName,
          firstNameLatin: childDisplayName(child, 'en'),
          age: child.age,
          wish: all3(child.wish),
        }
      : null,
    status: claim.status,
    steps,
    timeline,
    handoffMode: claim.handoffMode,
    canCancel: settings.donorCancellation && CANCELLABLE_STATUSES.includes(claim.status),
    canAddTracking:
      claim.handoffMode === 'courier' && claim.status === 'confirmed' && settings.handoffModes.includes('courier'),
    confirmBy: claim.status === 'reserved' ? claim.expiresAt : null,
    deadline: settings.deadline,
    dropoffLocation: all3(settings.dropoffLocation),
    courier: claim.courier || null,
    trackingNumber: claim.trackingNumber || null,
    organizerPublicEmail: settings.organizerPublicEmail,
  };
}
