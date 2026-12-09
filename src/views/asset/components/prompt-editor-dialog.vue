<template>
  <app-dialog
    v-model="visible"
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
      <template v-if="readonly">
        <detail-section
          :title="t('asset.editorDialog.basicInfo')"
          variant="bordered"
          :columns="2"
          :divided="false"
        >
          <field-value :label="t('asset.editorDialog.name')" :value="form.promptName" />
          <field-value
            :label="t('asset.editorDialog.code')"
            :value="form.promptCode"
            mono
            copyable
          />
          <field-value :label="t('asset.editorDialog.type')" :value="resolvedTypeLabel" />
          <field-value
            :label="t('asset.editorDialog.publishMode')"
            :value="resolvedPublishModeLabel"
          />
          <field-value :label="t('asset.editorDialog.status')" :value="statusLabel">
            <status-tag :tone="statusTone" :label="statusLabel" />
          </field-value>
          <field-value
            :label="t('asset.editorDialog.currentVersion')"
            :value="currentVersionNo ? `V${currentVersionNo}` : undefined"
            mono
          />
          <field-value
            :label="t('asset.editorDialog.draftRevision')"
            :value="draftRevision"
            mono
            copyable
          />
          <field-value
            :label="t('asset.editorDialog.draftChanges')"
            :value="
              draftDirty ? t('asset.editorDialog.draftDirty') : t('asset.editorDialog.draftClean')
            "
          >
            <status-tag
              :tone="draftDirty ? 'warning' : 'success'"
              :label="
                draftDirty ? t('asset.editorDialog.draftDirty') : t('asset.editorDialog.draftClean')
              "
            />
          </field-value>
          <field-value
            v-if="currentVersionNo || form.changeNote"
            :label="t('asset.editorDialog.changeNote')"
            :value="form.changeNote"
            :empty-text="t('asset.editorDialog.changeNoteEmptyReadonly')"
            multiline
            span="full"
          />
        </detail-section>

        <detail-section
          :title="t('asset.editorDialog.contentTitle')"
          variant="bordered"
          :columns="1"
        >
          <field-value
            :label="t('asset.editorDialog.fixedInstruction')"
            :value="form.fixedInstruction"
            multiline
            mono
            copyable
            span="full"
          />
          <field-value
            :label="t('asset.editorDialog.userTemplate')"
            :value="form.userTemplate"
            multiline
            mono
            copyable
            span="full"
          />
        </detail-section>

        <section class="prompt-editor-readonly-vars">
          <header class="prompt-editor-readonly-vars__header">
            <h3>{{ t('asset.editorDialog.variablesTitle') }}</h3>
          </header>
          <el-empty
            v-if="form.variables.length === 0"
            :description="t('asset.editorDialog.variablesEmpty')"
            :image-size="64"
          />
          <div v-else class="prompt-editor-readonly-vars__list">
            <detail-section
              v-for="(variable, index) in form.variables"
              :key="`${variable.name}-${index}`"
              variant="bordered"
              :columns="2"
              :divided="index > 0"
            >
              <template #title>
                <div class="prompt-editor-var-head">
                  <span>{{ t('asset.versionDrawer.variableIndex', { index: index + 1 }) }}</span>
                  <div class="prompt-editor-var-head__tags">
                    <status-tag
                      tone="neutral"
                      :dot="false"
                      :label="getVariableTypeLabel(variable.type)"
                    />
                    <status-tag
                      :tone="variable.required ? 'danger' : 'neutral'"
                      :label="
                        variable.required
                          ? t('asset.editorDialog.requiredYes')
                          : t('asset.editorDialog.requiredNo')
                      "
                    />
                  </div>
                </div>
              </template>
              <field-value
                :label="t('asset.variableEditor.nameLabel')"
                :value="variable.name"
                mono
                copyable
              />
              <field-value
                :label="t('asset.variableEditor.displayNameLabel')"
                :value="variable.displayName"
              />
              <field-value
                :label="t('asset.variableEditor.maxLengthLabel')"
                :value="variable.maxLength"
                mono
              />
              <field-value
                :label="t('asset.variableEditor.defaultValueLabel')"
                :value="formatVariableValue(variable.defaultValue)"
                mono
                multiline
              />
              <field-value
                :label="t('asset.variableEditor.exampleValueLabel')"
                :value="formatVariableValue(variable.exampleValue)"
                mono
                multiline
              />
              <field-value
                :label="t('asset.variableEditor.descriptionLabel')"
                :value="variable.description"
                multiline
                span="full"
              />
            </detail-section>
          </div>
        </section>

        <section v-if="warnings.length" class="prompt-editor-readonly-warnings">
          <h3>{{ t('asset.editorDialog.serverWarnings') }}</h3>
          <div class="prompt-editor-warnings">
            <inline-hint
              v-for="(warning, index) in visibleWarnings"
              :key="index"
              tone="warning"
              :text="formatIssue(warning)"
            />
            <el-button
              v-if="hasMoreWarnings"
              class="prompt-editor-warnings__toggle"
              link
              type="primary"
              size="small"
              @click="toggleWarnings"
            >
              {{
                warningsExpanded
                  ? t('asset.editorDialog.collapseWarnings')
                  : t('asset.editorDialog.expandWarnings', { count: warnings.length - 2 })
              }}
            </el-button>
          </div>
        </section>
      </template>

      <el-form
        v-else
        ref="formRef"
        :model="form"
        :rules="formRules"
        label-width="auto"
        status-icon
      >
        <form-section
          :title="t('asset.editorDialog.basicInfo')"
          :columns="2"
          :divided="false"
        >
          <el-form-item :label="t('asset.editorDialog.name')" prop="promptName">
            <el-input
              v-model="form.promptName"
              maxlength="100"
              :placeholder="t('asset.editorDialog.namePlaceholder')"
            />
          </el-form-item>
          <el-form-item :label="t('asset.editorDialog.code')" prop="promptCode">
            <el-input
              v-model="form.promptCode"
              :disabled="internalMode !== 'add'"
              maxlength="64"
              :placeholder="t('asset.editorDialog.codePlaceholder')"
              @blur="normalizeCode"
            />
          </el-form-item>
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
            <inline-hint
              v-if="form.publishMode === 2"
              class="prompt-editor-publish-hint"
              tone="warning"
              :text="t('asset.editorDialog.autoPublishAlert')"
            />
          </el-form-item>

          <el-form-item
            v-if="form.publishMode === 2"
            class="prompt-editor-span-full"
            :label="t('asset.editorDialog.changeNote')"
            prop="changeNote"
          >
            <el-input
              v-model="form.changeNote"
              type="textarea"
              :rows="3"
              maxlength="500"
              show-word-limit
              :placeholder="t('asset.editorDialog.changeNotePlaceholder')"
            />
          </el-form-item>

          <detail-section
            v-if="internalMode !== 'add'"
            class="prompt-editor-span-full"
            variant="bordered"
            :columns="2"
            :divided="false"
          >
            <field-value :label="t('asset.editorDialog.status')" :value="statusLabel">
              <status-tag :tone="statusTone" :label="statusLabel" />
            </field-value>
            <field-value
              :label="t('asset.editorDialog.currentVersion')"
              :value="currentVersionNo ? `V${currentVersionNo}` : undefined"
              mono
            />
            <field-value
              :label="t('asset.editorDialog.draftRevision')"
              :value="draftRevision"
              mono
              copyable
            />
            <field-value
              :label="t('asset.editorDialog.draftChanges')"
              :value="
                draftDirty
                  ? t('asset.editorDialog.draftDirty')
                  : t('asset.editorDialog.draftClean')
              "
            >
              <status-tag
                :tone="draftDirty ? 'warning' : 'success'"
                :label="
                  draftDirty
                    ? t('asset.editorDialog.draftDirty')
                    : t('asset.editorDialog.draftClean')
                "
              />
            </field-value>
          </detail-section>
        </form-section>

        <form-section :title="t('asset.editorDialog.contentTitle')" :columns="1">
          <p class="prompt-editor-content-rule">
            {{ t('asset.editorDialog.contentRulePrefix')
            }}<code class="saber-mono" v-pre>{{ variableName }}</code
            >{{ t('asset.editorDialog.contentRuleSuffix') }}
          </p>

          <div class="prompt-editor-chips-bar">
            <div class="prompt-editor-chips-bar__meta">
              <strong>{{ t('asset.editorDialog.variableChipsLabel') }}</strong>
              <span>{{ t('asset.editorDialog.variableChipsHint') }}</span>
              <status-tag
                tone="info"
                :dot="false"
                :label="
                  activeTemplateField === 'fixedInstruction'
                    ? t('asset.editorDialog.targetFixedInstruction')
                    : t('asset.editorDialog.targetUserTemplate')
                "
              />
            </div>
            <div v-if="namedVariables.length" class="prompt-editor-chips-bar__list">
              <el-button
                v-for="(variable, index) in namedVariables"
                :key="`${variable.name}-${index}`"
                size="small"
                plain
                class="saber-mono"
                @mousedown.prevent
                @click="insertVariableToken(variable.name)"
              >
                {{ formatPlaceholder(variable.name) }}
              </el-button>
            </div>
            <p v-else class="prompt-editor-chips-bar__empty">
              {{ t('asset.editorDialog.variableChipsEmpty') }}
            </p>
          </div>

          <el-form-item :label="t('asset.editorDialog.fixedInstruction')" prop="fixedInstruction">
            <el-input
              ref="fixedInputRef"
              v-model="form.fixedInstruction"
              class="saber-mono"
              type="textarea"
              :rows="8"
              maxlength="32768"
              show-word-limit
              :placeholder="t('asset.editorDialog.fixedInstructionPlaceholder')"
              @focus="activeTemplateField = 'fixedInstruction'"
            />
          </el-form-item>
          <el-form-item :label="t('asset.editorDialog.userTemplate')" prop="userTemplate">
            <el-input
              ref="userTemplateInputRef"
              v-model="form.userTemplate"
              class="saber-mono"
              type="textarea"
              :rows="8"
              maxlength="32768"
              show-word-limit
              :placeholder="t('asset.editorDialog.userTemplatePlaceholder')"
              @focus="activeTemplateField = 'userTemplate'"
            />
          </el-form-item>
        </form-section>

        <form-section :columns="1">
          <el-form-item class="prompt-editor-variables-item" label-width="0">
            <prompt-variable-editor v-model="form.variables" :issues="warnings" />
          </el-form-item>
        </form-section>

        <form-section
          v-if="warnings.length"
          :title="t('asset.editorDialog.serverWarnings')"
          :columns="1"
        >
          <div class="prompt-editor-warnings">
            <inline-hint
              v-for="(warning, index) in visibleWarnings"
              :key="index"
              tone="warning"
              :text="formatIssue(warning)"
            />
            <el-button
              v-if="hasMoreWarnings"
              class="prompt-editor-warnings__toggle"
              link
              type="primary"
              size="small"
              @click="toggleWarnings"
            >
              {{
                warningsExpanded
                  ? t('asset.editorDialog.collapseWarnings')
                  : t('asset.editorDialog.expandWarnings', { count: warnings.length - 2 })
              }}
            </el-button>
          </div>
        </form-section>
      </el-form>
    </div>

    <template v-if="conflictSummary" #footer-extra>
      <inline-hint
        tone="danger"
        compact
        :text="
          t('asset.editorDialog.conflictSummaryInline', {
            draftRevision: conflictSummary.draftRevision,
            lockVersion: conflictSummary.lockVersion,
          })
        "
        :action-text="t('asset.editorDialog.loadLatestDraft')"
        :action-loading="loading"
        :action-disabled="saving"
        @action="reloadFromConflict"
      />
    </template>

    <template #footer="{ close }">
      <div class="prompt-editor-dialog__footer">
        <el-button :disabled="saving" @click="close">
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
          v-if="readonly && canSwitchToEdit && !loadFailed"
          type="primary"
          :icon="Edit"
          :disabled="loading"
          @click="switchToEdit"
        >
          {{ t('common.edit') }}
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
import { DocumentChecked, Edit, View } from '@element-plus/icons-vue';
import { ElForm, ElInput, type FormRules } from 'element-plus';
import PromptVariableEditor from './prompt-variable-editor.vue';
import PromptPreviewDrawer from './prompt-preview-drawer.vue';
import AppDialog from '@/components/app-dialog/main.vue';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import FormSection from '@/components/form-section/main.vue';
import InlineHint from '@/components/inline-hint/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { useFormDirty } from '@/composables/useFormDirty';
import { showSuccessMessage } from '@/utils/feedback';
import type { StatusTone } from '@/types/primitives';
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
  type PromptValue,
  type PromptVariableType,
} from '@/api/ai/prompt';
import type { CrudMode } from '@/types/crud';
import { normalizePromptVariable } from '../promptVariable';

type TemplateField = 'fixedInstruction' | 'userTemplate';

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
const internalMode = ref<CrudMode>('add');
const localPromptId = ref('');
const lockVersion = ref('');
const draftRevision = ref('');
const draftDirty = ref(false);
const detailEditable = ref(false);
const status = ref(0);
const statusName = ref('');
const promptTypeName = ref('');
const publishModeName = ref('');
const currentVersionNo = ref<number>();
const warnings = ref<PromptValidationIssue[]>([]);
const warningsExpanded = ref(false);
const conflictSummary = ref<PromptDetail | null>(null);
const loading = ref(false);
const loadFailed = ref(false);
const saving = ref(false);
const previewVisible = ref(false);
const activeTemplateField = ref<TemplateField>('userTemplate');
const formRef = ref<InstanceType<typeof ElForm>>();
const fixedInputRef = ref<InstanceType<typeof ElInput>>();
const userTemplateInputRef = ref<InstanceType<typeof ElInput>>();
let latestDetailRequest = 0;
let latestConflictRequest = 0;

const visible = computed({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});
const readonly = computed(() => internalMode.value === 'view');

const { dirty: formDirty, markClean } = useFormDirty(form, {
  enabled: () => !readonly.value,
});

const canUseAutoPublish = computed(() => props.canPublish || readonly.value);
const canSwitchToEdit = computed(() => props.canEdit && detailEditable.value);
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
const statusTone = computed<StatusTone>(() => {
  if (status.value === 1) return 'success';
  if (status.value === 2) return 'danger';
  return 'neutral';
});
const statusLabel = computed(() => {
  if (statusName.value) return statusName.value;
  if (status.value === 0) return t('asset.promptStatus.draft');
  if (status.value === 1) return t('asset.promptStatus.published');
  if (status.value === 2) return t('asset.promptStatus.disabled');
  return t('asset.promptStatus.unknown', { status: status.value });
});
const resolvedTypeLabel = computed(
  () =>
    promptTypeName.value ||
    promptTypeOptions.find(option => option.value === form.value.promptType)?.label ||
    form.value.promptType
);
const resolvedPublishModeLabel = computed(
  () =>
    publishModeName.value ||
    promptPublishModeOptions.find(option => option.value === form.value.publishMode)?.label ||
    t('asset.prompt.unknownMode', { mode: form.value.publishMode })
);
const namedVariables = computed(() =>
  form.value.variables.filter(variable => Boolean(variable.name.trim()))
);
const visibleWarnings = computed(() =>
  warningsExpanded.value ? warnings.value : warnings.value.slice(0, 2)
);
const hasMoreWarnings = computed(() => warnings.value.length > 2);
const toggleWarnings = () => {
  warningsExpanded.value = !warningsExpanded.value;
};

const getVariableTypeLabel = (type: PromptVariableType) => t(`asset.variableTypes.${type}`);
const formatVariableValue = (value: PromptValue) => {
  if (value === null || value === undefined || value === '') return undefined;
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  return String(value);
};
const formatPlaceholder = (name: string) => `{{ ${name.trim()} }}`;

const insertVariableToken = async (name: string) => {
  const token = formatPlaceholder(name);
  const field = activeTemplateField.value;
  const inputInstance = field === 'fixedInstruction' ? fixedInputRef.value : userTemplateInputRef.value;
  const textarea = inputInstance?.textarea;
  const current = form.value[field] ?? '';

  if (!textarea) {
    form.value[field] = current ? `${current}${token}` : token;
    showSuccessMessage(t('asset.editorDialog.insertedPlaceholder', { token }));
    return;
  }

  const start = textarea.selectionStart ?? current.length;
  const end = textarea.selectionEnd ?? start;
  form.value[field] = `${current.slice(0, start)}${token}${current.slice(end)}`;
  await nextTick();
  textarea.focus();
  const caret = start + token.length;
  textarea.setSelectionRange(caret, caret);
  showSuccessMessage(t('asset.editorDialog.insertedPlaceholder', { token }));
};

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
  detailEditable.value = Boolean(detail.actions?.editable);
  status.value = detail.status;
  statusName.value = detail.statusName ?? '';
  promptTypeName.value = detail.promptTypeName ?? '';
  publishModeName.value = detail.publishModeName ?? '';
  currentVersionNo.value = detail.currentVersionNo;
  warnings.value = detail.warnings ?? [];
  warningsExpanded.value = false;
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
  applyDetailMetadata(detail);
  markClean();
};

const switchToEdit = async () => {
  if (!canSwitchToEdit.value) return;
  internalMode.value = 'edit';
  form.value.changeNote = '';
  markClean();
  await nextTick(() => formRef.value?.clearValidate());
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
    conflictSummary.value = null;
    await nextTick(() => formRef.value?.clearValidate());
  } catch {
    if (request === latestDetailRequest) {
      form.value = createInitialForm();
      markClean();
      warnings.value = [];
      warningsExpanded.value = false;
      conflictSummary.value = null;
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
  },
  { immediate: true }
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

const reloadFromConflict = async () => {
  await loadDetail();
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
    warningsExpanded.value = false;
    internalMode.value = 'edit';
    draftDirty.value = mutation.publishMode !== 2;
    markClean();
    showSuccessMessage(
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
  markClean();
  internalMode.value = 'add';
  localPromptId.value = '';
  lockVersion.value = '';
  draftRevision.value = '';
  draftDirty.value = false;
  detailEditable.value = false;
  status.value = 0;
  statusName.value = '';
  promptTypeName.value = '';
  publishModeName.value = '';
  currentVersionNo.value = undefined;
  warnings.value = [];
  warningsExpanded.value = false;
  conflictSummary.value = null;
  loading.value = false;
  loadFailed.value = false;
  saving.value = false;
  previewVisible.value = false;
  activeTemplateField.value = 'userTemplate';
  formRef.value?.clearValidate();
}
</script>

<style scoped lang="scss">
.prompt-editor-dialog__body {
  min-height: 260px;
}

.prompt-editor-dialog__footer {
  display: flex;
  min-height: 32px;
  align-items: center;
  justify-content: flex-end;
  gap: var(--saber-space-2);

  :deep(.el-button + .el-button) {
    margin-left: 0;
  }
}

.prompt-editor-span-full {
  grid-column: 1 / -1;
}

.prompt-editor-dialog__body :deep(.el-select) {
  width: 100%;
}

.prompt-editor-content-rule {
  margin: 0;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
  line-height: var(--saber-line-height-normal);
}

.prompt-editor-chips-bar {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-2);
  padding: var(--saber-space-3) var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
}

.prompt-editor-chips-bar__meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
  font-size: var(--saber-font-size-xs);

  strong {
    color: var(--saber-text-primary);
    font-size: var(--saber-font-size-sm);
  }

  span {
    color: var(--saber-text-secondary);
  }
}

.prompt-editor-chips-bar__list {
  display: flex;
  flex-wrap: wrap;
  gap: var(--saber-space-2);

  :deep(.el-button + .el-button) {
    margin-left: 0;
  }
}

.prompt-editor-chips-bar__empty {
  margin: 0;
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

.prompt-editor-variables-item {
  margin-bottom: 0;
}

.prompt-editor-readonly-vars,
.prompt-editor-readonly-warnings {
  margin-top: var(--saber-section-gap, var(--saber-space-6));
  padding-top: var(--saber-section-gap, var(--saber-space-6));
  border-top: 1px solid var(--saber-border);
}

.prompt-editor-readonly-vars__header h3,
.prompt-editor-readonly-warnings h3 {
  margin: 0 0 var(--saber-space-4);
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-md);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.prompt-editor-readonly-vars__list {
  display: flex;
  flex-direction: column;
}

.prompt-editor-var-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-base);
  font-weight: 600;
}

.prompt-editor-var-head__tags {
  display: flex;
  align-items: center;
  gap: var(--saber-space-2);
}

.prompt-editor-publish-hint {
  width: 100%;
  margin-top: var(--saber-space-1);
}

.prompt-editor-warnings {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--saber-space-2);
}

.prompt-editor-warnings__toggle {
  height: auto;
  padding: 0;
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
