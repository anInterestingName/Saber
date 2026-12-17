import request from '@/axios';
import type { BladeResponse } from '@/types/option';
import type { VpnSubscription } from '@/api/vpn/subscriptions';

export interface AccountSnapshot {
  status: 'active' | 'disabled' | 'limited' | 'expired' | 'on_hold';
  usedBytes: string;
  quotaBytes: string | null;
  expiresAt: number | null;
}

export type AccountFilterStatus = 'all' | 'active' | 'warn' | 'abnormal' | 'frozen';

export interface AccountLifecycleSummary {
  hasActiveSubscription: boolean;
  activeSubscriptionCount: number;
  pendingRenewalCount: number;
  hasScheduledDowngrade: boolean;
  localServiceExpiresAt: number;
  currentCycleExpiresAt: number;
  expiryDrifted: boolean;
  hasInFlightBlock: boolean;
  inFlightBlockCode?: string;
}

export interface VpnAccount {
  id: string;
  username: string;
  ownerUserId: string;
  panelId?: string;
  panelKey?: string;
  remoteState: 'available' | 'missing' | 'unavailable';
  frozen?: boolean;
  freezeReason?: string;
  snapshot?: AccountSnapshot;
  subscription?: VpnSubscription;
  lifecycle?: AccountLifecycleSummary;
}

export interface AccountTarget {
  panelId?: string;
  username: string;
  tenantId: string;
  ownerUserId: string;
}

export interface AccountPreview {
  snapshot: AccountSnapshot;
  version: string;
}

export interface AccountStatusCounts {
  all: number;
  active: number;
  warn: number;
  abnormal: number;
}

export interface AccountPage {
  records: VpnAccount[];
  total: number;
  statusCounts?: AccountStatusCounts;
  panelKeys?: string[];
}

export interface AccountListQuery {
  panelId?: string;
  panelKey?: string;
  keyword?: string;
  status?: AccountFilterStatus | string;
  includeSummary?: boolean;
}

interface AccountUsage {
  usedBytes: string;
}

const base = '/blade-vpn/accounts';
const timeout = 22000;

export const listAccounts = (
  current: number,
  size: number,
  signal: AbortSignal,
  query?: string | AccountListQuery
) => {
  const options: AccountListQuery = typeof query === 'string' ? { panelId: query } : query ?? {};
  return request<BladeResponse<AccountPage>>({
    url: `${base}/list`,
    params: {
      current,
      size,
      ...(options.panelId ? { panelId: options.panelId } : {}),
      ...(options.panelKey ? { panelKey: options.panelKey } : {}),
      ...(options.keyword?.trim() ? { keyword: options.keyword.trim() } : {}),
      ...(options.status && options.status !== 'all' ? { status: options.status } : {}),
      ...(options.includeSummary ? { includeSummary: true } : {}),
    },
    timeout,
    signal,
    meta: { silentError: true },
  });
};

export const getAccount = (id: string, signal: AbortSignal) =>
  request<BladeResponse<VpnAccount>>({
    url: `${base}/detail`,
    params: { id },
    timeout,
    signal,
    meta: { silentError: true },
  });

export const getAccountUsage = (id: string, signal: AbortSignal) =>
  request<BladeResponse<AccountUsage>>({
    url: `${base}/usage`,
    params: { id },
    timeout,
    signal,
    meta: { silentError: true },
  });

/** @deprecated 存量认领前端入口已隐藏，权限已在 000034 迁移中收回，仅保留历史兼容导出 */
export const previewAccount = (data: AccountTarget, signal: AbortSignal) =>
  request<BladeResponse<AccountPreview>>({
    url: `${base}/preview`,
    method: 'post',
    data,
    timeout,
    signal,
    meta: { silentError: true },
  });

/** @deprecated 存量认领前端入口已隐藏，权限已在 000034 迁移中收回，仅保留历史兼容导出 */
export const bindAccount = (
  data: AccountTarget & { previewVersion: string },
  signal: AbortSignal
) =>
  request<BladeResponse<VpnAccount>>({
    url: `${base}/bind`,
    method: 'post',
    data,
    timeout,
    signal,
    meta: { silentError: true },
  });
