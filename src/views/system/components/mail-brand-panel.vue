<template>
  <section
    v-loading="loading"
    class="mail-brand-panel"
    :aria-label="t('system.mail.brand.title')"
  >
    <article class="mail-brand-card">
      <header class="mail-brand-card__header">
        <div class="mail-brand-card__heading">
          <h2 class="mail-brand-card__title">{{ t('system.mail.brand.title') }}</h2>
          <p class="mail-brand-card__desc">{{ t('system.mail.brand.description') }}</p>
        </div>
        <div v-if="profile" class="mail-brand-card__badges">
          <status-tag
            :tone="profile.isCustomized ? 'primary' : 'neutral'"
            :label="
              t(
                profile.isCustomized
                  ? 'system.mail.brand.customizedBadge'
                  : 'system.mail.brand.defaultBadge'
              )
            "
          />
          <status-tag
            tone="info"
            effect="plain"
            :dot="false"
            class="saber-mono"
            :label="t('system.mail.brand.revisionBadge', { revision: profile.revision || '0' })"
          />
          <status-tag
            v-if="!canEdit"
            tone="neutral"
            :label="t('system.mail.page.readOnlyBadge')"
          />
        </div>
      </header>

      <div class="mail-brand-card__body">
        <el-result
          v-if="loadFailed"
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

        <div v-else class="mail-brand-workspace">
          <el-form
            ref="formRef"
            :model="form"
            :rules="rules"
            label-position="top"
            autocomplete="off"
            :disabled="!canEdit || saving || conflictDetected"
          >
          <form-section
            :title="t('system.mail.brand.sectionIdentity')"
            :columns="2"
            :divided="false"
          >
            <el-form-item :label="t('system.mail.brand.brandName')" prop="brandName">
              <el-input
                v-model="form.brandName"
                maxlength="80"
                :placeholder="t('system.mail.brand.brandNamePlaceholder')"
              />
            </el-form-item>

            <el-form-item :label="t('system.mail.brand.defaultFromName')" prop="defaultFromName">
              <el-input
                v-model="form.defaultFromName"
                maxlength="100"
                :placeholder="t('system.mail.brand.defaultFromNamePlaceholder')"
              />
            </el-form-item>

            <el-form-item
              :label="t('system.mail.brand.logoUrl')"
              prop="logoUrl"
              class="mail-brand-panel__full"
            >
              <div class="mail-brand-logo-field">
                <el-input
                  v-model.trim="form.logoUrl"
                  class="saber-mono"
                  maxlength="512"
                  clearable
                  :placeholder="t('system.mail.brand.logoUrlPlaceholder')"
                />
                <p class="mail-brand-field-hint">{{ t('system.mail.brand.logoHttpsHint') }}</p>
                <div v-if="safeLogoPreviewUrl" class="mail-brand-logo-preview">
                  <img
                    v-if="!logoLoadFailed"
                    :src="safeLogoPreviewUrl"
                    :alt="t('system.mail.brand.logoPreviewAlt')"
                    referrerpolicy="no-referrer"
                    class="mail-brand-logo-preview__img"
                    @load="logoLoadFailed = false"
                    @error="logoLoadFailed = true"
                  />
                  <span v-else class="mail-brand-logo-preview__error">
                    {{ t('system.mail.brand.logoLoadError') }}
                  </span>
                </div>
              </div>
            </el-form-item>
          </form-section>

          <form-section :title="t('system.mail.brand.sectionVisual')" :columns="2">
            <el-form-item :label="t('system.mail.brand.primaryColor')" prop="primaryColor">
              <div class="mail-brand-color-field">
                <el-color-picker
                  :model-value="pickerColorValue"
                  :show-alpha="false"
                  color-format="hex"
                  :disabled="!canEdit || saving || conflictDetected || loadFailed"
                  @update:model-value="handleColorPickerChange"
                />
                <el-input
                  v-model.trim="form.primaryColor"
                  class="saber-mono"
                  maxlength="7"
                  :placeholder="t('system.mail.brand.primaryColorPlaceholder')"
                  @blur="normalizePrimaryColor"
                />
              </div>
            </el-form-item>

            <el-form-item
              :label="t('system.mail.brand.footerText')"
              prop="footerText"
              class="mail-brand-panel__full"
            >
              <el-input
                v-model="form.footerText"
                type="textarea"
                :rows="3"
                maxlength="500"
                show-word-limit
                :placeholder="t('system.mail.brand.footerTextPlaceholder')"
              />
            </el-form-item>
          </form-section>

          <form-section :title="t('system.mail.brand.sectionSupport')" :columns="2">
            <el-form-item :label="t('system.mail.brand.supportEmail')" prop="supportEmail">
              <el-input
                v-model.trim="form.supportEmail"
                maxlength="254"
                clearable
                :placeholder="t('system.mail.brand.supportEmailPlaceholder')"
              />
            </el-form-item>

            <el-form-item :label="t('system.mail.brand.supportUrl')" prop="supportUrl">
              <el-input
                v-model.trim="form.supportUrl"
                class="saber-mono"
                maxlength="512"
                clearable
                :placeholder="t('system.mail.brand.supportUrlPlaceholder')"
              />
            </el-form-item>
            </form-section>
          </el-form>

          <aside
            class="mail-brand-live-preview"
            :style="{ '--preview-accent': validSwatchColor || 'var(--el-color-primary)' }"
            :aria-label="t('system.mail.brand.livePreviewTitle')"
          >
            <div class="mail-brand-live-preview__bar">
              <span>{{ t('system.mail.brand.livePreviewTitle') }}</span>
              <span class="saber-mono">{{ validSwatchColor || 'DEFAULT' }}</span>
            </div>
            <div class="mail-brand-live-preview__stage">
              <div class="mail-brand-live-preview__card">
                <div class="mail-brand-live-preview__accent-strip" />
                <div class="mail-brand-live-preview__inner">
                  <div class="mail-brand-live-preview__header">
                    <img
                      v-if="safeLogoPreviewUrl && !logoLoadFailed"
                      :src="safeLogoPreviewUrl"
                      :alt="previewBrandName"
                      referrerpolicy="no-referrer"
                      class="mail-brand-live-preview__logo"
                    />
                    <span v-else class="mail-brand-live-preview__mark">
                      {{ previewBrandInitial }}
                    </span>
                    <span class="mail-brand-live-preview__sender">
                      {{ previewSenderName }}
                    </span>
                  </div>
                  <div class="mail-brand-live-preview__subject">
                    {{ t('system.mail.brand.livePreviewSubject', { brand: previewBrandName }) }}
                  </div>
                  <p class="mail-brand-live-preview__body">
                    {{ t('system.mail.brand.livePreviewBody') }}
                  </p>
                  <div class="mail-brand-live-preview__footer">
                    {{
                      form.footerText.trim() || t('system.mail.brand.livePreviewDefaultFooter')
                    }}
                  </div>
                </div>
              </div>
            </div>
          </aside>
        </div>
      </div>

      <footer v-if="canEdit" class="mail-brand-card__footer">
        <div class="mail-brand-card__footer-extra">
          <inline-hint
            v-if="conflictDetected"
            tone="danger"
            compact
            :text="t('system.mail.brand.conflictPrompt')"
            :action-text="t('common.reloadLatest')"
            :action-loading="loading"
            @action="refresh"
          />
        </div>
        <div class="mail-brand-card__footer-actions">
          <el-button
            :disabled="!formDirty || saving || loading"
            @click="handleResetForm"
          >
            {{ t('system.mail.brand.resetForm') }}
          </el-button>
          <el-button
            type="primary"
            :loading="saving"
            :disabled="!formDirty || loading || loadFailed || conflictDetected"
            @click="handleSave"
          >
            {{ t('system.mail.brand.save') }}
          </el-button>
        </div>
      </footer>
    </article>

    <article v-if="profile" class="mail-brand-card">
      <div class="mail-brand-card__body">
        <detail-section
          :title="t('system.mail.brand.sectionPreview')"
          variant="bordered"
          :columns="2"
          :divided="false"
        >
          <field-value :label="t('system.mail.brand.brandName')" :value="form.brandName" />
          <field-value
            :label="t('system.mail.brand.defaultFromName')"
            :value="form.defaultFromName"
          />
          <field-value
            :label="t('system.mail.brand.primaryColor')"
            :value="form.primaryColor"
            mono
          >
            <div class="mail-brand-color-summary">
              <span
                v-if="validSwatchColor"
                class="mail-brand-color-summary__swatch"
                :style="{ backgroundColor: validSwatchColor }"
                aria-hidden="true"
              />
              <span class="saber-mono">{{ form.primaryColor || '—' }}</span>
            </div>
          </field-value>
          <field-value
            :label="t('system.mail.brand.updatedAt')"
            :value="profile.updateTime"
            mono
          />
          <field-value :label="t('system.mail.brand.supportEmail')" :value="form.supportEmail" />
          <field-value
            :label="t('system.mail.brand.supportUrl')"
            :value="form.supportUrl"
            mono
            truncate
          />
          <field-value
            :label="t('system.mail.brand.footerText')"
            :value="form.footerText"
            multiline
            span="full"
          />
        </detail-section>
      </div>
    </article>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import type { FormInstance, FormRules } from 'element-plus';
import { BladeBusinessError } from '@/axios';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import FormSection from '@/components/form-section/main.vue';
import InlineHint from '@/components/inline-hint/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { useFormDirty } from '@/composables/useFormDirty';
import { showErrorMessage, showSuccessMessage, showWarningMessage } from '@/utils/feedback';
import {
  getMailBrandProfile,
  MAIL_ERROR_CODES,
  saveMailBrandProfile,
  type MailBrandProfile,
} from '@/api/system/mail';
import {
  hasMailHeaderInjection,
  isValidMailAddress,
  isValidMailHexColor,
  isValidOptionalHttpsUrl,
} from '@/views/system/mailPresets';

interface MailBrandPanelProps {
  canEdit: boolean;
}

interface BrandFormDraft {
  brandName: string;
  logoUrl: string;
  primaryColor: string;
  defaultFromName: string;
  footerText: string;
  supportEmail: string;
  supportUrl: string;
}

const props = defineProps<MailBrandPanelProps>();

const emit = defineEmits<{
  (e: 'dirty-change', dirty: boolean): void;
  (e: 'saved', profile: MailBrandProfile): void;
}>();

const { t } = useI18n();

const createEmptyDraft = (): BrandFormDraft => ({
  brandName: '',
  logoUrl: '',
  primaryColor: '',
  defaultFromName: '',
  footerText: '',
  supportEmail: '',
  supportUrl: '',
});

const draftFromProfile = (profile: MailBrandProfile): BrandFormDraft => ({
  brandName: profile.brandName ?? '',
  logoUrl: profile.logoUrl ?? '',
  primaryColor: (profile.primaryColor ?? '').trim().toUpperCase(),
  defaultFromName: profile.defaultFromName ?? '',
  footerText: profile.footerText ?? '',
  supportEmail: profile.supportEmail ?? '',
  supportUrl: profile.supportUrl ?? '',
});

const formRef = ref<FormInstance>();
const form = ref<BrandFormDraft>(createEmptyDraft());
const profile = ref<MailBrandProfile | null>(null);
const loading = ref(false);
const loadFailed = ref(false);
const saving = ref(false);
const conflictDetected = ref(false);
const logoLoadFailed = ref(false);

let loadSeq = 0;

const { dirty: formDirty, markClean, reset: resetDirty } = useFormDirty(form, {
  enabled: () => props.canEdit && profile.value !== null,
});

watch(
  formDirty,
  next => {
    emit('dirty-change', next);
  },
  { immediate: true }
);

watch(
  () => form.value.logoUrl,
  () => {
    logoLoadFailed.value = false;
  }
);

const safeLogoPreviewUrl = computed(() => {
  const raw = form.value.logoUrl.trim();
  if (!raw || !isValidOptionalHttpsUrl(raw)) return '';
  return raw;
});

const validSwatchColor = computed(() => {
  const raw = form.value.primaryColor.trim();
  return isValidMailHexColor(raw) ? raw.toUpperCase() : '';
});

const previewBrandName = computed(() => form.value.brandName.trim() || 'Saber');
const previewSenderName = computed(
  () => form.value.defaultFromName.trim() || previewBrandName.value
);
const previewBrandInitial = computed(() => previewBrandName.value.charAt(0).toUpperCase() || 'S');

const pickerColorValue = computed(() => validSwatchColor.value || null);

const handleColorPickerChange = (value: string | null) => {
  if (!value) return;
  form.value.primaryColor = value.trim().toUpperCase();
  void formRef.value?.validateField('primaryColor').catch(() => {});
};

const normalizePrimaryColor = () => {
  if (form.value.primaryColor) {
    form.value.primaryColor = form.value.primaryColor.trim().toUpperCase();
  }
};

const rules = computed<FormRules<BrandFormDraft>>(() => ({
  brandName: [
    {
      required: true,
      whitespace: true,
      message: t('system.mail.brand.validation.brandNameRequired'),
      trigger: 'blur',
    },
    {
      validator: (_rule, value: string, callback) => {
        if (hasMailHeaderInjection(value)) {
          callback(new Error(t('system.mail.brand.validation.headerInjection')));
          return;
        }
        callback();
      },
      trigger: ['blur', 'change'],
    },
  ],
  defaultFromName: [
    {
      validator: (_rule, value: string, callback) => {
        if (hasMailHeaderInjection(value)) {
          callback(new Error(t('system.mail.brand.validation.headerInjection')));
          return;
        }
        callback();
      },
      trigger: ['blur', 'change'],
    },
  ],
  logoUrl: [
    {
      validator: (_rule, value: string, callback) => {
        if (!isValidOptionalHttpsUrl(value)) {
          callback(new Error(t('system.mail.brand.validation.httpsUrlInvalid')));
          return;
        }
        callback();
      },
      trigger: ['blur', 'change'],
    },
  ],
  primaryColor: [
    {
      validator: (_rule, value: string, callback) => {
        if (!isValidMailHexColor(value)) {
          callback(new Error(t('system.mail.brand.validation.primaryColorInvalid')));
          return;
        }
        callback();
      },
      trigger: ['blur', 'change'],
    },
  ],
  supportEmail: [
    {
      validator: (_rule, value: string, callback) => {
        const trimmed = value?.trim() ?? '';
        if (!trimmed) {
          callback();
          return;
        }
        if (hasMailHeaderInjection(trimmed)) {
          callback(new Error(t('system.mail.brand.validation.headerInjection')));
          return;
        }
        if (!isValidMailAddress(trimmed)) {
          callback(new Error(t('system.mail.brand.validation.emailInvalid')));
          return;
        }
        callback();
      },
      trigger: ['blur', 'change'],
    },
  ],
  supportUrl: [
    {
      validator: (_rule, value: string, callback) => {
        if (!isValidOptionalHttpsUrl(value)) {
          callback(new Error(t('system.mail.brand.validation.httpsUrlInvalid')));
          return;
        }
        callback();
      },
      trigger: ['blur', 'change'],
    },
  ],
}));

const refresh = async (): Promise<void> => {
  const seq = ++loadSeq;
  loading.value = true;
  loadFailed.value = false;
  conflictDetected.value = false;

  try {
    const data = await getMailBrandProfile({ silentError: true });
    if (seq !== loadSeq) return;
    profile.value = data;
    const nextDraft = draftFromProfile(data);
    form.value = nextDraft;
    logoLoadFailed.value = false;
    markClean(nextDraft);
    formRef.value?.clearValidate();
  } catch {
    if (seq !== loadSeq) return;
    profile.value = null;
    const emptyDraft = createEmptyDraft();
    form.value = emptyDraft;
    logoLoadFailed.value = false;
    markClean(emptyDraft);
    formRef.value?.clearValidate();
    loadFailed.value = true;
  } finally {
    if (seq === loadSeq) loading.value = false;
  }
};

const handleResetForm = () => {
  resetDirty();
  conflictDetected.value = false;
  logoLoadFailed.value = false;
  formRef.value?.clearValidate();
};

const handleSave = async () => {
  if (!props.canEdit || saving.value || !profile.value) return;
  normalizePrimaryColor();

  try {
    await formRef.value?.validate();
  } catch {
    return;
  }

  saving.value = true;
  try {
    const saved = await saveMailBrandProfile(
      {
        brandName: form.value.brandName.trim(),
        logoUrl: form.value.logoUrl.trim(),
        primaryColor: form.value.primaryColor.trim().toUpperCase(),
        defaultFromName: form.value.defaultFromName.trim(),
        footerText: form.value.footerText,
        supportEmail: form.value.supportEmail.trim(),
        supportUrl: form.value.supportUrl.trim(),
        revision: profile.value.revision || '0',
      },
      { silentError: true }
    );
    profile.value = saved;
    const nextDraft = draftFromProfile(saved);
    form.value = nextDraft;
    conflictDetected.value = false;
    markClean(nextDraft);
    formRef.value?.clearValidate();
    showSuccessMessage(t('system.mail.brand.saveSuccess'));
    emit('saved', saved);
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

onMounted(() => {
  void refresh();
});

defineExpose({
  refresh,
  isDirty: formDirty,
});
</script>

<style scoped lang="scss">
.mail-brand-panel {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-5);
  min-width: 0;
}

.mail-brand-card {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
  overflow: hidden;
}

.mail-brand-card__header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--saber-space-3);
  padding: var(--saber-space-5) var(--saber-space-6);
  border-bottom: 1px solid var(--saber-border);
}

.mail-brand-card__heading {
  min-width: 0;
  flex: 1 1 auto;
}

.mail-brand-card__title {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-md);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.mail-brand-card__desc {
  margin: var(--saber-space-1) 0 0;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
  line-height: var(--saber-line-height-normal);
}

.mail-brand-card__badges {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.mail-brand-card__body {
  padding: var(--saber-space-5) var(--saber-space-6);
}

.mail-brand-workspace {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 340px;
  gap: var(--saber-space-6);
  align-items: stretch;
  min-width: 0;
}

.mail-brand-live-preview {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--saber-preview-light-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-preview-light-bg);
  color: var(--saber-ink-on-bright);
  overflow: hidden;
  min-width: 0;
}

.mail-brand-live-preview__bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
  padding: var(--saber-space-2) var(--saber-space-3);
  border-bottom: 1px solid var(--saber-preview-light-border);
  background: var(--saber-preview-light-surface);
  color: var(--saber-ink-on-bright);
  opacity: 0.78;
  font-size: var(--saber-font-size-xs);
}

.mail-brand-live-preview__stage {
  display: flex;
  flex: 1 1 auto;
  align-items: center;
  padding: var(--saber-space-4);
}

.mail-brand-live-preview__card {
  width: 100%;
  border: 1px solid var(--saber-preview-light-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-preview-light-surface);
  box-shadow: var(--saber-shadow-popover);
  overflow: hidden;
}

.mail-brand-live-preview__accent-strip {
  height: var(--saber-space-1);
  background: var(--preview-accent, var(--el-color-primary));
}

.mail-brand-live-preview__inner {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-2);
  padding: var(--saber-space-4);
}

.mail-brand-live-preview__header {
  display: flex;
  align-items: center;
  gap: var(--saber-space-2);
  min-width: 0;
}

.mail-brand-live-preview__logo {
  display: block;
  max-width: 88px;
  max-height: 22px;
  object-fit: contain;
}

.mail-brand-live-preview__mark {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border-radius: var(--saber-radius-xs);
  background: var(--preview-accent, var(--el-color-primary));
  color: var(--saber-text-on-accent);
  font-size: var(--saber-font-size-xs);
  font-weight: 700;
}

.mail-brand-live-preview__sender {
  color: var(--saber-ink-on-bright);
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mail-brand-live-preview__subject {
  color: var(--saber-ink-on-bright);
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.mail-brand-live-preview__body {
  margin: 0;
  color: var(--saber-ink-on-bright);
  opacity: 0.72;
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

.mail-brand-live-preview__footer {
  padding-top: var(--saber-space-2);
  border-top: 1px solid var(--saber-preview-light-border);
  color: var(--saber-ink-on-bright);
  opacity: 0.68;
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

.mail-brand-card__footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
  padding: var(--saber-space-4) var(--saber-space-6);
  border-top: 1px solid var(--saber-border);
  background: var(--saber-surface-muted);
}

.mail-brand-card__footer-extra,
.mail-brand-card__footer-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
  min-width: 0;
}

.mail-brand-panel__full {
  grid-column: 1 / -1;
}

.mail-brand-logo-field {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-2);
  width: 100%;
}

.mail-brand-field-hint {
  margin: 0;
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

.mail-brand-logo-preview {
  display: inline-flex;
  align-items: center;
  width: fit-content;
  max-width: 100%;
  padding: var(--saber-space-2) var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-preview-light-surface);
}

.mail-brand-logo-preview__img {
  display: block;
  max-width: 220px;
  max-height: 44px;
  object-fit: contain;
}

.mail-brand-logo-preview__error {
  color: var(--saber-status-warning-text);
  font-size: var(--saber-font-size-xs);
}

.mail-brand-color-field {
  display: flex;
  align-items: center;
  gap: var(--saber-space-3);
  width: 100%;
}

.mail-brand-color-summary {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);
}

.mail-brand-color-summary__swatch {
  display: inline-block;
  width: 16px;
  height: 16px;
  flex: 0 0 auto;
  border: 1px solid var(--saber-border-strong);
  border-radius: var(--saber-radius-xs);
}

@media (max-width: 1024px) {
  .mail-brand-workspace {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 767px) {
  .mail-brand-card__header,
  .mail-brand-card__body,
  .mail-brand-card__footer {
    padding-inline: var(--saber-space-4);
  }
}
</style>
