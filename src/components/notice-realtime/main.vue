<template><span hidden aria-hidden="true" /></template>
<script setup lang="ts">
import { h, onBeforeUnmount, onMounted, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter, type RouteLocationRaw } from 'vue-router';
import { ElNotification } from 'element-plus';
import type { InboxItem } from '@/api/desk/inbox';
import { useInboxStore } from '@/store/inbox';
import { useNoticeRealtimeStore } from '@/store/noticeRealtime';

const { t, te } = useI18n();
const router = useRouter();
const notices = useNoticeRealtimeStore();
const inbox = useInboxStore();

type NotificationHandle = ReturnType<typeof ElNotification>;
let noticeNotification: NotificationHandle | undefined;
const activeInboxNotifications = new Set<NotificationHandle>();

const resolveInboxTarget = (item: InboxItem): RouteLocationRaw | null => {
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

const formatHandleResult = (result?: string) => {
  if (!result) return t('desk.inbox.actionStatus.HANDLED');
  const key = `desk.inbox.handleResult.${result}`;
  return te(key) ? t(key) : result;
};

const formatResolvedSummary = (name?: string, result?: string) => {
  const resultLabel = formatHandleResult(result);
  if (name && name.trim()) {
    return t('desk.inbox.handledBySummary', { name: name.trim(), result: resultLabel });
  }
  return t('desk.inbox.handledGenericSummary', { result: resultLabel });
};

const trackNotification = (handle: NotificationHandle) => {
  activeInboxNotifications.add(handle);
  return handle;
};

watch(
  () => notices.latest,
  item => {
    noticeNotification?.close();
    if (item) {
      noticeNotification = ElNotification({
        title: t('common.noticeRealtime.updatedTitle'),
        message: item.title,
        duration: 5000,
      });
    }
  }
);

const unsubscribeMessage = inbox.onMessage(item => {
  const target = resolveInboxTarget(item);
  const children = [
    h('div', { style: 'font-weight: 500; color: var(--saber-text-primary);' }, item.title),
  ];
  if (item.summary) {
    children.push(
      h(
        'div',
        { style: 'margin-top: var(--saber-space-1); color: var(--saber-text-secondary);' },
        item.summary
      )
    );
  }
  if (target) {
    children.push(
      h(
        'div',
        {
          style:
            'margin-top: var(--saber-space-1); color: var(--el-color-primary); font-size: var(--saber-font-size-xs);',
        },
        t('common.noticeRealtime.inboxClickHint')
      )
    );
  }

  let handle: NotificationHandle | undefined;
  handle = trackNotification(
    ElNotification({
      title: t('common.noticeRealtime.inboxMessageTitle'),
      type: item.action_status === 'OPEN' ? 'warning' : 'info',
      duration: 6000,
      message: h('div', { style: target ? 'cursor: pointer;' : undefined }, children),
      onClose: () => {
        if (handle) activeInboxNotifications.delete(handle);
      },
      onClick: () => {
        handle?.close();
        if (!item.is_read && item.id) {
          void inbox.markRead(item.id).catch(() => undefined);
        }
        if (target) {
          void router.push(target);
        }
      },
    })
  );
});

const unsubscribeResolved = inbox.onResolved(resolved => {
  const summary = formatResolvedSummary(resolved.handled_by_name, resolved.handle_result);
  let handle: NotificationHandle | undefined;
  handle = trackNotification(
    ElNotification({
      title: t('desk.inbox.realtimeTitle'),
      message: summary,
      type: 'info',
      duration: 4500,
      onClose: () => {
        if (handle) activeInboxNotifications.delete(handle);
      },
    })
  );
});

onMounted(notices.start);

onBeforeUnmount(() => {
  unsubscribeMessage();
  unsubscribeResolved();
  noticeNotification?.close();
  activeInboxNotifications.forEach(item => item.close());
  activeInboxNotifications.clear();
  notices.stop();
});
</script>
