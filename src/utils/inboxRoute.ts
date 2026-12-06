import type { RouteLocationRaw } from 'vue-router';
import type { InboxItem } from '@/api/desk/inbox';

type InboxRouteTargetSource = Pick<InboxItem, 'action_url' | 'event_type' | 'biz_id'>;

/** 解析站内收件箱与实时通知的路由跳转目标，统一处理退款审核深链兜底参数。 */
export const resolveInboxTarget = (item: InboxRouteTargetSource): RouteLocationRaw | null => {
  const raw = (item.action_url || '').trim();
  if (raw.startsWith('/') && !raw.startsWith('//')) {
    if (item.event_type === 'PAYMENT_REFUND_PENDING') {
      const parsed = new URL(raw, 'http://localhost');
      if (parsed.pathname === '/commerce/orders') {
        const query: Record<string, string> = {};
        parsed.searchParams.forEach((value, key) => {
          query[key] = value;
        });
        if (!query.tab) query.tab = 'refund-review';
        if (!query.refund_id && item.biz_id) query.refund_id = item.biz_id;
        return { path: parsed.pathname, query };
      }
    }
    return raw;
  }
  if (!raw && item.event_type === 'PAYMENT_REFUND_PENDING' && item.biz_id) {
    return {
      path: '/commerce/orders',
      query: { tab: 'refund-review', refund_id: item.biz_id },
    };
  }
  return null;
};
