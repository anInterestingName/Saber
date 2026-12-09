<template>
  <page-container
    class="settings-security-page"
    layout="content"
    :title="t('settings.security.title')"
    :description="t('settings.security.description')"
    :show-breadcrumb="false"
  >
    <template v-if="canViewSecurity && !forbidden" #status>
      <div class="settings-security-status">
        <el-tag type="info" effect="plain" class="saber-mono">
          {{ t('settings.common.tenantBadge', { tenant: tenantLabel }) }}
        </el-tag>
        <status-tag
          v-if="canViewAuthSwitches && switchSummary.loaded"
          tone="success"
          :label="
            t('settings.security.switchesSummaryBadge', {
              enabled: switchSummary.enabledCount,
              total: switchSummary.totalCount,
            })
          "
        />
        <status-tag
          v-if="isEntirePageReadOnly"
          tone="neutral"
          :label="t('settings.common.readOnlyBadge')"
        />
      </div>
    </template>

    <template v-if="canViewSecurity && !forbidden" #actions>
      <el-button
        :icon="Refresh"
        :loading="refreshing"
        :disabled="refreshing || saving || switchSummary.saving"
        @click="handleRefresh"
      >
        {{ t('settings.common.refresh') }}
      </el-button>
    </template>

    <el-result
      v-if="!canViewSecurity || forbidden"
      icon="warning"
      :title="t('settings.common.noPermissionTitle')"
      :sub-title="t('settings.common.noPermissionDesc')"
    />

    <div v-else class="settings-security-body">
      <inline-hint
        v-if="isEntirePageReadOnly && loaded"
        tone="neutral"
        :text="t('settings.common.readOnlyHint')"
      />

      <!-- 区块 1：认证入口开关（复用 feature-switch-list，3 列横向满格，与功能开关页同源） -->
      <section v-if="canViewAuthSwitches" class="settings-security-card">
        <header class="settings-security-card__header">
          <div class="settings-security-card__heading">
            <div class="settings-security-section-title-row">
              <h2 class="settings-security-card__title">
                {{ t('settings.security.switchesSectionTitle') }}
              </h2>
              <status-tag
                v-if="switchSummary.readOnly && !isEntirePageReadOnly"
                tone="neutral"
                :label="t('settings.common.readOnlyBadge')"
              />
            </div>
            <p class="settings-security-card__desc">
              {{ t('settings.security.switchesSectionDesc') }}
            </p>
          </div>
          <span v-if="switchSummary.loaded" class="settings-security-card__count saber-mono">
            {{
              t('settings.features.groupEnabledCount', {
                enabled: switchSummary.enabledCount,
                total: switchSummary.totalCount,
              })
            }}
          </span>
        </header>

        <feature-switch-list
          ref="switchesRef"
          domain-filter="auth"
          embedded
          :columns="3"
          @update:summary="handleSwitchSummary"
        />
      </section>

      <!-- 区块 2：防爆破与密码长度数值策略 -->
      <section class="settings-security-card">
        <header class="settings-security-card__header">
          <div class="settings-security-card__heading">
            <div class="settings-security-section-title-row">
              <h2 class="settings-security-card__title">
                {{ t('settings.security.policySectionTitle') }}
              </h2>
              <status-tag
                v-if="!canEditSecurity && !isEntirePageReadOnly"
                tone="neutral"
                :label="t('settings.common.readOnlyBadge')"
              />
            </div>
            <p class="settings-security-card__desc">
              {{ t('settings.security.policySectionDesc') }}
              {{ t('settings.security.deploymentBoundaryHint') }}
            </p>
          </div>
        </header>

        <div v-if="loading && !record" class="settings-security-card__body">
          <el-skeleton :rows="5" animated />
        </div>

        <div v-else-if="loadError && !record" class="settings-security-card__body">
          <el-result status="error" :title="loadError" :sub-title="t('common.loadFailedHint')">
            <template #extra>
              <el-button type="primary" :loading="loading" @click="loadPolicy('cached')">
                {{ t('common.reload') }}
              </el-button>
            </template>
          </el-result>
        </div>

        <template v-else>
          <div v-loading="loading && Boolean(record)" class="settings-security-card__body">
            <el-form
              ref="formRef"
              :model="form"
              :rules="rules"
              label-position="top"
              autocomplete="off"
              :disabled="formDisabled"
            >
              <div class="policy-field-grid">
                <div class="policy-field-card">
                  <el-form-item
                    :label="t('settings.security.maxLoginAttempts')"
                    prop="maxLoginAttempts"
                  >
                    <div class="policy-field">
                      <div class="policy-field__control">
                        <el-input-number
                          v-model="form.maxLoginAttempts"
                          class="policy-field__input saber-mono"
                          :min="0"
                          :step="1"
                          :precision="0"
                          controls-position="right"
                        />
                        <span class="policy-field__unit">
                          {{ t('settings.security.maxLoginAttemptsUnit') }}
                        </span>
                      </div>
                      <p class="policy-field__hint">
                        {{
                          t('settings.security.maxLoginAttemptsHint', {
                            min: AUTH_SECURITY_BOUNDS.maxLoginAttempts.min,
                            max: AUTH_SECURITY_BOUNDS.maxLoginAttempts.max,
                            default: AUTH_SECURITY_BOUNDS.maxLoginAttempts.default,
                          })
                        }}
                      </p>
                    </div>
                  </el-form-item>
                </div>

                <div class="policy-field-card">
                  <el-form-item
                    :label="t('settings.security.lockDurationMinutes')"
                    prop="lockDurationMinutes"
                  >
                    <div class="policy-field">
                      <div class="policy-field__control">
                        <el-input-number
                          v-model="form.lockDurationMinutes"
                          class="policy-field__input saber-mono"
                          :min="0"
                          :step="1"
                          :precision="0"
                          controls-position="right"
                        />
                        <span class="policy-field__unit">
                          {{ t('settings.security.lockDurationMinutesUnit') }}
                        </span>
                      </div>
                      <p class="policy-field__hint">
                        {{
                          t('settings.security.lockDurationMinutesHint', {
                            min: AUTH_SECURITY_BOUNDS.lockDurationMinutes.min,
                            max: AUTH_SECURITY_BOUNDS.lockDurationMinutes.max,
                            default: AUTH_SECURITY_BOUNDS.lockDurationMinutes.default,
                          })
                        }}
                      </p>
                    </div>
                  </el-form-item>
                </div>

                <div class="policy-field-card">
                  <el-form-item
                    :label="t('settings.security.passwordMinLength')"
                    prop="passwordMinLength"
                  >
                    <div class="policy-field">
                      <div class="policy-field__control">
                        <el-input-number
                          v-model="form.passwordMinLength"
                          class="policy-field__input saber-mono"
                          :min="0"
                          :step="1"
                          :precision="0"
                          controls-position="right"
                        />
                        <span class="policy-field__unit">
                          {{ t('settings.security.passwordMinLengthUnit') }}
                        </span>
                      </div>
                      <p class="policy-field__hint">
                        {{
                          t('settings.security.passwordMinLengthHint', {
                            min: AUTH_SECURITY_BOUNDS.passwordMinLength.min,
                            max: AUTH_SECURITY_BOUNDS.passwordMinLength.max,
                            default: AUTH_SECURITY_BOUNDS.passwordMinLength.default,
                          })
                        }}
                      </p>
                    </div>
                  </el-form-item>
                </div>
              </div>
            </el-form>
          </div>

          <footer
            v-if="canEditSecurity && (dirty || conflictDetected || Boolean(validationError))"
            class="settings-security-footer"
          >
            <div class="settings-security-footer__info">
              <inline-hint
                v-if="conflictDetected"
                tone="danger"
                compact
                :text="t('settings.common.conflictHint')"
                :action-text="t('settings.common.reloadLatest')"
                :action-loading="loading"
                :action-disabled="loading || saving"
                @action="loadPolicy('authoritative')"
              />
              <inline-hint
                v-else-if="validationError"
                tone="danger"
                compact
                :text="validationError"
              />
              <div v-else class="settings-security-footer__dirty" role="status">
                <strong class="settings-security-footer__dirty-title">
                  {{ t('settings.common.dirtyBarTitle') }}
                </strong>
                <span class="settings-security-footer__dirty-hint">
                  {{ t('settings.common.dirtyBarHint') }}
                </span>
              </div>
            </div>

            <div class="settings-security-footer__actions">
              <el-button :disabled="!dirty || saving || loading" @click="handleReset">
                {{ t('settings.common.reset') }}
              </el-button>
              <el-button
                type="primary"
                :loading="saving"
                :disabled="!dirty || loading || conflictDetected"
                @click="handleSave"
              >
                {{ saving ? t('settings.common.saving') : t('settings.common.save') }}
              </el-button>
            </div>
          </footer>
        </template>
      </section>
    </div>
  </page-container>
</template>

<script setup lang="ts">
import { computed, onMounted, onScopeDispose, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { onBeforeRouteLeave } from 'vue-router';
import { Refresh } from '@element-plus/icons-vue';
import type { FormInstance, FormRules } from 'element-plus';
import { BladeBusinessError } from '@/axios';
import {
  AUTH_SECURITY_BOUNDS,
  getSettingDoc,
  SETTINGS_CENTER_ERROR_CODES,
  SETTINGS_CENTER_PERMISSIONS,
  updateSettingDoc,
  type AuthSecuritySettingDoc,
  type SettingDocRecord,
  type SettingReadMode,
} from '@/api/system/settingsCenter';
import InlineHint from '@/components/inline-hint/main.vue';
import PageContainer from '@/components/page-container/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { useFormDirty } from '@/composables/useFormDirty';
import { useUserStore } from '@/store/user';
import { confirmAction, showErrorMessage, showSuccessMessage } from '@/utils/feedback';
import { getAuthSession, isSessionCurrent } from '@/utils/session';
import FeatureSwitchList, {
  type FeatureSwitchListSummary,
} from './components/feature-switch-list.vue';

interface SessionSnapshot {
  tenantId: string | undefined;
  userId: string | undefined;
  sessionGeneration: string | undefined;
  authGeneration: string | undefined;
}

const createDefaultAuthSecurityDoc = (): AuthSecuritySettingDoc => ({
  maxLoginAttempts: AUTH_SECURITY_BOUNDS.maxLoginAttempts.default,
  lockDurationMinutes: AUTH_SECURITY_BOUNDS.lockDurationMinutes.default,
  passwordMinLength: AUTH_SECURITY_BOUNDS.passwordMinLength.default,
});

const toBoundedOrFallbackInt = (value: number | undefined, fallback: number): number => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.trunc(value);
};

const normalizeAuthSecurityDoc = (
  input?: Partial<AuthSecuritySettingDoc> | null
): AuthSecuritySettingDoc => ({
  maxLoginAttempts: toBoundedOrFallbackInt(
    input?.maxLoginAttempts,
    AUTH_SECURITY_BOUNDS.maxLoginAttempts.default
  ),
  lockDurationMinutes: toBoundedOrFallbackInt(
    input?.lockDurationMinutes,
    AUTH_SECURITY_BOUNDS.lockDurationMinutes.default
  ),
  passwordMinLength: toBoundedOrFallbackInt(
    input?.passwordMinLength,
    AUTH_SECURITY_BOUNDS.passwordMinLength.default
  ),
});

const isIntegerInRange = (value: number | undefined, min: number, max: number): boolean =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;

const { t } = useI18n();
const userStore = useUserStore();

const canViewSecurity = computed(
  () => userStore.permission[SETTINGS_CENTER_PERMISSIONS.securityView] === true
);
const canEditSecurity = computed(
  () => userStore.permission[SETTINGS_CENTER_PERMISSIONS.securityEdit] === true
);
const canViewAuthSwitches = computed(
  () => userStore.permission[SETTINGS_CENTER_PERMISSIONS.authView] === true
);
const tenantLabel = computed(() => userStore.tenantId || userStore.userInfo?.tenantId || '—');

const switchesRef = ref<InstanceType<typeof FeatureSwitchList>>();
const switchSummary = ref<FeatureSwitchListSummary>({
  loaded: false,
  loading: false,
  saving: false,
  activeReadMode: null,
  totalCount: 0,
  visibleCount: 0,
  enabledCount: 0,
  editableCount: 0,
  visibleEditableCount: 0,
  canEditAny: false,
  readOnly: false,
  hasConflict: false,
  forbidden: false,
  loadError: '',
  availableDomains: [],
  activeDomain: 'all',
  domainCounts: {},
});

const formRef = ref<FormInstance>();
const form = ref<AuthSecuritySettingDoc>(createDefaultAuthSecurityDoc());
const record = ref<SettingDocRecord<'auth_security'> | null>(null);
const loaded = ref(false);
const loading = ref(false);
const saving = ref(false);
const forbidden = ref(false);
const loadError = ref('');
const conflictDetected = ref(false);
const validationError = ref('');

let readController: AbortController | undefined;
let writeController: AbortController | undefined;

const { dirty, markClean, reset: resetDirty } = useFormDirty(form, {
  enabled: () => canEditSecurity.value && record.value !== null,
});

const formDisabled = computed(() => !canEditSecurity.value || saving.value || conflictDetected.value);
const refreshing = computed(() => loading.value || switchSummary.value.loading);
const isEntirePageReadOnly = computed(
  () => !canEditSecurity.value && !(canViewAuthSwitches.value && switchSummary.value.canEditAny)
);

const handleSwitchSummary = (next: FeatureSwitchListSummary) => {
  switchSummary.value = next;
};

watch(
  form,
  () => {
    if (validationError.value) {
      validationError.value = '';
    }
  },
  { deep: true }
);

const rules = computed<FormRules<AuthSecuritySettingDoc>>(() => ({
  maxLoginAttempts: [
    {
      required: true,
      validator: (_rule, value: number, callback) => {
        const { min, max } = AUTH_SECURITY_BOUNDS.maxLoginAttempts;
        if (!isIntegerInRange(value, min, max)) {
          callback(new Error(t('settings.security.validation.maxLoginAttemptsRange', { min, max })));
          return;
        }
        callback();
      },
      trigger: ['blur', 'change'],
    },
  ],
  lockDurationMinutes: [
    {
      required: true,
      validator: (_rule, value: number, callback) => {
        const { min, max } = AUTH_SECURITY_BOUNDS.lockDurationMinutes;
        if (!isIntegerInRange(value, min, max)) {
          callback(
            new Error(t('settings.security.validation.lockDurationMinutesRange', { min, max }))
          );
          return;
        }
        callback();
      },
      trigger: ['blur', 'change'],
    },
  ],
  passwordMinLength: [
    {
      required: true,
      validator: (_rule, value: number, callback) => {
        const { min, max } = AUTH_SECURITY_BOUNDS.passwordMinLength;
        if (!isIntegerInRange(value, min, max)) {
          callback(new Error(t('settings.security.validation.passwordMinLengthRange', { min, max })));
          return;
        }
        callback();
      },
      trigger: ['blur', 'change'],
    },
  ],
}));

const validateBounds = (payload: AuthSecuritySettingDoc): string => {
  const attempts = AUTH_SECURITY_BOUNDS.maxLoginAttempts;
  if (!isIntegerInRange(payload.maxLoginAttempts, attempts.min, attempts.max)) {
    return t('settings.security.validation.maxLoginAttemptsRange', {
      min: attempts.min,
      max: attempts.max,
    });
  }
  const lockDuration = AUTH_SECURITY_BOUNDS.lockDurationMinutes;
  if (!isIntegerInRange(payload.lockDurationMinutes, lockDuration.min, lockDuration.max)) {
    return t('settings.security.validation.lockDurationMinutesRange', {
      min: lockDuration.min,
      max: lockDuration.max,
    });
  }
  const passwordMin = AUTH_SECURITY_BOUNDS.passwordMinLength;
  if (!isIntegerInRange(payload.passwordMinLength, passwordMin.min, passwordMin.max)) {
    return t('settings.security.validation.passwordMinLengthRange', {
      min: passwordMin.min,
      max: passwordMin.max,
    });
  }
  return '';
};

const captureSessionContext = (): SessionSnapshot => ({
  tenantId: userStore.tenantId,
  userId: userStore.userInfo?.userId,
  sessionGeneration: userStore.sessionGeneration,
  authGeneration: getAuthSession()?.generation,
});

const isSessionContextCurrent = (snapshot: SessionSnapshot): boolean => {
  if (
    snapshot.tenantId !== userStore.tenantId ||
    snapshot.userId !== userStore.userInfo?.userId ||
    snapshot.sessionGeneration !== userStore.sessionGeneration
  ) {
    return false;
  }
  if (snapshot.authGeneration && !isSessionCurrent(snapshot.authGeneration)) {
    return false;
  }
  return true;
};

const clearState = () => {
  readController?.abort();
  readController = undefined;
  writeController?.abort();
  writeController = undefined;
  record.value = null;
  const defaults = createDefaultAuthSecurityDoc();
  form.value = defaults;
  markClean(defaults);
  loaded.value = false;
  loading.value = false;
  saving.value = false;
  forbidden.value = false;
  loadError.value = '';
  conflictDetected.value = false;
  validationError.value = '';
  formRef.value?.clearValidate();
};

const loadPolicy = async (mode: SettingReadMode = 'cached'): Promise<boolean> => {
  if (!canViewSecurity.value || saving.value) return false;
  const sessionSnap = captureSessionContext();
  readController?.abort();
  const controller = new AbortController();
  readController = controller;

  loading.value = true;
  loadError.value = '';
  forbidden.value = false;

  try {
    const data = await getSettingDoc('auth_security', { mode, signal: controller.signal });
    if (
      readController !== controller ||
      controller.signal.aborted ||
      !isSessionContextCurrent(sessionSnap)
    ) {
      return false;
    }
    record.value = data;
    const nextForm = normalizeAuthSecurityDoc(data.payload);
    form.value = nextForm;
    markClean(nextForm);
    conflictDetected.value = false;
    validationError.value = '';
    loaded.value = true;
    formRef.value?.clearValidate();
    return true;
  } catch (error) {
    if (
      readController !== controller ||
      controller.signal.aborted ||
      !isSessionContextCurrent(sessionSnap)
    ) {
      return false;
    }
    if (error instanceof BladeBusinessError && error.code === 403) {
      record.value = null;
      loaded.value = true;
      forbidden.value = true;
      return false;
    }
    const message =
      error instanceof BladeBusinessError && error.message
        ? error.message
        : t('settings.common.loadFailed');
    if (!record.value) {
      loaded.value = false;
      loadError.value = message;
    } else {
      showErrorMessage(message);
    }
    return false;
  } finally {
    if (readController === controller) {
      readController = undefined;
      loading.value = false;
    }
  }
};

const handleRefresh = async () => {
  if (refreshing.value || saving.value || switchSummary.value.saving) return;
  if (canEditSecurity.value && dirty.value) {
    const confirmed = await confirmAction({
      title: t('settings.common.unsavedTitle'),
      message: t('settings.common.unsavedMessage'),
      type: 'warning',
      danger: true,
      confirmText: t('settings.common.discardAndLeave'),
      cancelText: t('settings.common.stayOnPage'),
    });
    if (!confirmed) return;
  }
  const tasks: Array<Promise<boolean>> = [loadPolicy('cached')];
  if (canViewAuthSwitches.value && switchesRef.value) {
    tasks.push(switchesRef.value.refresh());
  }
  await Promise.all(tasks);
};

const handleReset = () => {
  if (loading.value || saving.value) return;
  resetDirty();
  conflictDetected.value = false;
  validationError.value = '';
  formRef.value?.clearValidate();
};

const handleSave = async (): Promise<boolean> => {
  if (
    !canEditSecurity.value ||
    !record.value ||
    loading.value ||
    saving.value ||
    conflictDetected.value
  ) {
    return false;
  }

  try {
    await formRef.value?.validate();
  } catch {
    return false;
  }

  const boundsError = validateBounds(form.value);
  if (boundsError) {
    validationError.value = boundsError;
    return false;
  }

  const sessionSnap = captureSessionContext();
  writeController?.abort();
  const controller = new AbortController();
  writeController = controller;
  saving.value = true;
  validationError.value = '';

  try {
    const saved = await updateSettingDoc(
      'auth_security',
      {
        expectedVersion: record.value.version,
        payload: {
          maxLoginAttempts: form.value.maxLoginAttempts,
          lockDurationMinutes: form.value.lockDurationMinutes,
          passwordMinLength: form.value.passwordMinLength,
        },
      },
      { signal: controller.signal }
    );
    if (
      writeController !== controller ||
      controller.signal.aborted ||
      !isSessionContextCurrent(sessionSnap)
    ) {
      return false;
    }

    record.value = saved;
    const nextForm = normalizeAuthSecurityDoc(saved.payload);
    form.value = nextForm;
    markClean(nextForm);
    conflictDetected.value = false;
    validationError.value = '';
    formRef.value?.clearValidate();
    showSuccessMessage(t('settings.security.saveSuccess'));
    return true;
  } catch (error) {
    if (
      writeController !== controller ||
      controller.signal.aborted ||
      !isSessionContextCurrent(sessionSnap)
    ) {
      return false;
    }
    if (
      error instanceof BladeBusinessError &&
      error.code === SETTINGS_CENTER_ERROR_CODES.docConflict
    ) {
      conflictDetected.value = true;
      return false;
    }
    if (
      error instanceof BladeBusinessError &&
      error.code === SETTINGS_CENTER_ERROR_CODES.docInvalid
    ) {
      validationError.value = error.message || t('errors.48308');
      return false;
    }
    const message =
      error instanceof BladeBusinessError && error.message
        ? error.message
        : t('settings.common.saveFailed');
    showErrorMessage(message);
    return false;
  } finally {
    if (writeController === controller) {
      writeController = undefined;
      saving.value = false;
    }
  }
};

watch(
  [
    canViewSecurity,
    () => userStore.tenantId,
    () => userStore.userInfo?.userId,
    () => userStore.sessionGeneration,
  ],
  () => {
    clearState();
    if (canViewSecurity.value) {
      void loadPolicy('cached');
    }
  },
  { immediate: true, flush: 'sync' }
);

const handleBeforeUnload = (event: BeforeUnloadEvent) => {
  if (!canEditSecurity.value || !dirty.value) return;
  event.preventDefault();
  event.returnValue = '';
};

onMounted(() => {
  if (typeof window !== 'undefined') {
    window.addEventListener('beforeunload', handleBeforeUnload);
  }
});

onBeforeRouteLeave(async () => {
  if (!canEditSecurity.value || !dirty.value) return true;
  return confirmAction({
    title: t('settings.common.unsavedTitle'),
    message: t('settings.common.unsavedMessage'),
    type: 'warning',
    danger: true,
    confirmText: t('settings.common.discardAndLeave'),
    cancelText: t('settings.common.stayOnPage'),
  });
});

onScopeDispose(() => {
  if (typeof window !== 'undefined') {
    window.removeEventListener('beforeunload', handleBeforeUnload);
  }
  clearState();
});

defineExpose({
  form,
  record,
  dirty,
  loading,
  saving,
  conflictDetected,
  validationError,
  isEntirePageReadOnly,
  loadPolicy,
  handleSave,
  handleReset,
  handleRefresh,
});
</script>

<style scoped lang="scss">
.settings-security-page {
  width: 100%;
  min-width: 0;
}

.settings-security-status {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.settings-security-body {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-4);
  width: 100%;
  min-width: 0;
}

.settings-security-card {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
  overflow: hidden;
}

.settings-security-card__header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
  padding: var(--saber-space-4) var(--saber-space-6);
  border-bottom: 1px solid var(--saber-border);
}

.settings-security-card__heading {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: var(--saber-space-1);
  min-width: 0;
}

.settings-security-section-title-row {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.settings-security-card__title {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-md);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.settings-security-card__desc {
  margin: 0;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

.settings-security-card__count {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  padding: var(--saber-space-1) var(--saber-space-2);
  border-radius: var(--saber-radius-round);
  background: var(--saber-surface-muted);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-tight);
}

.settings-security-card__body {
  padding: var(--saber-space-6);
}

.policy-field-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--saber-space-5);
  min-width: 0;
}

.policy-field-card {
  padding: var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
}

.policy-field {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-2);
  width: 100%;
}

.policy-field__control {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);
}

.policy-field__input {
  width: 100%;
  max-width: 160px;
}

.policy-field__unit {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
}

.policy-field__hint {
  margin: 0;
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

.settings-security-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
  padding: var(--saber-space-4) var(--saber-space-6);
  border-top: 1px solid var(--saber-border);
  background: var(--saber-surface-muted);
}

.settings-security-footer__info {
  flex: 1 1 auto;
  min-width: 0;
}

.settings-security-footer__dirty {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
}

.settings-security-footer__dirty-title {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.settings-security-footer__dirty-hint {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-tight);
}

.settings-security-footer__actions {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  gap: var(--saber-space-2);
}

@media (max-width: 960px) {
  .policy-field-grid {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--saber-space-4);
  }
}

@media (max-width: 767px) {
  .settings-security-card__header,
  .settings-security-card__body {
    padding: var(--saber-space-4);
  }

  .settings-security-footer {
    padding: var(--saber-space-3) var(--saber-space-4);
  }
}
</style>
