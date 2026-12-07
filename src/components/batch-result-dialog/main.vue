<template>
  <app-dialog
    v-model="visible"
    class="batch-result-dialog"
    size="md"
    :title="dialogTitle"
    :subtitle="subtitle"
    :submitting="isRetrying"
    @close="emit('close')"
  >
    <template v-if="$slots.status" #status>
      <slot name="status" />
    </template>

    <div class="batch-result-dialog__summary">
      <status-tag
        v-if="resolvedTotal > 0"
        tone="neutral"
        :label="t('common.batchResult.summaryTotal', { count: resolvedTotal })"
      />
      <status-tag
        v-if="resolvedTotal > 0 || resolvedSuccessCount > 0"
        :tone="resolvedSuccessCount > 0 ? 'success' : 'neutral'"
        :label="t('common.batchResult.summarySuccess', { count: resolvedSuccessCount })"
      />
      <status-tag
        :tone="failedCount > 0 ? 'danger' : 'neutral'"
        :label="t('common.batchResult.summaryFailed', { count: failedCount })"
      />
    </div>

    <div v-if="items.length > 0" class="batch-result-dialog__table-wrap">
      <el-table :data="items" row-key="id" size="small" class="batch-result-dialog__table">
        <el-table-column
          :label="targetLabel || t('common.batchResult.targetColumn')"
          min-width="180"
        >
          <template #default="{ row }">
            <div class="batch-result-dialog__target">
              <copy-chip
                :value="row.id"
                :label="targetLabel || t('common.batchResult.targetColumn')"
                plain
                mono
              />
              <span
                v-if="row.label && row.label !== row.id"
                class="batch-result-dialog__target-label"
              >
                {{ row.label }}
              </span>
            </div>
          </template>
        </el-table-column>
        <el-table-column
          :label="reasonLabel || t('common.batchResult.reasonColumn')"
          min-width="260"
        >
          <template #default="{ row }">
            <span class="batch-result-dialog__reason">{{ row.reason }}</span>
          </template>
        </el-table-column>
      </el-table>
    </div>

    <el-empty v-else :description="t('common.batchResult.empty')" :image-size="64" />

    <template v-if="$slots['footer-extra']" #footer-extra>
      <slot name="footer-extra" />
    </template>

    <template #footer="{ close }">
      <slot
        name="footer"
        :close="close"
        :retry="handleRetry"
        :retrying="isRetrying"
        :can-retry="canRetry"
      >
        <el-button :disabled="isRetrying" @click="close">
          {{ t('common.close') }}
        </el-button>
        <el-button
          v-if="canRetry"
          type="primary"
          :loading="isRetrying"
          :disabled="isRetrying"
          @click="handleRetry"
        >
          {{
            isRetrying
              ? t('common.batchResult.retrying')
              : retryText || t('common.batchResult.retryFailed')
          }}
        </el-button>
      </slot>
    </template>
  </app-dialog>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import AppDialog from '@/components/app-dialog/main.vue';
import CopyChip from '@/components/copy-chip/main.vue';
import StatusTag from '@/components/status-tag/main.vue';

export interface BatchResultItem {
  id: string;
  label?: string;
  reason: string;
}

interface BatchResultDialogProps {
  modelValue: boolean;
  title?: string;
  subtitle?: string;
  total?: number;
  successCount?: number;
  items: BatchResultItem[];
  targetLabel?: string;
  reasonLabel?: string;
  retryText?: string;
  retrying?: boolean;
  showRetry?: boolean;
  retryHandler?: () => void | Promise<void>;
}

const props = withDefaults(defineProps<BatchResultDialogProps>(), {
  title: undefined,
  subtitle: undefined,
  total: undefined,
  successCount: undefined,
  targetLabel: undefined,
  reasonLabel: undefined,
  retryText: undefined,
  retrying: false,
  showRetry: false,
  retryHandler: undefined,
});

const emit = defineEmits<{
  'update:modelValue': [visible: boolean];
  retry: [];
  close: [];
}>();

const { t } = useI18n();
const internalRetrying = ref(false);

const visible = computed({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const dialogTitle = computed(() => props.title || t('common.batchResult.title'));
const failedCount = computed(() => props.items.length);
const resolvedSuccessCount = computed(() => {
  if (typeof props.successCount === 'number') return Math.max(0, props.successCount);
  if (typeof props.total === 'number') return Math.max(0, props.total - failedCount.value);
  return 0;
});
const resolvedTotal = computed(() => {
  if (typeof props.total === 'number') return Math.max(0, props.total);
  return resolvedSuccessCount.value + failedCount.value;
});
const canRetry = computed(
  () => (props.showRetry || typeof props.retryHandler === 'function') && failedCount.value > 0
);
const isRetrying = computed(() => props.retrying || internalRetrying.value);

const handleRetry = async () => {
  if (isRetrying.value || !canRetry.value) return;
  emit('retry');
  if (typeof props.retryHandler === 'function') {
    internalRetrying.value = true;
    try {
      await props.retryHandler();
    } finally {
      internalRetrying.value = false;
    }
  }
};
</script>

<style scoped lang="scss">
.batch-result-dialog__summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
  margin-bottom: var(--saber-space-4);
}

.batch-result-dialog__table-wrap {
  min-width: 0;
  overflow-x: auto;
}

.batch-result-dialog__table {
  width: 100%;
}

.batch-result-dialog__target {
  display: flex;
  min-width: 0;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--saber-space-1);
}

.batch-result-dialog__target-label {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-tight);
  overflow-wrap: anywhere;
}

.batch-result-dialog__reason {
  color: var(--saber-status-danger-text);
  font-size: var(--saber-font-size-sm);
  line-height: var(--saber-line-height-normal);
  overflow-wrap: anywhere;
}
</style>
