<template>
  <detail-drawer
    :model-value="modelValue"
    size="lg"
    :title="canEdit ? t('notif.template.editor.titleEdit') : t('notif.template.editor.titleView')"
    :subtitle="drawerSubtitle"
    :dirty="dirty"
    :submitting="saving || resetting"
    destroy-on-close
    @update:model-value="value => emit('update:modelValue', value)"
    @close="handleClose"
  >
    <template v-if="activeTemplate" #status>
      <div class="tpl-drawer__status">
        <status-tag
          :tone="activeTemplate.is_customized ? 'primary' : 'neutral'"
          :label="
            t(
              activeTemplate.is_customized
                ? 'notif.template.sourceCustomized'
                : 'notif.template.sourceDefault'
            )
          "
        />
        <status-tag
          v-if="activeTemplate.mandatory"
          tone="neutral"
          :label="t('notif.template.mandatoryBadge')"
        />
        <el-tag type="info" effect="plain" class="saber-mono">
          v{{ activeTemplate.lock_version }}
        </el-tag>
        <status-tag
          v-if="!canEdit"
          tone="neutral"
          :label="t('notif.template.readOnlyBadge')"
        />
      </div>
    </template>

    <div v-if="activeTemplate" class="tpl-drawer__grid">
      <div class="tpl-drawer__editor">
        <form-section :title="t('notif.template.editor.formSection')">
          <div class="tpl-vars">
            <div class="tpl-vars__head">
              <span class="tpl-vars__title">
                {{ t('notif.template.editor.variablesSection') }}
              </span>
              <span class="tpl-vars__hint">
                {{ t('notif.template.editor.variablesHint') }}
              </span>
            </div>
            <div v-if="activeTemplate.variables?.length" class="tpl-vars__list">
              <button
                v-for="variable in activeTemplate.variables"
                :key="variable.name"
                type="button"
                class="tpl-var-chip"
                :class="{ 'is-required': variable.required }"
                :disabled="!canEdit || saving || resetting"
                @click="insertVariable(variable.name)"
              >
                <span class="tpl-var-chip__token saber-mono">
                  {{ formatVariableToken(variable.name) }}
                </span>
                <span class="tpl-var-chip__label">{{ variable.label || variable.name }}</span>
                <span class="tpl-var-chip__badge">
                  {{
                    t(
                      variable.required
                        ? 'notif.template.editor.variableRequired'
                        : 'notif.template.editor.variableOptional'
                    )
                  }}
                </span>
              </button>
            </div>
            <inline-hint
              v-else
              tone="neutral"
              compact
              :text="t('notif.template.editor.noVariables')"
            />
          </div>

          <el-form
            ref="formRef"
            :model="form"
            :rules="rules"
            label-position="top"
            :disabled="!canEdit || saving || resetting"
          >
            <el-form-item :label="t('notif.template.editor.formatLabel')" prop="format">
              <el-radio-group v-model="form.format" size="small">
                <el-radio-button value="TEXT">
                  {{ t('notif.template.formats.TEXT') }}
                </el-radio-button>
                <el-radio-button value="MARKDOWN">
                  {{ t('notif.template.formats.MARKDOWN') }}
                </el-radio-button>
                <el-radio-button value="HTML">
                  {{ t('notif.template.formats.HTML') }}
                </el-radio-button>
              </el-radio-group>
            </el-form-item>

            <el-form-item :label="t('notif.template.editor.titleLabel')" prop="title_tpl">
              <el-input
                v-model="form.title_tpl"
                maxlength="200"
                show-word-limit
                :placeholder="t('notif.template.editor.titlePlaceholder')"
                @focus="activeField = 'title_tpl'"
              />
            </el-form-item>

            <el-form-item :label="t('notif.template.editor.bodyLabel')" prop="body_tpl">
              <el-input
                v-model="form.body_tpl"
                type="textarea"
                :rows="8"
                maxlength="8000"
                show-word-limit
                :placeholder="t('notif.template.editor.bodyPlaceholder')"
                @focus="activeField = 'body_tpl'"
              />
            </el-form-item>

            <el-form-item :label="t('notif.template.editor.actionUrlLabel')" prop="action_url_tpl">
              <el-input
                v-model="form.action_url_tpl"
                maxlength="256"
                show-word-limit
                :placeholder="t('notif.template.editor.actionUrlPlaceholder')"
                @focus="activeField = 'action_url_tpl'"
              />
            </el-form-item>
          </el-form>
        </form-section>
      </div>

      <aside class="tpl-preview" :aria-label="t('notif.template.preview.title')">
        <header class="tpl-preview__header">
          <span class="tpl-preview__title">{{ t('notif.template.preview.title') }}</span>
          <el-button
            size="small"
            plain
            :icon="Refresh"
            :loading="previewLoading"
            :disabled="!canPreview"
            @click="runPreviewNow"
          >
            {{ t('notif.template.preview.refresh') }}
          </el-button>
        </header>

        <div
          v-if="missingVars.length || unknownVars.length"
          class="tpl-preview__checks"
        >
          <inline-hint
            v-if="missingVars.length"
            tone="warning"
            compact
            :text="
              t('notif.template.preview.missingVars', {
                vars: missingVars.map(formatVariableToken).join(', '),
              })
            "
          />
          <inline-hint
            v-if="unknownVars.length"
            tone="danger"
            compact
            :text="
              t('notif.template.preview.unknownVars', {
                vars: unknownVars.map(formatVariableToken).join(', '),
              })
            "
          />
        </div>

        <div v-loading="previewLoading" class="tpl-preview__stage">
          <inline-hint
            v-if="previewError"
            tone="danger"
            :text="previewError"
          />
          <el-empty
            v-else-if="!previewResult"
            :description="t('notif.template.preview.empty')"
            :image-size="64"
          />
          <template v-else>
            <div class="tpl-preview__field">
              <span class="tpl-preview__field-label">
                {{ t('notif.template.preview.renderedTitle') }}
              </span>
              <span class="tpl-preview__field-value">{{ previewResult.title }}</span>
            </div>

            <div v-if="previewResult.action_url" class="tpl-preview__field">
              <span class="tpl-preview__field-label">
                {{ t('notif.template.preview.renderedActionUrl') }}
              </span>
              <span class="tpl-preview__field-value saber-mono">
                {{ previewResult.action_url }}
              </span>
            </div>

            <div class="tpl-preview__field">
              <span class="tpl-preview__field-label">
                {{ t('notif.template.preview.renderedBody') }}
              </span>
              <iframe
                v-if="previewResult.format === 'HTML'"
                class="tpl-preview__iframe"
                sandbox=""
                :title="t('notif.template.preview.title')"
                :srcdoc="sanitizedPreviewHtml"
              />
              <pre v-else class="tpl-preview__text">{{ previewResult.body }}</pre>
            </div>
          </template>
        </div>

        <footer class="tpl-preview__footer">
          <inline-hint
            tone="neutral"
            compact
            :text="t('notif.template.preview.sanitizedHint')"
          />
        </footer>
      </aside>
    </div>

    <template v-if="conflictDetected" #footer-extra>
      <div class="tpl-drawer__conflict">
        <inline-hint
          tone="danger"
          compact
          :text="t('notif.template.editor.conflictHint')"
        />
        <el-button
          size="small"
          type="primary"
          link
          :loading="reloadingLatest"
          @click="handleReloadLatest"
        >
          {{ t('common.reloadLatest') }}
        </el-button>
      </div>
    </template>

    <template #footer="{ close }">
      <el-button :disabled="saving || resetting" @click="close">
        {{ t('common.close') }}
      </el-button>
      <el-button
        v-if="canEdit && activeTemplate?.is_customized"
        plain
        :loading="resetting"
        :disabled="saving || conflictDetected"
        @click="handleResetDefault"
      >
        {{ t('notif.template.actions.reset') }}
      </el-button>
      <el-button
        v-if="canEdit"
        type="primary"
        :loading="saving"
        :disabled="resetting || conflictDetected"
        @click="handleSave"
      >
        {{ t('notif.template.editor.save') }}
      </el-button>
    </template>
  </detail-drawer>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import DOMPurify from 'dompurify';
import type { FormInstance, FormRules } from 'element-plus';
import { Refresh } from '@element-plus/icons-vue';
import { BladeBusinessError } from '@/axios';
import DetailDrawer from '@/components/detail-drawer/main.vue';
import FormSection from '@/components/form-section/main.vue';
import InlineHint from '@/components/inline-hint/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { useFormDirty } from '@/composables/useFormDirty';
import {
  listNotifTemplates,
  NOTIF_TEMPLATE_CONFLICT_CODE,
  previewNotifTemplate,
  resetNotifTemplate,
  saveNotifTemplate,
  type NotifChannel,
  type NotifFormat,
  type NotificationTemplate,
  type NotifLocale,
  type PreviewTemplateResponse,
} from '@/api/notif/template';
import {
  confirmAction,
  showErrorMessage,
  showSuccessMessage,
} from '@/utils/feedback';

interface TemplateEditorForm {
  format: NotifFormat;
  title_tpl: string;
  body_tpl: string;
  action_url_tpl: string;
}

type EditableField = 'title_tpl' | 'body_tpl' | 'action_url_tpl';

interface Props {
  modelValue: boolean;
  template: NotificationTemplate | null;
  canEdit: boolean;
}

const props = defineProps<Props>();
const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'saved', template: NotificationTemplate): void;
}>();

const { t } = useI18n();

const PREVIEW_DEBOUNCE_MS = 320;
const SAFE_PREVIEW_URI = /^(?:https:|mailto:)/i;
const FORBIDDEN_PREVIEW_TAGS = [
  'script',
  'style',
  'iframe',
  'object',
  'embed',
  'form',
  'input',
  'textarea',
  'select',
  'button',
  'svg',
  'math',
  'audio',
  'video',
  'base',
  'meta',
  'link',
];

const purify = typeof window !== 'undefined' ? DOMPurify(window) : DOMPurify;

const sanitizeTemplatePreviewHtml = (rawHtml?: string): string => {
  if (!rawHtml) return '';
  const sanitized = purify.sanitize(rawHtml, {
    WHOLE_DOCUMENT: false,
    ALLOWED_URI_REGEXP: SAFE_PREVIEW_URI,
    FORBID_TAGS: FORBIDDEN_PREVIEW_TAGS,
    FORBID_ATTR: ['srcdoc', 'formaction'],
  });
  return [
    '<!doctype html>',
    '<html><head><meta charset="utf-8"><meta name="color-scheme" content="light">',
    '<style>html,body{margin:0;padding:12px;color-scheme:light;background:white;color:CanvasText;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;font-size:14px;line-height:1.6;word-break:break-word;}img{max-width:100%;height:auto;}</style>',
    '</head><body>',
    sanitized,
    '</body></html>',
  ].join('');
};

const formatVariableToken = (name: string) => `{{${name}}}`;

const channelLabel = (channel: NotifChannel): string => {
  const map: Record<NotifChannel, string> = {
    INBOX: t('notif.template.channels.INBOX'),
    EMAIL: t('notif.template.channels.EMAIL'),
    WEBHOOK: t('notif.template.channels.WEBHOOK'),
    NOTICE: t('notif.template.channels.NOTICE'),
  };
  return map[channel] || channel;
};

const localeLabel = (locale: NotifLocale): string => {
  const map: Record<NotifLocale, string> = {
    'zh-CN': t('notif.template.locales.zh-CN'),
    'en-US': t('notif.template.locales.en-US'),
  };
  return map[locale] || locale;
};

const formRef = ref<FormInstance>();
const activeTemplate = ref<NotificationTemplate | null>(null);
const activeField = ref<EditableField>('body_tpl');
const form = reactive<TemplateEditorForm>({
  format: 'TEXT',
  title_tpl: '',
  body_tpl: '',
  action_url_tpl: '',
});

const { dirty, markClean } = useFormDirty(() => form);

const saving = ref(false);
const resetting = ref(false);
const reloadingLatest = ref(false);
const conflictDetected = ref(false);

const previewLoading = ref(false);
const previewError = ref('');
const previewResult = ref<PreviewTemplateResponse | null>(null);

let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let previewController: AbortController | null = null;
let previewSeq = 0;
let lastPreviewFormSignature = '';
let lastLoadedTemplateSnapshot = '';

const currentFormSignature = () =>
  JSON.stringify([form.format, form.title_tpl, form.body_tpl, form.action_url_tpl]);

const templateSnapshotKey = (tpl: NotificationTemplate) =>
  JSON.stringify([
    tpl.event_code,
    tpl.channel,
    tpl.locale,
    Number(tpl.lock_version || 0),
    Boolean(tpl.is_customized),
    tpl.format || 'TEXT',
    tpl.title_tpl || '',
    tpl.body_tpl || '',
    tpl.action_url_tpl || '',
  ]);

const rules = computed<FormRules<TemplateEditorForm>>(() => ({
  title_tpl: [
    {
      required: true,
      whitespace: true,
      message: t('notif.template.editor.titleRequired'),
      trigger: 'blur',
    },
  ],
  body_tpl: [
    {
      required: true,
      whitespace: true,
      message: t('notif.template.editor.bodyRequired'),
      trigger: 'blur',
    },
  ],
}));

const drawerSubtitle = computed(() => {
  const tpl = activeTemplate.value;
  if (!tpl) return undefined;
  return `${tpl.event_name || tpl.event_code} · ${tpl.event_code} · ${channelLabel(tpl.channel)} · ${localeLabel(tpl.locale)}`;
});

const canPreview = computed(() =>
  Boolean(activeTemplate.value && form.title_tpl.trim() && form.body_tpl.trim())
);

const missingVars = computed(() => previewResult.value?.missing_required_variables ?? []);
const unknownVars = computed(() => previewResult.value?.unknown_variables ?? []);
const sanitizedPreviewHtml = computed(() =>
  sanitizeTemplatePreviewHtml(previewResult.value?.body)
);

const buildSampleVariables = (tpl: NotificationTemplate): Record<string, string> => {
  const vars: Record<string, string> = {};
  for (const item of tpl.variables || []) {
    vars[item.name] = item.example || item.name;
  }
  return vars;
};

const clearPreviewRequest = () => {
  if (debounceTimer) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }
  if (previewController) {
    previewController.abort();
    previewController = null;
  }
};

const runPreviewNow = async () => {
  clearPreviewRequest();
  const tpl = activeTemplate.value;
  if (!props.modelValue || !tpl || !form.title_tpl.trim() || !form.body_tpl.trim()) {
    previewResult.value = null;
    previewError.value = '';
    previewLoading.value = false;
    return;
  }
  const seq = ++previewSeq;
  const controller = new AbortController();
  previewController = controller;
  previewLoading.value = true;
  previewError.value = '';
  try {
    const result = await previewNotifTemplate(
      {
        event_code: tpl.event_code,
        channel: tpl.channel,
        locale: tpl.locale,
        title_tpl: form.title_tpl,
        body_tpl: form.body_tpl,
        action_url_tpl: form.action_url_tpl,
        format: form.format,
        variables: buildSampleVariables(tpl),
      },
      { silentError: true, signal: controller.signal }
    );
    if (seq !== previewSeq) return;
    previewResult.value = result;
  } catch (error) {
    if (seq !== previewSeq || controller.signal.aborted) return;
    previewResult.value = null;
    previewError.value =
      error instanceof BladeBusinessError
        ? error.message
        : t('notif.template.preview.failed');
  } finally {
    if (seq === previewSeq) {
      previewLoading.value = false;
      if (previewController === controller) previewController = null;
    }
  }
};

const schedulePreview = () => {
  clearPreviewRequest();
  if (!props.modelValue || !activeTemplate.value) return;
  if (!form.title_tpl.trim() || !form.body_tpl.trim()) {
    previewResult.value = null;
    previewError.value = '';
    previewLoading.value = false;
    return;
  }
  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    void runPreviewNow();
  }, PREVIEW_DEBOUNCE_MS);
};

const applyTemplate = (tpl: NotificationTemplate) => {
  activeTemplate.value = { ...tpl };
  form.format = tpl.format || 'TEXT';
  form.title_tpl = tpl.title_tpl || '';
  form.body_tpl = tpl.body_tpl || '';
  form.action_url_tpl = tpl.action_url_tpl || '';
  lastPreviewFormSignature = currentFormSignature();
  lastLoadedTemplateSnapshot = templateSnapshotKey(tpl);
  conflictDetected.value = false;
  formRef.value?.clearValidate();
  markClean();
};

const insertVariable = (name: string) => {
  if (!props.canEdit || saving.value || resetting.value) return;
  const token = formatVariableToken(name);
  const field = activeField.value;
  form[field] = `${form[field]}${token}`;
};

const handleSave = async () => {
  const tpl = activeTemplate.value;
  if (!tpl || !props.canEdit || saving.value || resetting.value || conflictDetected.value) return;
  const valid = await formRef.value?.validate().catch(() => false);
  if (!valid) return;

  saving.value = true;
  try {
    const saved = await saveNotifTemplate(
      {
        event_code: tpl.event_code,
        channel: tpl.channel,
        locale: tpl.locale,
        title_tpl: form.title_tpl.trim(),
        body_tpl: form.body_tpl,
        action_url_tpl: form.action_url_tpl.trim(),
        format: form.format,
        lock_version: tpl.lock_version,
      },
      { silentError: true }
    );
    applyTemplate(saved);
    showSuccessMessage(t('notif.template.editor.saveSuccess'));
    emit('saved', saved);
    emit('update:modelValue', false);
  } catch (error) {
    if (error instanceof BladeBusinessError && error.code === NOTIF_TEMPLATE_CONFLICT_CODE) {
      conflictDetected.value = true;
      return;
    }
    showErrorMessage(
      error instanceof BladeBusinessError
        ? error.message
        : t('common.operationFailed')
    );
  } finally {
    saving.value = false;
  }
};

const handleResetDefault = async () => {
  const tpl = activeTemplate.value;
  if (!tpl || !props.canEdit || !tpl.is_customized || saving.value || resetting.value) return;
  const confirmed = await confirmAction({
    title: t('notif.template.editor.resetConfirmTitle'),
    message: t('notif.template.editor.resetConfirmMessage', {
      event: tpl.event_name || tpl.event_code,
      channel: channelLabel(tpl.channel),
      locale: localeLabel(tpl.locale),
    }),
    confirmText: t('notif.template.actions.reset'),
    cancelText: t('common.cancel'),
  });
  if (!confirmed) return;

  resetting.value = true;
  try {
    const restored = await resetNotifTemplate(
      {
        event_code: tpl.event_code,
        channel: tpl.channel,
        locale: tpl.locale,
        lock_version: tpl.lock_version,
      },
      { silentError: true }
    );
    applyTemplate(restored);
    showSuccessMessage(t('notif.template.editor.resetSuccess'));
    emit('saved', restored);
    void runPreviewNow();
  } catch (error) {
    if (error instanceof BladeBusinessError && error.code === NOTIF_TEMPLATE_CONFLICT_CODE) {
      conflictDetected.value = true;
      return;
    }
    showErrorMessage(
      error instanceof BladeBusinessError
        ? error.message
        : t('common.operationFailed')
    );
  } finally {
    resetting.value = false;
  }
};

const handleReloadLatest = async () => {
  const tpl = activeTemplate.value;
  if (!tpl || reloadingLatest.value) return;
  reloadingLatest.value = true;
  try {
    const records = await listNotifTemplates(
      {
        event_code: tpl.event_code,
        channel: tpl.channel,
        locale: tpl.locale,
      },
      { silentError: true }
    );
    const latest = records.find(
      item =>
        item.event_code === tpl.event_code &&
        item.channel === tpl.channel &&
        item.locale === tpl.locale
    );
    if (!latest) {
      showErrorMessage(t('notif.template.editor.reloadFailed'));
      return;
    }
    applyTemplate(latest);
    showSuccessMessage(t('notif.template.editor.reloadSuccess'));
    emit('saved', latest);
    void runPreviewNow();
  } catch (error) {
    showErrorMessage(
      error instanceof BladeBusinessError
        ? error.message
        : t('notif.template.editor.reloadFailed')
    );
  } finally {
    reloadingLatest.value = false;
  }
};

const handleClose = () => {
  clearPreviewRequest();
  previewSeq += 1;
  previewResult.value = null;
  previewError.value = '';
  previewLoading.value = false;
  conflictDetected.value = false;
  lastPreviewFormSignature = '';
  lastLoadedTemplateSnapshot = '';
};

watch(
  () => [props.modelValue, props.template] as const,
  ([open, tpl]) => {
    if (!open || !tpl) {
      handleClose();
      return;
    }
    const nextSnapshot = templateSnapshotKey(tpl);
    if (activeTemplate.value && nextSnapshot === lastLoadedTemplateSnapshot) {
      return;
    }
    applyTemplate(tpl);
    void runPreviewNow();
  },
  { immediate: true }
);

watch(
  () => [form.format, form.title_tpl, form.body_tpl, form.action_url_tpl],
  () => {
    const signature = currentFormSignature();
    if (signature === lastPreviewFormSignature) return;
    lastPreviewFormSignature = signature;
    schedulePreview();
  }
);

onBeforeUnmount(() => {
  clearPreviewRequest();
});
</script>

<style scoped>
.tpl-drawer__status {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.tpl-drawer__grid {
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(0, 0.85fr);
  gap: var(--saber-space-4);
  align-items: start;
}

.tpl-drawer__editor {
  min-width: 0;
}

.tpl-vars {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-2);
  margin-bottom: var(--saber-space-4);
  padding: var(--saber-space-3);
  background: var(--saber-surface-muted);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
}

.tpl-vars__head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: var(--saber-space-2);
}

.tpl-vars__title {
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
  color: var(--saber-text-primary);
}

.tpl-vars__hint {
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-tertiary);
}

.tpl-vars__list {
  display: flex;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.tpl-var-chip {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-1);
  padding: var(--saber-space-1) var(--saber-space-2);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-elevated);
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-xs);
  cursor: pointer;
  transition: border-color 0.15s ease, background-color 0.15s ease;
}

.tpl-var-chip:hover:not(:disabled) {
  border-color: var(--el-color-primary);
  background: var(--saber-accent-soft);
}

.tpl-var-chip:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}

.tpl-var-chip__token {
  color: var(--saber-accent-text);
}

.tpl-var-chip__label {
  color: var(--saber-text-secondary);
}

.tpl-var-chip__badge {
  color: var(--saber-text-tertiary);
}

.tpl-var-chip.is-required .tpl-var-chip__badge {
  color: var(--saber-status-warning-text);
}

.tpl-preview {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-3);
  padding: var(--saber-space-4);
  background: var(--saber-surface-elevated);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  min-width: 0;
}

.tpl-preview__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.tpl-preview__title {
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
  color: var(--saber-text-primary);
}

.tpl-preview__checks {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
}

.tpl-preview__stage {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-3);
  min-height: 240px;
}

.tpl-preview__field {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
}

.tpl-preview__field-label {
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-tertiary);
}

.tpl-preview__field-value {
  font-size: var(--saber-font-size-sm);
  color: var(--saber-text-primary);
  word-break: break-word;
}

.tpl-preview__text {
  margin: 0;
  padding: var(--saber-space-3);
  background: var(--saber-surface-muted);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  white-space: pre-wrap;
  word-break: break-word;
  max-height: 360px;
  overflow: auto;
}

.tpl-preview__iframe {
  width: 100%;
  min-height: 280px;
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-elevated);
}

.tpl-preview__footer {
  padding-top: var(--saber-space-2);
  border-top: 1px solid var(--saber-border);
}

.tpl-drawer__conflict {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

@media (max-width: 960px) {
  .tpl-drawer__grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
