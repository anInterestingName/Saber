<template>
  <detail-drawer
    v-model="visible"
    :title="t('asset.previewDrawer.title')"
    size="md"
    :submitting="previewing"
    @close="resetState"
  >
    <template v-if="result && !previewFailed" #status>
      <status-tag
        :tone="result.valid ? 'success' : 'danger'"
        :label="
          result.valid
            ? t('asset.previewDrawer.validationPassed')
            : t('asset.previewDrawer.validationFailed')
        "
      />
    </template>
    <div class="prompt-preview-drawer__body">
      <section class="prompt-preview-section">
        <div class="prompt-preview-section__heading">
          <div>
            <h3>{{ t('asset.previewDrawer.testVariablesTitle') }}</h3>
            <p>{{ t('asset.previewDrawer.testVariablesHint') }}</p>
          </div>
          <div class="prompt-preview-section__commands">
            <el-button :disabled="previewing" @click="fillExamples">
              {{ t('asset.previewDrawer.fillExamples') }}
            </el-button>
            <el-button :disabled="previewing" @click="clearValues">
              {{ t('asset.previewDrawer.clearValues') }}
            </el-button>
          </div>
        </div>

        <el-empty
          v-if="!snapshot?.variables.length"
          :description="t('asset.previewDrawer.noVariables')"
          :image-size="64"
        />
        <div v-else class="prompt-preview-fields">
          <div
            v-for="(variable, index) in snapshot.variables"
            :key="`${variable.name}-${index}`"
            class="prompt-preview-field"
            :class="{ 'prompt-preview-field--active': getFieldState(variable.name).enabled }"
          >
            <div class="prompt-preview-field__meta">
              <div class="prompt-preview-field__title">
                <strong>{{
                  variable.displayName ||
                  variable.name ||
                  t('asset.previewDrawer.variableFallbackName', { index: index + 1 })
                }}</strong>
                <span class="saber-mono"
                  >{{ variable.name }} · {{ getTypeLabel(variable.type) }}</span
                >
              </div>
              <div class="prompt-preview-field__toggle">
                <status-tag
                  :tone="getFieldState(variable.name).enabled ? 'success' : 'neutral'"
                  :label="
                    getFieldState(variable.name).enabled
                      ? t('asset.previewDrawer.variableEnabled')
                      : t('asset.previewDrawer.variableExcluded')
                  "
                />
                <el-checkbox
                  :model-value="getFieldState(variable.name).enabled"
                  :disabled="previewing || !variable.name"
                  @update:model-value="setEnabled(variable.name, Boolean($event))"
                >
                  {{ t('asset.previewDrawer.provideValue') }}
                </el-checkbox>
              </div>
            </div>

            <div class="prompt-preview-field__input">
              <el-select
                v-if="variable.type === 'BOOLEAN'"
                :model-value="getFieldState(variable.name).value"
                :disabled="previewing || !variable.name"
                clearable
                :placeholder="t('asset.previewDrawer.booleanPlaceholder')"
                @update:model-value="setValue(variable.name, typeof $event === 'boolean' ? $event : null)"
              >
                <el-option label="true" :value="true" />
                <el-option label="false" :value="false" />
              </el-select>
              <el-input-number
                v-else-if="variable.type === 'NUMBER'"
                :model-value="getNumberValue(getFieldState(variable.name).value)"
                :disabled="previewing || !variable.name"
                controls-position="right"
                @update:model-value="setValue(variable.name, $event ?? null)"
              />
              <el-input
                v-else
                :model-value="getTextValue(getFieldState(variable.name).value)"
                :disabled="previewing || !variable.name"
                :type="variable.type === 'MULTILINE_TEXT' ? 'textarea' : 'text'"
                :rows="4"
                :maxlength="variable.maxLength"
                show-word-limit
                :placeholder="t('asset.previewDrawer.valuePlaceholder')"
                @update:model-value="setValue(variable.name, $event)"
              />
            </div>
          </div>
        </div>
      </section>

      <section class="prompt-preview-section">
        <div class="prompt-preview-section__heading">
          <div>
            <h3>{{ t('asset.previewDrawer.validationTitle') }}</h3>
            <p>{{ t('asset.previewDrawer.validationHint') }}</p>
          </div>
          <el-button
            type="primary"
            :icon="VideoPlay"
            :loading="previewing"
            :disabled="!snapshot || previewing"
            @click="runPreview"
          >
            {{ t('asset.previewDrawer.runPreview') }}
          </el-button>
        </div>

        <el-empty
          v-if="!result && !previewFailed"
          :description="t('asset.previewDrawer.notExecuted')"
          :image-size="64"
        />
        <el-result
          v-else-if="previewFailed"
          icon="error"
          :title="t('asset.previewDrawer.requestFailed')"
          :sub-title="t('asset.previewDrawer.requestFailedHint')"
        />
        <template v-else-if="result">
          <inline-hint
            v-if="
              !result.errors.length &&
              !result.warnings.length &&
              !result.referencedVariables.length &&
              !result.unresolvedVariables.length
            "
            :tone="result.valid ? 'info' : 'danger'"
            :text="
              result.valid
                ? t('asset.previewDrawer.validationPassed')
                : t('asset.previewDrawer.validationFailed')
            "
          />

          <div v-if="result.errors.length" class="prompt-preview-issues">
            <h4>{{ t('asset.previewDrawer.errorsTitle') }}</h4>
            <div v-for="(issue, index) in result.errors" :key="index" class="issue issue--error">
              <strong>{{ formatIssueTarget(issue) }}</strong>
              <span>{{ issue.message }}</span>
            </div>
          </div>
          <div v-if="result.warnings.length" class="prompt-preview-issues">
            <h4>{{ t('asset.previewDrawer.warningsTitle') }}</h4>
            <div
              v-for="(issue, index) in result.warnings"
              :key="index"
              class="issue issue--warning"
            >
              <strong>{{ formatIssueTarget(issue) }}</strong>
              <span>{{ issue.message }}</span>
            </div>
          </div>

          <detail-section
            v-if="result.referencedVariables.length || result.unresolvedVariables.length"
            class="prompt-preview-variables-summary"
            variant="bordered"
            :columns="1"
            :divided="false"
          >
            <field-value
              v-if="result.referencedVariables.length"
              :label="t('asset.previewDrawer.referencedVariables')"
              :value="result.referencedVariables.join(t('asset.previewDrawer.listSeparator'))"
              mono
              copyable
            />
            <field-value
              v-if="result.unresolvedVariables.length"
              :label="t('asset.previewDrawer.unresolvedVariables')"
              :value="result.unresolvedVariables.join(t('asset.previewDrawer.listSeparator'))"
              mono
              copyable
            />
          </detail-section>
        </template>
      </section>

      <section v-if="result?.valid" class="prompt-preview-section">
        <div class="prompt-preview-section__heading">
          <div>
            <h3>{{ t('asset.previewDrawer.finalMessagesTitle') }}</h3>
            <p>{{ t('asset.previewDrawer.finalMessagesHint') }}</p>
          </div>
        </div>
        <div v-if="result.messages.length" class="prompt-preview-messages">
          <div v-for="(message, index) in result.messages" :key="index" class="prompt-message">
            <div class="prompt-message__header">
              <status-tag
                :tone="message.role === 'SYSTEM' ? 'info' : 'primary'"
                :dot="false"
                :label="message.role"
              />
              <el-tooltip :content="t('asset.previewDrawer.copyMessage')" placement="top">
                <el-button
                  text
                  size="small"
                  :icon="CopyDocument"
                  :disabled="!message.content"
                  :aria-label="t('asset.previewDrawer.copyMessage')"
                  @click="copyMessage(message.content)"
                >
                  {{ t('common.copy') }}
                </el-button>
              </el-tooltip>
            </div>
            <pre class="saber-mono">{{ message.content }}</pre>
          </div>
        </div>
        <el-empty v-else :description="t('asset.previewDrawer.noMessages')" :image-size="64" />
      </section>
    </div>

    <template #footer="{ close }">
      <el-button @click="close">{{ t('common.close') }}</el-button>
    </template>
  </detail-drawer>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { CopyDocument, VideoPlay } from '@element-plus/icons-vue';
import DetailDrawer from '@/components/detail-drawer/main.vue';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import InlineHint from '@/components/inline-hint/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { copyWithToast } from '@/utils/clipboard';
import type {
  PromptDraftPayload,
  PromptRenderResult,
  PromptValidationIssue,
  PromptValue,
  PromptValueMap,
  PromptVariableType,
} from '@/api/ai/prompt';
import { previewPrompt } from '@/api/ai/prompt';

interface PreviewFieldState {
  enabled: boolean;
  value: PromptValue;
}

interface PromptPreviewDrawerProps {
  modelValue: boolean;
  snapshot: PromptDraftPayload | null;
}

const props = defineProps<PromptPreviewDrawerProps>();
const emit = defineEmits<{
  'update:modelValue': [visible: boolean];
}>();

const { t } = useI18n();
const fieldStates = ref<{ [name: string]: PreviewFieldState }>({});
const result = ref<PromptRenderResult | null>(null);
const previewing = ref(false);
const previewFailed = ref(false);
let latestRequest = 0;

const visible = computed({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const getTypeLabel = (type: PromptVariableType) => t(`asset.variableTypes.${type}`);
const getTextValue = (value: PromptValue) => (typeof value === 'string' ? value : '');
const getNumberValue = (value: PromptValue) => (typeof value === 'number' ? value : undefined);
const getFieldState = (name: string): PreviewFieldState =>
  fieldStates.value[name] ?? { enabled: false, value: null };

const initializeFields = () => {
  const next: { [name: string]: PreviewFieldState } = {};
  props.snapshot?.variables.forEach(variable => {
    if (variable.name) next[variable.name] = { enabled: false, value: null };
  });
  fieldStates.value = next;
};

const resetState = () => {
  latestRequest += 1;
  previewing.value = false;
  previewFailed.value = false;
  result.value = null;
  fieldStates.value = {};
};

watch(
  () => props.modelValue,
  value => {
    if (value) {
      resetState();
      initializeFields();
    }
  },
  { immediate: true }
);

const setEnabled = (name: string, enabled: boolean) => {
  if (!name) return;
  const current = getFieldState(name);
  fieldStates.value = {
    ...fieldStates.value,
    [name]: { ...current, enabled },
  };
};

const shouldAutoEnable = (value: PromptValue) =>
  value !== null && value !== undefined && value !== '';

const setValue = (name: string, value: PromptValue) => {
  if (!name) return;
  const current = getFieldState(name);
  const nextEnabled = shouldAutoEnable(value) ? true : current.enabled;
  fieldStates.value = {
    ...fieldStates.value,
    [name]: { enabled: nextEnabled, value },
  };
};

const clearValues = () => initializeFields();

const fillExamples = () => {
  const next = { ...fieldStates.value };
  props.snapshot?.variables.forEach(variable => {
    if (variable.name && variable.exampleValue !== null) {
      next[variable.name] = { enabled: true, value: variable.exampleValue };
    }
  });
  fieldStates.value = next;
};

const buildTestVariables = () => {
  const values: PromptValueMap = {};
  Object.entries(fieldStates.value).forEach(([name, state]) => {
    if (state.enabled && state.value !== null) values[name] = state.value;
  });
  return values;
};

const copyMessage = (content: string) => {
  void copyWithToast(content);
};

const runPreview = async () => {
  if (!props.snapshot || previewing.value) return;
  const request = ++latestRequest;
  result.value = null;
  previewFailed.value = false;
  previewing.value = true;
  try {
    const response = await previewPrompt({
      promptType: props.snapshot.promptType,
      fixedInstruction: props.snapshot.fixedInstruction,
      userTemplate: props.snapshot.userTemplate,
      variables: props.snapshot.variables.map(variable => ({ ...variable })),
      testVariables: buildTestVariables(),
    });
    if (request === latestRequest) result.value = response.data.data;
  } catch {
    if (request === latestRequest) previewFailed.value = true;
  } finally {
    if (request === latestRequest) previewing.value = false;
  }
};

const formatIssueTarget = (issue: PromptValidationIssue) =>
  issue.variableName || issue.field || t('asset.previewDrawer.templateTarget');
</script>

<style scoped lang="scss">
.prompt-preview-drawer__body {
  min-width: 0;
}

.prompt-preview-section + .prompt-preview-section {
  padding-top: var(--saber-space-6);
  border-top: 1px solid var(--saber-border);
  margin-top: var(--saber-space-6);
}

.prompt-preview-section__heading {
  display: flex;
  min-height: 40px;
  margin-bottom: var(--saber-space-4);
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--saber-space-4);
}

.prompt-preview-section__heading h3,
.prompt-preview-section__heading p,
.prompt-preview-issues h4 {
  margin: 0;
  letter-spacing: 0;
}

.prompt-preview-section__heading h3,
.prompt-preview-issues h4 {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-md);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.prompt-preview-section__heading p {
  margin-top: var(--saber-space-1);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
  line-height: var(--saber-line-height-normal);
}

.prompt-preview-section__commands {
  display: flex;
  flex-wrap: wrap;
  gap: var(--saber-space-2);

  :deep(.el-button + .el-button) {
    margin-left: 0;
  }
}

.prompt-preview-fields,
.prompt-preview-messages {
  display: grid;
  gap: var(--saber-space-3);
}

.prompt-preview-field {
  padding: var(--saber-space-3) var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface);
  transition: border-color var(--saber-motion-fast);
}

.prompt-preview-field--active {
  border-color: var(--saber-settings-accent-border);
}

.prompt-preview-field__meta {
  display: flex;
  min-height: 32px;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-4);
}

.prompt-preview-field__title {
  min-width: 0;

  strong,
  span {
    display: block;
  }

  span {
    color: var(--saber-text-secondary);
    font-size: var(--saber-font-size-xs);
    line-height: var(--saber-line-height-normal);
  }
}

.prompt-preview-field__toggle {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: var(--saber-space-2);
}

.prompt-preview-field__input {
  margin-top: var(--saber-space-3);

  :deep(.el-input-number),
  :deep(.el-select) {
    width: 100%;
  }
}

.prompt-preview-issues {
  margin-top: var(--saber-space-4);
}

.prompt-preview-issues h4 {
  margin-bottom: var(--saber-space-2);
}

.prompt-preview-variables-summary {
  margin-top: var(--saber-space-4);
}

.issue {
  display: flex;
  padding: var(--saber-space-2) var(--saber-space-3);
  border-radius: var(--saber-radius-xs);
  margin-top: var(--saber-space-2);
  align-items: flex-start;
  gap: var(--saber-space-2);
  font-size: var(--saber-font-size-sm);
  line-height: var(--saber-line-height-normal);
}

.issue--error {
  border: 1px solid var(--saber-status-danger-border);
  color: var(--saber-status-danger-text);
  background: var(--saber-status-danger-soft);
}

.issue--warning {
  border: 1px solid var(--saber-status-warning-border);
  color: var(--saber-status-warning-text);
  background: var(--saber-status-warning-soft);
}

.prompt-message {
  padding: var(--saber-space-3) var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface);
}

.prompt-message__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.prompt-message pre {
  margin: var(--saber-space-3) 0 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  line-height: var(--saber-line-height-relaxed);
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}

@media (max-width: 767px) {
  .prompt-preview-section__heading,
  .prompt-preview-field__meta {
    align-items: stretch;
    flex-direction: column;
  }
}
</style>
