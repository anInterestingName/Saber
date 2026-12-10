<template>
  <form-dialog
    v-model="visible"
    mode="edit"
    size="sm"
    :entity-name="t('resource.attach.editEntityName')"
    :subtitle="t('resource.attach.editSubtitle')"
    :submitting="submitting"
    :dirty="dirty"
    destroy-on-close
    @confirm="handleSubmit"
    @cancel="handleReset"
    @close="handleReset"
  >
    <el-form ref="formRef" :model="form" :rules="rules" label-position="top">
      <el-form-item :label="t('resource.attach.detailObjectKey')">
        <div class="attach-edit-key">
          <span class="attach-edit-key__value saber-mono">{{ attach?.name || '—' }}</span>
          <copy-chip
            v-if="attach?.name"
            :value="attach.name"
            :label="t('resource.attach.detailObjectKey')"
            plain
          />
        </div>
        <inline-hint
          class="attach-edit-hint"
          tone="info"
          :text="t('resource.attach.editKeyHint')"
        />
      </el-form-item>

      <el-form-item :label="t('resource.attach.fileName')" prop="original_name">
        <el-input v-model="form.original_name" maxlength="255" clearable />
      </el-form-item>

      <el-form-item :label="t('resource.attach.remark')" prop="remark">
        <el-input
          v-model="form.remark"
          type="textarea"
          :rows="3"
          maxlength="500"
          show-word-limit
          :placeholder="t('resource.attach.editRemarkPlaceholder')"
        />
      </el-form-item>
    </el-form>
  </form-dialog>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import type { FormInstance, FormRules } from 'element-plus';
import CopyChip from '@/components/copy-chip/main.vue';
import FormDialog from '@/components/form-dialog/main.vue';
import InlineHint from '@/components/inline-hint/main.vue';
import { useFormDirty } from '@/composables/useFormDirty';
import { updateAttach, type Attachment } from '@/api/resource/management';
import { showSuccessMessage } from '@/utils/feedback';

interface AttachEditDialogProps {
  modelValue: boolean;
  attach?: Attachment | null;
}

interface AttachEditForm {
  original_name: string;
  remark: string;
}

const props = withDefaults(defineProps<AttachEditDialogProps>(), {
  attach: null,
});

const emit = defineEmits<{
  'update:modelValue': [visible: boolean];
  saved: [attach: Attachment];
}>();

const { t } = useI18n();
const formRef = ref<FormInstance>();
const submitting = ref(false);

const form = ref<AttachEditForm>({
  original_name: '',
  remark: '',
});

const visible = computed({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const { dirty, markClean, reset } = useFormDirty(form, {
  enabled: () => visible.value,
});

const RESERVED_FILENAME_CHAR_RE = /[:*?"<>|]/;

const hasControlChar = (value: string) => {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code < 32 || code === 127) return true;
  }
  return false;
};

const validateFileName = (_rule: object, value: string, callback: (error?: Error) => void) => {
  const trimmed = (value ?? '').trim();
  if (!trimmed) {
    callback(new Error(t('resource.attach.editFileNameRequired')));
    return;
  }
  if (
    trimmed.startsWith('.') ||
    trimmed.includes('/') ||
    trimmed.includes('\\') ||
    trimmed.includes('..') ||
    hasControlChar(trimmed) ||
    RESERVED_FILENAME_CHAR_RE.test(trimmed)
  ) {
    callback(new Error(t('resource.attach.editFileNameInvalid')));
    return;
  }
  const lastDot = trimmed.lastIndexOf('.');
  const stem = lastDot > 0 ? trimmed.slice(0, lastDot).trim() : '';
  const nextExt = lastDot > 0 && lastDot < trimmed.length - 1 ? trimmed.slice(lastDot + 1).toLowerCase() : '';
  if (!stem || !nextExt) {
    callback(new Error(t('resource.attach.editFileNameExtRequired')));
    return;
  }
  const expectedExt = (props.attach?.extension || '').replace(/^\./, '').trim().toLowerCase();
  if (expectedExt && nextExt !== expectedExt) {
    callback(new Error(t('resource.attach.editFileNameExtImmutable', { ext: expectedExt })));
    return;
  }
  callback();
};

const rules = computed<FormRules>(() => ({
  original_name: [
    {
      required: true,
      validator: validateFileName,
      trigger: 'blur',
    },
  ],
  remark: [
    {
      max: 500,
      message: t('resource.attach.editRemarkTooLong'),
      trigger: 'blur',
    },
  ],
}));

watch(
  [() => props.modelValue, () => props.attach],
  ([open, target]) => {
    if (open && target) {
      form.value = {
        original_name: target.original_name || '',
        remark: target.remark || '',
      };
      markClean();
      void nextTick(() => formRef.value?.clearValidate());
    }
  },
  { immediate: true }
);

const handleReset = () => {
  reset({ original_name: '', remark: '' });
  formRef.value?.clearValidate();
};

const handleSubmit = async () => {
  if (submitting.value || !props.attach) return;
  if (!(await formRef.value?.validate().catch(() => false))) return;

  submitting.value = true;
  try {
    const res = await updateAttach({
      id: props.attach.id,
      original_name: form.value.original_name.trim(),
      remark: form.value.remark.trim(),
    });
    const updated = res.data.data ?? {
      ...props.attach,
      original_name: form.value.original_name.trim(),
      remark: form.value.remark.trim(),
    };
    markClean();
    visible.value = false;
    showSuccessMessage(t('resource.attach.editSaveSuccess'));
    emit('saved', updated);
  } catch {
    /* axios.ts 统一提示错误，保留输入 */
  } finally {
    submitting.value = false;
  }
};
</script>

<style scoped lang="scss">
.attach-edit-key {
  display: flex;
  width: 100%;
  min-width: 0;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
  padding: var(--saber-space-2) var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
}

.attach-edit-key__value {
  min-width: 0;
  flex: 1 1 auto;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
  overflow-wrap: anywhere;
}

.attach-edit-hint {
  margin-top: var(--saber-space-2);
}
</style>
