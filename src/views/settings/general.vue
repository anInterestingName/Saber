<template>
  <page-container
    class="settings-general-page"
    layout="content"
    :title="t('settings.general.title')"
    :description="t('settings.general.description')"
    :show-breadcrumb="false"
  >
    <template v-if="canView && !forbidden" #status>
      <div class="settings-general-status">
        <el-tag type="info" effect="plain" class="saber-mono">
          {{ t('settings.common.tenantBadge', { tenant: tenantLabel }) }}
        </el-tag>
        <status-tag v-if="dirty" tone="warning" :label="t('settings.common.unsavedBadge')" />
        <status-tag
          v-else-if="loaded && !loadError"
          tone="success"
          :label="t('settings.common.syncedBadge')"
        />
        <status-tag
          v-if="!canEdit"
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

    <el-result
      v-if="!canView || forbidden"
      icon="warning"
      :title="t('settings.common.noPermissionTitle')"
      :sub-title="t('settings.common.noPermissionDesc')"
    />

    <div v-else class="settings-general-body">
      <inline-hint
        v-if="!canEdit && loaded"
        tone="neutral"
        :text="t('settings.common.readOnlyHint')"
      />

      <div v-if="loading && !record" class="settings-general-card settings-general-card--padded">
        <el-skeleton :rows="8" animated />
      </div>

      <div v-else-if="loadError && !record" class="settings-general-card">
        <el-result status="error" :title="loadError" :sub-title="t('common.loadFailedHint')">
          <template #extra>
            <el-button type="primary" :loading="loading" @click="loadDoc('cached')">
              {{ t('common.reload') }}
            </el-button>
          </template>
        </el-result>
      </div>

      <el-form
        v-else
        ref="formRef"
        v-loading="loading && Boolean(record)"
        :model="form"
        :rules="rules"
        label-position="top"
        autocomplete="off"
        :disabled="formDisabled"
        class="settings-general-sections"
      >
        <!-- 卡片 1：站点品牌与登录引导（左表单 + 右实时预览） -->
        <article class="settings-general-card">
          <header class="settings-general-card__header">
            <div class="settings-general-card__heading">
              <h2 class="settings-general-card__title">
                {{ t('settings.general.brandSectionTitle') }}
              </h2>
              <p class="settings-general-card__desc">
                {{ t('settings.general.brandSectionDesc') }}
              </p>
            </div>
          </header>

          <div class="settings-general-card__body">
            <div class="settings-general-brand-layout">
              <div class="settings-general-brand-fields">
                <el-form-item :label="t('settings.general.siteName')" prop="siteName">
                  <el-input
                    v-model="form.siteName"
                    maxlength="40"
                    show-word-limit
                    :placeholder="t('settings.general.siteNamePlaceholder')"
                  />
                </el-form-item>

                <el-form-item :label="t('settings.general.supportEmail')" prop="supportEmail">
                  <el-input
                    v-model.trim="form.supportEmail"
                    maxlength="254"
                    clearable
                    :placeholder="t('settings.general.supportEmailPlaceholder')"
                  />
                </el-form-item>

                <el-form-item
                  :label="t('settings.general.loginHeadline')"
                  prop="loginHeadline"
                  class="settings-general-field--full"
                >
                  <el-input
                    v-model="form.loginHeadline"
                    maxlength="80"
                    show-word-limit
                    :placeholder="t('settings.general.loginHeadlinePlaceholder')"
                  />
                </el-form-item>

                <el-form-item
                  :label="t('settings.general.loginSubtitle')"
                  prop="loginSubtitle"
                  class="settings-general-field--full"
                >
                  <el-input
                    v-model="form.loginSubtitle"
                    maxlength="160"
                    show-word-limit
                    clearable
                    :placeholder="t('settings.general.loginSubtitlePlaceholder')"
                  />
                </el-form-item>

                <el-form-item
                  :label="t('settings.general.logoUrl')"
                  prop="logoUrl"
                  class="settings-general-field--full"
                >
                  <div class="settings-general-logo-field">
                    <el-input
                      v-model.trim="form.logoUrl"
                      class="saber-mono"
                      maxlength="512"
                      clearable
                      :placeholder="t('settings.general.logoUrlPlaceholder')"
                    />
                    <p class="settings-general-field-hint">{{ t('settings.general.logoUrlHint') }}</p>
                    <div
                      v-if="safeLogoPreviewUrl && !logoLoadFailed"
                      class="settings-general-logo-preview"
                    >
                      <img
                        :src="safeLogoPreviewUrl"
                        :alt="t('settings.general.logoUrl')"
                        referrerpolicy="no-referrer"
                        class="settings-general-logo-preview__img"
                        @load="logoLoadFailed = false"
                        @error="logoLoadFailed = true"
                      />
                    </div>
                  </div>
                </el-form-item>
              </div>

              <aside
                class="settings-login-preview"
                :class="[
                  `settings-login-preview--${activePreviewMode}`,
                  { 'is-bright-accent': isActiveAccentBright },
                ]"
                :style="{ '--preview-accent': activePreviewAccentColor }"
                :aria-label="t('settings.general.previewHeader')"
              >
                <div class="settings-login-preview__bar">
                  <span>{{ t('settings.general.previewHeader') }}</span>
                  <span class="saber-mono">{{ activePreviewMode }} · {{ form.appearance.layout }}</span>
                </div>
                <div class="settings-login-preview__stage">
                  <div class="settings-login-preview__card">
                    <div class="settings-login-preview__brand">
                      <img
                        v-if="safeLogoPreviewUrl && !logoLoadFailed"
                        :src="safeLogoPreviewUrl"
                        :alt="form.siteName || t('settings.general.previewDefaultSite')"
                        referrerpolicy="no-referrer"
                        class="settings-login-preview__logo-img"
                      />
                      <span v-else class="settings-login-preview__mark">{{ previewSiteInitial }}</span>
                      <span class="settings-login-preview__site">
                        {{ form.siteName.trim() || t('settings.general.previewDefaultSite') }}
                      </span>
                    </div>
                    <div class="settings-login-preview__copy">
                      <div class="settings-login-preview__headline">
                        {{ form.loginHeadline.trim() || t('settings.general.previewDefaultHeadline') }}
                      </div>
                      <div class="settings-login-preview__subtitle">
                        {{ form.loginSubtitle.trim() || t('settings.general.previewDefaultSubtitle') }}
                      </div>
                    </div>
                    <div class="settings-login-preview__fields">
                      <div class="settings-login-preview__input saber-mono">
                        {{ t('settings.general.previewSampleAccount') }}
                      </div>
                      <div class="settings-login-preview__submit">
                        {{ t('settings.general.previewSubmitLabel') }}
                      </div>
                    </div>
                  </div>
                  <div v-if="form.copyright.trim()" class="settings-login-preview__footer">
                    {{ form.copyright.trim() }}
                  </div>
                </div>
              </aside>
            </div>
          </div>
        </article>

        <!-- 卡片 2：默认外观与布局 -->
        <article class="settings-general-card">
          <header class="settings-general-card__header">
            <div class="settings-general-card__heading">
              <h2 class="settings-general-card__title">
                {{ t('settings.general.appearanceSectionTitle') }}
              </h2>
              <p class="settings-general-card__desc">
                {{ t('settings.general.appearancePrecedenceHint') }}
              </p>
            </div>
          </header>

          <div class="settings-general-card__body settings-general-card__body--stack">
            <div class="appearance-grid">
              <!-- 默认主题 -->
              <div class="appearance-block">
                <span class="appearance-block__label">{{ t('settings.general.theme') }}</span>
                <div class="appearance-choices">
                  <button
                    v-for="item in themeOptions"
                    :key="item.value"
                    type="button"
                    class="appearance-choice"
                    :class="{ 'is-active': form.appearance.theme === item.value }"
                    :aria-label="item.label"
                    :aria-pressed="form.appearance.theme === item.value"
                    :disabled="formDisabled"
                    @click="setAppearanceTheme(item.value)"
                  >
                    <span
                      class="appearance-theme-preview"
                      :class="`appearance-theme-preview--${item.value}`"
                    >
                      <i class="appearance-theme-sidebar" />
                      <i class="appearance-theme-header" />
                      <i class="appearance-theme-content" />
                      <el-icon
                        v-if="form.appearance.theme === item.value"
                        class="appearance-choice__check"
                      >
                        <Check />
                      </el-icon>
                    </span>
                    <span class="appearance-choice__label">{{ item.label }}</span>
                  </button>
                </div>
              </div>

              <!-- 默认导航布局 -->
              <div class="appearance-block">
                <span class="appearance-block__label">{{ t('settings.general.layout') }}</span>
                <div class="appearance-choices">
                  <button
                    v-for="item in layoutOptions"
                    :key="item.value"
                    type="button"
                    class="appearance-choice"
                    :class="{ 'is-active': form.appearance.layout === item.value }"
                    :aria-label="item.label"
                    :aria-pressed="form.appearance.layout === item.value"
                    :disabled="formDisabled"
                    @click="setAppearanceLayout(item.value)"
                  >
                    <span
                      class="appearance-layout-preview"
                      :class="`appearance-layout-preview--${item.value}`"
                    >
                      <i class="appearance-layout-header" />
                      <i class="appearance-layout-sidebar" />
                      <i class="appearance-layout-content" />
                      <el-icon
                        v-if="form.appearance.layout === item.value"
                        class="appearance-choice__check"
                      >
                        <Check />
                      </el-icon>
                    </span>
                    <span class="appearance-choice__label">{{ item.label }}</span>
                  </button>
                </div>
              </div>
            </div>

            <!-- 7 组预设品牌主色 -->
            <div class="appearance-block">
              <span class="appearance-block__label">{{ t('settings.general.colorPrimary') }}</span>
              <div class="appearance-swatches">
                <el-tooltip
                  v-for="item in primaryColorOptions"
                  :key="item.value"
                  :content="t(item.labelKey)"
                  placement="top"
                >
                  <button
                    type="button"
                    class="appearance-swatch"
                    :class="{
                      'is-active': isPrimaryColorActive(item),
                      'is-bright-swatch': isBrightPreviewSwatch(item),
                    }"
                    :style="{
                      '--swatch-color': resolvePresetPreviewColor(item, form.appearance.theme),
                    }"
                    :aria-label="t(item.labelKey)"
                    :aria-pressed="isPrimaryColorActive(item)"
                    :disabled="formDisabled"
                    @click="setAppearancePrimaryColor(item.value)"
                  >
                    <el-icon v-if="isPrimaryColorActive(item)"><Check /></el-icon>
                  </button>
                </el-tooltip>
              </div>
            </div>

            <!-- 内容宽度与侧栏色调 -->
            <div class="appearance-segments">
              <div class="appearance-block">
                <span class="appearance-block__label">
                  {{ t('settings.general.contentWidth') }}
                </span>
                <el-segmented
                  :model-value="form.appearance.contentWidth"
                  :options="contentWidthOptions"
                  :disabled="formDisabled"
                  block
                  @change="setAppearanceContentWidth"
                />
              </div>

              <div class="appearance-block">
                <span class="appearance-block__label">
                  {{ t('settings.general.sidebarTheme') }}
                </span>
                <el-segmented
                  :model-value="form.appearance.sidebarTheme"
                  :options="sidebarThemeOptions"
                  :disabled="formDisabled || form.appearance.layout === 'top'"
                  block
                  @change="setAppearanceSidebarTheme"
                />
              </div>
            </div>

            <!-- 界面默认项（3 列横向并排） -->
            <div class="appearance-block">
              <span class="appearance-block__label">
                {{ t('settings.general.displayOptions') }}
              </span>
              <div class="appearance-switches">
                <div class="appearance-switch-row">
                  <span class="appearance-switch-row__label">
                    {{ t('settings.general.showTabs') }}
                  </span>
                  <el-switch
                    v-model="form.appearance.tag"
                    :aria-label="t('settings.general.showTabs')"
                    :disabled="formDisabled"
                  />
                </div>
                <div class="appearance-switch-row">
                  <span class="appearance-switch-row__label">
                    {{ t('settings.general.showCollapse') }}
                  </span>
                  <el-switch
                    v-model="form.appearance.collapse"
                    :aria-label="t('settings.general.showCollapse')"
                    :disabled="formDisabled"
                  />
                </div>
                <div class="appearance-switch-row">
                  <span class="appearance-switch-row__label">
                    {{ t('settings.general.showSearch') }}
                  </span>
                  <el-switch
                    v-model="form.appearance.search"
                    :aria-label="t('settings.general.showSearch')"
                    :disabled="formDisabled"
                  />
                </div>
              </div>
            </div>
          </div>
        </article>

        <!-- 卡片 3：页脚版权与备案 -->
        <article class="settings-general-card">
          <header class="settings-general-card__header">
            <div class="settings-general-card__heading">
              <h2 class="settings-general-card__title">
                {{ t('settings.general.footerSectionTitle') }}
              </h2>
              <p class="settings-general-card__desc">
                {{ t('settings.general.footerSectionDesc') }}
              </p>
            </div>
          </header>

          <div class="settings-general-card__body">
            <div class="settings-general-footer-grid">
              <el-form-item :label="t('settings.general.copyright')" prop="copyright">
                <el-input
                  v-model="form.copyright"
                  maxlength="120"
                  show-word-limit
                  :placeholder="t('settings.general.copyrightPlaceholder')"
                />
              </el-form-item>

              <el-form-item :label="t('settings.general.icpNumber')" prop="icpNumber">
                <el-input
                  v-model.trim="form.icpNumber"
                  maxlength="64"
                  clearable
                  :placeholder="t('settings.general.icpNumberPlaceholder')"
                />
              </el-form-item>

              <el-form-item :label="t('settings.general.icpUrl')" prop="icpUrl">
                <el-input
                  v-model.trim="form.icpUrl"
                  class="saber-mono"
                  maxlength="512"
                  clearable
                  :placeholder="t('settings.general.icpUrlPlaceholder')"
                />
              </el-form-item>
            </div>
          </div>
        </article>

        <!-- 单一吸底保存栏 -->
        <footer
          v-if="canEdit && (dirty || conflictDetected)"
          class="settings-general-footer settings-general-footer--sticky"
        >
          <div class="settings-general-footer__info">
            <inline-hint
              v-if="conflictDetected"
              tone="danger"
              compact
              :text="t('settings.common.conflictHint')"
              :action-text="t('settings.common.reloadLatest')"
              :action-loading="loading"
              :action-disabled="loading || saving"
              @action="loadDoc('authoritative')"
            />
            <div v-else class="settings-general-footer__dirty" role="status">
              <strong class="settings-general-footer__dirty-title">
                {{ t('settings.common.dirtyBarTitle') }}
              </strong>
              <span class="settings-general-footer__dirty-hint">
                {{ t('settings.common.dirtyBarHint') }}
              </span>
            </div>
          </div>

          <div class="settings-general-footer__actions">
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
      </el-form>
    </div>
  </page-container>
</template>

<script setup lang="ts">
import { computed, onMounted, onScopeDispose, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { onBeforeRouteLeave } from 'vue-router';
import { Check, Refresh } from '@element-plus/icons-vue';
import type { FormInstance, FormRules } from 'element-plus';
import { BladeBusinessError } from '@/axios';
import {
  getSettingDoc,
  SETTINGS_CENTER_ERROR_CODES,
  SETTINGS_CENTER_PERMISSIONS,
  updateSettingDoc,
  type GeneralSettingDoc,
  type SettingDocRecord,
  type SettingReadMode,
  type TenantAppearanceSetting,
} from '@/api/system/settingsCenter';
import InlineHint from '@/components/inline-hint/main.vue';
import PageContainer from '@/components/page-container/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { useFormDirty } from '@/composables/useFormDirty';
import {
  createDefaultAppearanceSetting,
  isSafeHttpUrl,
  useSiteConfigStore,
} from '@/store/siteConfig';
import { useUserStore } from '@/store/user';
import type { ContentWidthMode, LayoutMode, SidebarThemeMode, ThemeMode } from '@/types/setting';
import { confirmAction, showErrorMessage, showSuccessMessage } from '@/utils/feedback';
import { getAuthSession, isSessionCurrent } from '@/utils/session';
import {
  normalizePrimaryColor,
  primaryColorOptions,
  resolvePresetPreviewColor,
  resolveThemeMode,
  type PrimaryColorOption,
} from '@/utils/theme';
import { validateEmail } from '@/utils/validate';

interface SessionSnapshot {
  tenantId: string | undefined;
  userId: string | undefined;
  sessionGeneration: string | undefined;
  authGeneration: string | undefined;
}

const isThemeMode = (value: string | undefined): value is ThemeMode =>
  value === 'light' || value === 'dark' || value === 'system';

const isSidebarThemeMode = (value: string | undefined): value is SidebarThemeMode =>
  value === 'auto' || value === 'dark';

const isLayoutMode = (value: string | undefined): value is LayoutMode =>
  value === 'side' || value === 'top' || value === 'mix';

const isContentWidthMode = (value: string | undefined): value is ContentWidthMode =>
  value === 'fluid' || value === 'fixed';

const createDefaultGeneralDoc = (): GeneralSettingDoc => ({
  siteName: '',
  loginHeadline: '',
  loginSubtitle: '',
  logoUrl: '',
  supportEmail: '',
  copyright: '',
  icpNumber: '',
  icpUrl: '',
  appearance: createDefaultAppearanceSetting(),
});

const normalizeAppearance = (
  input?: Partial<TenantAppearanceSetting> | null
): TenantAppearanceSetting => {
  const fallback = createDefaultAppearanceSetting();
  if (!input) return fallback;
  return {
    theme: isThemeMode(input.theme) ? input.theme : fallback.theme,
    colorPrimary: normalizePrimaryColor(input.colorPrimary ?? fallback.colorPrimary),
    sidebarTheme: isSidebarThemeMode(input.sidebarTheme)
      ? input.sidebarTheme
      : fallback.sidebarTheme,
    layout: isLayoutMode(input.layout) ? input.layout : fallback.layout,
    contentWidth: isContentWidthMode(input.contentWidth)
      ? input.contentWidth
      : fallback.contentWidth,
    tag: typeof input.tag === 'boolean' ? input.tag : fallback.tag,
    collapse: typeof input.collapse === 'boolean' ? input.collapse : fallback.collapse,
    search: typeof input.search === 'boolean' ? input.search : fallback.search,
  };
};

const normalizeGeneralDoc = (input?: Partial<GeneralSettingDoc> | null): GeneralSettingDoc => ({
  siteName: typeof input?.siteName === 'string' ? input.siteName : '',
  loginHeadline: typeof input?.loginHeadline === 'string' ? input.loginHeadline : '',
  loginSubtitle: typeof input?.loginSubtitle === 'string' ? input.loginSubtitle : '',
  logoUrl: typeof input?.logoUrl === 'string' ? input.logoUrl : '',
  supportEmail: typeof input?.supportEmail === 'string' ? input.supportEmail : '',
  copyright: typeof input?.copyright === 'string' ? input.copyright : '',
  icpNumber: typeof input?.icpNumber === 'string' ? input.icpNumber : '',
  icpUrl: typeof input?.icpUrl === 'string' ? input.icpUrl : '',
  appearance: normalizeAppearance(input?.appearance),
});

const { t } = useI18n();
const userStore = useUserStore();
const siteConfigStore = useSiteConfigStore();

const canView = computed(
  () => userStore.permission[SETTINGS_CENTER_PERMISSIONS.generalView] === true
);
const canEdit = computed(
  () => userStore.permission[SETTINGS_CENTER_PERMISSIONS.generalEdit] === true
);
const tenantLabel = computed(() => userStore.tenantId || userStore.userInfo?.tenantId || '—');

const formRef = ref<FormInstance>();
const form = ref<GeneralSettingDoc>(createDefaultGeneralDoc());
const record = ref<SettingDocRecord<'general'> | null>(null);
const loaded = ref(false);
const loading = ref(false);
const saving = ref(false);
const forbidden = ref(false);
const loadError = ref('');
const conflictDetected = ref(false);
const logoLoadFailed = ref(false);

let readController: AbortController | undefined;
let writeController: AbortController | undefined;

const { dirty, markClean, reset: resetDirty } = useFormDirty(form, {
  enabled: () => canEdit.value && record.value !== null,
});

const formDisabled = computed(() => !canEdit.value || saving.value || conflictDetected.value);

const safeLogoPreviewUrl = computed(() => {
  const raw = form.value.logoUrl.trim();
  return raw && isSafeHttpUrl(raw) ? raw : '';
});

watch(
  () => form.value.logoUrl,
  () => {
    logoLoadFailed.value = false;
  }
);

const themeOptions = computed<Array<{ label: string; value: ThemeMode }>>(() => [
  { label: t('layout.themeLight'), value: 'light' },
  { label: t('layout.themeDark'), value: 'dark' },
  { label: t('layout.themeSystem'), value: 'system' },
]);

const layoutOptions = computed<Array<{ label: string; value: LayoutMode }>>(() => [
  { label: t('settings.general.layoutSide'), value: 'side' },
  { label: t('settings.general.layoutTop'), value: 'top' },
  { label: t('settings.general.layoutMix'), value: 'mix' },
]);

const contentWidthOptions = computed<Array<{ label: string; value: ContentWidthMode }>>(() => [
  { label: t('layout.widthFluid'), value: 'fluid' },
  { label: t('layout.widthFixed'), value: 'fixed' },
]);

const sidebarThemeOptions = computed<Array<{ label: string; value: SidebarThemeMode }>>(() => [
  { label: t('settings.general.sidebarThemeAuto'), value: 'auto' },
  { label: t('settings.general.sidebarThemeDark'), value: 'dark' },
]);

const normalizedColorPrimary = computed(() =>
  normalizePrimaryColor(form.value.appearance.colorPrimary)
);

const isPrimaryColorActive = (item: PrimaryColorOption): boolean =>
  normalizedColorPrimary.value === item.value || normalizedColorPrimary.value === item.darkValue;

const isBrightPreviewSwatch = (item: PrimaryColorOption): boolean =>
  item.labelKey === 'layout.colorGraphite' &&
  resolveThemeMode(form.value.appearance.theme) === 'dark';

const activePreviewMode = computed(() => resolveThemeMode(form.value.appearance.theme));
const activePreviewColorOption = computed(() =>
  primaryColorOptions.find(item => isPrimaryColorActive(item))
);
const activePreviewAccentColor = computed(() => {
  if (activePreviewColorOption.value) {
    return resolvePresetPreviewColor(activePreviewColorOption.value, form.value.appearance.theme);
  }
  return normalizedColorPrimary.value || 'var(--el-color-primary)';
});
const isActiveAccentBright = computed(() =>
  Boolean(activePreviewColorOption.value && isBrightPreviewSwatch(activePreviewColorOption.value))
);
const previewSiteInitial = computed(
  () => (form.value.siteName.trim().charAt(0) || 'S').toUpperCase()
);

const setAppearanceTheme = (theme: ThemeMode) => {
  if (formDisabled.value) return;
  form.value.appearance.theme = theme;
};

const setAppearancePrimaryColor = (colorPrimary: string) => {
  if (formDisabled.value) return;
  form.value.appearance.colorPrimary = normalizePrimaryColor(colorPrimary);
};

const setAppearanceLayout = (layout: LayoutMode) => {
  if (formDisabled.value) return;
  form.value.appearance.layout = layout;
};

const setAppearanceContentWidth = (value: string | number | boolean) => {
  if (formDisabled.value) return;
  if (value !== 'fluid' && value !== 'fixed') return;
  form.value.appearance.contentWidth = value;
};

const setAppearanceSidebarTheme = (value: string | number | boolean) => {
  if (formDisabled.value || form.value.appearance.layout === 'top') return;
  if (value !== 'auto' && value !== 'dark') return;
  form.value.appearance.sidebarTheme = value;
};

const CONTROL_CHAR_REGEX = /[\u0000-\u001f\u007f]/;
const normalizeSingleLine = (value: string): string =>
  value
    .replace(/[\r\n\t]+/g, ' ')
    .trim();

const createNoControlCharRule = () => ({
  validator: (_rule: object, value: string, callback: (error?: Error) => void) => {
    if (typeof value === 'string' && CONTROL_CHAR_REGEX.test(value)) {
      callback(new Error(t('settings.general.validation.controlCharForbidden')));
      return;
    }
    callback();
  },
  trigger: ['blur', 'change'],
});

const rules = computed<FormRules<GeneralSettingDoc>>(() => ({
  siteName: [
    {
      required: true,
      whitespace: true,
      message: t('settings.general.validation.siteNameRequired'),
      trigger: 'blur',
    },
    {
      max: 40,
      message: t('settings.general.validation.siteNameMaxLength'),
      trigger: ['blur', 'change'],
    },
    createNoControlCharRule(),
  ],
  loginHeadline: [
    {
      max: 80,
      message: t('settings.general.validation.loginHeadlineMaxLength'),
      trigger: ['blur', 'change'],
    },
    createNoControlCharRule(),
  ],
  loginSubtitle: [
    {
      max: 160,
      message: t('settings.general.validation.loginSubtitleMaxLength'),
      trigger: ['blur', 'change'],
    },
    createNoControlCharRule(),
  ],
  logoUrl: [
    {
      validator: (_rule, value: string, callback) => {
        const trimmed = (value ?? '').trim();
        if (trimmed && !isSafeHttpUrl(trimmed)) {
          callback(new Error(t('settings.general.validation.httpUrlInvalid')));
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
        const trimmed = (value ?? '').trim();
        if (trimmed && !validateEmail(trimmed)) {
          callback(new Error(t('settings.general.validation.supportEmailInvalid')));
          return;
        }
        callback();
      },
      trigger: ['blur', 'change'],
    },
  ],
  copyright: [
    {
      max: 120,
      message: t('settings.general.validation.copyrightMaxLength'),
      trigger: ['blur', 'change'],
    },
    createNoControlCharRule(),
  ],
  icpNumber: [
    {
      max: 64,
      message: t('settings.general.validation.icpNumberMaxLength'),
      trigger: ['blur', 'change'],
    },
    createNoControlCharRule(),
  ],
  icpUrl: [
    {
      validator: (_rule, value: string, callback) => {
        const trimmed = (value ?? '').trim();
        if (trimmed && !isSafeHttpUrl(trimmed)) {
          callback(new Error(t('settings.general.validation.httpUrlInvalid')));
          return;
        }
        callback();
      },
      trigger: ['blur', 'change'],
    },
  ],
}));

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
  const defaults = createDefaultGeneralDoc();
  form.value = defaults;
  markClean(defaults);
  loaded.value = false;
  loading.value = false;
  saving.value = false;
  forbidden.value = false;
  loadError.value = '';
  conflictDetected.value = false;
  logoLoadFailed.value = false;
  formRef.value?.clearValidate();
};

const loadDoc = async (mode: SettingReadMode = 'cached'): Promise<boolean> => {
  if (!canView.value || saving.value) return false;
  const sessionSnap = captureSessionContext();
  readController?.abort();
  const controller = new AbortController();
  readController = controller;

  loading.value = true;
  loadError.value = '';
  forbidden.value = false;

  try {
    const data = await getSettingDoc('general', { mode, signal: controller.signal });
    if (
      readController !== controller ||
      controller.signal.aborted ||
      !isSessionContextCurrent(sessionSnap)
    ) {
      return false;
    }
    record.value = data;
    const nextForm = normalizeGeneralDoc(data.payload);
    form.value = nextForm;
    markClean(nextForm);
    conflictDetected.value = false;
    logoLoadFailed.value = false;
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
  if (loading.value || saving.value) return;
  if (canEdit.value && dirty.value) {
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
  await loadDoc('cached');
};

const handleReset = () => {
  if (loading.value || saving.value) return;
  resetDirty();
  conflictDetected.value = false;
  logoLoadFailed.value = false;
  formRef.value?.clearValidate();
};

const buildSubmitPayload = (): GeneralSettingDoc => ({
  siteName: normalizeSingleLine(form.value.siteName),
  loginHeadline: normalizeSingleLine(form.value.loginHeadline),
  loginSubtitle: normalizeSingleLine(form.value.loginSubtitle),
  logoUrl: form.value.logoUrl.trim(),
  supportEmail: form.value.supportEmail.trim(),
  copyright: normalizeSingleLine(form.value.copyright),
  icpNumber: normalizeSingleLine(form.value.icpNumber),
  icpUrl: form.value.icpUrl.trim(),
  appearance: {
    theme: form.value.appearance.theme,
    colorPrimary: normalizePrimaryColor(form.value.appearance.colorPrimary),
    sidebarTheme: form.value.appearance.sidebarTheme,
    layout: form.value.appearance.layout,
    contentWidth: form.value.appearance.contentWidth,
    tag: Boolean(form.value.appearance.tag),
    collapse: Boolean(form.value.appearance.collapse),
    search: Boolean(form.value.appearance.search),
  },
});

const handleSave = async (): Promise<boolean> => {
  if (!canEdit.value || !record.value || loading.value || saving.value || conflictDetected.value) {
    return false;
  }

  try {
    await formRef.value?.validate();
  } catch {
    return false;
  }

  const sessionSnap = captureSessionContext();
  writeController?.abort();
  const controller = new AbortController();
  writeController = controller;
  saving.value = true;

  try {
    const saved = await updateSettingDoc(
      'general',
      {
        expectedVersion: record.value.version,
        payload: buildSubmitPayload(),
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
    const nextForm = normalizeGeneralDoc(saved.payload);
    form.value = nextForm;
    markClean(nextForm);
    conflictDetected.value = false;
    formRef.value?.clearValidate();

    try {
      await siteConfigStore.refreshSiteConfig();
    } catch {
      // 公开站点快照同步失败不影响已提交的配置状态
    }

    showSuccessMessage(t('settings.general.saveSuccess'));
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
    const message =
      error instanceof BladeBusinessError && error.message
        ? error.message
        : error instanceof BladeBusinessError &&
            error.code === SETTINGS_CENTER_ERROR_CODES.docInvalid
          ? t('errors.48308')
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
    canView,
    () => userStore.tenantId,
    () => userStore.userInfo?.userId,
    () => userStore.sessionGeneration,
  ],
  () => {
    clearState();
    if (canView.value) {
      void loadDoc('cached');
    }
  },
  { immediate: true, flush: 'sync' }
);

const handleBeforeUnload = (event: BeforeUnloadEvent) => {
  if (!canEdit.value || !dirty.value) return;
  event.preventDefault();
  event.returnValue = '';
};

onMounted(() => {
  if (typeof window !== 'undefined') {
    window.addEventListener('beforeunload', handleBeforeUnload);
  }
});

onBeforeRouteLeave(async () => {
  if (!canEdit.value || !dirty.value) return true;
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
  loadDoc,
  handleSave,
  handleReset,
  handleRefresh,
});
</script>

<style scoped lang="scss">
.settings-general-page {
  width: 100%;
  min-width: 0;
}

.settings-general-status {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.settings-general-body {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-4);
  width: 100%;
  min-width: 0;
}

.settings-general-sections {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-5);
  width: 100%;
  min-width: 0;
}

.settings-general-card {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
  overflow: hidden;
}

.settings-general-card--padded {
  padding: var(--saber-space-6);
}

.settings-general-card__header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
  padding: var(--saber-space-4) var(--saber-space-6);
  border-bottom: 1px solid var(--saber-border);
}

.settings-general-card__heading {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: var(--saber-space-1);
  min-width: 0;
}

.settings-general-card__title {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-md);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.settings-general-card__desc {
  margin: 0;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

.settings-general-card__body {
  padding: var(--saber-space-6);
}

.settings-general-card__body--stack {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-6);
}

.settings-general-brand-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 340px;
  gap: var(--saber-space-6);
  align-items: stretch;
  min-width: 0;
}

.settings-general-brand-fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--saber-space-4);
  align-content: start;
  min-width: 0;
}

.settings-general-footer-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--saber-space-4);
  min-width: 0;
}

.settings-login-preview {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-preview-light-bg);
  color: var(--saber-ink-on-bright);
  overflow: hidden;
  min-width: 0;
}

.settings-login-preview__bar {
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

.settings-login-preview__stage {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  justify-content: space-between;
  gap: var(--saber-space-3);
  padding: var(--saber-space-4);
}

.settings-login-preview__card {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-3);
  padding: var(--saber-space-4);
  border: 1px solid var(--saber-preview-light-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-preview-light-surface);
  box-shadow: var(--saber-shadow-popover);
}

.settings-login-preview__brand {
  display: flex;
  align-items: center;
  gap: var(--saber-space-2);
  min-width: 0;
}

.settings-login-preview__logo-img {
  display: block;
  max-width: 96px;
  max-height: 24px;
  object-fit: contain;
}

.settings-login-preview__mark {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: var(--saber-radius-control);
  background: var(--preview-accent, var(--el-color-primary));
  color: var(--saber-text-on-accent);
  font-size: var(--saber-font-size-xs);
  font-weight: 700;
}

.settings-login-preview__site {
  color: var(--saber-ink-on-bright);
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.settings-login-preview__copy {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
  min-width: 0;
}

.settings-login-preview__headline {
  color: var(--saber-ink-on-bright);
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.settings-login-preview__subtitle {
  color: var(--saber-ink-on-bright);
  opacity: 0.72;
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.settings-login-preview__fields {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-2);
}

.settings-login-preview__input {
  display: flex;
  align-items: center;
  height: var(--saber-control-height-small);
  padding: 0 var(--saber-space-3);
  border: 1px solid var(--saber-preview-light-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-preview-light-bg);
  color: var(--saber-ink-on-bright);
  opacity: 0.65;
  font-size: var(--saber-font-size-xs);
}

.settings-login-preview__submit {
  display: flex;
  align-items: center;
  justify-content: center;
  height: var(--saber-control-height-small);
  border-radius: var(--saber-radius-control);
  background: var(--preview-accent, var(--el-color-primary));
  color: var(--saber-text-on-accent);
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
}

.settings-login-preview__footer {
  color: var(--saber-ink-on-bright);
  opacity: 0.65;
  font-size: var(--saber-font-size-xs);
  text-align: center;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.settings-login-preview.is-bright-accent .settings-login-preview__mark,
.settings-login-preview.is-bright-accent .settings-login-preview__submit {
  color: var(--saber-ink-on-bright);
}

.settings-login-preview--dark {
  background: var(--saber-preview-dark-bg);
  color: var(--saber-auth-visual-text);

  .settings-login-preview__bar {
    border-bottom-color: var(--saber-auth-glass-border);
    background: var(--saber-preview-dark-header);
    color: var(--saber-auth-visual-muted);
    opacity: 1;
  }

  .settings-login-preview__card {
    border-color: var(--saber-auth-glass-border);
    background: var(--saber-preview-dark-card);
  }

  .settings-login-preview__site,
  .settings-login-preview__headline {
    color: var(--saber-auth-visual-text);
  }

  .settings-login-preview__subtitle,
  .settings-login-preview__footer {
    color: var(--saber-auth-visual-muted);
    opacity: 1;
  }

  .settings-login-preview__input {
    border-color: var(--saber-auth-glass-border);
    background: var(--saber-preview-dark-surface);
    color: var(--saber-auth-visual-muted);
    opacity: 1;
  }
}

.settings-general-field--full {
  grid-column: 1 / -1;
}

.settings-general-logo-field {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-2);
  width: 100%;
}

.settings-general-field-hint {
  margin: 0;
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

.settings-general-logo-preview {
  display: inline-flex;
  align-items: center;
  width: fit-content;
  max-width: 100%;
  padding: var(--saber-space-2) var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
}

.settings-general-logo-preview__img {
  display: block;
  max-width: 180px;
  max-height: 36px;
  object-fit: contain;
}

.appearance-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--saber-space-6);
}

.appearance-segments {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--saber-space-6);
}

.appearance-block {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-3);
  min-width: 0;
}

.appearance-block__label {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 500;
  line-height: var(--saber-line-height-tight);
}

.appearance-choices {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--saber-space-3);
}

.appearance-choice {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--saber-space-2);
  width: 100%;
  padding: var(--saber-space-2);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface);
  cursor: pointer;
  transition:
    border-color var(--saber-motion-fast),
    background-color var(--saber-motion-fast),
    transform var(--saber-motion-fast);

  &:hover:not(:disabled) {
    border-color: var(--saber-border-strong);
    background: var(--saber-state-hover);
    transform: translateY(-1px);
  }

  &:focus-visible {
    outline: none;
    box-shadow: var(--saber-focus-ring);
  }

  &:disabled {
    opacity: 0.65;
    cursor: not-allowed;
  }

  &.is-active {
    border-color: var(--saber-accent-border);
    background: var(--saber-accent-soft);

    .appearance-theme-preview,
    .appearance-layout-preview {
      outline: 2px solid var(--el-color-primary);
      outline-offset: 2px;
    }

    .appearance-choice__label {
      color: var(--saber-accent-text);
      font-weight: 600;
    }
  }
}

.appearance-choice__label {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-tight);
  text-align: center;
}

.appearance-choice__check {
  position: absolute;
  right: 4px;
  bottom: 4px;
  color: var(--saber-accent-text);
  font-size: var(--saber-font-size-md);
}

.appearance-theme-preview,
.appearance-layout-preview {
  position: relative;
  display: block;
  width: 64px;
  height: 46px;
  overflow: hidden;
  border-radius: var(--saber-radius-xs);
  box-shadow: var(--saber-shadow-popover);
}

.appearance-theme-preview {
  background: var(--saber-preview-light-bg);
}

.appearance-theme-preview--light {
  background: var(--saber-preview-light-bg);

  .appearance-theme-sidebar,
  .appearance-theme-header {
    background: var(--saber-preview-light-surface);
  }

  .appearance-theme-sidebar {
    border-right: 1px solid var(--saber-preview-light-border);
  }

  .appearance-theme-header {
    border-bottom: 1px solid var(--saber-preview-light-border);
  }

  .appearance-theme-content {
    background: var(--saber-preview-light-surface);
  }
}

.appearance-theme-preview--dark {
  background: var(--saber-preview-dark-bg);

  .appearance-theme-sidebar {
    background: var(--saber-preview-dark-surface);
  }

  .appearance-theme-header {
    background: var(--saber-preview-dark-header);
  }

  .appearance-theme-content {
    background: var(--saber-preview-dark-card);
  }
}

.appearance-theme-preview--system {
  background: var(--saber-preview-system-bg);

  .appearance-theme-sidebar {
    background: var(--saber-sidebar-bg);
    border-right: 1px solid var(--saber-border);
  }

  .appearance-theme-header {
    background: var(--saber-header-bg);
    border-bottom: 1px solid var(--saber-border);
  }

  .appearance-theme-content {
    background: var(--saber-surface);
    border: 1px solid var(--saber-border);
  }
}

.appearance-theme-sidebar,
.appearance-theme-header,
.appearance-theme-content,
.appearance-layout-header,
.appearance-layout-sidebar,
.appearance-layout-content {
  position: absolute;
  display: block;
}

.appearance-theme-sidebar {
  top: 0;
  bottom: 0;
  left: 0;
  width: 24%;
}

.appearance-theme-header {
  top: 0;
  right: 0;
  left: 24%;
  height: 20%;
}

.appearance-theme-content {
  top: 30%;
  right: 8%;
  bottom: 10%;
  left: 32%;
  border-radius: var(--saber-radius-xs);
}

.appearance-layout-preview {
  background: var(--saber-page-bg);
}

.appearance-layout-header {
  top: 0;
  right: 0;
  left: 0;
  height: 14px;
  background: var(--saber-header-bg);
  border-bottom: 1px solid var(--saber-border);
}

.appearance-layout-sidebar {
  top: 0;
  bottom: 0;
  left: 0;
  width: 20px;
  background: var(--saber-sidebar-bg);
  border-right: 1px solid var(--saber-border);
}

.appearance-layout-content {
  top: 22px;
  right: 8px;
  bottom: 8px;
  left: 28px;
  background: var(--saber-surface);
  border-radius: var(--saber-radius-xs);
}

.appearance-layout-preview--side {
  .appearance-layout-header {
    display: none;
  }

  .appearance-layout-sidebar {
    top: 0;
  }

  .appearance-layout-content {
    top: 8px;
  }
}

.appearance-layout-preview--top {
  .appearance-layout-header {
    z-index: 1;
    height: 16px;
  }

  .appearance-layout-sidebar {
    display: none;
  }

  .appearance-layout-content {
    top: 24px;
    left: 8px;
  }
}

.appearance-layout-preview--mix {
  .appearance-layout-header {
    z-index: 2;
    height: 14px;
  }

  .appearance-layout-sidebar {
    top: 14px;
    width: 18px;
  }

  .appearance-layout-content {
    top: 22px;
    left: 26px;
  }
}

.appearance-swatches {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-3);
}

.appearance-swatch {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--swatch-color);
  color: var(--saber-text-on-accent);
  cursor: pointer;
  transition:
    transform var(--saber-motion-fast),
    box-shadow var(--saber-motion-fast);

  &:hover:not(:disabled) {
    transform: translateY(-1px);
  }

  &:focus-visible {
    outline: none;
    box-shadow: var(--saber-focus-ring);
  }

  &:disabled {
    opacity: 0.65;
    cursor: not-allowed;
  }

  &.is-bright-swatch {
    color: var(--saber-ink-on-bright);
  }

  &.is-active {
    border-color: transparent;
    box-shadow: 0 0 0 2px var(--saber-surface), 0 0 0 4px var(--swatch-color);
  }
}

.appearance-switches {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
  overflow: hidden;
}

.appearance-switch-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
  padding: var(--saber-space-3) var(--saber-space-4);
}

.appearance-switch-row + .appearance-switch-row {
  border-left: 1px solid var(--saber-border);
}

.appearance-switch-row__label {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  line-height: var(--saber-line-height-normal);
}

.settings-general-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
  padding: var(--saber-space-4) var(--saber-space-6);
  border-top: 1px solid var(--saber-border);
  background: var(--saber-surface-muted);
}

.settings-general-footer__info {
  flex: 1 1 auto;
  min-width: 0;
}

.settings-general-footer__dirty {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
}

.settings-general-footer__dirty-title {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.settings-general-footer__dirty-hint {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-tight);
}

.settings-general-footer__actions {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  gap: var(--saber-space-2);
}

.settings-general-footer--sticky {
  position: sticky;
  bottom: var(--saber-space-4);
  z-index: 10;
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
  box-shadow: var(--saber-shadow-popover);
}

@media (max-width: 1024px) {
  .settings-general-brand-layout {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 767px) {
  .settings-general-card__header,
  .settings-general-card--padded,
  .settings-general-card__body {
    padding: var(--saber-space-4);
  }

  .settings-general-brand-fields,
  .settings-general-footer-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .settings-general-footer {
    padding: var(--saber-space-3) var(--saber-space-4);
  }

  .appearance-grid,
  .appearance-segments,
  .appearance-switches {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--saber-space-4);
  }

  .appearance-switches {
    gap: 0;
  }

  .appearance-switch-row + .appearance-switch-row {
    border-left: 0;
    border-top: 1px solid var(--saber-border);
  }
}
</style>
