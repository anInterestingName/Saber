<template>
  <section class="prompt-variable-editor">
    <div class="prompt-variable-editor__header">
      <div>
        <h3>{{ t('asset.variableEditor.title') }}</h3>
        <p>{{ t('asset.variableEditor.subtitle', { max: maxVariables }) }}</p>
      </div>
      <el-button
        v-if="!disabled"
        type="primary"
        plain
        :icon="Plus"
        :disabled="modelValue.length >= maxVariables"
        @click="addVariable"
      >
        {{ t('asset.variableEditor.addVariable') }}
      </el-button>
    </div>

    <el-empty
      v-if="modelValue.length === 0"
      :description="t('asset.variableEditor.empty')"
      :image-size="72"
    />

    <el-collapse v-else v-model="activeNames" class="prompt-variable-editor__collapse">
      <el-collapse-item
        v-for="(variable, index) in modelValue"
        :key="localKeys[index]"
        :name="localKeys[index]"
      >
        <template #title>
          <div class="prompt-variable-editor__title">
            <span class="prompt-variable-editor__index">{{ index + 1 }}</span>
            <strong>{{ variable.name || t('asset.variableEditor.unnamed') }}</strong>
            <status-tag tone="neutral" :dot="false" :label="getTypeLabel(variable.type)" />
            <status-tag
              v-if="variable.required"
              tone="warning"
              :label="t('asset.variableEditor.requiredTag')"
            />
            <status-tag
              v-if="getIssues(variable.name).length"
              tone="danger"
              :label="
                t('asset.variableEditor.issueCount', {
                  count: getIssues(variable.name).length,
                })
              "
            />
          </div>
        </template>

        <div class="prompt-variable-editor__body">
          <div v-if="getIssues(variable.name).length" class="prompt-variable-editor__issues">
            <div v-for="(issue, issueIndex) in getIssues(variable.name)" :key="issueIndex">
              {{ issue.message }}
            </div>
          </div>

          <el-row :gutter="16">
            <el-col :xs="24" :md="12">
              <el-form-item
                :label="t('asset.variableEditor.nameLabel')"
                :prop="`variables.${index}.name`"
              >
                <el-input
                  :model-value="variable.name"
                  :disabled="disabled"
                  maxlength="64"
                  :placeholder="t('asset.variableEditor.namePlaceholder')"
                  @update:model-value="updateField(index, 'name', $event.trim())"
                />
              </el-form-item>
            </el-col>
            <el-col :xs="24" :md="12">
              <el-form-item
                :label="t('asset.variableEditor.displayNameLabel')"
                :prop="`variables.${index}.displayName`"
              >
                <el-input
                  :model-value="variable.displayName"
                  :disabled="disabled"
                  maxlength="100"
                  :placeholder="t('asset.variableEditor.displayNamePlaceholder')"
                  @update:model-value="updateField(index, 'displayName', $event)"
                />
              </el-form-item>
            </el-col>
            <el-col :xs="24" :md="8">
              <el-form-item
                :label="t('asset.variableEditor.typeLabel')"
                :prop="`variables.${index}.type`"
                required
              >
                <el-select
                  :model-value="variable.type"
                  :disabled="disabled"
                  @update:model-value="handleTypeChange(index, $event)"
                >
                  <el-option
                    v-for="option in typeOptions"
                    :key="option.value"
                    :label="option.label"
                    :value="option.value"
                  />
                </el-select>
              </el-form-item>
            </el-col>
            <el-col :xs="24" :md="8">
              <el-form-item
                :label="t('asset.variableEditor.requiredLabel')"
                :prop="`variables.${index}.required`"
              >
                <el-switch
                  :model-value="variable.required"
                  :disabled="disabled"
                  @update:model-value="updateField(index, 'required', Boolean($event))"
                />
              </el-form-item>
            </el-col>
            <el-col v-if="isPromptTextType(variable.type)" :xs="24" :md="8">
              <el-form-item
                :label="t('asset.variableEditor.maxLengthLabel')"
                :prop="`variables.${index}.maxLength`"
              >
                <el-input-number
                  :model-value="variable.maxLength"
                  :disabled="disabled"
                  :min="1"
                  :max="32768"
                  controls-position="right"
                  @update:model-value="
                    updateField(index, 'maxLength', $event ?? DEFAULT_PROMPT_TEXT_MAX_LENGTH)
                  "
                />
              </el-form-item>
            </el-col>
            <el-col :xs="24" :md="12">
              <el-form-item
                :label="t('asset.variableEditor.defaultValueLabel')"
                :prop="`variables.${index}.defaultValue`"
              >
                <el-select
                  v-if="variable.type === 'BOOLEAN'"
                  :model-value="variable.defaultValue"
                  :disabled="disabled"
                  clearable
                  :placeholder="t('asset.variableEditor.unsetPlaceholder')"
                  @update:model-value="
                    updateField(index, 'defaultValue', typeof $event === 'boolean' ? $event : null)
                  "
                >
                  <el-option label="true" :value="true" />
                  <el-option label="false" :value="false" />
                </el-select>
                <el-input-number
                  v-else-if="variable.type === 'NUMBER'"
                  :model-value="getNumberValue(variable.defaultValue)"
                  :disabled="disabled"
                  controls-position="right"
                  @update:model-value="updateField(index, 'defaultValue', $event ?? null)"
                />
                <el-input
                  v-else
                  :model-value="getTextValue(variable.defaultValue)"
                  :disabled="disabled"
                  :type="variable.type === 'MULTILINE_TEXT' ? 'textarea' : 'text'"
                  :rows="3"
                  clearable
                  :placeholder="t('asset.variableEditor.unsetPlaceholder')"
                  @update:model-value="updateField(index, 'defaultValue', $event)"
                />
              </el-form-item>
            </el-col>
            <el-col :xs="24" :md="12">
              <el-form-item
                :label="t('asset.variableEditor.exampleValueLabel')"
                :prop="`variables.${index}.exampleValue`"
              >
                <el-select
                  v-if="variable.type === 'BOOLEAN'"
                  :model-value="variable.exampleValue"
                  :disabled="disabled"
                  clearable
                  :placeholder="t('asset.variableEditor.unsetPlaceholder')"
                  @update:model-value="
                    updateField(index, 'exampleValue', typeof $event === 'boolean' ? $event : null)
                  "
                >
                  <el-option label="true" :value="true" />
                  <el-option label="false" :value="false" />
                </el-select>
                <el-input-number
                  v-else-if="variable.type === 'NUMBER'"
                  :model-value="getNumberValue(variable.exampleValue)"
                  :disabled="disabled"
                  controls-position="right"
                  @update:model-value="updateField(index, 'exampleValue', $event ?? null)"
                />
                <el-input
                  v-else
                  :model-value="getTextValue(variable.exampleValue)"
                  :disabled="disabled"
                  :type="variable.type === 'MULTILINE_TEXT' ? 'textarea' : 'text'"
                  :rows="3"
                  clearable
                  :placeholder="t('asset.variableEditor.unsetPlaceholder')"
                  @update:model-value="updateField(index, 'exampleValue', $event)"
                />
              </el-form-item>
            </el-col>
            <el-col :span="24">
              <el-form-item
                :label="t('asset.variableEditor.descriptionLabel')"
                :prop="`variables.${index}.description`"
              >
                <el-input
                  :model-value="variable.description"
                  :disabled="disabled"
                  maxlength="500"
                  show-word-limit
                  :placeholder="t('asset.variableEditor.descriptionPlaceholder')"
                  @update:model-value="updateField(index, 'description', $event)"
                />
              </el-form-item>
            </el-col>
          </el-row>

          <div v-if="!disabled" class="prompt-variable-editor__actions">
            <el-tooltip :content="t('asset.variableEditor.moveUp')" placement="top">
              <el-button
                circle
                :icon="ArrowUp"
                :disabled="index === 0"
                :aria-label="t('asset.variableEditor.moveUpAria')"
                @click="moveVariable(index, -1)"
              />
            </el-tooltip>
            <el-tooltip :content="t('asset.variableEditor.moveDown')" placement="top">
              <el-button
                circle
                :icon="ArrowDown"
                :disabled="index === modelValue.length - 1"
                :aria-label="t('asset.variableEditor.moveDownAria')"
                @click="moveVariable(index, 1)"
              />
            </el-tooltip>
            <el-button type="danger" link :icon="Delete" @click="removeVariable(index)">
              {{ t('asset.variableEditor.removeVariable') }}
            </el-button>
          </div>
        </div>
      </el-collapse-item>
    </el-collapse>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { ArrowDown, ArrowUp, Delete, Plus } from '@element-plus/icons-vue';
import StatusTag from '@/components/status-tag/main.vue';
import { confirmAction } from '@/utils/feedback';
import type {
  PromptValidationIssue,
  PromptValue,
  PromptVariable,
  PromptVariableType,
} from '@/api/ai/prompt';
import {
  DEFAULT_PROMPT_TEXT_MAX_LENGTH,
  isPromptTextType,
  normalizePromptVariable,
} from '../promptVariable';

interface PromptVariableEditorProps {
  modelValue: PromptVariable[];
  disabled?: boolean;
  issues?: PromptValidationIssue[];
}

const props = withDefaults(defineProps<PromptVariableEditorProps>(), {
  disabled: false,
  issues: () => [],
});

const emit = defineEmits<{
  'update:modelValue': [variables: PromptVariable[]];
}>();

const { t } = useI18n();
const maxVariables = 100;
const localKeys = ref<string[]>([]);
const activeNames = ref<string[]>([]);
let keySequence = 0;

const typeOptions = computed<Array<{ label: string; value: PromptVariableType }>>(() => [
  { label: t('asset.variableTypes.TEXT'), value: 'TEXT' },
  { label: t('asset.variableTypes.MULTILINE_TEXT'), value: 'MULTILINE_TEXT' },
  { label: t('asset.variableTypes.NUMBER'), value: 'NUMBER' },
  { label: t('asset.variableTypes.BOOLEAN'), value: 'BOOLEAN' },
]);

const createKey = () => `prompt-variable-${++keySequence}`;
const getTypeLabel = (type: PromptVariableType) => t(`asset.variableTypes.${type}`);
const getTextValue = (value: PromptValue) => (typeof value === 'string' ? value : '');
const getNumberValue = (value: PromptValue) => (typeof value === 'number' ? value : undefined);
const getIssues = (name: string) => props.issues.filter(issue => issue.variableName === name);

watch(
  () => props.modelValue.length,
  length => {
    while (localKeys.value.length < length) localKeys.value.push(createKey());
    if (localKeys.value.length > length) localKeys.value.splice(length);
    if (length > 0 && activeNames.value.length === 0) activeNames.value = [localKeys.value[0]];
  },
  { immediate: true }
);

const replaceVariables = (variables: PromptVariable[]) => {
  emit('update:modelValue', variables);
};

const updateField = <K extends keyof PromptVariable>(
  index: number,
  field: K,
  value: PromptVariable[K]
) => {
  const variables = props.modelValue.map((variable, variableIndex) =>
    variableIndex === index ? { ...variable, [field]: value } : variable
  );
  replaceVariables(variables);
};

const addVariable = () => {
  if (props.modelValue.length >= maxVariables) return;
  const key = createKey();
  localKeys.value.push(key);
  activeNames.value = [...activeNames.value, key];
  replaceVariables([
    ...props.modelValue,
    {
      name: '',
      displayName: '',
      type: 'TEXT',
      required: false,
      defaultValue: null,
      exampleValue: null,
      maxLength: DEFAULT_PROMPT_TEXT_MAX_LENGTH,
    },
  ]);
};

const hasConfiguredValue = (variable: PromptVariable) =>
  Boolean(
    variable.name ||
      variable.displayName ||
      variable.defaultValue !== null ||
      variable.exampleValue !== null ||
      (typeof variable.maxLength === 'number' &&
        variable.maxLength !== DEFAULT_PROMPT_TEXT_MAX_LENGTH) ||
      variable.description
  );

const removeVariable = async (index: number) => {
  const variable = props.modelValue[index];
  if (hasConfiguredValue(variable)) {
    const confirmed = await confirmAction({
      title: t('asset.variableEditor.removeConfirmTitle'),
      message: t('asset.variableEditor.removeConfirm', {
        name: variable.name || variable.displayName || index + 1,
      }),
      type: 'warning',
      confirmText: t('common.delete'),
      cancelText: t('common.cancel'),
      danger: true,
    });
    if (!confirmed) return;
  }
  const variables = [...props.modelValue];
  variables.splice(index, 1);
  const [removedKey] = localKeys.value.splice(index, 1);
  activeNames.value = activeNames.value.filter(name => name !== removedKey);
  replaceVariables(variables);
};

const moveVariable = (index: number, offset: -1 | 1) => {
  const target = index + offset;
  if (target < 0 || target >= props.modelValue.length) return;
  const variables = [...props.modelValue];
  [variables[index], variables[target]] = [variables[target], variables[index]];
  [localKeys.value[index], localKeys.value[target]] = [
    localKeys.value[target],
    localKeys.value[index],
  ];
  replaceVariables(variables);
};

const clearIncompatibleValues = (variable: PromptVariable, type: PromptVariableType) => {
  const next = normalizePromptVariable({ ...variable, type });
  if (isPromptTextType(type)) {
    if (typeof next.defaultValue !== 'string') next.defaultValue = null;
    if (typeof next.exampleValue !== 'string') next.exampleValue = null;
  } else {
    if (type === 'NUMBER') {
      if (typeof next.defaultValue !== 'number') next.defaultValue = null;
      if (typeof next.exampleValue !== 'number') next.exampleValue = null;
    } else {
      if (typeof next.defaultValue !== 'boolean') next.defaultValue = null;
      if (typeof next.exampleValue !== 'boolean') next.exampleValue = null;
    }
  }
  return next;
};

const handleTypeChange = async (index: number, type: PromptVariableType) => {
  const variable = props.modelValue[index];
  if (variable.type === type) return;
  const next = clearIncompatibleValues(variable, type);
  const clearsValue =
    next.defaultValue !== variable.defaultValue ||
    next.exampleValue !== variable.exampleValue ||
    (!isPromptTextType(type) && typeof variable.maxLength === 'number');

  if (clearsValue) {
    const confirmed = await confirmAction({
      title: t('asset.variableEditor.typeChangeConfirmTitle'),
      message: t('asset.variableEditor.typeChangeConfirm'),
      type: 'warning',
      confirmText: t('asset.variableEditor.continueAction'),
      cancelText: t('common.cancel'),
    });
    if (!confirmed) return;
  }

  const variables = [...props.modelValue];
  variables[index] = next;
  replaceVariables(variables);
};
</script>

<style scoped lang="scss">
.prompt-variable-editor {
  min-width: 0;
}

.prompt-variable-editor__header {
  display: flex;
  min-height: 40px;
  margin-bottom: var(--saber-space-3);
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--saber-space-4);

  h3,
  p {
    margin: 0;
    letter-spacing: 0;
  }

  h3 {
    color: var(--saber-text-primary);
    font-size: 15px;
    line-height: 24px;
  }

  p {
    color: var(--saber-text-secondary);
    font-size: 13px;
    line-height: 20px;
  }
}

.prompt-variable-editor__collapse {
  border-top: 1px solid var(--saber-border);

  :deep(.el-collapse-item__header) {
    min-height: 48px;
    height: auto;
    background: var(--saber-surface);
  }

  :deep(.el-collapse-item__wrap) {
    background: var(--saber-surface);
  }
}

.prompt-variable-editor__title {
  display: flex;
  min-width: 0;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--saber-space-2);

  strong {
    max-width: 240px;
    overflow: hidden;
    text-overflow: ellipsis;
  }
}

.prompt-variable-editor__index {
  display: inline-flex;
  width: 24px;
  height: 24px;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-xs);
  color: var(--saber-text-secondary);
  font-size: 12px;
}

.prompt-variable-editor__body {
  padding: var(--saber-space-4) 0 var(--saber-space-1);

  :deep(.el-form-item) {
    margin-bottom: var(--saber-space-6);
  }
}

.prompt-variable-editor__issues {
  padding: var(--saber-space-2) var(--saber-space-3);
  border: 1px solid var(--saber-status-danger-border);
  border-radius: var(--saber-radius-xs);
  margin-bottom: var(--saber-space-4);
  color: var(--saber-status-danger-text);
  background: var(--saber-status-danger-soft);
  font-size: var(--saber-font-size-sm);
  line-height: var(--saber-line-height-normal);
}

.prompt-variable-editor__actions {
  display: flex;
  min-height: 32px;
  align-items: center;
  justify-content: flex-end;
  gap: var(--saber-space-2);

  :deep(.el-button + .el-button) {
    margin-left: 0;
  }
}

@media (max-width: 767px) {
  .prompt-variable-editor__header {
    align-items: stretch;
    flex-direction: column;
  }

  .prompt-variable-editor__title strong {
    max-width: 150px;
  }
}
</style>
