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
        <notice-editor v-else :model-value="safeHtml" disabled />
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
import { computed, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { getNotice, type NoticeRecord } from '@/api/desk/notice';
import DetailDrawer from '@/components/detail-drawer/main.vue';
import DictTag from '@/components/dict-tag/main.vue';
import InlineHint from '@/components/inline-hint/main.vue';
import { useRemoteDetail } from '@/composables/useRemoteDetail';
import {
  hasNoticeHtmlCompatibilityRisk,
  isNoticeHtmlEmpty,
  sanitizeNoticeHtml,
} from '@/utils/noticeHtml';
import NoticeEditor from '@/views/desk/components/notice-editor.vue';

interface NoticeReaderDrawerProps {
  modelValue: boolean;
  noticeId?: string;
  canManageNotices?: boolean;
}

const props = withDefaults(defineProps<NoticeReaderDrawerProps>(), {
  noticeId: undefined,
  canManageNotices: false,
});

const emit = defineEmits<{
  'update:modelValue': [visible: boolean];
  manage: [];
}>();

const { t } = useI18n();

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

const compatibilityRisk = computed(() =>
  detail.value ? hasNoticeHtmlCompatibilityRisk(detail.value.content) : false
);
const safeHtml = computed(() => sanitizeNoticeHtml(detail.value?.content));
const isEmptyContent = computed(() => isNoticeHtmlEmpty(safeHtml.value));

watch(
  [() => props.modelValue, () => props.noticeId],
  ([isOpen, id]) => {
    if (isOpen && id) {
      void load(id);
    } else if (!isOpen) {
      clear();
    }
  },
  { immediate: true }
);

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
