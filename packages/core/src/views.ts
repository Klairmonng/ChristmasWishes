import { localized, childDisplayName } from './render';
import {
  ACTIVE_STATUSES,
  CANCELLABLE_STATUSES,
  CLAIM_STATUSES,
  STATUS_TIMESTAMP,
  type Category,
  type Child,
  type Claim,
  type ClaimStatus,
  type HandoffMode,
  type Settings,
} from './types';
import { transliterate } from './normalize';

export type ChildState = 'available' | 'taken' | 'delivered';

export interface PublicChild {
  code: string;
  firstName: string;
  firstNameLatin: string;
  age: number;
  category: Category;
  wish: { bg: string; mk: string; en: string };
  state: ChildState;
}

export interface CampaignInfo {
  open: boolean;
  deadline: string;
  handoffModes: HandoffMode[];
  pickupMunicipalities: string[];
  dropoffLocation: { bg: string; mk: string; en: string };
  giftBudgetHint: string;
  organizerName: string;
  organizerPublicEmail: string;
  maxClaimsPerDonor: number;
  dataDeletionDate: string;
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

export const activeClaimFor = (claims: Claim[], code: string) =>
  claims.find((c) => c.childCode === code && isActive(c));

export function childState(claims: Claim[], code: string): ChildState {
  const active = activeClaimFor(claims, code);
  if (!active) return 'available';
  return active.status === 'delivered' ? 'delivered' : 'taken';
}

const all3 = (t: { bg: string; mk?: string; en?: string }) => ({
  bg: t.bg,
  mk: localized(t, 'mk'),
  en: localized(t, 'en'),
});

export function publicChild(child: Child, claims: Claim[]): PublicChild {
  return {
    code: child.code,
    firstName: child.firstName,
    firstNameLatin: child.firstNameLatin || transliterate(child.firstName),
    age: child.age,
    category: child.category,
    wish: all3(child.wish),
    state: childState(claims, child.code),
  };
}

export function campaignInfo(s: Settings): CampaignInfo {
  return {
    open: s.campaignOpen,
    deadline: s.deadline,
    handoffModes: s.handoffModes,
    pickupMunicipalities: s.pickupMunicipalities,
    dropoffLocation: all3(s.dropoffLocation),
    giftBudgetHint: s.giftBudgetHint,
    organizerName: s.organizerName,
    organizerPublicEmail: s.organizerPublicEmail,
    maxClaimsPerDonor: s.maxClaimsPerDonor,
    dataDeletionDate: s.dataDeletionDate,
  };
}

export function childrenView(children: Child[], claims: Claim[], settings: Settings): ChildrenView {
  const visible = children.filter(isVisible).map((c) => publicChild(c, claims));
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
    timeline,
    handoffMode: claim.handoffMode,
    canCancel: CANCELLABLE_STATUSES.includes(claim.status),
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
