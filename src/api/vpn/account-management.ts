import request from '@/axios';
import type { BladeResponse } from '@/types/option';

export type AccountAction = 'create' | 'state' | 'quota' | 'expiry';

export interface ChangeInput {
  requestId: string;
  accountId?: string;
  ownerUserId?: string;
  panelId?: string;
  enabled?: boolean;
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
