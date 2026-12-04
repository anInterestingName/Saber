<template>
  <detail-drawer
    v-model="visible"
    class="prompt-preview-drawer"
    :title="t('asset.previewDrawer.title')"
    size="md"
    :submitting="previewing"
    @close="resetState"
  >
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
          >
            <div class="prompt-preview-field__meta">
              <div>
                <strong>{{
                  variable.displayName ||
                  variable.name ||
                  t('asset.previewDrawer.variableFallbackName', { index: index + 1 })
                }}</strong>
                <span>{{ variable.name }} · {{ getTypeLabel(variable.type) }}</span>
              </div>
              <el-checkbox
                :model-value="getFieldState(variable.name).enabled"
                :disabled="previewing || !variable.name"
                @update:model-value="setEnabled(variable.name, Boolean($event))"
              >
                {{ t('asset.previewDrawer.provideValue') }}
              </el-checkbox>
            </div>

            <div v-if="getFieldState(variable.name).enabled" class="prompt-preview-field__input">
              <el-select
                v-if="variable.type === 'BOOLEAN'"
                :model-value="getFieldState(variable.name).value"
                :disabled="previewing"
                :placeholder="t('asset.previewDrawer.booleanPlaceholder')"
                @update:model-value="setValue(variable.name, $event)"
              >
                <el-option label="true" :value="true" />
                <el-option label="false" :value="false" />
              </el-select>
              <el-input-number
                v-else-if="variable.type === 'NUMBER'"
                :model-value="getNumberValue(getFieldState(variable.name).value)"
                :disabled="previewing"
                controls-position="right"
                @update:model-value="setValue(variable.name, $event ?? null)"
              />
              <el-input
                v-else
                :model-value="getTextValue(getFieldState(variable.name).value)"
                :disabled="previewing"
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
          <el-alert
            :title="
              result.valid
                ? t('asset.previewDrawer.validationPassed')
                : t('asset.previewDrawer.validationFailed')
            "
            :type="result.valid ? 'success' : 'error'"
            :closable="false"
            show-icon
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

          <el-descriptions v-if="result.referencedVariables.length" :column="1" border>
            <el-descriptions-item :label="t('asset.previewDrawer.referencedVariables')">
              {{ result.referencedVariables.join(t('asset.previewDrawer.listSeparator')) }}
            </el-descriptions-item>
            <el-descriptions-item
              v-if="result.unresolvedVariables.length"
              :label="t('asset.previewDrawer.unresolvedVariables')"
            >
              {{ result.unresolvedVariables.join(t('asset.previewDrawer.listSeparator')) }}
            </el-descriptions-item>
          </el-descriptions>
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
            <el-tag size="small" :type="message.role === 'SYSTEM' ? 'info' : 'primary'">
              {{ message.role }}
            </el-tag>
            <pre>{{ message.content }}</pre>
          </div>
        </div>
        <el-empty v-else :description="t('asset.previewDrawer.noMessages')" :image-size="64" />
      </section>
    </div>
  </detail-drawer>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { VideoPlay } from '@element-plus/icons-vue';
import DetailDrawer from '@/components/detail-drawer/main.vue';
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
  }
);

const setEnabled = (name: string, enabled: boolean) => {
  fieldStates.value = {
    ...fieldStates.value,
    [name]: { ...getFieldState(name), enabled },
  };
};

const setValue = (name: string, value: PromptValue) => {
  fieldStates.value = {
    ...fieldStates.value,
    [name]: { ...getFieldState(name), value },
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

<style lang="scss">
.prompt-preview-drawer {
  background: var(--saber-surface-elevated);

  .detail-drawer__body {
    padding: 0;
  }
}

.prompt-preview-drawer__body {
  min-width: 0;
  padding: var(--saber-space-6);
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
  font-size: 15px;
  line-height: 24px;
}

.prompt-preview-section__heading p {
  color: var(--saber-text-secondary);
  font-size: 13px;
  line-height: 20px;
}

.prompt-preview-section__commands {
  display: flex;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.prompt-preview-section__commands .el-button + .el-button {
  margin-left: 0;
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
}

.prompt-preview-field__meta {
  display: flex;
  min-height: 32px;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-4);
}

.prompt-preview-field__meta strong,
.prompt-preview-field__meta span {
  display: block;
}

.prompt-preview-field__meta span {
  color: var(--saber-text-secondary);
  font-size: 12px;
  line-height: 18px;
}

.prompt-preview-field__input {
  margin-top: var(--saber-space-3);
}

.prompt-preview-field__input .el-input-number,
.prompt-preview-field__input .el-select {
  width: 100%;
}

.prompt-preview-issues {
  margin-top: var(--saber-space-4);
}

.prompt-preview-issues h4 {
  margin-bottom: var(--saber-space-2);
}

.issue {
  display: flex;
  padding: var(--saber-space-2) var(--saber-space-2);
  border-radius: var(--saber-radius-xs);
  margin-top: var(--saber-space-2);
  align-items: flex-start;
  gap: var(--saber-space-2);
  font-size: 13px;
  line-height: 20px;
}

.issue--error {
  color: var(--el-color-danger);
  background: var(--el-color-danger-light-9);
}

.issue--warning {
  color: var(--el-color-warning-dark-2);
  background: var(--el-color-warning-light-9);
}

.prompt-message {
  padding: var(--saber-space-3) var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface);
}

.prompt-message pre {
  margin: var(--saber-space-3) 0 0;
  color: var(--saber-text-primary);
  font-family: inherit;
  line-height: 1.7;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}

@media (max-width: 767px) {
  .prompt-preview-drawer__body {
    padding-right: var(--saber-space-4);
    padding-left: var(--saber-space-4);
  }

  .prompt-preview-section__heading,
  .prompt-preview-field__meta {
    align-items: stretch;
    flex-direction: column;
  }
}
</style>
