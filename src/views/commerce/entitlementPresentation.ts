import type { EntitlementVersion } from '@/api/commerce/fulfillment';
import { t } from '@/lang';
import { formatBytes } from '@/utils/formatBytes';

const DURATION_LABEL_RE = /^\u671f\u9650$/;
const DURATION_VALUE_RE = /^([1-9]\d*) \u5929$/;
const TRAFFIC_LABEL_RE = /^\u6d41\u91cf$/;
const TRAFFIC_BYTES_RE = /^([1-9]\d{0,18}) \u5b57\u8282$/;
const UNLIMITED_TRAFFIC_RE = /^\u4e0d\u9650\u6d41\u91cf$/;

export const formatVpnAllowance = (bytes?: string) =>
  bytes === '0' ? t('commerce.entitlement.unlimited') : formatBytes(bytes);

export const entitlementItems = (version?: EntitlementVersion, provider?: string) => {
  const items = version?.display_items ?? [];
  if (provider && provider !== 'vpn') return items;
  // 买家与历史订单的权益快照不含交付方编码。仅识别 VPN 的完整权益结构。
  if (
    !provider &&
    (version?.max_quantity !== 1 ||
      items.length !== 2 ||
      !items.some(item => DURATION_LABEL_RE.test(item.label) && DURATION_VALUE_RE.test(item.value)))
  )
    return items;

  return items.map(item => {
    if (DURATION_LABEL_RE.test(item.label)) {
      const days = DURATION_VALUE_RE.exec(item.value)?.[1];
      if (!days) return item;
      return {
        ...item,
        label: t('commerce.entitlement.durationLabel'),
        value: t('commerce.entitlement.durationDays', { days }),
      };
    }
    if (!TRAFFIC_LABEL_RE.test(item.label)) return item;
    const bytes = TRAFFIC_BYTES_RE.exec(item.value)?.[1];
    if (bytes && BigInt(bytes) <= 9223372036854775807n) {
      return {
        ...item,
        label: t('commerce.entitlement.trafficLabel'),
        value: formatVpnAllowance(bytes),
      };
    }
    return UNLIMITED_TRAFFIC_RE.test(item.value)
      ? {
          ...item,
          label: t('commerce.entitlement.trafficLabel'),
          value: formatVpnAllowance('0'),
        }
      : item;
  });
};
