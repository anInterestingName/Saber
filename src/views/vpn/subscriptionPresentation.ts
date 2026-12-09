import { t, te } from '@/lang';

export interface ClientImportUrls {
  flclash: string;
  clash: string;
  singbox: string;
  shadowrocket: string;
}

const SENSITIVE_QUERY_RE = /([?&](?:token|key|secret|auth)=)([^&#]+)/gi;

const maskSecretSegment = (secret: string) =>
  secret.length > 12 ? `${secret.slice(0, 6)}••••••${secret.slice(-4)}` : '••••••';

export const maskSubscriptionLink = (raw: string): string => {
  if (!raw) return '';
  const queryMasked = raw.replace(
    SENSITIVE_QUERY_RE,
    (_, prefix: string, secret: string) => `${prefix}${maskSecretSegment(secret)}`
  );
  if (queryMasked !== raw) return queryMasked;

  try {
    const parsed = new URL(raw);
    const segments = parsed.pathname.split('/').filter(Boolean);
    if (segments.length > 0) {
      const maskedSegments = [...segments];
      const lastIndex = maskedSegments.length - 1;
      maskedSegments[lastIndex] = maskSecretSegment(maskedSegments[lastIndex]);
      const pathMasked = `${parsed.origin}/${maskedSegments.join('/')}${parsed.search}${parsed.hash}`;
      if (pathMasked !== raw) return pathMasked;
    }
  } catch {
    // 非标准 URL 统一进入长度兜底脱敏
  }

  return raw.length > 20 ? `${raw.slice(0, 14)}••••••${raw.slice(-6)}` : '••••••';
};

export const encodeBase64Utf8 = (value: string): string => {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  bytes.forEach(byte => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary);
};

export const buildClientImportUrls = (url: string, planName?: string): ClientImportUrls => {
  if (!url) {
    return { flclash: '', clash: '', singbox: '', shadowrocket: '' };
  }
  const name = planName?.trim() ?? '';
  const encodedUrl = encodeURIComponent(url);
  const encodedName = name ? encodeURIComponent(name) : '';
  return {
    flclash: `flclash://install-config?url=${encodedUrl}`,
    clash: `clash://install-config?url=${encodedUrl}${encodedName ? `&name=${encodedName}` : ''}`,
    singbox: `sing-box://import-remote-profile?url=${encodedUrl}${encodedName ? `#${encodedName}` : ''}`,
    shadowrocket: `shadowrocket://add/sub://${encodeBase64Utf8(url)}${encodedName ? `?remark=${encodedName}` : ''}`,
  };
};

export const getGrantPausedMessage = () => t('vpn.subscription.grantPaused');

export const subscriptionFailureText = (code?: string) => {
  if (code && te(`vpn.subscription.failures.${code}`)) {
    return t(`vpn.subscription.failures.${code}`);
  }
  return t('vpn.subscription.failures.unknown');
};

export const hasOrderBackedDowngrade = (row?: { orderId?: string } | null): boolean =>
  Boolean(row?.orderId && row.orderId !== '0');

export const subscriptionTierLabel = (tier?: number | null): string =>
  tier && tier > 0 ? t('vpn.subscription.tierBadge', { tier }) : '';

export const subscriptionChangeTypeLabel = (changeType?: string | null): string => {
  const key = (changeType ?? '').trim().toLowerCase();
  if (key && te(`vpn.subscription.changeTypes.${key}`)) {
    return t(`vpn.subscription.changeTypes.${key}`);
  }
  return '';
};

export const subscriptionCancelOutcome = (result?: {
  cancel_status?: string;
  settlement_status?: string;
}): { tone: 'success' | 'info'; message: string } => {
  if (result?.cancel_status === 'CANCELLING' || result?.settlement_status === 'REFUND_PENDING') {
    return {
      tone: 'info',
      message: t('vpn.subscription.cancelDowngradeProcessing'),
    };
  }
  return {
    tone: 'success',
    message: t('vpn.subscription.cancelDowngradeSuccessRefunded'),
  };
};
