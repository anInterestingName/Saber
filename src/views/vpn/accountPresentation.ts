import dayjs from 'dayjs';
import type { AccountSnapshot, VpnAccount } from '@/api/vpn/accounts';
import { t, vpnBackendMatch, type VpnBackendMatchKey } from '@/lang';
import type { StatusTone } from '@/types/primitives';
import { copyWithToast } from '@/utils/clipboard';
import { formatBytes } from '@/utils/formatBytes';

export { formatBytes };
export type { VpnBackendMatchKey };

export const matchesVpnBackendMessage = (
  message: string | undefined,
  key: VpnBackendMatchKey,
  mode: 'exact' | 'includes' = 'exact'
): boolean => {
  if (!message) return false;
  const candidates = [vpnBackendMatch['zh-cn'][key], vpnBackendMatch.en[key]];
  return candidates.some(candidate =>
    mode === 'includes' ? message.includes(candidate) : message === candidate
  );
};

export const accountStatusLabel = (status: AccountSnapshot['status']): string =>
  t(`vpn.accountStatus.${status}`);

export const formatQuota = (value?: string | null) =>
  value === '0' ? t('vpn.common.unlimited') : formatBytes(value);

export const dateText = (value?: number | null) =>
  value === 0
    ? t('vpn.common.unlimited')
    : timestampText(value == null ? undefined : value * 1000);

export const timestampText = (value?: string | number) => {
  if (value === undefined || value === '') return '—';
  const date = dayjs(value);
  return date.isValid() ? date.format('YYYY-MM-DD HH:mm:ss') : '—';
};

export const usagePercent = (usedBytes?: string | null, quotaBytes?: string | null): number | undefined => {
  if (!usedBytes || !quotaBytes || !/^\d+$/.test(usedBytes) || !/^[1-9]\d*$/.test(quotaBytes)) {
    return undefined;
  }
  const quota = BigInt(quotaBytes);
  const used = BigInt(usedBytes);
  if (used >= quota) return 100;
  return Number((used * 1000n) / quota) / 10;
};

export interface ExpiryCountdown {
  state: 'unlimited' | 'expired' | 'soon' | 'normal';
  days?: number;
}

export const expiryCountdown = (expiresAt?: number | null): ExpiryCountdown | undefined => {
  if (expiresAt == null) return undefined;
  if (expiresAt === 0) return { state: 'unlimited' };
  const diffDays = Math.ceil((expiresAt * 1000 - Date.now()) / 86400000);
  if (diffDays < 0) return { state: 'expired', days: Math.abs(diffDays) };
  if (diffDays <= 5) return { state: 'soon', days: diffDays };
  return { state: 'normal', days: diffDays };
};

export const copyToClipboard = async (value: string) => {
  if (!value) return;
  await copyWithToast(value, t('vpn.common.copied'), t('vpn.common.copyFailed'));
};

export const MAX_FREEZE_REASON_LENGTH = 200;

export const trimFreezeReason = (value?: string): string => (value ?? '').trim();

export const isValidFreezeReason = (value?: string): boolean =>
  Array.from(trimFreezeReason(value)).length <= MAX_FREEZE_REASON_LENGTH;

const accountStatusTones: Record<AccountSnapshot['status'], StatusTone> = {
  active: 'success',
  disabled: 'neutral',
  limited: 'warning',
  expired: 'danger',
  on_hold: 'warning',
};

export const statusText = (
  state: VpnAccount['remoteState'],
  snapshot?: AccountSnapshot,
  frozen?: boolean
) => {
  if (state === 'missing') return t('vpn.accountStatus.panelMissing');
  if (state === 'unavailable') return t('vpn.accountStatus.panelUnavailable');
  if (frozen) return t('vpn.accountStatus.frozen');
  return (snapshot && accountStatusLabel(snapshot.status)) || '—';
};

export const statusTone = (
  state: VpnAccount['remoteState'],
  snapshot?: AccountSnapshot,
  frozen?: boolean
): StatusTone => {
  if (state !== 'available') return 'warning';
  if (frozen) return 'neutral';
  return (snapshot && accountStatusTones[snapshot.status]) || 'neutral';
};
