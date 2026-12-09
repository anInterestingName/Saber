<template>
  <page-container
    class="settings-legal-page"
    layout="content"
    :title="t('settings.legal.title')"
    :description="t('settings.legal.description')"
    :show-breadcrumb="false"
  >
    <template v-if="canView && !forbidden" #status>
      <div class="settings-legal-status">
        <el-tag type="info" effect="plain" class="saber-mono">
          {{ t('settings.common.tenantBadge', { tenant: tenantLabel }) }}
        </el-tag>
        <status-tag
          v-if="loaded"
          :tone="form.showLinks ? 'success' : 'neutral'"
          :label="
            t(
              form.showLinks
                ? 'settings.legal.statusEnabledBadge'
                : 'settings.legal.statusHiddenBadge'
            )
          "
        />
        <status-tag
          v-if="isReadOnly"
          tone="neutral"
          :label="t('settings.common.readOnlyBadge')"
        />
      </div>
    </template>

    <template v-if="canView && !forbidden" #actions>
      <el-button
        :icon="Refresh"
        :loading="loading"
        :disabled="loading || saving"
        @click="handleRefresh"
      >
        {{ t('settings.common.refresh') }}
      </el-button>
    </template>

    <template v-if="canView && !forbidden" #tabs>
      <el-tabs v-model="activeTab">
        <el-tab-pane v-for="tab in tabItems" :key="tab.key" :name="tab.key">
          <template #label>
            <span class="settings-legal-tab-label">
              <span>{{ tab.label }}</span>
              <status-tag
                v-if="tab.dirty"
                tone="warning"
                round
                :label="t('settings.common.unsavedBadge')"
              />
            </span>
          </template>
        </el-tab-pane>
      </el-tabs>
    </template>

    <el-result
      v-if="!canView || forbidden"
      icon="warning"
      :title="t('settings.common.noPermissionTitle')"
      :sub-title="t('settings.common.noPermissionDesc')"
    />

    <div v-else class="settings-legal-body">
      <inline-hint
        v-if="isReadOnly && loaded"
        tone="neutral"
        :text="t('settings.common.readOnlyHint')"
      />

      <div v-if="loading && !loaded" class="settings-legal-card settings-legal-card--padded">
        <el-skeleton :rows="6" animated />
      </div>

      <div v-else-if="loadError && !loaded" class="settings-legal-card">
        <el-result status="error" :title="loadError" :sub-title="t('common.loadFailedHint')">
          <template #extra>
            <el-button type="primary" :loading="loading" @click="load('cached')">
              {{ t('common.reload') }}
            </el-button>
          </template>
        </el-result>
      </div>

      <article v-else v-loading="loading && loaded" class="settings-legal-card">
        <template v-if="activeTab === 'policy'">
          <header class="settings-legal-card__header">
            <div class="settings-legal-card__heading">
              <h2 class="settings-legal-card__title">
                {{ t('settings.legal.policySectionTitle') }}
              </h2>
              <p class="settings-legal-card__desc">
                {{ t('settings.legal.policySectionDesc') }}
              </p>
            </div>
          </header>

          <div class="settings-legal-switches">
            <div class="settings-legal-switch-row">
              <div class="settings-legal-switch-row__copy">
                <div class="settings-legal-switch-row__title">
                  {{ t('settings.legal.showLinks') }}
                </div>
                <p class="settings-legal-switch-row__desc">
                  {{ t('settings.legal.showLinksHint') }}
                </p>
              </div>
              <el-switch
                v-model="form.showLinks"
                :aria-label="t('settings.legal.showLinks')"
                :disabled="formDisabled"
              />
            </div>

            <div class="settings-legal-switch-row">
              <div class="settings-legal-switch-row__copy">
                <div class="settings-legal-switch-row__title">
                  {{ t('settings.legal.requireCheckboxOnRegister') }}
                </div>
                <p class="settings-legal-switch-row__desc">
                  {{ t('settings.legal.requireCheckboxOnRegisterHint') }}
                </p>
              </div>
              <el-switch
                v-model="form.requireCheckboxOnRegister"
                :aria-label="t('settings.legal.requireCheckboxOnRegister')"
                :disabled="!form.showLinks || formDisabled"
              />
            </div>

            <div class="settings-legal-switch-row">
              <div class="settings-legal-switch-row__copy">
                <div class="settings-legal-switch-row__title">
                  {{ t('settings.legal.showLoginImplicitNotice') }}
                </div>
                <p class="settings-legal-switch-row__desc">
                  {{ t('settings.legal.showLoginImplicitNoticeHint') }}
                </p>
              </div>
              <el-switch
                v-model="form.showLoginImplicitNotice"
                :aria-label="t('settings.legal.showLoginImplicitNotice')"
                :disabled="!form.showLinks || formDisabled"
              />
            </div>
          </div>
        </template>

        <template v-else>
          <header class="settings-legal-card__header">
            <div class="settings-legal-card__heading">
              <h2 class="settings-legal-card__title">
                {{
                  activeDocTab === 'terms'
                    ? t('settings.legal.termsTab')
                    : t('settings.legal.privacyTab')
                }}
              </h2>
              <p class="settings-legal-card__desc">
                {{ t('settings.legal.docSectionDesc') }}
              </p>
            </div>
            <el-button
              :icon="View"
              :disabled="loading"
              @click="openPreview"
            >
              {{ t('settings.legal.previewButton') }}
            </el-button>
          </header>

          <div class="settings-legal-card__body">
            <el-form
              ref="formRef"
              :model="form"
              :rules="formRules"
              label-position="top"
              :disabled="formDisabled"
              class="settings-legal-doc-form"
            >
              <div class="settings-legal-meta-grid">
                <el-form-item
                  :prop="`${activeDocTab}.title`"
                  :label="t('settings.legal.docTitle')"
                >
                  <el-input
                    v-model="activeDoc.title"
                    maxlength="80"
                    show-word-limit
                    :placeholder="t('settings.legal.docTitlePlaceholder')"
                  />
                </el-form-item>

                <el-form-item
                  :prop="`${activeDocTab}.version`"
                  :label="t('settings.legal.docVersion')"
                >
                  <el-input
                    v-model="activeDoc.version"
                    maxlength="32"
                    show-word-limit
                    :placeholder="t('settings.legal.docVersionPlaceholder')"
                  />
                </el-form-item>

                <el-form-item
                  :prop="`${activeDocTab}.mode`"
                  :label="t('settings.legal.hostingMode')"
                >
                  <el-radio-group v-model="activeDoc.mode">
                    <el-radio-button value="markdown">
                      {{ t('settings.legal.modeMarkdown') }}
                    </el-radio-button>
                    <el-radio-button value="url">
                      {{ t('settings.legal.modeUrl') }}
                    </el-radio-button>
                  </el-radio-group>
                </el-form-item>
              </div>

              <el-form-item
                v-if="activeDoc.mode === 'url'"
                :prop="`${activeDocTab}.url`"
                :label="t('settings.legal.externalUrl')"
              >
                <div class="settings-legal-field-stack">
                  <el-input
                    v-model.trim="activeDoc.url"
                    maxlength="1024"
                    :placeholder="t('settings.legal.externalUrlPlaceholder')"
                  />
                  <inline-hint tone="info" :text="t('settings.legal.externalUrlHint')" />
                </div>
              </el-form-item>

              <el-form-item
                v-else
                :prop="`${activeDocTab}.content`"
                :label="t('settings.legal.markdownContent')"
              >
                <div class="settings-legal-field-stack">
                  <el-input
                    v-model="activeDoc.content"
                    type="textarea"
                    :rows="12"
                    maxlength="20000"
                    show-word-limit
                    :placeholder="t('settings.legal.markdownPlaceholder')"
                  />
                  <inline-hint tone="info" :text="t('settings.legal.markdownSecurityHint')" />
                </div>
              </el-form-item>
            </el-form>
          </div>
        </template>

        <footer v-if="canEdit && (dirty || conflict)" class="settings-legal-footer" role="status">
          <div class="settings-legal-footer__info">
            <inline-hint
              v-if="conflict"
              tone="danger"
              compact
              :text="t('settings.common.conflictHint')"
              :action-text="t('settings.common.reloadLatest')"
              :action-loading="loading"
              :action-disabled="saving"
              @action="reloadAuthoritative"
            />
            <div v-else class="settings-legal-footer__dirty">
              <strong class="settings-legal-footer__dirty-title">
                {{ t('settings.common.dirtyBarTitle') }}
              </strong>
              <span class="settings-legal-footer__dirty-hint">
                {{ t('settings.common.dirtyBarHint') }}
              </span>
            </div>
          </div>

          <div class="settings-legal-footer__actions">
            <el-button :disabled="!dirty || loading || saving" @click="handleReset">
              {{ t('settings.common.reset') }}
            </el-button>
            <el-button
              type="primary"
              :loading="saving"
              :disabled="loading || conflict || !dirty"
              @click="handleSave"
            >
              {{ saving ? t('settings.common.saving') : t('settings.common.save') }}
            </el-button>
          </div>
        </footer>
      </article>
    </div>

    <legal-doc-dialog
      v-model="previewVisible"
      :document="previewDocument"
      :fallback-title="previewFallbackTitle"
      preview
    />
  </page-container>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { onBeforeRouteLeave } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { Refresh, View } from '@element-plus/icons-vue';
import { ElForm, type FormRules } from 'element-plus';
import { BladeBusinessError } from '@/axios';
import {
  SETTINGS_CENTER_ERROR_CODES,
  SETTINGS_CENTER_PERMISSIONS,
  getSettingDoc,
  updateSettingDoc,
  type LegalDocumentItem,
  type LegalSettingDoc,
  type SettingReadMode,
} from '@/api/system/settingsCenter';
import InlineHint from '@/components/inline-hint/main.vue';
import LegalDocDialog from '@/components/legal-doc-dialog/main.vue';
import PageContainer from '@/components/page-container/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { useFormDirty } from '@/composables/useFormDirty';
import {
  createDefaultLegalSettingDoc,
  isSafeLegalUrl,
  useSiteConfigStore,
} from '@/store/siteConfig';
import { useUserStore } from '@/store/user';
import { confirmAction, showErrorMessage, showSuccessMessage } from '@/utils/feedback';
import { getAuthSession, isSessionCurrent } from '@/utils/session';

type LegalSectionTab = 'policy' | 'terms' | 'privacy';
type LegalDocTab = 'terms' | 'privacy';
type ValidationCallback = (error?: Error) => void;

interface SessionSnapshot {
  tenantId: string | undefined;
  userId: string | undefined;
  sessionGeneration: string | undefined;
  authGeneration: string | undefined;
}

const MAX_TITLE_LENGTH = 80;
const MAX_VERSION_LENGTH = 32;
const MAX_CONTENT_LENGTH = 20000;
const DANGEROUS_MARKDOWN_REGEX =
  /<\s*\/?\s*(script|iframe|object|embed|svg)\b|<\s*[a-z][^>]*\bon[a-z]+\s*=|javascript\s*:|vbscript\s*:|data\s*:\s*text\/html/i;

const cloneLegalDoc = (doc?: Partial<LegalSettingDoc> | null): LegalSettingDoc => {
  const defaults = createDefaultLegalSettingDoc();
  const normalizeItem = (item?: Partial<LegalDocumentItem> | null): LegalDocumentItem => ({
    mode: item?.mode === 'url' ? 'url' : 'markdown',
    title: typeof item?.title === 'string' ? item.title : '',
    version: typeof item?.version === 'string' ? item.version : '',
    url: typeof item?.url === 'string' ? item.url : '',
    content: typeof item?.content === 'string' ? item.content : '',
  });
  return {
    showLinks: typeof doc?.showLinks === 'boolean' ? doc.showLinks : defaults.showLinks,
    requireCheckboxOnRegister:
      typeof doc?.requireCheckboxOnRegister === 'boolean'
        ? doc.requireCheckboxOnRegister
        : defaults.requireCheckboxOnRegister,
    showLoginImplicitNotice:
      typeof doc?.showLoginImplicitNotice === 'boolean'
        ? doc.showLoginImplicitNotice
        : defaults.showLoginImplicitNotice,
    terms: normalizeItem(doc?.terms),
    privacy: normalizeItem(doc?.privacy),
  };
};

const { t } = useI18n();
const userStore = useUserStore();
const siteConfigStore = useSiteConfigStore();

const formRef = ref<InstanceType<typeof ElForm>>();
const form = ref<LegalSettingDoc>(cloneLegalDoc());
const baseline = ref<LegalSettingDoc>(cloneLegalDoc());
const activeTab = ref<LegalSectionTab>('policy');
const loaded = ref(false);
const loading = ref(false);
const saving = ref(false);
const forbidden = ref(false);
const conflict = ref(false);
const loadError = ref('');
const version = ref(0);
const previewVisible = ref(false);

let readController: AbortController | undefined;
let writeController: AbortController | undefined;
let loadSeq = 0;

const canView = computed(
  () => userStore.permission[SETTINGS_CENTER_PERMISSIONS.legalView] === true
);
const canEdit = computed(
  () => userStore.permission[SETTINGS_CENTER_PERMISSIONS.legalEdit] === true
);
const isReadOnly = computed(() => canView.value && !canEdit.value);
const formDisabled = computed(() => isReadOnly.value || saving.value || conflict.value);
const tenantLabel = computed(() => userStore.tenantId || userStore.userInfo?.tenantId || '—');

const isDocItemDifferent = (a: LegalDocumentItem, b: LegalDocumentItem) =>
  a.mode !== b.mode ||
  a.title !== b.title ||
  a.version !== b.version ||
  a.url !== b.url ||
  a.content !== b.content;

const policyDirty = computed(
  () =>
    loaded.value &&
    canEdit.value &&
    (form.value.showLinks !== baseline.value.showLinks ||
      form.value.requireCheckboxOnRegister !== baseline.value.requireCheckboxOnRegister ||
      form.value.showLoginImplicitNotice !== baseline.value.showLoginImplicitNotice)
);
const termsDirty = computed(
  () => loaded.value && canEdit.value && isDocItemDifferent(form.value.terms, baseline.value.terms)
);
const privacyDirty = computed(
  () =>
    loaded.value && canEdit.value && isDocItemDifferent(form.value.privacy, baseline.value.privacy)
);

const tabItems = computed<Array<{ key: LegalSectionTab; label: string; dirty: boolean }>>(() => [
  { key: 'policy', label: t('settings.legal.policyTab'), dirty: policyDirty.value },
  { key: 'terms', label: t('settings.legal.termsTab'), dirty: termsDirty.value },
  { key: 'privacy', label: t('settings.legal.privacyTab'), dirty: privacyDirty.value },
]);

const activeDocTab = computed<LegalDocTab>(() =>
  activeTab.value === 'privacy' ? 'privacy' : 'terms'
);

const activeDoc = computed<LegalDocumentItem>(() => form.value[activeDocTab.value]);

const previewDocument = computed<LegalDocumentItem>(() => ({ ...activeDoc.value }));
const previewFallbackTitle = computed(() =>
  activeDocTab.value === 'terms' ? t('settings.legal.termsTab') : t('settings.legal.privacyTab')
);

const { dirty, markClean, reset } = useFormDirty(form, {
  enabled: () => loaded.value && canEdit.value,
});

const validateDocItem = (doc: LegalDocumentItem): string | null => {
  const title = doc.title.trim();
  if (form.value.showLinks && !title) {
    return t('settings.legal.validation.titleRequired');
  }
  if (title.length > MAX_TITLE_LENGTH) {
    return t('settings.legal.validation.titleMaxLength');
  }
  if (doc.version.trim().length > MAX_VERSION_LENGTH) {
    return t('settings.legal.validation.versionMaxLength');
  }
  if (doc.mode === 'url') {
    const trimmedUrl = doc.url.trim();
    if (!trimmedUrl || !isSafeLegalUrl(trimmedUrl)) {
      return t('settings.legal.validation.httpsUrlRequired');
    }
  } else {
    if (form.value.showLinks && !doc.content.trim()) {
      return t('settings.legal.validation.contentRequired');
    }
    if (doc.content.length > MAX_CONTENT_LENGTH) {
      return t('settings.legal.validation.contentMaxLength');
    }
    if (doc.content && DANGEROUS_MARKDOWN_REGEX.test(doc.content)) {
      return t('settings.legal.validation.dangerousContent');
    }
  }
  return null;
};

const createDocRules = (tab: LegalDocTab): FormRules => ({
  [`${tab}.title`]: [
    {
      validator: (_rule, _value, callback: ValidationCallback) => {
        const title = form.value[tab].title.trim();
        if (form.value.showLinks && !title) {
          callback(new Error(t('settings.legal.validation.titleRequired')));
          return;
        }
        if (title.length > MAX_TITLE_LENGTH) {
          callback(new Error(t('settings.legal.validation.titleMaxLength')));
          return;
        }
        callback();
      },
      trigger: 'blur',
    },
  ],
  [`${tab}.version`]: [
    {
      validator: (_rule, _value, callback: ValidationCallback) => {
        if (form.value[tab].version.trim().length > MAX_VERSION_LENGTH) {
          callback(new Error(t('settings.legal.validation.versionMaxLength')));
          return;
        }
        callback();
      },
      trigger: 'blur',
    },
  ],
  [`${tab}.url`]: [
    {
      validator: (_rule, _value, callback: ValidationCallback) => {
        const doc = form.value[tab];
        if (doc.mode !== 'url') {
          callback();
          return;
        }
        const trimmed = doc.url.trim();
        if (!trimmed || !isSafeLegalUrl(trimmed)) {
          callback(new Error(t('settings.legal.validation.httpsUrlRequired')));
          return;
        }
        callback();
      },
      trigger: 'blur',
    },
  ],
  [`${tab}.content`]: [
    {
      validator: (_rule, _value, callback: ValidationCallback) => {
        const doc = form.value[tab];
        if (doc.mode !== 'markdown') {
          callback();
          return;
        }
        if (form.value.showLinks && !doc.content.trim()) {
          callback(new Error(t('settings.legal.validation.contentRequired')));
          return;
        }
        if (doc.content.length > MAX_CONTENT_LENGTH) {
          callback(new Error(t('settings.legal.validation.contentMaxLength')));
          return;
        }
        if (doc.content && DANGEROUS_MARKDOWN_REGEX.test(doc.content)) {
          callback(new Error(t('settings.legal.validation.dangerousContent')));
          return;
        }
        callback();
      },
      trigger: 'blur',
    },
  ],
});

const formRules = computed<FormRules>(() => ({
  ...createDocRules('terms'),
  ...createDocRules('privacy'),
}));

const sanitizeForSubmit = (doc: LegalSettingDoc): LegalSettingDoc => {
  const cleanItem = (item: LegalDocumentItem): LegalDocumentItem => {
    const mode = item.mode === 'url' ? 'url' : 'markdown';
    return {
      mode,
      title: item.title.trim(),
      version: item.version.trim(),
      url: mode === 'url' ? item.url.trim() : '',
      content: mode === 'markdown' ? item.content : '',
    };
  };
  return {
    showLinks: Boolean(doc.showLinks),
    requireCheckboxOnRegister: Boolean(doc.requireCheckboxOnRegister),
    showLoginImplicitNotice: Boolean(doc.showLoginImplicitNotice),
    terms: cleanItem(doc.terms),
    privacy: cleanItem(doc.privacy),
  };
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
  ++loadSeq;
  loaded.value = false;
  loading.value = false;
  saving.value = false;
  forbidden.value = false;
  conflict.value = false;
  loadError.value = '';
  version.value = 0;
  const fresh = cloneLegalDoc();
  form.value = fresh;
  baseline.value = cloneLegalDoc(fresh);
  markClean(fresh);
};

const load = async (mode: SettingReadMode = 'cached'): Promise<boolean> => {
  if (!canView.value || saving.value) return false;
  const sessionSnap = captureSessionContext();
  readController?.abort();
  const controller = new AbortController();
  readController = controller;
  const seq = ++loadSeq;
  loading.value = true;
  loadError.value = '';
  forbidden.value = false;

  try {
    const record = await getSettingDoc('legal', { mode, signal: controller.signal });
    if (
      seq !== loadSeq ||
      controller.signal.aborted ||
      !isSessionContextCurrent(sessionSnap)
    ) {
      return false;
    }
    const nextDoc = cloneLegalDoc(record.payload);
    form.value = nextDoc;
    baseline.value = cloneLegalDoc(nextDoc);
    version.value = record.version;
    loaded.value = true;
    conflict.value = false;
    markClean(nextDoc);
    await nextTick();
    formRef.value?.clearValidate();
    return true;
  } catch (error) {
    if (
      seq !== loadSeq ||
      controller.signal.aborted ||
      !isSessionContextCurrent(sessionSnap)
    ) {
      return false;
    }
    if (error instanceof BladeBusinessError && error.code === 403) {
      loaded.value = true;
      forbidden.value = true;
      return false;
    }
    const message =
      error instanceof BladeBusinessError ? error.message : t('settings.common.loadFailed');
    loadError.value = message;
    if (loaded.value) {
      showErrorMessage(message);
    }
    return false;
  } finally {
    if (readController === controller) {
      readController = undefined;
    }
    if (seq === loadSeq) {
      loading.value = false;
    }
  }
};

const handleRefresh = async () => {
  if (dirty.value && canEdit.value) {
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
  await load('cached');
};

const reloadAuthoritative = () => {
  void load('authoritative');
};

const handleReset = () => {
  if (loading.value || saving.value) return;
  reset();
  conflict.value = false;
  void nextTick(() => formRef.value?.clearValidate());
};

const openPreview = () => {
  previewVisible.value = true;
};

const handleSave = async (): Promise<boolean> => {
  if (!canEdit.value || loading.value || saving.value || conflict.value || !dirty.value) {
    return false;
  }

  const tabsToValidate: LegalDocTab[] =
    activeDocTab.value === 'terms' ? ['terms', 'privacy'] : ['privacy', 'terms'];
  for (const tab of tabsToValidate) {
    const tabError = validateDocItem(form.value[tab]);
    if (tabError) {
      if (activeTab.value !== tab) {
        activeTab.value = tab;
        await nextTick();
      }
      if (formRef.value) {
        await formRef.value.validate().catch(() => false);
      }
      showErrorMessage(tabError);
      return false;
    }
  }

  if (formRef.value) {
    const valid = await formRef.value.validate().catch(() => false);
    if (!valid) return false;
  }

  const sessionSnap = captureSessionContext();
  writeController?.abort();
  const controller = new AbortController();
  writeController = controller;
  saving.value = true;
  try {
    const payload = sanitizeForSubmit(form.value);
    const saved = await updateSettingDoc(
      'legal',
      {
        expectedVersion: version.value,
        payload,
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
    const nextDoc = cloneLegalDoc(saved.payload);
    form.value = nextDoc;
    baseline.value = cloneLegalDoc(nextDoc);
    version.value = saved.version;
    conflict.value = false;
    markClean(nextDoc);
    void siteConfigStore.refreshSiteConfig(userStore.tenantId || undefined);
    showSuccessMessage(t('settings.legal.saveSuccess'));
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
      conflict.value = true;
      return false;
    }
    showErrorMessage(
      error instanceof BladeBusinessError ? error.message : t('settings.common.saveFailed')
    );
    return false;
  } finally {
    if (writeController === controller) {
      writeController = undefined;
      saving.value = false;
    }
  }
};

const handleBeforeUnload = (event: BeforeUnloadEvent) => {
  if (!dirty.value || !canEdit.value) return;
  event.preventDefault();
  event.returnValue = '';
};

onBeforeRouteLeave(async () => {
  if (!dirty.value || !canEdit.value) return true;
  return await confirmAction({
    title: t('settings.common.unsavedTitle'),
    message: t('settings.common.unsavedMessage'),
    type: 'warning',
    danger: true,
    confirmText: t('settings.common.discardAndLeave'),
    cancelText: t('settings.common.stayOnPage'),
  });
});

watch(
  [
    canView,
    () => userStore.tenantId,
    () => userStore.userInfo?.userId,
    () => userStore.sessionGeneration,
  ],
  () => {
    clearState();
    if (canView.value) {
      void load('cached');
    }
  },
  { immediate: true, flush: 'sync' }
);

watch(activeTab, () => {
  void nextTick(() => formRef.value?.clearValidate());
});

onMounted(() => {
  if (typeof window !== 'undefined') {
    window.addEventListener('beforeunload', handleBeforeUnload);
  }
});

onBeforeUnmount(() => {
  if (typeof window !== 'undefined') {
    window.removeEventListener('beforeunload', handleBeforeUnload);
  }
  clearState();
});

defineExpose({
  form,
  activeTab,
  activeDocTab,
  version,
  dirty,
  loaded,
  loading,
  saving,
  forbidden,
  conflict,
  loadError,
  load,
  handleSave,
  handleReset,
  handleRefresh,
});
</script>

<style scoped lang="scss">
.settings-legal-page {
  width: 100%;
  min-width: 0;
}

.settings-legal-status {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.settings-legal-tab-label {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);
}

.settings-legal-body {
  width: 100%;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-4);
}

.settings-legal-card {
  display: flex;
  flex-direction: column;
  min-width: 0;
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
  overflow: hidden;
}

.settings-legal-card--padded {
  padding: var(--saber-space-6);
}

.settings-legal-card__header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
  padding: var(--saber-space-4) var(--saber-space-6);
  border-bottom: 1px solid var(--saber-border);
}

.settings-legal-card__heading {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: var(--saber-space-1);
  min-width: 0;
}

.settings-legal-card__title {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-md);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.settings-legal-card__desc {
  margin: 0;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

.settings-legal-card__body {
  padding: var(--saber-space-6);
}

.settings-legal-switches {
  display: flex;
  flex-direction: column;
}

.settings-legal-switch-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--saber-space-4);
  padding: var(--saber-space-4) var(--saber-space-6);
}

.settings-legal-switch-row + .settings-legal-switch-row {
  border-top: 1px solid var(--saber-border);
}

.settings-legal-switch-row__copy {
  min-width: 0;
  flex: 1 1 auto;
}

.settings-legal-switch-row__title {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-base);
  font-weight: 500;
  line-height: var(--saber-line-height-tight);
}

.settings-legal-switch-row__desc {
  margin: var(--saber-space-1) 0 0;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

.settings-legal-doc-form {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-4);
  min-width: 0;
}

.settings-legal-meta-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--saber-space-4);
  align-items: start;
}

.settings-legal-field-stack {
  width: 100%;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-2);
}

.settings-legal-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
  padding: var(--saber-space-4) var(--saber-space-6);
  border-top: 1px solid var(--saber-border);
  background: var(--saber-surface-muted);
}

.settings-legal-footer__info {
  flex: 1 1 auto;
  min-width: 0;
}

.settings-legal-footer__dirty {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
}

.settings-legal-footer__dirty-title {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.settings-legal-footer__dirty-hint {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-tight);
}

.settings-legal-footer__actions {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  gap: var(--saber-space-2);
}

@media (max-width: 960px) {
  .settings-legal-meta-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 767px) {
  .settings-legal-card--padded,
  .settings-legal-card__header,
  .settings-legal-card__body,
  .settings-legal-switch-row {
    padding: var(--saber-space-4);
  }

  .settings-legal-footer {
    padding: var(--saber-space-3) var(--saber-space-4);
  }
}
</style>
