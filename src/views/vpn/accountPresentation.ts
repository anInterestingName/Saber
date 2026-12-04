import dayjs from 'dayjs';
import { ElMessage, type TagProps } from 'element-plus';
import type { AccountSnapshot, VpnAccount } from '@/api/vpn/accounts';
import { messages, t } from '@/lang';
import { formatBytes } from '@/utils/formatBytes';

export { formatBytes };

export type VpnBackendMatchKey = keyof (typeof messages)['zh-cn']['vpn']['backendMatch'];

export const matchesVpnBackendMessage = (
  message: string | undefined,
  key: VpnBackendMatchKey,
  mode: 'exact' | 'includes' = 'exact'
): boolean => {
  if (!message) return false;
  const candidates = [messages['zh-cn'].vpn.backendMatch[key], messages.en.vpn.backendMatch[key]];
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
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(value);
    } else {
      const textarea = document.createElement('textarea');
      textarea.value = value;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand('copy');
      textarea.remove();
      if (!copied) throw new Error('copy failed');
    }
    ElMessage.success(t('vpn.common.copied'));
  } catch {
    ElMessage.error(t('vpn.common.copyFailed'));
  }
};

const accountStatusTones: Record<AccountSnapshot['status'], TagProps['type']> = {
  active: 'success',
  disabled: 'info',
  limited: 'warning',
  expired: 'danger',
  on_hold: 'warning',
};

export const statusText = (state: VpnAccount['remoteState'], snapshot?: AccountSnapshot) => {
  if (state === 'missing') return t('vpn.accountStatus.panelMissing');
  if (state === 'unavailable') return t('vpn.accountStatus.panelUnavailable');
  return (snapshot && accountStatusLabel(snapshot.status)) || '—';
};

export const statusTone = (state: VpnAccount['remoteState'], snapshot?: AccountSnapshot) => {
  if (state !== 'available') return 'warning';
  return (snapshot && accountStatusTones[snapshot.status]) || 'info';
};
