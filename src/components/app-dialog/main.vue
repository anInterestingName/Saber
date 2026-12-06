<template>
  <el-dialog
    v-model="visible"
    class="app-dialog"
    append-to-body
    align-center
    :width="dialogWidth"
    :destroy-on-close="destroyOnClose"
    :close-on-click-modal="closeOnClickModal && !submitting"
    :close-on-press-escape="closeOnPressEscape && !submitting"
    :show-close="showClose && !submitting"
    :before-close="handleBeforeClose"
    @closed="emit('close')"
  >
    <template #header="{ titleId, titleClass }">
      <div class="app-dialog__header">
        <div class="app-dialog__title-row">
          <span :id="titleId" :class="[titleClass, 'app-dialog__title']">{{ title }}</span>
          <div v-if="$slots.status" class="app-dialog__status">
            <slot name="status" />
          </div>
        </div>
        <div v-if="subtitle" class="app-dialog__subtitle">{{ subtitle }}</div>
      </div>
    </template>

    <div v-loading="loading" class="app-dialog__body">
      <slot v-if="!failed" />
      <slot v-else name="failed" :retry="handleRetry">
        <el-result
          status="error"
          :title="t('common.loadFailed')"
          :sub-title="t('common.loadFailedHint')"
        >
          <template #extra>
            <el-button type="primary" :disabled="loading" @click="handleRetry">
              {{ t('common.reload') }}
            </el-button>
          </template>
        </el-result>
      </slot>
    </div>

    <template v-if="$slots.footer || $slots['footer-extra']" #footer>
      <div class="app-dialog__footer">
        <div class="app-dialog__footer-extra"><slot name="footer-extra" /></div>
        <div class="app-dialog__buttons">
          <slot name="footer" :close="handleCancel" />
        </div>
      </div>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useOverlayCloseGuard } from '@/composables/useOverlayCloseGuard';

type DialogSize = 'sm' | 'md' | 'lg';

interface AppDialogProps {
  modelValue: boolean;
  title: string;
  subtitle?: string;
  size?: DialogSize;
  loading?: boolean;
  failed?: boolean;
  submitting?: boolean;
  dirty?: boolean;
  confirmCloseTitle?: string;
  confirmCloseMessage?: string;
  destroyOnClose?: boolean;
  showClose?: boolean;
  closeOnClickModal?: boolean;
  closeOnPressEscape?: boolean;
}

const props = withDefaults(defineProps<AppDialogProps>(), {
  subtitle: undefined,
  size: 'md',
  loading: false,
  failed: false,
  submitting: false,
  dirty: false,
  confirmCloseTitle: undefined,
  confirmCloseMessage: undefined,
  destroyOnClose: false,
  showClose: true,
  closeOnClickModal: true,
  closeOnPressEscape: true,
});

const emit = defineEmits<{
  'update:modelValue': [visible: boolean];
  retry: [];
  cancel: [];
  close: [];
}>();

const { t } = useI18n();
const { canClose } = useOverlayCloseGuard({
  submitting: () => props.submitting,
  dirty: () => props.dirty,
  title: () => props.confirmCloseTitle,
  message: () => props.confirmCloseMessage,
});
const dialogWidth = computed(() => `var(--saber-dialog-size-${props.size})`);
const visible = computed({
  get: () => props.modelValue,
  set: value => {
    if (!value && props.submitting) return;
    emit('update:modelValue', value);
  },
});

const handleCancel = async () => {
  if (!(await canClose())) return;
  emit('cancel');
  visible.value = false;
};

const handleBeforeClose = async (done: () => void) => {
  if (!(await canClose())) return;
  emit('cancel');
  done();
};

const handleRetry = () => {
  if (!props.loading) emit('retry');
};
</script>

<style lang="scss">
.app-dialog {
  display: flex;
  max-height: calc(100vh - 32px);
  max-width: calc(100vw - 32px);
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--saber-overlay-border);
  border-radius: var(--saber-radius-overlay, var(--el-border-radius-base));
  background: var(--saber-surface-overlay);
  box-shadow: var(--saber-shadow-overlay);
}

.app-dialog .el-dialog__header {
  display: flex;
  min-height: var(--saber-overlay-header-height);
  flex: 0 0 auto;
  align-items: center;
  padding: var(--saber-space-3) var(--saber-overlay-body-padding);
  border-bottom: 1px solid var(--saber-border);
  margin-right: 0;
}

.app-dialog .el-dialog__headerbtn {
  top: var(--saber-space-3);
  right: var(--saber-space-4);
  width: 32px;
  height: 32px;
  border-radius: var(--saber-radius-control);
  transition: background-color var(--saber-motion-fast), color var(--saber-motion-fast);
}

.app-dialog .el-dialog__headerbtn:hover {
  background: var(--saber-surface-muted);
}

.app-dialog__header {
  min-width: 0;
  flex: 1 1 auto;
  padding-right: var(--saber-space-6);
}

.app-dialog__title-row,
.app-dialog__status,
.app-dialog__footer,
.app-dialog__footer-extra,
.app-dialog__buttons {
  display: flex;
  min-width: 0;
  align-items: center;
}

.app-dialog__title-row {
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.app-dialog__title {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-lg);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
  letter-spacing: var(--saber-tracking-tight);
}

.app-dialog__subtitle {
  margin-top: var(--saber-space-1);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
  line-height: var(--saber-line-height-tight);
}

.app-dialog .el-dialog__body {
  flex: 1 1 auto;
  min-height: 0;
  padding: var(--saber-overlay-body-padding);
  overflow: auto;
}

.app-dialog__body {
  min-height: 96px;
}

.app-dialog__body > .el-alert {
  margin-bottom: var(--saber-space-4);
}

.app-dialog .el-dialog__footer {
  min-height: var(--saber-overlay-footer-height);
  flex: 0 0 auto;
  padding: var(--saber-space-3) var(--saber-overlay-body-padding);
  border-top: 1px solid var(--saber-border);
}

.app-dialog__footer {
  min-height: var(--saber-control-height);
  justify-content: space-between;
  gap: var(--saber-space-4);
}

.app-dialog__footer-extra,
.app-dialog__buttons {
  gap: var(--saber-space-2);
}

.app-dialog__footer-extra .el-button + .el-button,
.app-dialog__buttons .el-button + .el-button {
  margin-left: 0;
}

@media (max-width: 767px) {
  .app-dialog {
    max-width: calc(100vw - 24px);
  }

  .app-dialog .el-dialog__header,
  .app-dialog .el-dialog__body,
  .app-dialog .el-dialog__footer {
    padding-right: var(--saber-space-4);
    padding-left: var(--saber-space-4);
  }
}
</style>
