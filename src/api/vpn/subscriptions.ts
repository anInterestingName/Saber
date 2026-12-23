import request from '@/axios';
import type { PageResult } from '@/types/list';
import type { BladeResponse } from '@/types/option';

export interface VpnSubscription {
  id: string;
  planId?: string;
  versionId: string;
  versionNo?: number;
  planName?: string;
  durationDays?: number;
  quotaBytes: string;
  state:
    | 'processing'
    | 'scheduled'
    | 'uncertain'
    | 'active'
    | 'disabled'
    | 'limited'
    | 'expired'
    | 'not_delivered'
    | 'superseded'
    | 'cancelled';
  failureCode?: string;
  startsAt?: number;
  expiresAt?: number;
  serviceExpiresAt?: number;
  usedBytes?: string;
  usageState?: 'available' | 'unavailable';
  planTier?: number;
  changeType?: string;
  sourceSubscriptionId?: string;
  supersededById?: string;
  supersededAt?: number;
  cancelState?: string;
  cancelledAt?: number;
  cancelReason?: string;
  orderId?: string;
  freezeReason?: string;
  nodeNames?: string[];
  nodeState?: 'confirmed' | 'pending' | 'unavailable' | 'unmapped' | 'inactive';
}

export interface SubscriptionSummary {
  currentPeriod?: VpnSubscription;
  currentPeriodEndsAt?: number;
  purchasedUntil?: number;
  serviceExpiresAt?: number;
  nextTrafficResetAt?: number;
  trafficResetPending?: boolean;
  pendingDowngrade?: VpnSubscription;
  pendingRenewalCount?: number;
  hasPendingChange?: boolean;
  nodeChangeFailureCode?: string;
}

interface SubscriptionPage extends PageResult<VpnSubscription> {
  summary?: SubscriptionSummary;
}

export interface SubscriptionGrant {
  requestId: string;
  ownerUserId: string;
  versionId: string;
  panelId: string;
}

interface ProvisioningPanel {
  id: string;
  key: string;
  name: string;
}

const base = '/blade-vpn/subscriptions';

export const listProvisioningPanels = (planId: string, versionId: string, signal: AbortSignal) =>
  request<BladeResponse<ProvisioningPanel[]>>({
    url: '/blade-vpn/plans/provisioning-panels',
    params: { planId, versionId },
    signal,
    meta: { silentError: true },
  });

export const grantSubscription = (data: SubscriptionGrant, signal: AbortSignal) =>
  request<BladeResponse<VpnSubscription>>({
    url: `${base}/grant`,
    method: 'post',
    data,
    signal,
    meta: { silentError: true },
  });

export const listMySubscriptions = (current: number, size: number, signal: AbortSignal) =>
  request<BladeResponse<SubscriptionPage>>({
    url: `${base}/mine`,
    params: { current, size },
    signal,
    meta: { silentError: true },
  });

export const getMySubscriptionLink = (id: string, signal: AbortSignal) =>
  request<BladeResponse<{ url: string }>>({
    url: `${base}/mine/link`,
    params: { id },
    signal,
    meta: { silentError: true },
  });

export const cancelMyPendingDowngrade = (id: string, signal?: AbortSignal) =>
  request<BladeResponse<VpnSubscription>>({
    url: `${base}/mine/cancel-downgrade`,
    method: 'post',
    data: { id },
    signal,
    meta: { silentError: true },
  });

export const revokeMySubscriptionLink = (signal?: AbortSignal) =>
  request<BladeResponse<{ url: string }>>({
    url: `${base}/mine/revoke-link`,
    method: 'post',
    data: {},
    signal,
    meta: { silentError: true },
  });
