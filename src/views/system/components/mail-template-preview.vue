<template>
  <section
    class="mail-preview-panel"
    :aria-label="t('system.mail.templates.preview.title')"
  >
    <header class="mail-preview-panel__header">
      <div class="mail-preview-panel__title-row">
        <h3 class="mail-preview-panel__title">{{ t('system.mail.templates.preview.title') }}</h3>
        <div class="mail-preview-panel__actions">
          <el-button
            size="small"
            plain
            :icon="Refresh"
            :loading="loading"
            :disabled="!canPreview"
            @click="triggerImmediatePreview"
          >
            {{ t('system.mail.templates.preview.refresh') }}
          </el-button>
          <el-button
            v-if="canTest"
            size="small"
            type="primary"
            plain
            :icon="Promotion"
            @click="emit('request-test-send')"
          >
            {{ t('system.mail.templates.preview.sendTest') }}
          </el-button>
        </div>
      </div>

      <div class="mail-preview-panel__toolbar">
        <el-radio-group v-model="viewMode" size="small">
          <el-radio-button value="desktop" :disabled="format === 'TEXT'">
            {{ t('system.mail.templates.preview.viewDesktop') }}
          </el-radio-button>
          <el-radio-button value="mobile" :disabled="format === 'TEXT'">
            {{ t('system.mail.templates.preview.viewMobile') }}
          </el-radio-button>
          <el-radio-button value="text">
            {{ t('system.mail.templates.preview.viewText') }}
          </el-radio-button>
        </el-radio-group>
      </div>
    </header>

    <div v-if="previewResult?.subject" class="mail-preview-panel__subject">
      <span class="mail-preview-panel__subject-label">
        {{ t('system.mail.templates.preview.subjectLabel') }}
      </span>
      <span class="mail-preview-panel__subject-value">{{ previewResult.subject }}</span>
    </div>

    <div v-if="serverMissingVars.length || serverUnknownVars.length" class="mail-preview-panel__status-bar">
      <status-tag
        :tone="serverUnknownVars.length ? 'danger' : 'warning'"
        :label="t('system.mail.templates.preview.variableCheck')"
      />
      <div class="mail-preview-panel__status-hints">
        <inline-hint
          v-if="serverMissingVars.length"
          tone="warning"
          compact
          :text="
            t('system.mail.templates.missingRequiredAlert', {
              vars: serverMissingVars.map(formatMailVariableToken).join(', '),
            })
          "
        />
        <inline-hint
          v-if="serverUnknownVars.length"
          tone="danger"
          compact
          :text="
            t('system.mail.templates.unknownVariablesAlert', {
              vars: serverUnknownVars.map(formatMailVariableToken).join(', '),
            })
          "
        />
      </div>
    </div>

    <div v-loading="loading" class="mail-preview-stage">
      <div v-if="errorMessage" class="mail-preview-stage__state">
        <el-result
          status="error"
          :title="t('common.loadFailed')"
          :sub-title="errorMessage"
        >
          <template #extra>
            <el-button
              type="primary"
              :loading="loading"
              :disabled="!canPreview"
              @click="triggerImmediatePreview"
            >
              {{ t('common.reload') }}
            </el-button>
          </template>
        </el-result>
      </div>

      <div v-else-if="!previewResult" class="mail-preview-stage__empty">
        <p>{{ t('system.mail.templates.preview.empty') }}</p>
      </div>

      <template v-else-if="viewMode === 'text' || format === 'TEXT'">
        <div class="mail-preview-stage__text-wrap">
          <pre v-if="previewResult.textBody" class="mail-preview-stage__text saber-mono">{{
            previewResult.textBody
          }}</pre>
          <p v-else class="mail-preview-stage__text-empty">
            {{ t('system.mail.templates.preview.textFallbackEmpty') }}
          </p>
        </div>
      </template>

      <div
        v-else
        class="mail-preview-stage__frame"
        :class="{ 'mail-preview-stage__frame--mobile': viewMode === 'mobile' }"
      >
        <iframe
          class="mail-preview-stage__iframe"
          sandbox=""
          :title="t('system.mail.templates.preview.title')"
          :srcdoc="sanitizedHtml"
        />
      </div>
    </div>

    <footer class="mail-preview-panel__footer">
      <span class="mail-preview-panel__hint">
        {{ t('system.mail.templates.preview.sanitizedHint') }}
      </span>
    </footer>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import DOMPurify from 'dompurify';
import { Promotion, Refresh } from '@element-plus/icons-vue';
import { BladeBusinessError } from '@/axios';
import InlineHint from '@/components/inline-hint/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import {
  previewMailTemplate,
  type MailBrandProfile,
  type MailEditMode,
  type MailFormat,
  type MailLocale,
  type MailSceneCode,
  type MailTemplateStructured,
  type PreviewMailTemplateResponse,
} from '@/api/system/mail';
import {
  buildDefaultSampleVariables,
  formatMailVariableToken,
} from '@/views/system/mailPresets';

interface MailTemplatePreviewProps {
  sceneCode: MailSceneCode;
  locale: MailLocale;
  format: MailFormat;
  editMode: MailEditMode;
  subject: string;
  structured: MailTemplateStructured;
  customHtml: string;
  textBody: string;
  canTest: boolean;
  brandProfile?: MailBrandProfile | null;
}

type PreviewViewMode = 'desktop' | 'mobile' | 'text';

const props = defineProps<MailTemplatePreviewProps>();

const emit = defineEmits<{
  (e: 'request-test-send'): void;
}>();

const { t } = useI18n();

/** 使用独立 DOMPurify 实例隔离全局公告钩子，保留邮件母版安全内联样式并强制剥离脚本与危险协议。 */
const mailPurify = typeof window !== 'undefined' ? DOMPurify(window) : DOMPurify;
const PREVIEW_DEBOUNCE_MS = 320;
const SAFE_MAIL_URI = /^(?:https:|mailto:)/i;
const FORBIDDEN_MAIL_TAGS = [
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

const sanitizeMailPreviewHtml = (rawHtml?: string): string => {
  if (!rawHtml) return '';
  return mailPurify.sanitize(rawHtml, {
    WHOLE_DOCUMENT: true,
    ALLOWED_URI_REGEXP: SAFE_MAIL_URI,
    FORBID_TAGS: FORBIDDEN_MAIL_TAGS,
    FORBID_ATTR: ['srcdoc', 'formaction'],
  });
};

const viewMode = ref<PreviewViewMode>(props.format === 'TEXT' ? 'text' : 'desktop');
const loading = ref(false);
const errorMessage = ref('');
const previewResult = ref<PreviewMailTemplateResponse | null>(null);

let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let activeController: AbortController | null = null;
let requestSeq = 0;

const canPreview = computed(() => Boolean(props.sceneCode && props.subject.trim()));

const sanitizedHtml = computed(() => sanitizeMailPreviewHtml(previewResult.value?.htmlBody));
const serverMissingVars = computed(() => previewResult.value?.missingRequiredVariables ?? []);
const serverUnknownVars = computed(() => previewResult.value?.unknownVariables ?? []);

watch(
  () => props.format,
  (nextFormat, prevFormat) => {
    if (nextFormat === 'TEXT') {
      viewMode.value = 'text';
    } else if (prevFormat === 'TEXT' && viewMode.value === 'text') {
      viewMode.value = 'desktop';
    }
  }
);

const clearPendingRequest = () => {
  if (debounceTimer) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }
  if (activeController) {
    activeController.abort();
    activeController = null;
  }
};

const runPreview = async () => {
  clearPendingRequest();
  if (!canPreview.value) {
    previewResult.value = null;
    errorMessage.value = '';
    loading.value = false;
    return;
  }

  const seq = ++requestSeq;
  const controller = new AbortController();
  activeController = controller;
  loading.value = true;
  errorMessage.value = '';

  const sampleVars = buildDefaultSampleVariables(props.sceneCode, {
    brandName: props.brandProfile?.brandName,
    supportEmail: props.brandProfile?.supportEmail,
  });

  try {
    const result = await previewMailTemplate(
      {
        sceneCode: props.sceneCode,
        locale: props.locale,
        format: props.format,
        editMode: props.editMode,
        subject: props.subject,
        structured: props.structured,
        customHtml: props.customHtml,
        customText: props.textBody,
        variables: sampleVars,
      },
      { silentError: true, signal: controller.signal }
    );
    if (seq !== requestSeq) return;
    previewResult.value = result;
  } catch (error) {
    if (seq !== requestSeq || controller.signal.aborted) return;
    previewResult.value = null;
    errorMessage.value =
      error instanceof BladeBusinessError
        ? error.message
        : t('system.mail.templates.preview.failed');
  } finally {
    if (seq === requestSeq) {
      loading.value = false;
      if (activeController === controller) activeController = null;
    }
  }
};

const schedulePreview = () => {
  if (debounceTimer) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }
  if (!canPreview.value) {
    clearPendingRequest();
    previewResult.value = null;
    errorMessage.value = '';
    loading.value = false;
    return;
  }
  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    void runPreview();
  }, PREVIEW_DEBOUNCE_MS);
};

const triggerImmediatePreview = () => {
  void runPreview();
};

const previewFingerprint = computed(() =>
  JSON.stringify([
    props.sceneCode,
    props.locale,
    props.format,
    props.editMode,
    props.subject,
    props.structured.heading,
    props.structured.intro,
    props.structured.highlightLabel,
    props.structured.bodyNote,
    props.structured.securityNotice,
    props.customHtml,
    props.textBody,
    props.brandProfile?.brandName ?? '',
    props.brandProfile?.logoUrl ?? '',
    props.brandProfile?.primaryColor ?? '',
    props.brandProfile?.footerText ?? '',
    props.brandProfile?.supportEmail ?? '',
    props.brandProfile?.supportUrl ?? '',
    props.brandProfile?.revision ?? '',
  ])
);

watch(
  previewFingerprint,
  () => {
    schedulePreview();
  },
  { immediate: true }
);

onBeforeUnmount(() => {
  requestSeq += 1;
  clearPendingRequest();
});
</script>

<style scoped lang="scss">
.mail-preview-panel {
  display: flex;
  flex-direction: column;
  min-width: 0;
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
  overflow: hidden;
}

.mail-preview-panel__header {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-3);
  padding: var(--saber-space-4) var(--saber-space-5);
  border-bottom: 1px solid var(--saber-border);
}

.mail-preview-panel__title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.mail-preview-panel__title {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-base);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.mail-preview-panel__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.mail-preview-panel__toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.mail-preview-panel__subject {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: var(--saber-space-2);
  padding: var(--saber-space-3) var(--saber-space-5);
  border-bottom: 1px solid var(--saber-border);
  background: var(--saber-surface-muted);
}

.mail-preview-panel__subject-label {
  flex: 0 0 auto;
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
  font-weight: 500;
}

.mail-preview-panel__subject-value {
  min-width: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 500;
  overflow-wrap: anywhere;
}

.mail-preview-panel__status-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
  padding: var(--saber-space-3) var(--saber-space-5);
  border-bottom: 1px solid var(--saber-border);
  background: var(--saber-surface);
}

.mail-preview-panel__status-hints {
  display: flex;
  flex: 1 1 auto;
  min-width: 0;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.mail-preview-stage {
  display: flex;
  flex-direction: column;
  align-items: center;
  min-height: 460px;
  padding: var(--saber-space-4);
  background: var(--saber-settings-preview-stage);
}

.mail-preview-stage__state,
.mail-preview-stage__empty {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  flex: 1 1 auto;
  min-height: 360px;
  padding: var(--saber-space-4);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
  text-align: center;
}

.mail-preview-stage__frame {
  width: 100%;
  max-width: 100%;
  border: 1px solid var(--saber-preview-light-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-preview-light-surface);
  box-shadow: var(--saber-settings-preview-shadow);
  overflow: hidden;
  transition: max-width var(--saber-motion-normal) ease;
}

.mail-preview-stage__frame--mobile {
  max-width: 375px;
}

.mail-preview-stage__iframe {
  display: block;
  width: 100%;
  height: 500px;
  border: 0;
  background: var(--saber-preview-light-surface);
}

.mail-preview-stage__text-wrap {
  width: 100%;
  min-height: 420px;
  padding: var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface);
}

.mail-preview-stage__text {
  margin: 0;
  color: var(--saber-text-primary);
  font-family: var(--saber-font-mono);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-relaxed);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.mail-preview-stage__text-empty {
  margin: 0;
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-sm);
}

.mail-preview-panel__footer {
  padding: var(--saber-space-3) var(--saber-space-5);
  border-top: 1px solid var(--saber-border);
  background: var(--saber-surface-muted);
}

.mail-preview-panel__hint {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}
</style>
