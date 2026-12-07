<template>
  <section
    v-loading="loading"
    class="mail-template-panel"
    :aria-label="t('system.mail.templates.title')"
  >
    <article class="mail-template-selector">
      <header class="mail-template-selector__header">
        <div class="mail-template-selector__heading">
          <h2 class="mail-template-selector__title">{{ t('system.mail.templates.title') }}</h2>
          <p class="mail-template-selector__desc">{{ t('system.mail.templates.description') }}</p>
        </div>
        <div class="mail-template-selector__locale">
          <span class="mail-template-selector__locale-label">
            {{ t('system.mail.templates.localeLabel') }}
          </span>
          <el-radio-group
            :model-value="selectedLocale"
            size="small"
            @update:model-value="handleLocaleChange"
          >
            <el-radio-button value="zh-CN">
              {{ t('system.mail.templates.localeZh') }}
            </el-radio-button>
            <el-radio-button value="en-US">
              {{ t('system.mail.templates.localeEn') }}
            </el-radio-button>
          </el-radio-group>
        </div>
      </header>

      <div class="mail-template-scenes" role="tablist" :aria-label="t('system.mail.templates.sceneListTitle')">
        <button
          v-for="scene in MAIL_SCENES"
          :key="scene.sceneCode"
          type="button"
          role="tab"
          class="mail-template-scene-item"
          :class="{ 'is-active': selectedScene === scene.sceneCode }"
          :aria-selected="selectedScene === scene.sceneCode"
          @click="handleSceneSelect(scene.sceneCode)"
        >
          <div class="mail-template-scene-item__top">
            <span class="mail-template-scene-item__name">{{ t(scene.labelKey) }}</span>
            <status-tag
              :tone="isSceneCustomized(scene.sceneCode) ? 'primary' : 'neutral'"
              :label="
                t(
                  isSceneCustomized(scene.sceneCode)
                    ? 'system.mail.templates.statusCustomized'
                    : 'system.mail.templates.statusDefault'
                )
              "
            />
          </div>
          <div class="mail-template-scene-item__meta">
            <span class="mail-template-scene-item__code saber-mono">{{ scene.sceneCode }}</span>
            <status-tag
              v-if="scene.ephemeral"
              tone="info"
              effect="plain"
              :dot="false"
              :label="t('system.mail.templates.ephemeralBadge')"
            />
          </div>
        </button>
      </div>
    </article>

    <div v-if="loadFailed" class="mail-template-error-card">
      <el-result
        status="error"
        :title="t('system.mail.page.loadFailed')"
        :sub-title="t('common.loadFailedHint')"
      >
        <template #extra>
          <el-button type="primary" :loading="loading" @click="refresh">
            {{ t('system.mail.page.reloadLatest') }}
          </el-button>
        </template>
      </el-result>
    </div>

    <div v-else class="mail-template-workspace">
      <article class="mail-template-editor">
        <header class="mail-template-editor__header">
          <div class="mail-template-editor__heading">
            <h3 class="mail-template-editor__title">{{ currentSceneLabel }}</h3>
            <p class="mail-template-editor__desc">{{ currentSceneDescription }}</p>
          </div>
          <div class="mail-template-editor__badges">
            <status-tag
              :tone="currentTemplate?.isCustomized ? 'primary' : 'neutral'"
              :label="
                t(
                  currentTemplate?.isCustomized
                    ? 'system.mail.templates.statusCustomized'
                    : 'system.mail.templates.statusDefault'
                )
              "
            />
            <status-tag
              v-if="currentTemplate"
              tone="info"
              effect="plain"
              :dot="false"
              class="saber-mono"
              :label="t('system.mail.brand.revisionBadge', { revision: currentTemplate.revision || '0' })"
            />
            <status-tag
              v-if="!canEdit"
              tone="neutral"
              :label="t('system.mail.page.readOnlyBadge')"
            />
          </div>
        </header>

        <div class="mail-template-editor__body">
          <div class="mail-template-vars">
            <div class="mail-template-vars__head">
              <span class="mail-template-vars__title">
                {{ t('system.mail.templates.variablesTitle') }}
              </span>
              <span class="mail-template-vars__hint">
                {{ t('system.mail.templates.variablesHint') }}
              </span>
            </div>

            <div class="mail-template-vars__chips">
              <button
                v-for="variable in sceneVariables"
                :key="variable.name"
                type="button"
                class="mail-var-chip"
                :class="{ 'is-required': variable.required }"
                :disabled="!canEdit || saving || resetting || conflictDetected"
                :title="`${t('system.mail.templates.insertVariable')}: ${formatMailVariableToken(variable.name)}`"
                @click="insertVariable(variable.name)"
              >
                <span class="mail-var-chip__token saber-mono">
                  {{ formatMailVariableToken(variable.name) }}
                </span>
                <span class="mail-var-chip__label">{{ resolveVariableLabel(variable) }}</span>
                <span
                  class="mail-var-chip__req"
                  :class="variable.required ? 'is-required' : 'is-optional'"
                >
                  {{
                    t(
                      variable.required
                        ? 'system.mail.templates.variableRequired'
                        : 'system.mail.templates.variableOptional'
                    )
                  }}
                </span>
              </button>
            </div>

            <div
              v-if="
                variableValidation.missingRequiredVariables.length ||
                variableValidation.unknownVariables.length
              "
              class="mail-template-vars__alerts"
            >
              <inline-hint
                v-if="variableValidation.missingRequiredVariables.length"
                tone="warning"
                :text="
                  t('system.mail.templates.missingRequiredAlert', {
                    vars: variableValidation.missingRequiredVariables
                      .map(formatMailVariableToken)
                      .join(', '),
                  })
                "
              />
              <inline-hint
                v-if="variableValidation.unknownVariables.length"
                tone="danger"
                :text="
                  t('system.mail.templates.unknownVariablesAlert', {
                    vars: variableValidation.unknownVariables
                      .map(formatMailVariableToken)
                      .join(', '),
                  })
                "
              />
            </div>
          </div>

          <el-form
            ref="formRef"
            :model="draft"
            :rules="rules"
            label-position="top"
            autocomplete="off"
            :disabled="!canEdit || saving || resetting || conflictDetected || loadFailed"
          >
            <form-section :columns="1" :divided="false">
              <el-form-item :label="t('system.mail.templates.formatLabel')" prop="format">
                <div class="mail-template-mode-field">
                  <el-radio-group v-model="draft.format" size="small">
                    <el-radio-button value="HTML">
                      {{ t('system.mail.templates.formatHtml') }}
                    </el-radio-button>
                    <el-radio-button value="TEXT">
                      {{ t('system.mail.templates.formatText') }}
                    </el-radio-button>
                  </el-radio-group>
                  <p class="mail-template-field-hint">
                    {{
                      t(
                        draft.format === 'HTML'
                          ? 'system.mail.templates.formatHtmlHint'
                          : 'system.mail.templates.formatTextHint'
                      )
                    }}
                  </p>
                </div>
              </el-form-item>

              <el-form-item
                v-if="draft.format === 'HTML'"
                :label="t('system.mail.templates.editModeLabel')"
                prop="editMode"
              >
                <div class="mail-template-mode-field">
                  <el-radio-group v-model="draft.editMode" size="small">
                    <el-radio-button value="STRUCTURED">
                      {{ t('system.mail.templates.editModeStructured') }}
                    </el-radio-button>
                    <el-radio-button value="CUSTOM_HTML">
                      {{ t('system.mail.templates.editModeCustomHtml') }}
                    </el-radio-button>
                  </el-radio-group>
                  <p class="mail-template-field-hint">
                    {{
                      t(
                        draft.editMode === 'STRUCTURED'
                          ? 'system.mail.templates.editModeStructuredHint'
                          : 'system.mail.templates.editModeCustomHtmlHint'
                      )
                    }}
                  </p>
                </div>
              </el-form-item>

              <el-form-item :label="t('system.mail.templates.subject')" prop="subject">
                <el-input
                  ref="subjectInputRef"
                  v-model="draft.subject"
                  maxlength="200"
                  :placeholder="t('system.mail.templates.subjectPlaceholder')"
                  @focus="setActiveField('subject', $event)"
                  @keyup="recordCursor($event)"
                  @click="recordCursor($event)"
                />
              </el-form-item>

              <template v-if="draft.format === 'HTML' && draft.editMode === 'STRUCTURED'">
                <el-form-item :label="t('system.mail.templates.structuredHeading')">
                  <el-input
                    ref="headingInputRef"
                    v-model="draft.structured.heading"
                    maxlength="160"
                    :placeholder="t('system.mail.templates.structuredHeadingPlaceholder')"
                    @focus="setActiveField('heading', $event)"
                    @keyup="recordCursor($event)"
                    @click="recordCursor($event)"
                  />
                </el-form-item>

                <el-form-item :label="t('system.mail.templates.structuredIntro')">
                  <el-input
                    ref="introInputRef"
                    v-model="draft.structured.intro"
                    type="textarea"
                    :rows="3"
                    maxlength="600"
                    :placeholder="t('system.mail.templates.structuredIntroPlaceholder')"
                    @focus="setActiveField('intro', $event)"
                    @keyup="recordCursor($event)"
                    @click="recordCursor($event)"
                  />
                </el-form-item>

                <el-form-item :label="t('system.mail.templates.structuredHighlightLabel')">
                  <el-input
                    ref="highlightLabelInputRef"
                    v-model="draft.structured.highlightLabel"
                    maxlength="120"
                    :placeholder="t('system.mail.templates.structuredHighlightLabelPlaceholder')"
                    @focus="setActiveField('highlightLabel', $event)"
                    @keyup="recordCursor($event)"
                    @click="recordCursor($event)"
                  />
                </el-form-item>

                <el-form-item :label="t('system.mail.templates.structuredBodyNote')">
                  <el-input
                    ref="bodyNoteInputRef"
                    v-model="draft.structured.bodyNote"
                    type="textarea"
                    :rows="3"
                    maxlength="600"
                    :placeholder="t('system.mail.templates.structuredBodyNotePlaceholder')"
                    @focus="setActiveField('bodyNote', $event)"
                    @keyup="recordCursor($event)"
                    @click="recordCursor($event)"
                  />
                </el-form-item>

                <el-form-item :label="t('system.mail.templates.structuredSecurityNotice')">
                  <el-input
                    ref="securityNoticeInputRef"
                    v-model="draft.structured.securityNotice"
                    type="textarea"
                    :rows="2"
                    maxlength="400"
                    :placeholder="t('system.mail.templates.structuredSecurityNoticePlaceholder')"
                    @focus="setActiveField('securityNotice', $event)"
                    @keyup="recordCursor($event)"
                    @click="recordCursor($event)"
                  />
                </el-form-item>
              </template>

              <el-form-item
                v-if="draft.format === 'HTML' && draft.editMode === 'CUSTOM_HTML'"
                :label="t('system.mail.templates.customHtml')"
                prop="customHtml"
              >
                <div class="mail-template-code-field">
                  <el-input
                    ref="customHtmlInputRef"
                    v-model="draft.customHtml"
                    type="textarea"
                    :rows="10"
                    class="saber-mono"
                    :placeholder="t('system.mail.templates.customHtmlPlaceholder')"
                    @focus="setActiveField('customHtml', $event)"
                    @keyup="recordCursor($event)"
                    @click="recordCursor($event)"
                  />
                  <p class="mail-template-field-hint">
                    {{ t('system.mail.templates.customHtmlSecurityHint') }}
                  </p>
                </div>
              </el-form-item>

              <el-form-item :label="t('system.mail.templates.customText')" prop="customText">
                <div class="mail-template-code-field">
                  <el-input
                    ref="customTextInputRef"
                    v-model="draft.customText"
                    type="textarea"
                    :rows="draft.format === 'TEXT' ? 10 : 4"
                    class="saber-mono"
                    :placeholder="t('system.mail.templates.customTextPlaceholder')"
                    @focus="setActiveField('customText', $event)"
                    @keyup="recordCursor($event)"
                    @click="recordCursor($event)"
                  />
                  <p v-if="draft.format === 'HTML'" class="mail-template-field-hint">
                    {{ t('system.mail.templates.customTextFallbackHint') }}
                  </p>
                </div>
              </el-form-item>
            </form-section>
          </el-form>
        </div>

        <footer v-if="canEdit" class="mail-template-editor__footer">
          <div class="mail-template-editor__footer-extra">
            <inline-hint
              v-if="conflictDetected"
              tone="danger"
              compact
              :text="t('system.mail.templates.conflictPrompt')"
              :action-text="t('common.reloadLatest')"
              :action-loading="loading"
              @action="refresh"
            />
          </div>
          <div class="mail-template-editor__footer-actions">
            <el-button
              :loading="resetting"
              :disabled="!currentTemplate?.isCustomized || saving || loading || conflictDetected"
              @click="handleResetDefault"
            >
              {{ t('system.mail.templates.resetDefault') }}
            </el-button>
            <el-button
              type="primary"
              :loading="saving"
              :disabled="
                !formDirty ||
                loading ||
                loadFailed ||
                resetting ||
                conflictDetected ||
                !variableValidation.valid
              "
              @click="handleSave"
            >
              {{ t('system.mail.templates.save') }}
            </el-button>
          </div>
        </footer>
      </article>

      <div class="mail-template-preview-col">
        <mail-template-preview
          :scene-code="selectedScene"
          :locale="selectedLocale"
          :format="draft.format"
          :edit-mode="draft.editMode"
          :subject="draft.subject"
          :structured="draft.structured"
          :custom-html="draft.customHtml"
          :text-body="draft.customText"
          :can-test="canTest"
          :brand-profile="brandProfile"
          @request-test-send="handleRequestTestSend"
        />
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import type { FormInstance, FormRules, InputInstance } from 'element-plus';
import { BladeBusinessError } from '@/axios';
import FormSection from '@/components/form-section/main.vue';
import InlineHint from '@/components/inline-hint/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { useFormDirty } from '@/composables/useFormDirty';
import {
  confirmAction,
  showErrorMessage,
  showInfoMessage,
  showSuccessMessage,
  showWarningMessage,
} from '@/utils/feedback';
import {
  listMailTemplates,
  MAIL_ERROR_CODES,
  resetMailTemplate,
  saveMailTemplate,
  type MailBrandProfile,
  type MailEditMode,
  type MailFormat,
  type MailLocale,
  type MailSceneCode,
  type MailTemplate,
  type MailTemplateStructured,
  type MailTemplateVariable,
} from '@/api/system/mail';
import {
  formatMailVariableToken,
  getMailSceneMeta,
  hasMailHeaderInjection,
  MAIL_SCENES,
  validateMailTemplateVariables,
} from '@/views/system/mailPresets';
import MailTemplatePreview from './mail-template-preview.vue';

interface MailTemplatePanelProps {
  canEdit: boolean;
  canTest: boolean;
  brandProfile?: MailBrandProfile | null;
  activeChannelId?: string;
}

interface TemplateDraft {
  format: MailFormat;
  editMode: MailEditMode;
  subject: string;
  structured: MailTemplateStructured;
  customHtml: string;
  customText: string;
}

type EditableFieldKey =
  | 'subject'
  | 'heading'
  | 'intro'
  | 'highlightLabel'
  | 'bodyNote'
  | 'securityNotice'
  | 'customHtml'
  | 'customText';

const props = defineProps<MailTemplatePanelProps>();

const emit = defineEmits<{
  (e: 'dirty-change', dirty: boolean): void;
  (e: 'saved'): void;
  (
    e: 'request-test-send',
    payload: { sceneCode: MailSceneCode; locale: MailLocale; channelId?: string }
  ): void;
}>();

const { t } = useI18n();

const createEmptyStructured = (): MailTemplateStructured => ({
  heading: '',
  intro: '',
  highlightLabel: '',
  bodyNote: '',
  securityNotice: '',
});

const createEmptyDraft = (): TemplateDraft => ({
  format: 'HTML',
  editMode: 'STRUCTURED',
  subject: '',
  structured: createEmptyStructured(),
  customHtml: '',
  customText: '',
});

const draftFromTemplate = (template?: MailTemplate | null): TemplateDraft => {
  if (!template) return createEmptyDraft();
  return {
    format: template.format || 'HTML',
    editMode: template.editMode || 'STRUCTURED',
    subject: template.subject ?? '',
    structured: {
      heading: template.structured?.heading ?? '',
      intro: template.structured?.intro ?? '',
      highlightLabel: template.structured?.highlightLabel ?? '',
      bodyNote: template.structured?.bodyNote ?? '',
      securityNotice: template.structured?.securityNotice ?? '',
    },
    customHtml: template.customHtml ?? '',
    customText: template.customText ?? '',
  };
};

const templateKey = (sceneCode: string, locale: MailLocale) => `${sceneCode}::${locale}`;

const formRef = ref<FormInstance>();
const subjectInputRef = ref<InputInstance>();
const headingInputRef = ref<InputInstance>();
const introInputRef = ref<InputInstance>();
const highlightLabelInputRef = ref<InputInstance>();
const bodyNoteInputRef = ref<InputInstance>();
const securityNoticeInputRef = ref<InputInstance>();
const customHtmlInputRef = ref<InputInstance>();
const customTextInputRef = ref<InputInstance>();

const templatesMap = ref<Map<string, MailTemplate>>(new Map());
const selectedScene = ref<MailSceneCode>('auth.login_code');
const selectedLocale = ref<MailLocale>('zh-CN');
const draft = ref<TemplateDraft>(createEmptyDraft());
const loading = ref(false);
const loadFailed = ref(false);
const saving = ref(false);
const resetting = ref(false);
const conflictDetected = ref(false);

const activeField = ref<EditableFieldKey>('intro');
const cursorRange = ref<{ start: number; end: number } | null>(null);

let loadSeq = 0;

const currentTemplate = computed(
  () => templatesMap.value.get(templateKey(selectedScene.value, selectedLocale.value)) ?? null
);

const currentSceneMeta = computed(() => getMailSceneMeta(selectedScene.value));

const currentSceneLabel = computed(() =>
  currentSceneMeta.value
    ? t(currentSceneMeta.value.labelKey)
    : currentTemplate.value?.sceneName || selectedScene.value
);

const currentSceneDescription = computed(() =>
  currentSceneMeta.value ? t(currentSceneMeta.value.descriptionKey) : ''
);

const sceneVariables = computed<MailTemplateVariable[]>(() => {
  if (currentTemplate.value?.variables?.length) {
    return currentTemplate.value.variables;
  }
  const meta = currentSceneMeta.value;
  if (!meta) return [];
  return meta.variables.map(item => ({
    name: item.name,
    label: t(item.labelKey),
    required: item.required,
    example: item.defaultExample,
  }));
});

const resolveVariableLabel = (variable: MailTemplateVariable): string => {
  const localMeta = currentSceneMeta.value?.variables.find(item => item.name === variable.name);
  if (localMeta) return t(localMeta.labelKey);
  return variable.label || variable.name;
};

const { dirty: formDirty, markClean } = useFormDirty(draft, {
  enabled: () => props.canEdit && currentTemplate.value !== null,
});

watch(
  formDirty,
  next => {
    emit('dirty-change', next);
  },
  { immediate: true }
);

const variableValidation = computed(() =>
  validateMailTemplateVariables({
    sceneCode: selectedScene.value,
    format: draft.value.format,
    editMode: draft.value.editMode,
    subject: draft.value.subject,
    structured: draft.value.structured,
    customHtml: draft.value.customHtml,
    customText: draft.value.customText,
    allowedVariables: currentTemplate.value?.variables,
  })
);

const isSceneCustomized = (sceneCode: MailSceneCode): boolean =>
  Boolean(templatesMap.value.get(templateKey(sceneCode, selectedLocale.value))?.isCustomized);

const loadActiveTemplateIntoDraft = () => {
  const nextDraft = draftFromTemplate(currentTemplate.value);
  draft.value = nextDraft;
  conflictDetected.value = false;
  cursorRange.value = null;
  activeField.value =
    nextDraft.format === 'TEXT'
      ? 'customText'
      : nextDraft.editMode === 'CUSTOM_HTML'
        ? 'customHtml'
        : 'intro';
  markClean(nextDraft);
  formRef.value?.clearValidate();
};

const confirmDiscardIfDirty = async (): Promise<boolean> => {
  if (!formDirty.value) return true;
  return confirmAction({
    title: t('system.mail.page.unsavedTitle'),
    message: t('system.mail.page.unsavedSwitchConfirm'),
    type: 'warning',
    danger: true,
    confirmText: t('system.mail.page.discardAndLeave'),
    cancelText: t('system.mail.page.stayOnPage'),
  });
};

const handleSceneSelect = async (sceneCode: MailSceneCode) => {
  if (sceneCode === selectedScene.value) return;
  if (!(await confirmDiscardIfDirty())) return;
  selectedScene.value = sceneCode;
  loadActiveTemplateIntoDraft();
};

const handleLocaleChange = async (value: string | number | boolean | undefined) => {
  if (value !== 'zh-CN' && value !== 'en-US') return;
  if (value === selectedLocale.value) return;
  if (!(await confirmDiscardIfDirty())) return;
  selectedLocale.value = value;
  loadActiveTemplateIntoDraft();
};

const extractNativeInput = (
  event?: Event | FocusEvent
): HTMLInputElement | HTMLTextAreaElement | null => {
  const target = event?.target;
  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
    return target;
  }
  return null;
};

const recordCursor = (event?: Event) => {
  const input = extractNativeInput(event);
  if (!input) return;
  cursorRange.value = {
    start: input.selectionStart ?? input.value.length,
    end: input.selectionEnd ?? input.value.length,
  };
};

const setActiveField = (field: EditableFieldKey, event?: FocusEvent) => {
  activeField.value = field;
  recordCursor(event);
};

const resolveVisibleTargetField = (): EditableFieldKey => {
  const current = activeField.value;
  if (current === 'subject' || current === 'customText') return current;
  if (draft.value.format === 'TEXT') return 'customText';
  if (draft.value.editMode === 'CUSTOM_HTML') return 'customHtml';
  if (
    current === 'heading' ||
    current === 'intro' ||
    current === 'highlightLabel' ||
    current === 'bodyNote' ||
    current === 'securityNotice'
  ) {
    return current;
  }
  return 'intro';
};

const getFieldValue = (field: EditableFieldKey): string => {
  switch (field) {
    case 'subject':
      return draft.value.subject;
    case 'heading':
      return draft.value.structured.heading;
    case 'intro':
      return draft.value.structured.intro;
    case 'highlightLabel':
      return draft.value.structured.highlightLabel;
    case 'bodyNote':
      return draft.value.structured.bodyNote;
    case 'securityNotice':
      return draft.value.structured.securityNotice;
    case 'customHtml':
      return draft.value.customHtml;
    case 'customText':
      return draft.value.customText;
  }
};

const setFieldValue = (field: EditableFieldKey, value: string) => {
  switch (field) {
    case 'subject':
      draft.value.subject = value;
      return;
    case 'heading':
      draft.value.structured.heading = value;
      return;
    case 'intro':
      draft.value.structured.intro = value;
      return;
    case 'highlightLabel':
      draft.value.structured.highlightLabel = value;
      return;
    case 'bodyNote':
      draft.value.structured.bodyNote = value;
      return;
    case 'securityNotice':
      draft.value.structured.securityNotice = value;
      return;
    case 'customHtml':
      draft.value.customHtml = value;
      return;
    case 'customText':
      draft.value.customText = value;
      return;
  }
};

const getFieldInstance = (field: EditableFieldKey): InputInstance | undefined => {
  switch (field) {
    case 'subject':
      return subjectInputRef.value;
    case 'heading':
      return headingInputRef.value;
    case 'intro':
      return introInputRef.value;
    case 'highlightLabel':
      return highlightLabelInputRef.value;
    case 'bodyNote':
      return bodyNoteInputRef.value;
    case 'securityNotice':
      return securityNoticeInputRef.value;
    case 'customHtml':
      return customHtmlInputRef.value;
    case 'customText':
      return customTextInputRef.value;
  }
};

const insertVariable = async (variableName: string) => {
  if (!props.canEdit || saving.value || resetting.value || conflictDetected.value) return;
  const field = resolveVisibleTargetField();
  const token = formatMailVariableToken(variableName);
  const currentText = getFieldValue(field);
  const start = Math.min(cursorRange.value?.start ?? currentText.length, currentText.length);
  const end = Math.min(cursorRange.value?.end ?? start, currentText.length);
  const nextText = `${currentText.slice(0, start)}${token}${currentText.slice(end)}`;
  const nextPos = start + token.length;

  setFieldValue(field, nextText);
  activeField.value = field;
  cursorRange.value = { start: nextPos, end: nextPos };

  await nextTick();
  const instance = getFieldInstance(field);
  instance?.focus();
  const nativeEl = instance?.input ?? instance?.textarea;
  if (nativeEl) {
    nativeEl.setSelectionRange(nextPos, nextPos);
  }
  showInfoMessage(t('system.mail.templates.variableInserted', { token }));
};

const rules = computed<FormRules<TemplateDraft>>(() => ({
  subject: [
    {
      required: true,
      whitespace: true,
      message: t('system.mail.templates.validation.subjectRequired'),
      trigger: 'blur',
    },
    {
      validator: (_rule, value: string, callback) => {
        if (hasMailHeaderInjection(value)) {
          callback(new Error(t('system.mail.templates.validation.headerInjection')));
          return;
        }
        callback();
      },
      trigger: ['blur', 'change'],
    },
  ],
  customHtml: [
    {
      validator: (_rule, value: string, callback) => {
        if (
          draft.value.format === 'HTML' &&
          draft.value.editMode === 'CUSTOM_HTML' &&
          !value?.trim()
        ) {
          callback(new Error(t('system.mail.templates.validation.customHtmlRequired')));
          return;
        }
        callback();
      },
      trigger: 'blur',
    },
  ],
  customText: [
    {
      validator: (_rule, value: string, callback) => {
        if (draft.value.format === 'TEXT' && !value?.trim()) {
          callback(new Error(t('system.mail.templates.validation.customTextRequired')));
          return;
        }
        callback();
      },
      trigger: 'blur',
    },
  ],
}));

const refresh = async (): Promise<void> => {
  const seq = ++loadSeq;
  loading.value = true;
  loadFailed.value = false;
  conflictDetected.value = false;

  try {
    const response = await listMailTemplates({}, { silentError: true });
    if (seq !== loadSeq) return;
    const nextMap = new Map<string, MailTemplate>();
    for (const item of response.records ?? []) {
      nextMap.set(templateKey(item.sceneCode, item.locale), item);
    }
    templatesMap.value = nextMap;
    loadActiveTemplateIntoDraft();
  } catch {
    if (seq !== loadSeq) return;
    templatesMap.value = new Map();
    const emptyDraft = createEmptyDraft();
    draft.value = emptyDraft;
    cursorRange.value = null;
    markClean(emptyDraft);
    formRef.value?.clearValidate();
    loadFailed.value = true;
  } finally {
    if (seq === loadSeq) loading.value = false;
  }
};

const updateTemplateCache = (updated: MailTemplate) => {
  const nextMap = new Map(templatesMap.value);
  nextMap.set(templateKey(updated.sceneCode, updated.locale), updated);
  templatesMap.value = nextMap;
};

const handleSave = async () => {
  if (!props.canEdit || saving.value || resetting.value || !currentTemplate.value) return;

  if (!variableValidation.value.valid) {
    showWarningMessage(t('system.mail.templates.validation.variablesInvalid'));
    return;
  }

  try {
    await formRef.value?.validate();
  } catch {
    return;
  }

  saving.value = true;
  try {
    const saved = await saveMailTemplate(
      {
        sceneCode: selectedScene.value,
        locale: selectedLocale.value,
        format: draft.value.format,
        editMode: draft.value.editMode,
        subject: draft.value.subject,
        structured: {
          heading: draft.value.structured.heading,
          intro: draft.value.structured.intro,
          highlightLabel: draft.value.structured.highlightLabel,
          bodyNote: draft.value.structured.bodyNote,
          securityNotice: draft.value.structured.securityNotice,
        },
        customHtml: draft.value.customHtml,
        customText: draft.value.customText,
        revision: currentTemplate.value.revision || '0',
      },
      { silentError: true }
    );
    updateTemplateCache(saved);
    const nextDraft = draftFromTemplate(saved);
    draft.value = nextDraft;
    conflictDetected.value = false;
    markClean(nextDraft);
    formRef.value?.clearValidate();
    showSuccessMessage(t('system.mail.templates.saveSuccess'));
    emit('saved');
  } catch (error) {
    if (error instanceof BladeBusinessError && error.code === MAIL_ERROR_CODES.templateConflict) {
      conflictDetected.value = true;
      showWarningMessage(error.message || t('errors.48410'));
      return;
    }
    showErrorMessage(
      error instanceof BladeBusinessError ? error.message : t('errors.api.saveFailed')
    );
  } finally {
    saving.value = false;
  }
};

const handleResetDefault = async () => {
  if (!props.canEdit || resetting.value || saving.value || !currentTemplate.value?.isCustomized) {
    return;
  }

  const localeDisplay =
    selectedLocale.value === 'zh-CN'
      ? t('system.mail.templates.localeZh')
      : t('system.mail.templates.localeEn');

  const confirmed = await confirmAction({
    title: t('system.mail.templates.resetConfirmTitle'),
    message: t('system.mail.templates.resetConfirmMsg', {
      scene: currentSceneLabel.value,
      locale: localeDisplay,
    }),
    type: 'warning',
    danger: true,
    confirmText: t('system.mail.templates.resetDefault'),
    cancelText: t('common.cancel'),
  });
  if (!confirmed) return;

  resetting.value = true;
  try {
    const restored = await resetMailTemplate(
      {
        sceneCode: selectedScene.value,
        locale: selectedLocale.value,
        revision: currentTemplate.value.revision || '0',
      },
      { silentError: true }
    );
    updateTemplateCache(restored);
    loadActiveTemplateIntoDraft();
    showSuccessMessage(t('system.mail.templates.resetSuccess'));
    emit('saved');
  } catch (error) {
    if (error instanceof BladeBusinessError && error.code === MAIL_ERROR_CODES.templateConflict) {
      conflictDetected.value = true;
      showWarningMessage(error.message || t('errors.48410'));
      return;
    }
    showErrorMessage(
      error instanceof BladeBusinessError ? error.message : t('errors.api.saveFailed')
    );
  } finally {
    resetting.value = false;
  }
};

const handleRequestTestSend = () => {
  emit('request-test-send', {
    sceneCode: selectedScene.value,
    locale: selectedLocale.value,
    ...(props.activeChannelId ? { channelId: props.activeChannelId } : {}),
  });
};

onMounted(() => {
  void refresh();
});

defineExpose({
  refresh,
  isDirty: formDirty,
});
</script>

<style scoped lang="scss">
.mail-template-panel {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-5);
  min-width: 0;
  container-type: inline-size;
}

.mail-template-selector {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
  overflow: hidden;
}

.mail-template-selector__header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--saber-space-3);
  padding: var(--saber-space-5) var(--saber-space-6);
  border-bottom: 1px solid var(--saber-border);
}

.mail-template-selector__heading {
  min-width: 0;
  flex: 1 1 auto;
}

.mail-template-selector__title {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-md);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.mail-template-selector__desc {
  margin: var(--saber-space-1) 0 0;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
  line-height: var(--saber-line-height-normal);
}

.mail-template-selector__locale {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.mail-template-selector__locale-label {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  font-weight: 500;
}

.mail-template-scenes {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(176px, 1fr));
  gap: var(--saber-space-3);
  padding: var(--saber-space-4) var(--saber-space-6);
  background: var(--saber-surface-muted);
}

.mail-template-scene-item {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: var(--saber-space-2);
  padding: var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface);
  color: var(--saber-text-primary);
  text-align: left;
  cursor: pointer;
  transition:
    border-color var(--saber-motion-fast) ease,
    background-color var(--saber-motion-fast) ease;

  &:hover {
    border-color: var(--saber-border-strong);
    background: var(--saber-surface-elevated);
  }

  &:focus-visible {
    outline: none;
    box-shadow: var(--saber-focus-ring);
  }

  &.is-active {
    border-color: var(--saber-settings-accent-border);
    background: var(--saber-settings-accent-soft);
  }
}

.mail-template-scene-item__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.mail-template-scene-item__name {
  min-width: 0;
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mail-template-scene-item__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-1);
}

.mail-template-scene-item__code {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
  overflow-wrap: anywhere;
}

.mail-template-error-card {
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
}

.mail-template-workspace {
  display: grid;
  grid-template-columns: minmax(0, 1.1fr) minmax(340px, 0.9fr);
  gap: var(--saber-space-5);
  align-items: start;
  min-width: 0;
}

.mail-template-editor {
  display: flex;
  flex-direction: column;
  min-width: 0;
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
  overflow: hidden;
}

.mail-template-editor__header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--saber-space-3);
  padding: var(--saber-space-4) var(--saber-space-5);
  border-bottom: 1px solid var(--saber-border);
}

.mail-template-editor__heading {
  min-width: 0;
  flex: 1 1 auto;
}

.mail-template-editor__title {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-base);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.mail-template-editor__desc {
  margin: var(--saber-space-1) 0 0;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

.mail-template-editor__badges {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.mail-template-editor__body {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-5);
  padding: var(--saber-space-5);
}

.mail-template-editor__footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
  padding: var(--saber-space-4) var(--saber-space-5);
  border-top: 1px solid var(--saber-border);
  background: var(--saber-surface-muted);
}

.mail-template-editor__footer-extra,
.mail-template-editor__footer-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
  min-width: 0;
}

.mail-template-vars {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-3);
  padding: var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
}

.mail-template-vars__head {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
}

.mail-template-vars__title {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
}

.mail-template-vars__hint {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

.mail-template-vars__chips {
  display: flex;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.mail-var-chip {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);
  padding: var(--saber-space-1) var(--saber-space-2);
  border: 1px solid var(--saber-border-strong);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface);
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-tight);
  cursor: pointer;
  transition:
    border-color var(--saber-motion-fast) ease,
    background-color var(--saber-motion-fast) ease;

  &:hover:not(:disabled) {
    border-color: var(--el-color-primary);
    background: var(--saber-accent-soft);
  }

  &:focus-visible {
    outline: none;
    box-shadow: var(--saber-focus-ring);
  }

  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }

  &.is-required {
    border-color: var(--saber-settings-accent-border);
  }
}

.mail-var-chip__token {
  color: var(--saber-accent-text);
  font-weight: 600;
}

.mail-var-chip__label {
  color: var(--saber-text-secondary);
}

.mail-var-chip__req {
  padding: 0 var(--saber-space-1);
  border-radius: var(--saber-radius-xs);
  font-size: var(--saber-font-size-xs);
  font-weight: 500;

  &.is-required {
    background: var(--saber-status-warning-soft);
    color: var(--saber-status-warning-text);
  }

  &.is-optional {
    background: var(--saber-surface-subtle);
    color: var(--saber-text-tertiary);
  }
}

.mail-template-vars__alerts {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-2);
}

.mail-template-mode-field,
.mail-template-code-field {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-2);
  width: 100%;
}

.mail-template-field-hint {
  margin: 0;
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

.mail-template-preview-col {
  position: sticky;
  top: var(--saber-space-4);
  min-width: 0;
}

@container (max-width: 840px) {
  .mail-template-workspace {
    grid-template-columns: minmax(0, 1fr);
  }

  .mail-template-preview-col {
    position: static;
  }
}

@media (max-width: 767px) {
  .mail-template-selector__header,
  .mail-template-scenes,
  .mail-template-editor__header,
  .mail-template-editor__body,
  .mail-template-editor__footer {
    padding-inline: var(--saber-space-4);
  }
}
</style>
