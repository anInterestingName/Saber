<template>
  <detail-drawer
    v-model="visible"
    :title="t('desk.notice.viewTitle')"
    size="lg"
    :loading="loading"
    :failed="failed"
    @retry="handleRetry"
    @close="handleClose"
  >
    <article v-if="detail" class="notice-reader">
      <header class="notice-reader__header">
        <h2 class="notice-reader__title">{{ detail.title || '—' }}</h2>
        <div class="notice-reader__meta">
          <dict-tag code="notice" :value="detail.category" value-type="number" />
          <status-tag
            v-if="resolvedIsRead !== undefined"
            :tone="resolvedIsRead ? 'neutral' : 'info'"
            :label="resolvedIsRead ? t('desk.notice.read') : t('desk.notice.unread')"
          />
          <span class="notice-reader__time saber-mono">
            {{ detail.releaseTime || detail.createTime || '—' }}
          </span>
        </div>
      </header>

      <inline-hint
        v-if="compatibilityRisk"
        tone="warning"
        :text="t('desk.notice.compatibilityRisk')"
      />

      <div class="notice-reader__body">
        <el-empty
          v-if="isEmptyContent"
          :description="t('wel.workspace.noticeEmptyContent')"
          :image-size="64"
        />
        <notice-viewer v-else :model-value="safeHtml" />
      </div>
    </article>

    <template #footer="{ close }">
      <el-button @click="close">{{ t('common.close') }}</el-button>
      <el-button
        v-if="canManageNotices"
        type="primary"
        @click="handleManage(close)"
      >
        {{ t('wel.workspace.manageNoticesAction') }}
      </el-button>
    </template>
  </detail-drawer>
</template>

<script setup lang="ts">
import { computed, onScopeDispose, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { getNotice, markNoticeRead, type NoticeRecord } from '@/api/desk/notice';
import DetailDrawer from '@/components/detail-drawer/main.vue';
import DictTag from '@/components/dict-tag/main.vue';
import InlineHint from '@/components/inline-hint/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { useRemoteDetail } from '@/composables/useRemoteDetail';
import { useRealtimeStore, type NoticeDeletedPayload } from '@/store/realtime';
import { showWarningMessage } from '@/utils/feedback';
import {
  hasNoticeHtmlCompatibilityRisk,
  isNoticeHtmlEmpty,
  sanitizeNoticeHtml,
} from '@/utils/noticeHtml';
import NoticeViewer from '@/views/desk/components/notice-viewer.vue';

interface NoticeReaderDrawerProps {
  modelValue: boolean;
  noticeId?: string;
  canManageNotices?: boolean;
  isRead?: boolean;
}

const props = withDefaults(defineProps<NoticeReaderDrawerProps>(), {
  noticeId: undefined,
  canManageNotices: false,
  isRead: undefined,
});

const emit = defineEmits<{
  'update:modelValue': [visible: boolean];
  manage: [];
  read: [payload: { id: string; unreadCount?: number }];
  deleted: [id: string];
}>();

const { t } = useI18n();
const realtimeStore = useRealtimeStore();

const visible = computed({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const {
  data: detail,
  loading,
  failed,
  load,
  clear,
} = useRemoteDetail<NoticeRecord, string>(async id => {
  const response = await getNotice(id);
  return response.data.data;
});

const markingIds = new Set<string>();
const markedReadIds = new Set<string>();
const locallyReadId = ref<string | null>(null);

const resolvedIsRead = computed<boolean | undefined>(() => {
  if (!detail.value) return undefined;
  if (locallyReadId.value === detail.value.id || markedReadIds.has(detail.value.id)) {
    return true;
  }
  if (detail.value.is_read !== undefined) return detail.value.is_read;
  return props.isRead;
});

const ensureMarkedRead = async (record: NoticeRecord) => {
  const id = record.id;
  if (!id) return;
  const shouldMark = record.is_read === false || (props.isRead === false && record.is_read !== true);
  if (!shouldMark || markingIds.has(id) || markedReadIds.has(id)) return;
  markingIds.add(id);
  try {
    const res = await markNoticeRead(id, true);
    markedReadIds.add(id);
    if (detail.value?.id === id) {
      locallyReadId.value = id;
    }
    const rawCount = Number(res?.unread_count);
    emit('read', {
      id,
      unreadCount: Number.isFinite(rawCount) && rawCount >= 0 ? Math.trunc(rawCount) : undefined,
    });
  } catch {
    // 静默失败不阻塞阅读，下次打开可重试标记已读。
  } finally {
    markingIds.delete(id);
  }
};

const compatibilityRisk = computed(() =>
  detail.value ? hasNoticeHtmlCompatibilityRisk(detail.value.content) : false
);
const safeHtml = computed(() => sanitizeNoticeHtml(detail.value?.content));
const isEmptyContent = computed(() => isNoticeHtmlEmpty(safeHtml.value));

watch(
  detail,
  record => {
    if (record && props.modelValue) {
      void ensureMarkedRead(record);
    }
  },
  { flush: 'post' }
);

watch(
  [() => props.modelValue, () => props.noticeId],
  ([isOpen, id]) => {
    if (isOpen && id) {
      locallyReadId.value = null;
      void load(id);
    } else if (!isOpen) {
      locallyReadId.value = null;
      clear();
    }
  },
  { immediate: true }
);

const unsubDeleted = realtimeStore.onEvent<NoticeDeletedPayload>('notice.deleted', payload => {
  if (!props.modelValue || !props.noticeId) return;
  const deletedIds = Array.isArray(payload?.notice_ids) ? payload.notice_ids.map(String) : [];
  if (!deletedIds.includes(props.noticeId)) return;
  const deletedId = props.noticeId;
  showWarningMessage(t('desk.notice.deletedNoticeHint'));
  emit('update:modelValue', false);
  emit('deleted', deletedId);
});

onScopeDispose(() => {
  unsubDeleted();
});

const handleRetry = () => {
  if (props.noticeId) {
    void load(props.noticeId);
  }
};

const handleClose = () => {
  clear();
};

const handleManage = async (close: () => Promise<void> | void) => {
  await close();
  emit('manage');
};
</script>

<style scoped lang="scss">
.notice-reader {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-4);
}

.notice-reader__header {
  padding-bottom: var(--saber-space-4);
  border-bottom: 1px solid var(--saber-border);
}

.notice-reader__title {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-xl);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.notice-reader__meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--saber-space-3);
  margin-top: var(--saber-space-2);
}

.notice-reader__time {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

.notice-reader__body {
  min-width: 0;
}
</style>
