<template>
  <app-dialog
    v-model="visible"
    class="prompt-editor-dialog"
    size="lg"
    destroy-on-close
    :title="dialogTitle"
    :loading="loading"
    :failed="loadFailed"
    :submitting="saving"
    :dirty="formDirty"
    @retry="loadDetail"
    @close="resetDialog"
  >
    <div class="prompt-editor-dialog__body">
      <el-form
        ref="formRef"
        :model="form"
        :rules="formRules"
        :disabled="readonly"
        label-width="auto"
        status-icon
      >
        <section class="prompt-editor-section">
          <div class="prompt-editor-section__heading">
            <h3>{{ t('asset.editorDialog.basicInfo') }}</h3>
          </div>
          <el-row :gutter="16">
            <el-col :xs="24" :md="12">
              <el-form-item :label="t('asset.editorDialog.name')" prop="promptName">
                <el-input
                  v-model="form.promptName"
                  maxlength="100"
                  :placeholder="t('asset.editorDialog.namePlaceholder')"
                />
              </el-form-item>
            </el-col>
            <el-col :xs="24" :md="12">
              <el-form-item :label="t('asset.editorDialog.code')" prop="promptCode">
                <el-input
                  v-model="form.promptCode"
                  :disabled="readonly || internalMode !== 'add'"
                  maxlength="64"
                  :placeholder="t('asset.editorDialog.codePlaceholder')"
                  @blur="normalizeCode"
                />
              </el-form-item>
            </el-col>
          </el-row>
          <el-row :gutter="16">
            <el-col :xs="24" :md="12">
              <el-form-item :label="t('asset.editorDialog.type')" prop="promptType">
                <el-select
                  v-model="form.promptType"
                  :placeholder="t('asset.editorDialog.typePlaceholder')"
                >
                  <el-option
                    v-for="option in promptTypeOptions"
                    :key="option.value"
                    :label="option.label"
                    :value="option.value"
                  />
                </el-select>
              </el-form-item>
            </el-col>
            <el-col :xs="24" :md="12">
              <el-form-item :label="t('asset.editorDialog.publishMode')" prop="publishMode">
                <el-select
                  v-model="form.publishMode"
                  :placeholder="t('asset.editorDialog.publishModePlaceholder')"
                >
                  <el-option
                    v-for="option in promptPublishModeOptions"
                    :key="option.value"
                    :label="option.label"
                    :value="option.value"
                    :disabled="option.value === 2 && !canUseAutoPublish"
                  />
                </el-select>
              </el-form-item>
            </el-col>
          </el-row>
          <el-alert
            v-if="form.publishMode === 2 && !readonly"
            class="prompt-editor-auto-alert"
            :title="t('asset.editorDialog.autoPublishAlert')"
            type="warning"
            :closable="false"
            show-icon
          />
          <el-form-item
            v-if="form.publishMode === 2 || (readonly && currentVersionNo)"
            :label="t('asset.editorDialog.changeNote')"
            :prop="readonly ? undefined : 'changeNote'"
          >
            <el-input
              v-model="form.changeNote"
              type="textarea"
              :rows="3"
              maxlength="500"
              :show-word-limit="!readonly"
              :placeholder="
                readonly
                  ? t('asset.editorDialog.changeNoteEmptyReadonly')
                  : t('asset.editorDialog.changeNotePlaceholder')
              "
            />
          </el-form-item>
          <el-descriptions v-if="internalMode !== 'add'" :column="4" border>
            <el-descriptions-item :label="t('asset.editorDialog.status')">
              <el-tag :type="statusType">{{ statusLabel }}</el-tag>
            </el-descriptions-item>
            <el-descriptions-item :label="t('asset.editorDialog.currentVersion')">
              {{ currentVersionNo ? `V${currentVersionNo}` : '-' }}
            </el-descriptions-item>
            <el-descriptions-item :label="t('asset.editorDialog.draftRevision')">{{
              draftRevision || '-'
            }}</el-descriptions-item>
            <el-descriptions-item :label="t('asset.editorDialog.draftChanges')">
              {{
                draftDirty ? t('asset.editorDialog.draftDirty') : t('asset.editorDialog.draftClean')
              }}
            </el-descriptions-item>
          </el-descriptions>
        </section>

        <section class="prompt-editor-section">
          <div class="prompt-editor-section__heading">
            <h3>{{ t('asset.editorDialog.contentTitle') }}</h3>
            <p>
              {{ t('asset.editorDialog.contentRulePrefix')
              }}<code v-pre>{{ variableName }}</code>{{ t('asset.editorDialog.contentRuleSuffix') }}
            </p>
          </div>
          <el-form-item :label="t('asset.editorDialog.fixedInstruction')" prop="fixedInstruction">
            <el-input
              v-model="form.fixedInstruction"
              type="textarea"
              :rows="8"
              maxlength="32768"
              show-word-limit
              :placeholder="t('asset.editorDialog.fixedInstructionPlaceholder')"
            />
          </el-form-item>
          <el-form-item :label="t('asset.editorDialog.userTemplate')" prop="userTemplate">
            <el-input
              v-model="form.userTemplate"
              type="textarea"
              :rows="8"
              maxlength="32768"
              show-word-limit
              :placeholder="t('asset.editorDialog.userTemplatePlaceholder')"
            />
          </el-form-item>
        </section>

        <section class="prompt-editor-section">
          <el-form-item class="prompt-editor-variables-item" label-width="0">
            <prompt-variable-editor
              v-model="form.variables"
              :disabled="readonly"
              :issues="warnings"
            />
          </el-form-item>
        </section>

        <section v-if="warnings.length" class="prompt-editor-section">
          <div class="prompt-editor-section__heading">
            <h3>{{ t('asset.editorDialog.serverWarnings') }}</h3>
          </div>
          <div class="prompt-editor-warnings">
            <el-alert
              v-for="(warning, index) in warnings"
              :key="index"
              :title="formatIssue(warning)"
              type="warning"
              :closable="false"
              show-icon
            />
          </div>
        </section>

        <el-alert
          v-if="conflictSummary"
          class="prompt-editor-conflict"
          :title="t('asset.editorDialog.conflictTitle')"
          type="error"
          :closable="false"
          show-icon
        >
          <template #default>
            {{
              t('asset.editorDialog.conflictDetail', {
                draftRevision: conflictSummary.draftRevision,
                lockVersion: conflictSummary.lockVersion,
              })
            }}
          </template>
        </el-alert>
      </el-form>
    </div>

    <template #footer="{ cancel }">
      <div class="prompt-editor-dialog__footer">
        <el-button :disabled="saving" @click="cancel">
          {{ readonly ? t('common.close') : t('common.cancel') }}
        </el-button>
        <el-button
          v-if="canPreview && !loadFailed"
          :icon="View"
          :disabled="loading || saving"
          @click="previewVisible = true"
        >
          {{ t('asset.editorDialog.preview') }}
        </el-button>
        <el-button
          v-if="!readonly && canSaveCurrentMode && !loadFailed"
          type="primary"
          :icon="DocumentChecked"
          :loading="saving"
          :disabled="loading || saving"
          @click="saveDraft"
        >
          {{ saveButtonText }}
        </el-button>
      </div>
    </template>
  </app-dialog>

  <prompt-preview-drawer v-model="previewVisible" :snapshot="previewSnapshot" />
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { DocumentChecked, View } from '@element-plus/icons-vue';
import { ElForm, ElMessage, type FormRules } from 'element-plus';
import PromptVariableEditor from './prompt-variable-editor.vue';
import PromptPreviewDrawer from './prompt-preview-drawer.vue';
import AppDialog from '@/components/app-dialog/main.vue';
import { BladeBusinessError } from '@/axios';
import {
  createPrompt,
  getPromptDetail,
  promptPublishModeOptions,
  promptTypeOptions,
  updatePrompt,
  type PromptDetail,
  type PromptDraftPayload,
  type PromptMutation,
  type PromptValidationIssue,
} from '@/api/ai/prompt';
import type { CrudMode } from '@/types/crud';
import { normalizePromptVariable } from '../promptVariable';

interface PromptEditorDialogProps {
  modelValue: boolean;
  mode: CrudMode;
  promptId?: string;
  canPreview?: boolean;
  canPublish?: boolean;
  canCreate?: boolean;
  canEdit?: boolean;
}

const props = withDefaults(defineProps<PromptEditorDialogProps>(), {
  promptId: undefined,
  canPreview: false,
  canPublish: false,
  canCreate: false,
  canEdit: false,
});

const emit = defineEmits<{
  'update:modelValue': [visible: boolean];
  saved: [mutation: PromptMutation];
}>();

const createInitialForm = (): PromptDraftPayload => ({
  promptName: '',
  promptCode: '',
  promptType: 'GENERAL',
  publishMode: 1,
  fixedInstruction: '',
  userTemplate: '',
  variables: [],
  changeNote: '',
});

const { t } = useI18n();
const form = ref<PromptDraftPayload>(createInitialForm());
const initialFormSnapshot = ref(JSON.stringify(form.value));
const internalMode = ref<CrudMode>('add');
const localPromptId = ref('');
const lockVersion = ref('');
const draftRevision = ref('');
const draftDirty = ref(false);
const status = ref(0);
const statusName = ref('');
const currentVersionNo = ref<number>();
const warnings = ref<PromptValidationIssue[]>([]);
const conflictSummary = ref<PromptDetail | null>(null);
const loading = ref(false);
const loadFailed = ref(false);
const saving = ref(false);
const previewVisible = ref(false);
const formRef = ref<InstanceType<typeof ElForm>>();
let latestDetailRequest = 0;
let latestConflictRequest = 0;

const visible = computed({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});
const readonly = computed(() => internalMode.value === 'view');
const canUseAutoPublish = computed(() => props.canPublish || readonly.value);
const formDirty = computed(
  () => !readonly.value && JSON.stringify(form.value) !== initialFormSnapshot.value
);
const canSaveCurrentMode = computed(() => {
  const canSave = internalMode.value === 'add' ? props.canCreate : props.canEdit;
  return canSave && (form.value.publishMode !== 2 || props.canPublish);
});
const saveButtonText = computed(() =>
  form.value.publishMode === 2 ? t('asset.editorDialog.saveAndPublish') : t('common.save')
);
const dialogTitle = computed(() => {
  const keyMap: { [key in CrudMode]: string } = {
    add: 'asset.editorDialog.titleAdd',
    edit: 'asset.editorDialog.titleEdit',
    view: 'asset.editorDialog.titleView',
  };
  return t(keyMap[internalMode.value]);
});
const previewSnapshot = computed<PromptDraftPayload | null>(() =>
  loadFailed.value
    ? null
    : {
        ...form.value,
        variables: form.value.variables.map(variable => ({ ...variable })),
      }
);
const statusType = computed(() => {
  if (status.value === 1) return 'success';
  if (status.value === 2) return 'danger';
  return 'info';
});
const statusLabel = computed(() => {
  if (statusName.value) return statusName.value;
  if (status.value === 0) return t('asset.promptStatus.draft');
  if (status.value === 1) return t('asset.promptStatus.published');
  if (status.value === 2) return t('asset.promptStatus.disabled');
  return t('asset.promptStatus.unknown', { status: status.value });
});

const validateContent = (_rule: object, _value: string, callback: (error?: Error) => void) => {
  if (!form.value.fixedInstruction?.trim() && !form.value.userTemplate?.trim()) {
    callback(new Error(t('asset.editorDialog.contentBothEmpty')));
  } else callback();
};

const formRules = computed<FormRules>(() => {
  const rules: FormRules = {
    promptName: [
      { required: true, message: t('asset.editorDialog.nameRequired'), trigger: 'blur' },
      { max: 100, message: t('asset.editorDialog.nameMax'), trigger: 'blur' },
    ],
    promptCode: [
      { required: true, message: t('asset.editorDialog.codeRequired'), trigger: 'blur' },
      { max: 64, message: t('asset.editorDialog.codeMax'), trigger: 'blur' },
    ],
    promptType: [
      { required: true, message: t('asset.editorDialog.typeRequired'), trigger: 'change' },
    ],
    publishMode: [
      { required: true, message: t('asset.editorDialog.publishModeRequired'), trigger: 'change' },
    ],
    fixedInstruction: [{ validator: validateContent, trigger: 'blur' }],
    userTemplate: [{ validator: validateContent, trigger: 'blur' }],
  };
  if (!readonly.value && form.value.publishMode === 2) {
    rules.changeNote = [
      { required: true, message: t('asset.editorDialog.changeNoteRequired'), trigger: 'blur' },
      { max: 500, message: t('asset.editorDialog.changeNoteMax'), trigger: 'blur' },
    ];
  }
  form.value.variables.forEach((variable, index) => {
    rules[`variables.${index}.name`] = [
      { required: true, message: t('asset.editorDialog.variableNameRequired'), trigger: 'blur' },
      {
        validator: (_rule: object, value: string, callback: (error?: Error) => void) => {
          if (!value) {
            callback();
            return;
          }
          if (!/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(value)) {
            callback(new Error(t('asset.editorDialog.variableNameInvalid', { name: value })));
            return;
          }
          const duplicated = form.value.variables.some(
            (item, itemIndex) => itemIndex !== index && item.name === value
          );
          if (duplicated)
            callback(new Error(t('asset.editorDialog.variableNameDuplicate', { name: value })));
          else callback();
        },
        trigger: 'blur',
      },
    ];
    rules[`variables.${index}.displayName`] = [
      { required: true, message: t('asset.editorDialog.displayNameRequired'), trigger: 'blur' },
    ];
    if (variable.type === 'TEXT' || variable.type === 'MULTILINE_TEXT') {
      rules[`variables.${index}.maxLength`] = [
        {
          validator: (_rule: object, value: number, callback: (error?: Error) => void) => {
            if (value === undefined) {
              callback();
              return;
            }
            if (value <= 0) callback(new Error(t('asset.editorDialog.maxLengthPositive')));
            else callback();
          },
          trigger: 'change',
        },
      ];
    }
  });
  return rules;
});

const normalizeCode = () => {
  form.value.promptCode = form.value.promptCode.trim().toLowerCase();
};

const applyDetailMetadata = (detail: PromptDetail) => {
  localPromptId.value = detail.id;
  lockVersion.value = detail.lockVersion;
  draftRevision.value = detail.draftRevision;
  draftDirty.value = detail.draftDirty;
  status.value = detail.status;
  statusName.value = detail.statusName ?? '';
  currentVersionNo.value = detail.currentVersionNo;
  warnings.value = detail.warnings ?? [];
};

const applyDetail = (detail: PromptDetail) => {
  form.value = {
    promptName: detail.promptName,
    promptCode: detail.promptCode,
    promptType: detail.promptType,
    publishMode: detail.publishMode,
    fixedInstruction: detail.fixedInstruction ?? '',
    userTemplate: detail.userTemplate ?? '',
    variables: (detail.variables ?? []).map(normalizePromptVariable),
    changeNote: readonly.value ? detail.currentVersion?.changeNote ?? '' : '',
  };
  initialFormSnapshot.value = JSON.stringify(form.value);
  applyDetailMetadata(detail);
};

const loadDetail = async () => {
  if (!localPromptId.value) return;
  const request = ++latestDetailRequest;
  loading.value = true;
  loadFailed.value = false;
  try {
    const response = await getPromptDetail(localPromptId.value);
    if (request !== latestDetailRequest) return;
    applyDetail(response.data.data);
    await nextTick(() => formRef.value?.clearValidate());
  } catch {
    if (request === latestDetailRequest) {
      form.value = createInitialForm();
      warnings.value = [];
      loadFailed.value = true;
    }
  } finally {
    if (request === latestDetailRequest) loading.value = false;
  }
};

const prepareDialog = () => {
  resetDialog();
  internalMode.value = props.mode;
  localPromptId.value = props.promptId ?? '';
  if (props.mode !== 'add') void loadDetail();
  else void nextTick(() => formRef.value?.clearValidate());
};

watch(
  () => props.modelValue,
  value => {
    if (value) prepareDialog();
  }
);

const buildDraftPayload = (): PromptDraftPayload => ({
  promptName: form.value.promptName.trim(),
  promptCode: form.value.promptCode.trim().toLowerCase(),
  promptType: form.value.promptType,
  publishMode: form.value.publishMode,
  fixedInstruction: form.value.fixedInstruction,
  userTemplate: form.value.userTemplate,
  variables: form.value.variables.map(variable =>
    normalizePromptVariable({
      ...variable,
      name: variable.name.trim(),
      displayName: variable.displayName.trim(),
      description: variable.description?.trim() || undefined,
    })
  ),
  changeNote: form.value.publishMode === 2 ? form.value.changeNote?.trim() : undefined,
});

const loadConflictSummary = async () => {
  if (!localPromptId.value) return;
  const request = ++latestConflictRequest;
  const promptId = localPromptId.value;
  try {
    const response = await getPromptDetail(promptId);
    if (request === latestConflictRequest && visible.value && localPromptId.value === promptId) {
      conflictSummary.value = response.data.data;
    }
  } catch {
    if (request === latestConflictRequest) conflictSummary.value = null;
  }
};

const saveDraft = async () => {
  if (!formRef.value || saving.value) return;
  form.value.promptName = form.value.promptName.trim();
  normalizeCode();
  const valid = await formRef.value.validate().catch(() => false);
  if (!valid || saving.value) return;
  saving.value = true;
  conflictSummary.value = null;
  try {
    const payload = buildDraftPayload();
    const response =
      internalMode.value === 'add'
        ? await createPrompt(payload)
        : await updatePrompt({
            ...payload,
            id: localPromptId.value,
            lockVersion: lockVersion.value,
          });
    const mutation = response.data.data;
    localPromptId.value = mutation.id;
    lockVersion.value = mutation.lockVersion;
    draftRevision.value = mutation.draftRevision;
    status.value = mutation.status;
    currentVersionNo.value = mutation.versionNo ?? currentVersionNo.value;
    warnings.value = mutation.warnings ?? [];
    internalMode.value = 'edit';
    draftDirty.value = mutation.publishMode !== 2;
    ElMessage.success(
      mutation.publishMode === 2 && mutation.versionNo
        ? t('asset.editorDialog.saveAndPublishSuccess', { version: mutation.versionNo })
        : t('asset.editorDialog.saveSuccess')
    );
    emit('saved', mutation);
    visible.value = false;
  } catch (error) {
    if (error instanceof BladeBusinessError && error.code === 48004) {
      void loadConflictSummary();
    }
  } finally {
    saving.value = false;
  }
};

const formatIssue = (issue: PromptValidationIssue) => {
  const target = issue.variableName || issue.field;
  return target
    ? t('asset.editorDialog.issueFormat', { target, message: issue.message })
    : issue.message;
};

function resetDialog() {
  latestDetailRequest += 1;
  latestConflictRequest += 1;
  form.value = createInitialForm();
  initialFormSnapshot.value = JSON.stringify(form.value);
  internalMode.value = 'add';
  localPromptId.value = '';
  lockVersion.value = '';
  draftRevision.value = '';
  draftDirty.value = false;
  status.value = 0;
  statusName.value = '';
  currentVersionNo.value = undefined;
  warnings.value = [];
  conflictSummary.value = null;
  loading.value = false;
  loadFailed.value = false;
  saving.value = false;
  previewVisible.value = false;
  formRef.value?.clearValidate();
}
</script>

<style lang="scss">
.prompt-editor-dialog {
  background: var(--saber-surface-elevated);
}

.prompt-editor-dialog__body {
  min-height: 260px;
}

.prompt-editor-dialog__footer {
  display: flex;
  min-height: 32px;
  align-items: center;
  justify-content: flex-end;
  gap: var(--saber-space-2);
}

.prompt-editor-dialog__footer .el-button + .el-button {
  margin-left: 0;
}

.prompt-editor-section + .prompt-editor-section {
  padding-top: var(--saber-space-6);
  border-top: 1px solid var(--saber-border);
  margin-top: var(--saber-space-6);
}

.prompt-editor-section__heading {
  margin-bottom: var(--saber-space-4);
}

.prompt-editor-section__heading h3,
.prompt-editor-section__heading p {
  margin: 0;
  letter-spacing: 0;
}

.prompt-editor-section__heading h3 {
  color: var(--saber-text-primary);
  font-size: 15px;
  line-height: 24px;
}

.prompt-editor-section__heading p {
  color: var(--saber-text-secondary);
  font-size: 13px;
  line-height: 20px;
}

.prompt-editor-variables-item {
  margin-bottom: 0;
}

.prompt-editor-section .el-select {
  width: 100%;
}

.prompt-editor-auto-alert {
  margin-bottom: var(--saber-space-4);
}

.prompt-editor-variables-item > .el-form-item__content {
  display: block;
}

.prompt-editor-warnings {
  display: grid;
  gap: var(--saber-space-2);
}

.prompt-editor-conflict {
  margin-top: var(--saber-space-5);
}

@media (max-width: 767px) {
  .prompt-editor-dialog__footer {
    align-items: stretch;
    flex-direction: column-reverse;
  }

  .prompt-editor-dialog__footer .el-button {
    width: 100%;
  }
}
</style>
