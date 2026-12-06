<template>
  <el-drawer
    v-model="visible"
    :class="['detail-drawer', `detail-drawer--${direction}`]"
    append-to-body
    :direction="direction"
    :size="drawerSize"
    :destroy-on-close="destroyOnClose"
    :close-on-click-modal="closeOnClickModal && !submitting"
    :close-on-press-escape="closeOnPressEscape && !submitting"
    :show-close="showClose && !submitting"
    :before-close="handleBeforeClose"
    @close="emit('close')"
  >
    <template #header="{ titleId, titleClass }">
      <div class="detail-drawer__header">
        <div class="detail-drawer__title-row">
          <span :id="titleId" :class="[titleClass, 'detail-drawer__title']">{{ title }}</span>
          <div v-if="$slots.status" class="detail-drawer__status">
            <slot name="status" />
          </div>
        </div>
        <div v-if="subtitle" class="detail-drawer__subtitle">{{ subtitle }}</div>
      </div>
    </template>

    <div v-loading="loading" class="detail-drawer__body" :class="`detail-drawer__body--${padding}`">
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
      <div class="detail-drawer__footer">
        <div v-if="$slots['footer-extra']" class="detail-drawer__footer-extra">
          <slot name="footer-extra" />
        </div>
        <div class="detail-drawer__buttons">
          <slot name="footer" :close="handleCancel" />
        </div>
      </div>
    </template>
  </el-drawer>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useOverlayCloseGuard } from '@/composables/useOverlayCloseGuard';

type DrawerDirection = 'rtl' | 'ltr' | 'ttb' | 'btt';
type DrawerSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';
type DrawerPadding = 'default' | 'compact' | 'none';

interface DetailDrawerProps {
  modelValue: boolean;
  title: string;
  subtitle?: string;
  loading?: boolean;
  failed?: boolean;
  submitting?: boolean;
  dirty?: boolean;
  confirmCloseTitle?: string;
  confirmCloseMessage?: string;
  size?: DrawerSize;
  direction?: DrawerDirection;
  padding?: DrawerPadding;
  destroyOnClose?: boolean;
  showClose?: boolean;
  closeOnClickModal?: boolean;
  closeOnPressEscape?: boolean;
}

const props = withDefaults(defineProps<DetailDrawerProps>(), {
  subtitle: undefined,
  loading: false,
  failed: false,
  submitting: false,
  dirty: false,
  confirmCloseTitle: undefined,
  confirmCloseMessage: undefined,
  size: 'md',
  direction: 'rtl',
  padding: 'default',
  destroyOnClose: true,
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
const drawerSize = computed(() => `var(--saber-drawer-size-${props.size})`);
const visible = computed({
  get: () => props.modelValue,
  set: value => {
    if (!value && props.submitting) return;
    emit('update:modelValue', value);
  },
});

const { canClose } = useOverlayCloseGuard({
  submitting: () => props.submitting,
  dirty: () => props.dirty,
  title: () => props.confirmCloseTitle,
  message: () => props.confirmCloseMessage,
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

<style scoped lang="scss">
:global(.detail-drawer.el-drawer) {
  max-width: 100vw;
  overflow: hidden;
  background: var(--saber-surface-drawer);
  box-shadow: var(--saber-shadow-drawer);
}

:global(.detail-drawer--rtl.el-drawer) {
  border-left: 1px solid var(--saber-overlay-border);
  border-radius: var(--saber-radius-drawer);
}

:global(.detail-drawer--ltr.el-drawer) {
  border-right: 1px solid var(--saber-overlay-border);
  border-radius: var(--saber-radius-drawer);
}

:global(.detail-drawer--ttb.el-drawer) {
  border-bottom: 1px solid var(--saber-overlay-border);
  border-radius: var(--saber-radius-drawer);
}

:global(.detail-drawer--btt.el-drawer) {
  border-top: 1px solid var(--saber-overlay-border);
  border-radius: var(--saber-radius-drawer);
}

:global(.detail-drawer .el-drawer__header) {
  display: flex;
  min-height: var(--saber-overlay-header-height);
  flex: 0 0 auto;
  align-items: center;
  padding: var(--saber-drawer-bar-padding-y, var(--saber-space-3)) var(--saber-overlay-body-padding);
  border-bottom: 1px solid var(--saber-border);
  margin-bottom: 0;
  color: var(--saber-text-primary);
}

:global(.detail-drawer .el-drawer__close-btn) {
  display: inline-flex;
  width: 32px;
  height: 32px;
  align-items: center;
  justify-content: center;
  padding: 0;
  border-radius: var(--saber-radius-control);
  color: var(--saber-text-tertiary);
  transition: color var(--saber-motion-fast), background-color var(--saber-motion-fast);
}

:global(.detail-drawer .el-drawer__close-btn:hover) {
  color: var(--saber-text-primary);
  background: var(--saber-surface-muted);
}

.detail-drawer__header {
  min-width: 0;
  flex: 1 1 auto;
  padding-right: var(--saber-space-3);
}

.detail-drawer__title-row,
.detail-drawer__status {
  display: flex;
  min-width: 0;
  align-items: center;
}

.detail-drawer__title-row {
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.detail-drawer__title {
  flex: 0 1 auto;
  min-width: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-lg);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
  letter-spacing: var(--saber-tracking-tight);
  overflow-wrap: anywhere;
}

.detail-drawer__subtitle {
  margin-top: var(--saber-space-1);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
  line-height: var(--saber-line-height-tight);
}

:global(.detail-drawer .el-drawer__body) {
  min-height: 0;
  padding: 0;
  overflow: auto;
}

.detail-drawer__body {
  min-height: 160px;
  padding: var(--saber-overlay-body-padding);

  > :deep(.el-alert) {
    margin-bottom: var(--saber-space-4);
  }
}

.detail-drawer__body--compact {
  padding: var(--saber-space-4);
}

.detail-drawer__body--none {
  min-height: 100%;
  padding: 0;
}

:global(.detail-drawer .el-drawer__footer) {
  min-height: var(--saber-overlay-footer-height);
  flex: 0 0 auto;
  padding: var(--saber-drawer-bar-padding-y, var(--saber-space-3)) var(--saber-overlay-body-padding);
  border-top: 1px solid var(--saber-border);
}

.detail-drawer__footer {
  display: flex;
  min-height: var(--saber-control-height);
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-4);
}

.detail-drawer__footer-extra,
.detail-drawer__buttons {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: var(--saber-space-2);

  :deep(.el-button + .el-button) {
    margin-left: 0;
  }
}

.detail-drawer__buttons {
  margin-left: auto;
}

@media (max-width: 767px) {
  :global(.detail-drawer.el-drawer) {
    width: 100% !important;
    border-radius: 0;
  }

  :global(.detail-drawer .el-drawer__header),
  :global(.detail-drawer .el-drawer__footer),
  .detail-drawer__body:not(.detail-drawer__body--none) {
    padding-right: var(--saber-space-4);
    padding-left: var(--saber-space-4);
  }
}
</style>
