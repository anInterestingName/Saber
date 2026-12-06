<template>
  <app-dialog
    v-model="visible"
    :title="title"
    :size="action === 'rollback' ? 'lg' : 'sm'"
    :submitting="submitting"
    :dirty="formDirty"
    @close="resetState"
  >
    <el-alert
      :title="consequenceTitle"
      :type="action === 'disable' ? 'error' : 'warning'"
      :closable="false"
      show-icon
    >
      <template #default>{{ consequence }}</template>
    </el-alert>

    <detail-section
      class="prompt-action-dialog__summary"
      variant="bordered"
      :columns="2"
      :divided="false"
    >
      <field-value :label="t('asset.actionDialog.fieldName')" :value="detail?.promptName" />
      <field-value
        :label="t('asset.actionDialog.fieldCode')"
        :value="detail?.promptCode"
        mono
        copyable
      />
      <field-value
        :label="t('asset.actionDialog.currentVersion')"
        :value="detail?.currentVersionNo ? `V${detail.currentVersionNo}` : undefined"
        mono
      />
      <field-value
        :label="t('asset.actionDialog.draftRevision')"
        :value="detail?.draftRevision"
        mono
        copyable
      />
      <field-value
        v-if="action === 'rollback'"
        :label="t('asset.actionDialog.targetVersion')"
        :value="targetVersion ? `V${targetVersion.versionNo}` : undefined"
        mono
      />
      <field-value :label="t('asset.actionDialog.expectedResult')" :value="nextVersionLabel" />
    </detail-section>

    <el-collapse
      v-if="action === 'rollback' && targetVersion"
      class="prompt-action-dialog__collapse"
    >
      <el-collapse-item :title="t('asset.actionDialog.compareCollapseTitle')" name="comparison">
        <el-table
          :data="rollbackComparison"
          :row-class-name="getComparisonRowClass"
          class="prompt-action-dialog__comparison"
        >
          <el-table-column
            prop="field"
            :label="t('asset.actionDialog.compareFieldCol')"
            min-width="110"
          />
          <el-table-column :label="t('asset.actionDialog.compareChangeCol')" min-width="96">
            <template #default="{ row }">
              <status-tag
                :tone="row.changed ? 'warning' : 'neutral'"
                :label="
                  row.changed
                    ? t('asset.actionDialog.compareChanged')
                    : t('asset.actionDialog.compareUnchanged')
                "
              />
            </template>
          </el-table-column>
          <el-table-column :label="t('asset.actionDialog.compareCurrentCol')" min-width="180">
            <template #default="{ row }">
              <div class="prompt-action-cell" :class="{ 'saber-mono': row.mono }">
                {{ row.current || t('asset.actionDialog.compareEmptyValue') }}
              </div>
            </template>
          </el-table-column>
          <el-table-column :label="t('asset.actionDialog.compareTargetCol')" min-width="180">
            <template #default="{ row }">
              <div class="prompt-action-cell" :class="{ 'saber-mono': row.mono }">
                {{ row.target || t('asset.actionDialog.compareEmptyValue') }}
              </div>
            </template>
          </el-table-column>
        </el-table>
      </el-collapse-item>
    </el-collapse>

    <el-form
      ref="formRef"
      class="prompt-action-dialog__form"
      :model="form"
      :rules="formRules"
      label-position="top"
    >
      <el-form-item :label="noteLabel" prop="note">
        <el-input
          v-model="form.note"
          type="textarea"
          :rows="5"
          maxlength="500"
          show-word-limit
          :disabled="submitting"
          :placeholder="t('asset.actionDialog.notePlaceholder', { label: noteLabel })"
        />
      </el-form-item>
    </el-form>

    <el-alert
      v-if="conflict"
      :title="t('asset.actionDialog.conflictTitle')"
      type="error"
      :closable="false"
      show-icon
    >
      <el-button @click="reloadContext">{{ t('asset.actionDialog.loadLatestState') }}</el-button>
    </el-alert>

    <template #footer="{ close }">
      <div class="prompt-action-dialog__footer">
        <el-button :disabled="submitting" @click="close">{{ t('common.cancel') }}</el-button>
        <el-button
          :type="action === 'disable' ? 'danger' : 'primary'"
          :loading="submitting"
          :disabled="!detail || submitting || conflict || !actionAllowed"
          @click="confirmAction"
        >
          {{ confirmText }}
        </el-button>
      </div>
    </template>
  </app-dialog>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { ElForm, ElMessage, type FormRules } from 'element-plus';
import { BladeBusinessError } from '@/axios';
import AppDialog from '@/components/app-dialog/main.vue';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { useFormDirty } from '@/composables/useFormDirty';
import {
  disablePrompt,
  publishPrompt,
  rollbackPrompt,
  type PromptDetail,
  type PromptMutation,
  type PromptVersion,
} from '@/api/ai/prompt';

export type PromptAction = 'publish' | 'disable' | 'rollback';

interface ComparisonRow {
  field: string;
  current: string;
  target: string;
  changed: boolean;
  mono: boolean;
}

interface PromptActionDialogProps {
  modelValue: boolean;
  action: PromptAction;
  detail: PromptDetail | null;
  targetVersion?: PromptVersion | null;
}

const props = withDefaults(defineProps<PromptActionDialogProps>(), {
  targetVersion: null,
});

const emit = defineEmits<{
  'update:modelValue': [visible: boolean];
  completed: [mutation: PromptMutation];
  reload: [];
}>();

const { t } = useI18n();
const form = ref({ note: '' });
const formRef = ref<InstanceType<typeof ElForm>>();
const submitting = ref(false);
const conflict = ref(false);

const { dirty: formDirty, markClean } = useFormDirty(form);

const visible = computed({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});
const actionAllowed = computed(() => {
  if (!props.detail) return false;
  if (props.action === 'disable') return props.detail.actions.disableable;
  if (props.action === 'rollback') {
    return (
      props.detail.actions.rollbackable && props.targetVersion?.id !== props.detail.currentVersionId
    );
  }
  return props.detail.actions.publishable;
});
const rollbackComparison = computed<ComparisonRow[]>(() => {
  const current = props.detail?.currentVersion;
  const target = props.targetVersion;
  const currentVars = JSON.stringify(current?.variables ?? [], null, 2);
  const targetVars = JSON.stringify(target?.variables ?? [], null, 2);
  const items = [
    {
      field: t('asset.actionDialog.fieldName'),
      current: current?.promptName ?? '',
      target: target?.promptName ?? '',
      mono: false,
    },
    {
      field: t('asset.actionDialog.fieldType'),
      current: current?.promptType ?? '',
      target: target?.promptType ?? '',
      mono: true,
    },
    {
      field: t('asset.actionDialog.fieldFixedInstruction'),
      current: current?.fixedInstruction ?? '',
      target: target?.fixedInstruction ?? '',
      mono: true,
    },
    {
      field: t('asset.actionDialog.fieldUserTemplate'),
      current: current?.userTemplate ?? '',
      target: target?.userTemplate ?? '',
      mono: true,
    },
    {
      field: t('asset.actionDialog.fieldVariables'),
      current: currentVars,
      target: targetVars,
      mono: true,
    },
  ];
  return items.map(item => ({
    ...item,
    changed: item.current !== item.target,
  }));
});

const getComparisonRowClass = ({ row }: { row: ComparisonRow }) =>
  row.changed ? 'prompt-action-row--changed' : '';

const reloadContext = () => emit('reload');
watch(
  () => props.detail,
  () => {
    conflict.value = false;
  }
);
const republish = computed(() => props.action === 'publish' && props.detail?.status === 2);
const title = computed(() => {
  if (props.action === 'disable') return t('asset.actionDialog.titleDisable');
  if (props.action === 'rollback') return t('asset.actionDialog.titleRollback');
  return republish.value
    ? t('asset.actionDialog.titleRepublish')
    : t('asset.actionDialog.titlePublish');
});
const confirmText = computed(() => {
  if (props.action === 'disable') return t('asset.actionDialog.confirmDisable');
  if (props.action === 'rollback') return t('asset.actionDialog.confirmRollback');
  return republish.value
    ? t('asset.actionDialog.confirmRepublish')
    : t('asset.actionDialog.confirmPublish');
});
const noteLabel = computed(() =>
  props.action === 'disable'
    ? t('asset.actionDialog.disableNoteLabel')
    : t('asset.actionDialog.changeNoteLabel')
);
const nextVersionLabel = computed(() => {
  if (props.action === 'disable') return t('asset.actionDialog.nextStatusDisabled');
  return t('asset.actionDialog.nextVersionGen', {
    version: (props.detail?.currentVersionNo ?? 0) + 1,
  });
});
const consequenceTitle = computed(() => {
  if (props.action === 'disable') return t('asset.actionDialog.consequenceTitleDisable');
  if (props.action === 'rollback') return t('asset.actionDialog.consequenceTitleRollback');
  return republish.value
    ? t('asset.actionDialog.consequenceTitleRepublish')
    : t('asset.actionDialog.consequenceTitlePublish');
});
const consequence = computed(() => {
  if (props.action === 'disable') return t('asset.actionDialog.consequenceDisable');
  if (props.action === 'rollback') {
    return t('asset.actionDialog.consequenceRollback');
  }
  if (republish.value) return t('asset.actionDialog.consequenceRepublish');
  return props.detail?.draftDirty
    ? t('asset.actionDialog.consequencePublishDirty')
    : t('asset.actionDialog.consequencePublishClean');
});

const formRules = computed<FormRules>(() => ({
  note: [
    { required: true, message: t('asset.actionDialog.noteRequired'), trigger: 'blur' },
    { max: 500, message: t('asset.actionDialog.noteMax'), trigger: 'blur' },
  ],
}));

watch(
  () => props.modelValue,
  value => {
    if (value) {
      form.value = { note: '' };
      markClean();
      conflict.value = false;
      void nextTick(() => formRef.value?.clearValidate());
    }
  }
);

const confirmAction = async () => {
  if (!props.detail || !formRef.value || submitting.value || conflict.value || !actionAllowed.value)
    return;
  const valid = await formRef.value.validate().catch(() => false);
  if (!valid || submitting.value) return;
  if (props.action === 'rollback' && !props.targetVersion) {
    ElMessage.error(t('asset.actionDialog.rollbackTargetInvalid'));
    return;
  }
  const note = form.value.note.trim();
  submitting.value = true;
  conflict.value = false;
  try {
    let response;
    if (props.action === 'disable') {
      response = await disablePrompt({
        id: props.detail.id,
        lockVersion: props.detail.lockVersion,
        disableNote: note,
      });
    } else if (props.action === 'rollback') {
      response = await rollbackPrompt({
        id: props.detail.id,
        targetVersionId: props.targetVersion!.id,
        lockVersion: props.detail.lockVersion,
        changeNote: note,
      });
    } else {
      response = await publishPrompt({
        id: props.detail.id,
        lockVersion: props.detail.lockVersion,
        changeNote: note,
      });
    }
    const mutation = response.data.data;
    markClean();
    visible.value = false;
    ElMessage.success(
      props.action === 'disable'
        ? t('asset.actionDialog.disableSuccess')
        : mutation.versionNo
        ? t('asset.actionDialog.actionSuccessWithVersion', { version: mutation.versionNo })
        : t('asset.actionDialog.actionSuccess')
    );
    emit('completed', mutation);
  } catch (error) {
    if (error instanceof BladeBusinessError && error.code === 48004) conflict.value = true;
  } finally {
    submitting.value = false;
  }
};

const resetState = () => {
  form.value = { note: '' };
  markClean();
  conflict.value = false;
  submitting.value = false;
  formRef.value?.clearValidate();
};
</script>

<style scoped lang="scss">
.prompt-action-dialog__summary,
.prompt-action-dialog__collapse,
.prompt-action-dialog__form {
  margin-top: var(--saber-space-4);
}

.prompt-action-dialog__comparison :deep(.prompt-action-row--changed > td) {
  background: var(--saber-status-warning-soft);
}

.prompt-action-cell {
  max-height: 220px;
  overflow-y: auto;
  font-size: var(--saber-font-size-sm);
  line-height: var(--saber-line-height-normal);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.prompt-action-dialog__footer {
  display: flex;
  justify-content: flex-end;
  gap: var(--saber-space-2);

  :deep(.el-button + .el-button) {
    margin-left: 0;
  }
}
</style>
