import request from '@/axios';
import type { BladeResponse } from '@/types/option';
import type { VpnAccount } from '@/api/vpn/accounts';

export type AccountAction = 'create' | 'state' | 'quota' | 'expiry' | 'update';

export interface ChangeInput {
  requestId: string;
  accountId?: string;
  ownerUserId?: string;
  panelId?: string;
  enabled?: boolean;
  reason?: string;
  quotaBytes?: string;
  expiresAt?: number;
}

export interface AccountOperation {
  id: string;
  accountId: string;
  panelKey?: string;
  action: AccountAction;
  state: 'pending' | 'configured' | 'unverified' | 'rejected';
  reason?: string;
  xrayState: 'unverified';
  updatedAt: string;
}

export type DeleteAccountRemoteStatus = 'deleted' | 'not_found' | 'identity_mismatch_skipped';

export interface DeleteAccountResult {
  accountId: string;
  deleted: boolean;
  remoteStatus: DeleteAccountRemoteStatus;
  ghostCleaned: boolean;
  terminatedSubscriptions?: number;
}

const base = '/blade-vpn/accounts';

export const changeAccount = (action: AccountAction, data: ChangeInput, signal: AbortSignal) =>
  request<BladeResponse<AccountOperation>>({
    url: `${base}/manage/${action}`,
    method: 'post',
    data,
    timeout: 22000,
    signal,
    meta: { silentError: true },
  });

export const updateAccount = (data: ChangeInput, signal: AbortSignal) =>
  changeAccount('update', data, signal);

export const resetAccountUsage = (accountId: string, signal?: AbortSignal) =>
  request<BladeResponse<VpnAccount>>({
    url: `${base}/manage/reset-usage`,
    method: 'post',
    data: { accountId },
    timeout: 22000,
    signal,
    meta: { silentError: true },
  });

export const listAccountOperations = (signal: AbortSignal) =>
  request<BladeResponse<AccountOperation[]>>({
    url: `${base}/operations`,
    timeout: 22000,
    signal,
    meta: { silentError: true },
  });

export const reconcileAccountOperation = (id: string, signal: AbortSignal) =>
  request<BladeResponse<AccountOperation>>({
    url: `${base}/operations/reconcile`,
    method: 'post',
    data: { id },
    timeout: 22000,
    signal,
    meta: { silentError: true },
  });

export const revokeAccountSubscription = (accountId: string, signal?: AbortSignal) =>
  request<BladeResponse<VpnAccount>>({
    url: `${base}/manage/revoke`,
    method: 'post',
    data: { accountId },
    timeout: 22000,
    signal,
    meta: { silentError: true },
  });

export const deleteAccount = (accountId: string, force?: boolean, signal?: AbortSignal) =>
  request<BladeResponse<DeleteAccountResult>>({
    url: `${base}/manage/delete`,
    method: 'post',
    data: { accountId, ...(force ? { force: true } : {}) },
    timeout: 22000,
    signal,
    meta: { silentError: true },
  });
