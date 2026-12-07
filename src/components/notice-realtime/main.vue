<template><span hidden aria-hidden="true" /></template>
<script setup lang="ts">
import { h, onBeforeUnmount, onMounted, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { ElNotification } from 'element-plus';
import { useInboxStore } from '@/store/inbox';
import { useNoticeRealtimeStore } from '@/store/noticeRealtime';
import { resolveInboxTarget } from '@/utils/inboxRoute';

const { t, te } = useI18n();
const router = useRouter();
const notices = useNoticeRealtimeStore();
const inbox = useInboxStore();

type NotificationHandle = ReturnType<typeof ElNotification>;
let noticeNotification: NotificationHandle | undefined;
const activeInboxNotifications = new Set<NotificationHandle>();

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
            'margin-top: var(--saber-space-1); color: var(--saber-accent-text); font-size: var(--saber-font-size-xs);',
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
