<template>
  <app-dialog
    v-model="visible"
    class="form-dialog"
    :title="title"
    :subtitle="subtitle"
    :size="size"
    :loading="loading"
    :failed="failed"
    :submitting="submitting"
    :dirty="dirty"
    :confirm-close-title="confirmCloseTitle"
    :confirm-close-message="confirmCloseMessage"
    :destroy-on-close="destroyOnClose"
    :show-close="showClose"
    :close-on-click-modal="closeOnClickModal"
    :close-on-press-escape="closeOnPressEscape"
    @retry="emit('retry')"
    @cancel="emit('cancel')"
    @close="emit('close')"
  >
    <template v-if="$slots.status" #status>
      <slot name="status" />
    </template>

    <slot />

    <template v-if="$slots.failed" #failed="{ retry }">
      <slot name="failed" :retry="retry" />
    </template>

    <template v-if="$slots['footer-extra']" #footer-extra>
      <slot name="footer-extra" />
    </template>

    <template #footer="{ close }">
      <el-button :disabled="submitting" @click="close">
        {{ mode === 'view' ? t('common.close') : t('common.cancel') }}
      </el-button>
      <el-button
        v-if="mode === 'view' && canEdit"
        type="primary"
        :disabled="loading || failed || submitting"
        @click="emit('edit')"
      >
        {{ t('common.edit') }}
      </el-button>
      <el-button
        v-else-if="mode !== 'view'"
        type="primary"
        :loading="submitting"
        :disabled="loading || failed || submitting || confirmDisabled"
        @click="emit('confirm')"
      >
        {{ confirmText ?? (mode === 'add' ? t('common.create') : t('common.save')) }}
      </el-button>
    </template>
  </app-dialog>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import AppDialog from '@/components/app-dialog/main.vue';
import type { CrudMode } from '@/types/crud';

type DialogSize = 'sm' | 'md' | 'lg';

interface FormDialogProps {
  modelValue: boolean;
  mode: CrudMode;
  entityName: string;
  title?: string;
  confirmText?: string;
  size?: DialogSize;
  subtitle?: string;
  submitting?: boolean;
  loading?: boolean;
  failed?: boolean;
  confirmDisabled?: boolean;
  dirty?: boolean;
  confirmCloseTitle?: string;
  confirmCloseMessage?: string;
  canEdit?: boolean;
  destroyOnClose?: boolean;
  showClose?: boolean;
  closeOnClickModal?: boolean;
  closeOnPressEscape?: boolean;
}

const props = withDefaults(defineProps<FormDialogProps>(), {
  size: 'md',
  subtitle: undefined,
  submitting: false,
  loading: false,
  failed: false,
  confirmDisabled: false,
  dirty: false,
  confirmCloseTitle: undefined,
  confirmCloseMessage: undefined,
  canEdit: false,
  destroyOnClose: false,
  showClose: true,
  closeOnClickModal: true,
  closeOnPressEscape: true,
});

const emit = defineEmits<{
  'update:modelValue': [visible: boolean];
  retry: [];
  edit: [];
  confirm: [];
  cancel: [];
  close: [];
}>();

const { t } = useI18n();
const modeKeyMap: { [key in CrudMode]: string } = {
  add: 'common.dialog.createEntity',
  edit: 'common.dialog.editEntity',
  view: 'common.dialog.viewEntity',
};
const title = computed(
  () => props.title ?? t(modeKeyMap[props.mode], { entity: props.entityName })
);
const visible = computed({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});
</script>
