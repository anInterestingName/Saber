<template>
  <page-container layout="content" :title="t('userProfile.title')" :show-breadcrumb="false">
    <template #actions>
      <el-button :loading="loading" :disabled="saving || uploading" @click="loadAll">
        {{ t('userProfile.refreshProfile') }}
      </el-button>
    </template>

    <div class="user-center">
      <!-- 顶部纯用户身份概览卡 -->
      <section class="user-hero" aria-label="Profile overview">
        <div class="user-hero__identity">
          <div class="user-hero__avatar-wrap">
            <user-avatar
              class="user-hero__avatar"
              :src="avatarPreview"
              :load-error="avatarLoadError"
              :real-name="avatarRealName"
              :nick-name="avatarNickName"
              :account="avatarAccount"
              size="xl"
              :alt="t('userProfile.avatar')"
              @error="handleAvatarLoadError"
            />
            <el-upload
              class="user-hero__avatar-trigger"
              accept="image/png,image/jpeg,image/webp,image/gif"
              :show-file-list="false"
              :before-upload="handleAvatarUpload"
              :disabled="loading || saving || uploading"
            >
              <button
                type="button"
                class="user-hero__avatar-overlay"
                :aria-label="t('userProfile.uploadAvatarAria')"
                :disabled="loading || saving || uploading"
              >
                <el-icon><Camera /></el-icon>
              </button>
            </el-upload>
          </div>

          <div class="user-hero__summary">
            <div class="user-hero__name-row">
              <h2 class="user-hero__name">{{ displayName }}</h2>
              <status-tag variant="category" :label="roleSummary" />
              <status-tag
                :tone="profileStatus === 1 ? 'success' : 'danger'"
                :label="statusLabel"
              />
            </div>

            <div class="user-hero__meta">
              <button
                v-if="profileForm.account"
                type="button"
                class="user-chip"
                :aria-label="t('userProfile.copyAria', { label: t('userProfile.account') })"
                @click="copyValue(profileForm.account)"
              >
                <span class="user-chip__label">{{ t('userProfile.account') }}</span>
                <span class="user-chip__value">{{ profileForm.account }}</span>
                <el-icon><CopyDocument /></el-icon>
              </button>

              <button
                v-if="profileForm.tenantId"
                type="button"
                class="user-chip"
                :aria-label="t('userProfile.copyAria', { label: t('userProfile.tenantId') })"
                @click="copyValue(profileForm.tenantId)"
              >
                <span class="user-chip__label">{{ t('userProfile.tenantId') }}</span>
                <span class="user-chip__value">{{ profileForm.tenantId }}</span>
                <el-icon><CopyDocument /></el-icon>
              </button>

              <span
                v-if="!emailBindingLoading && !emailBindingFailed"
                class="user-chip user-chip--static"
                :class="{ 'is-verified': Boolean(boundEmail) }"
              >
                <el-icon class="user-chip__mail-icon"><Message /></el-icon>
                <span class="user-chip__value">
                  {{ boundEmail || t('userProfile.secEmailUnbound') }}
                </span>
              </span>
            </div>
          </div>

          <div class="user-hero__actions">
            <el-upload
              accept="image/png,image/jpeg,image/webp,image/gif"
              :show-file-list="false"
              :before-upload="handleAvatarUpload"
              :disabled="loading || saving || uploading"
            >
              <el-button size="small" :loading="uploading" :disabled="loading || saving">
                {{ t('userProfile.uploadAvatar') }}
              </el-button>
            </el-upload>
            <span class="avatar-hint">{{ t('userProfile.avatarHint') }}</span>
          </div>
        </div>
        <div v-if="avatarDirty" class="user-hero__pending" role="status">
          <inline-hint tone="warning" :text="t('userProfile.avatarUnsavedHint')" />
          <div class="user-hero__pending-actions">
            <el-button
              type="primary"
              size="small"
              :loading="saving"
              :disabled="uploading || loading"
              @click="saveAvatarOnly"
            >
              {{ t('userProfile.saveAvatarNow') }}
            </el-button>
            <el-button
              size="small"
              plain
              :disabled="saving || uploading"
              @click="revertAvatar"
            >
              {{ t('userProfile.revertAvatar') }}
            </el-button>
          </div>
        </div>
      </section>

      <!-- 主体双栏：左侧 3 组用户导航 + 右侧卡片栈 -->
      <div class="user-layout">
        <aside class="user-nav" :aria-label="t('userProfile.title')">
          <button
            v-for="item in navItems"
            :key="item.key"
            type="button"
            class="user-nav__item"
            :class="{ 'is-active': activeSection === item.key }"
            :aria-current="activeSection === item.key ? 'page' : undefined"
            @click="selectSection(item.key)"
          >
            <el-icon class="user-nav__icon"><component :is="item.icon" /></el-icon>
            <span class="user-nav__text">
              <strong>{{ t(item.labelKey) }}</strong>
              <span>{{ t(item.descKey) }}</span>
            </span>
          </button>
        </aside>

        <div class="user-content">
          <!-- 1. 基本资料 -->
          <template v-if="activeSection === 'profile'">
            <section class="user-card">
              <header class="user-card__header">
                <h3>{{ t('userProfile.profileCardTitle') }}</h3>
                <p>{{ t('userProfile.profileCardDesc') }}</p>
              </header>
              <el-form
                ref="profileRef"
                class="user-form"
                :model="profileForm"
                :rules="profileRules"
                label-position="top"
                :disabled="loading || saving || uploading"
                @submit.prevent="saveProfile"
              >
                <div class="user-form__grid">
                  <el-form-item :label="t('userProfile.nickname')" prop="name">
                    <el-input
                      v-model="profileForm.name"
                      maxlength="20"
                      clearable
                      :placeholder="t('userProfile.nicknamePlaceholder')"
                    />
                  </el-form-item>
                  <el-form-item :label="t('userProfile.realName')" prop="realName">
                    <el-input
                      v-model="profileForm.realName"
                      maxlength="20"
                      clearable
                      :placeholder="t('userProfile.realNamePlaceholder')"
                    />
                  </el-form-item>
                  <el-form-item
                    class="user-form__span-2"
                    :label="t('userProfile.phone')"
                    prop="phone"
                  >
                    <el-input
                      v-model="profileForm.phone"
                      maxlength="20"
                      clearable
                      :placeholder="t('userProfile.phonePlaceholder')"
                    />
                  </el-form-item>
                </div>
                <div class="user-form__footer">
                  <el-button
                    :disabled="loading || saving || uploading"
                    @click="resetProfileForm"
                  >
                    {{ t('userProfile.resetProfile') }}
                  </el-button>
                  <el-button
                    type="primary"
                    native-type="submit"
                    :loading="saving"
                    :disabled="loading || uploading"
                  >
                    {{ t('userProfile.saveProfile') }}
                  </el-button>
                </div>
              </el-form>
            </section>

            <section class="user-card">
              <detail-section
                :title="t('userProfile.identityTitle')"
                :description="t('userProfile.identityDesc')"
                variant="bordered"
                :columns="2"
                :divided="false"
              >
                <field-value
                  :label="t('userProfile.account')"
                  :value="profileForm.account"
                  mono
                  copyable
                />
                <field-value
                  :label="t('userProfile.tenantId')"
                  :value="profileForm.tenantId"
                  mono
                  copyable
                />
                <field-value
                  :label="t('userProfile.userId')"
                  :value="profileId"
                  mono
                  copyable
                />
                <field-value :label="t('userProfile.roles')" :value="roleSummary" />
                <field-value :label="t('userProfile.status')">
                  <status-tag
                    :tone="profileStatus === 1 ? 'success' : 'danger'"
                    :label="statusLabel"
                  />
                </field-value>
                <field-value :label="t('userProfile.emailStatus')" mono>
                  {{ boundEmail || t('userProfile.secEmailUnbound') }}
                </field-value>
              </detail-section>
            </section>
          </template>

          <!-- 2. 账号与安全 -->
          <template v-else-if="activeSection === 'security'">
            <div class="security-strip">
              <div class="security-strip__item">
                <span class="security-strip__label">{{ t('userProfile.secEmailLabel') }}</span>
                <strong
                  class="security-strip__value"
                  :class="{ 'is-ok': Boolean(boundEmail) }"
                >
                  {{
                    emailBindingLoading
                      ? t('common.loading')
                      : boundEmail
                      ? t('userProfile.secEmailBound')
                      : t('userProfile.secEmailUnbound')
                  }}
                </strong>
              </div>
              <div class="security-strip__item">
                <span class="security-strip__label">{{ t('userProfile.secPasswordLabel') }}</span>
                <strong class="security-strip__value is-ok">
                  {{ t('userProfile.secPasswordProtected') }}
                </strong>
              </div>
              <div class="security-strip__item">
                <span class="security-strip__label">{{ t('userProfile.secSessionLabel') }}</span>
                <strong class="security-strip__value">{{ sessionBadgeText }}</strong>
              </div>
            </div>

            <section class="user-card">
              <div class="security-email-row">
                <div class="security-email-row__info">
                  <h3>{{ t('userProfile.emailCardTitle') }}</h3>
                  <p>{{ t('userProfile.emailCardDesc') }}</p>
                  <div v-if="emailBindingLoading" class="security-email-row__status">
                    {{ t('login.emailBindingLoading') }}
                  </div>
                  <div v-else-if="emailBindingFailed" class="security-email-row__status is-error">
                    <span>{{ t('userProfile.emailLoadFailed') }}</span>
                    <el-button link type="primary" @click="loadEmailBinding">
                      {{ t('login.emailRetry') }}
                    </el-button>
                  </div>
                  <inline-hint
                    v-else-if="boundEmail"
                    class="security-email-row__bound"
                    tone="success"
                    compact
                  >
                    <span class="saber-mono">{{
                      t('userProfile.emailBoundText', { email: boundEmail })
                    }}</span>
                  </inline-hint>
                  <p v-else class="security-email-row__unbound">
                    {{ t('userProfile.emailUnboundText') }}
                  </p>
                </div>
                <el-button
                  type="primary"
                  plain
                  :disabled="!emailEnabled"
                  @click="openEmailDialog"
                >
                  {{ t('userProfile.manageLoginEmail') }}
                </el-button>
              </div>
              <div v-if="!emailConfigLoading && !emailEnabled" class="security-email-disabled">
                <status-tag tone="neutral" :label="t('common.disabled')" />
                <inline-hint
                  :tone="emailConfigFailed ? 'warning' : 'info'"
                  :text="emailConfigFailed ? t('login.emailConfigFailed') : t('login.emailDisabled')"
                />
              </div>
            </section>

            <section class="user-card">
              <header class="user-card__header">
                <h3>{{ t('userProfile.passwordCardTitle') }}</h3>
                <p>{{ t('userProfile.passwordCardDesc') }}</p>
              </header>
              <el-form
                ref="passwordRef"
                class="user-form user-form--narrow"
                :model="password"
                :rules="passwordRules"
                label-position="top"
                :disabled="savingPassword"
                @submit.prevent="savePassword"
              >
                <input
                  type="text"
                  name="username"
                  :value="profileForm.account"
                  autocomplete="username"
                  hidden
                  readonly
                />
                <el-form-item :label="t('userProfile.oldPassword')" prop="oldPassword">
                  <el-input
                    id="change-password-current"
                    v-model="password.oldPassword"
                    name="current-password"
                    type="password"
                    show-password
                    autocomplete="current-password"
                  />
                </el-form-item>
                <el-form-item :label="t('userProfile.newPassword')" prop="newPassword">
                  <el-input
                    id="change-password-new"
                    v-model="password.newPassword"
                    name="new-password"
                    type="password"
                    show-password
                    autocomplete="new-password"
                  />
                  <ul class="password-rules">
                    <li :class="{ 'is-met': passwordEvaluation.lengthOk }">
                      <el-icon><CircleCheck /></el-icon>
                      <span>{{ t('userProfile.passwordRuleLength') }}</span>
                    </li>
                    <li :class="{ 'is-met': passwordEvaluation.mixOk }">
                      <el-icon><CircleCheck /></el-icon>
                      <span>{{ t('userProfile.passwordRuleMix') }}</span>
                    </li>
                    <li :class="{ 'is-met': passwordEvaluation.distinctOk }">
                      <el-icon><CircleCheck /></el-icon>
                      <span>{{ t('userProfile.passwordRuleDistinct') }}</span>
                    </li>
                  </ul>
                </el-form-item>
                <el-form-item :label="t('userProfile.confirmPassword')" prop="confirmation">
                  <el-input
                    id="change-password-confirm"
                    v-model="password.confirmation"
                    name="confirm-password"
                    type="password"
                    show-password
                    autocomplete="new-password"
                  />
                </el-form-item>
                <div class="user-form__actions">
                  <el-button type="primary" native-type="submit" :loading="savingPassword">
                    {{ t('userProfile.changePassword') }}
                  </el-button>
                </div>
              </el-form>
            </section>

            <section class="user-card">
              <header class="user-card__header">
                <h3>{{ t('userProfile.sessionCardTitle') }}</h3>
                <p>{{ t('userProfile.sessionCardDesc') }}</p>
              </header>
              <div class="session-row">
                <div class="session-row__meta">
                  <el-icon class="session-row__icon"><Monitor /></el-icon>
                  <div>
                    <strong>{{ sessionMethodTitle }}</strong>
                    <span>{{
                      t('userProfile.sessionTenantHint', { tenant: profileForm.tenantId || '-' })
                    }}</span>
                    <span class="saber-mono">{{ sessionExpiresText }}</span>
                  </div>
                </div>
                <el-button type="danger" plain :loading="signingOut" @click="handleSignOut">
                  {{ t('userProfile.signOut') }}
                </el-button>
              </div>
            </section>
          </template>

          <!-- 3. 外观与偏好 -->
          <template v-else>
            <section class="user-card">
              <header class="user-card__header">
                <h3>{{ t('userProfile.themeCardTitle') }}</h3>
                <p>{{ t('userProfile.themeCardDesc') }}</p>
              </header>
              <div class="theme-grid">
                <button
                  type="button"
                  class="theme-option"
                  :class="{ 'is-active': setting.theme === 'light' }"
                  @click="setThemeMode('light')"
                >
                  <span class="theme-option__preview theme-option__preview--light">
                    <i class="theme-option__sidebar" />
                    <i class="theme-option__header" />
                    <i class="theme-option__body" />
                  </span>
                  <strong>{{ t('userProfile.themeLightTitle') }}</strong>
                  <span>{{ t('userProfile.themeLightDesc') }}</span>
                </button>
                <button
                  type="button"
                  class="theme-option"
                  :class="{ 'is-active': setting.theme === 'dark' }"
                  @click="setThemeMode('dark')"
                >
                  <span class="theme-option__preview theme-option__preview--dark">
                    <i class="theme-option__sidebar" />
                    <i class="theme-option__header" />
                    <i class="theme-option__body" />
                  </span>
                  <strong>{{ t('userProfile.themeDarkTitle') }}</strong>
                  <span>{{ t('userProfile.themeDarkDesc') }}</span>
                </button>
                <button
                  type="button"
                  class="theme-option"
                  :class="{ 'is-active': setting.theme === 'system' }"
                  @click="setThemeMode('system')"
                >
                  <span class="theme-option__preview theme-option__preview--system">
                    <i class="theme-option__sidebar" />
                    <i class="theme-option__header" />
                    <i class="theme-option__body" />
                  </span>
                  <strong>{{ t('userProfile.themeSystemTitle') }}</strong>
                  <span>{{ t('userProfile.themeSystemDesc') }}</span>
                </button>
              </div>
              <div class="sidebar-tone-row">
                <div class="sidebar-tone-row__info">
                  <strong>{{ t('layout.sidebarToneDark') }}</strong>
                  <span>
                    {{
                      setting.layout === 'top'
                        ? t('userProfile.sidebarToneDarkTopHint')
                        : t('userProfile.sidebarToneDarkDesc')
                    }}
                  </span>
                </div>
                <el-switch
                  :model-value="setting.sidebarTheme === 'dark'"
                  :disabled="setting.layout === 'top'"
                  @change="setSidebarTheme"
                />
              </div>
            </section>

            <section class="user-card">
              <header class="user-card__header">
                <h3>{{ t('userProfile.accentCardTitle') }}</h3>
                <p>{{ t('userProfile.accentCardDesc') }}</p>
              </header>
              <div class="accent-swatches">
                <el-tooltip
                  v-for="item in primaryColorOptions"
                  :key="item.value"
                  :content="t(item.labelKey)"
                  placement="top"
                >
                  <button
                    type="button"
                    class="accent-swatch"
                    :class="{ 'is-active': isPrimaryColorActive(item) }"
                    :style="{ '--swatch-color': resolvePresetPreviewColor(item, setting.theme) }"
                    :aria-label="t(item.labelKey)"
                    :aria-pressed="isPrimaryColorActive(item)"
                    @click="setPrimaryColor(item.value)"
                  >
                    <el-icon v-if="isPrimaryColorActive(item)"><Check /></el-icon>
                  </button>
                </el-tooltip>
              </div>
              <div class="auth-preview">
                <div class="auth-preview__float" aria-hidden="true">
                  <div class="auth-preview__visual">
                    <img class="auth-preview__photo" :src="gildedDunesUrl" alt="" />
                    <div class="auth-preview__scrim" />
                    <span class="auth-preview__brand">
                      <brand-mark class="auth-preview__mark" />
                    </span>
                  </div>
                  <div class="auth-preview__form">
                    <div class="auth-preview__line auth-preview__line--short" />
                    <div class="auth-preview__line" />
                    <div class="auth-preview__line" />
                    <div class="auth-preview__btn" />
                  </div>
                </div>
                <span class="auth-preview__badge">{{ t('userProfile.authPreviewLabel') }}</span>
              </div>
            </section>

            <section class="user-card">
              <header class="user-card__header">
                <h3>{{ t('userProfile.languageCardTitle') }}</h3>
                <p>{{ t('userProfile.languageCardDesc') }}</p>
              </header>
              <div class="lang-choices">
                <el-button
                  :type="language === 'zh-cn' ? 'primary' : 'default'"
                  :plain="language !== 'zh-cn'"
                  @click="setLanguage('zh-cn')"
                >
                  {{ t('layout.langZhLabel') }}
                </el-button>
                <el-button
                  :type="language === 'en' ? 'primary' : 'default'"
                  :plain="language !== 'en'"
                  @click="setLanguage('en')"
                >
                  {{ t('layout.langEnLabel') }}
                </el-button>
              </div>
            </section>
          </template>
        </div>
      </div>
    </div>

    <app-dialog
      v-model="emailDialogVisible"
      size="sm"
      :title="t('userProfile.emailDialogTitle')"
      :subtitle="t('userProfile.emailDialogSubtitle')"
      :submitting="emailBusy"
      destroy-on-close
      @close="handleEmailDialogClosed"
    >
      <email-code-form
        v-if="emailEnabled"
        ref="emailFormRef"
        purpose="bind"
        strict
        hide-footer-actions
        :active="emailDialogVisible"
        @busy-change="emailBusy = $event"
        @bound="handleEmailBound"
      />
      <div v-else class="email-dialog-fallback">
        <p>{{ emailConfigFailed ? t('login.emailConfigFailed') : t('login.emailDisabled') }}</p>
        <el-button :loading="emailConfigLoading" @click="loadEmailConfig">
          {{ t('login.emailRetry') }}
        </el-button>
      </div>
      <template v-if="emailEnabled" #footer="{ close }">
        <el-button :disabled="emailBusy" @click="close()">{{ t('common.cancel') }}</el-button>
        <el-button
          type="primary"
          :loading="emailFormRef?.operation === 'verify'"
          :disabled="!emailFormRef?.canSubmit"
          @click="emailFormRef?.verify()"
        >
          {{ emailFormRef?.submitLabel || t('login.emailBind') }}
        </el-button>
      </template>
    </app-dialog>
  </page-container>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import dayjs from 'dayjs';
import { useI18n } from 'vue-i18n';
import { onBeforeRouteLeave, useRouter } from 'vue-router';
import { storeToRefs } from 'pinia';
import {
  Camera,
  Check,
  CircleCheck,
  CopyDocument,
  Lock,
  Message,
  Monitor,
  Setting,
  User,
} from '@element-plus/icons-vue';
import {
  ElForm,
  type FormRules,
  type UploadRawFile,
} from 'element-plus';
import AppDialog from '@/components/app-dialog/main.vue';
import BrandMark from '@/components/brand-mark/main.vue';
import UserAvatar from '@/components/user-avatar/main.vue';
import DetailSection from '@/components/detail-section/main.vue';
import EmailCodeForm from '@/components/email-code-form/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import InlineHint from '@/components/inline-hint/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import {
  confirmAction,
  showErrorMessage,
  showInfoMessage,
  showSuccessMessage,
  showWarningMessage,
} from '@/utils/feedback';
import { useEmailLoginConfig } from '@/composables/useEmailLoginConfig';
import { getEmailBinding } from '@/api/email';
import { resolveResourceLink, resourceKey, uploadFile } from '@/api/resource/file';
import { getUserInfo, updatePassword, updateUserInfo, type UserRecord } from '@/api/system/user';
import type { AppLanguage } from '@/lang/locale';
import { useCommonStore } from '@/store/common';
import { useUserStore } from '@/store/user';
import type { SidebarThemeMode, ThemeMode } from '@/types/setting';
import {
  getAuthSession,
  StaleSessionError,
  subscribeAuthSession,
  type AuthSession,
} from '@/utils/session';
import { copyWithToast } from '@/utils/clipboard';
import {
  applyTheme,
  normalizePrimaryColor,
  primaryColorOptions,
  resolvePresetPreviewColor,
  type PrimaryColorOption,
} from '@/utils/theme';

type UserSectionKey = 'profile' | 'security' | 'appearance';

const router = useRouter();
const userStore = useUserStore();
const commonStore = useCommonStore();
const { language, setting } = storeToRefs(commonStore);
const { t } = useI18n();

const activeSection = ref<UserSectionKey>('profile');
const gildedDunesUrl = `${import.meta.env?.BASE_URL || '/'}img/auth-gilded-dunes.jpg`;
const navItems = [
  {
    key: 'profile' as const,
    icon: User,
    labelKey: 'userProfile.tabs.profile',
    descKey: 'userProfile.tabs.profileDesc',
  },
  {
    key: 'security' as const,
    icon: Lock,
    labelKey: 'userProfile.tabs.security',
    descKey: 'userProfile.tabs.securityDesc',
  },
  {
    key: 'appearance' as const,
    icon: Setting,
    labelKey: 'userProfile.tabs.appearance',
    descKey: 'userProfile.tabs.appearanceDesc',
  },
];

const loading = ref(false);
const saving = ref(false);
const uploading = ref(false);
const savingPassword = ref(false);
const signingOut = ref(false);
const emailDialogVisible = ref(false);
const emailBusy = ref(false);

const boundEmail = ref('');
const emailBindingLoading = ref(false);
const emailBindingFailed = ref(false);
let emailBindingRequest = 0;

const {
  enabled: emailEnabled,
  loading: emailConfigLoading,
  failed: emailConfigFailed,
  load: loadEmailConfig,
} = useEmailLoginConfig();

const profileRef = ref<InstanceType<typeof ElForm>>();
const passwordRef = ref<InstanceType<typeof ElForm>>();
const emailFormRef = ref<InstanceType<typeof EmailCodeForm>>();

const profileId = ref('');
const profileStatus = ref(1);
const savedRecord = ref<UserRecord | null>(null);
const savedAvatarPreview = ref('');

const profileForm = ref({
  tenantId: '',
  account: '',
  name: '',
  realName: '',
  avatar: '',
  phone: '',
});
const avatarPreview = ref('');
const avatarLoadError = ref(false);
const retriedAvatarRaw = ref('');
let avatarPreviewSeq = 0;

const isPrivateAvatarResource = (link: string): boolean => {
  try {
    return Boolean(resourceKey?.(link));
  } catch {
    return false;
  }
};

const password = ref({ oldPassword: '', newPassword: '', confirmation: '' });

const displayName = computed(() => profileForm.value.name || profileForm.value.account || '-');
const avatarRealName = computed(() =>
  savedRecord.value ? profileForm.value.realName : userStore.userInfo?.realName || ''
);
const avatarNickName = computed(() =>
  savedRecord.value ? profileForm.value.name : userStore.userInfo?.userName || ''
);
const avatarAccount = computed(
  () => profileForm.value.account || userStore.userInfo?.account || ''
);
const roleSummary = computed(() =>
  userStore.roles.length > 0 ? userStore.roles.join(', ') : t('userProfile.noRoles')
);
const statusLabel = computed(() =>
  profileStatus.value === 1 ? t('common.normal') : t('common.frozen')
);
const avatarDirty = computed(
  () =>
    Boolean(savedRecord.value) &&
    profileForm.value.avatar !== (savedRecord.value?.avatar || '')
);

const fieldsDirty = computed(() => {
  if (!savedRecord.value) return false;
  return (
    profileForm.value.name.trim() !== (savedRecord.value.name || '').trim() ||
    profileForm.value.realName.trim() !== (savedRecord.value.realName || '').trim() ||
    profileForm.value.phone.trim() !== (savedRecord.value.phone || '').trim()
  );
});
const profileDirty = computed(() => fieldsDirty.value || avatarDirty.value);

const authSession = ref<AuthSession | null>(getAuthSession());
let unsubscribeAuthSession: (() => void) | undefined;
let bypassLeaveGuard = false;
const sessionBadgeText = computed(() => {
  if (authSession.value?.authMethod === 'oidc') return t('userProfile.secSessionOidc');
  if (authSession.value?.remembered) return t('userProfile.secSessionRemembered');
  return t('userProfile.secSessionStandard');
});
const sessionMethodTitle = computed(() => {
  if (authSession.value?.authMethod === 'oidc') return t('userProfile.sessionMethodOidc');
  if (authSession.value?.authMethod === 'browser') return t('userProfile.sessionMethodBrowser');
  return t('userProfile.sessionMethodStandard');
});
const sessionExpiresText = computed(() => {
  const expiresAt = authSession.value?.absoluteExpiresAt;
  if (!expiresAt) return t('userProfile.sessionNoExpiry');
  return t('userProfile.sessionExpiresAt', {
    time: dayjs(expiresAt).format('YYYY-MM-DD HH:mm:ss'),
  });
});

const passwordEvaluation = computed(() => {
  const value = password.value.newPassword || '';
  const byteLength = new TextEncoder().encode(value).length;
  const account = profileForm.value.account.trim().toLowerCase();
  const email = boundEmail.value.trim().toLowerCase();
  const normalized = value.trim().toLowerCase();
  return {
    lengthOk: byteLength >= 8 && byteLength <= 64,
    mixOk: /[A-Za-z]/.test(value) && /\d/.test(value),
    distinctOk:
      Boolean(value) &&
      (!account || normalized !== account) &&
      (!email || normalized !== email),
  };
});

const profileRules = computed<FormRules>(() => ({
  name: [
    {
      required: true,
      validator: (_rule, value: string, callback) => {
        if (!String(value || '').trim()) {
          callback(new Error(t('userProfile.nicknameRequired')));
          return;
        }
        callback();
      },
      trigger: 'blur',
    },
  ],
  phone: [
    {
      pattern: /^$|^1[3-9]\d{9}$/,
      message: t('userProfile.phoneInvalid'),
      trigger: 'blur',
    },
  ],
}));

const passwordRules = computed<FormRules>(() => ({
  oldPassword: [{ required: true, message: t('userProfile.oldPasswordRequired'), trigger: 'blur' }],
  newPassword: [
    {
      required: true,
      validator: (_rule, value: string, callback) => {
        if (!value) {
          callback(new Error(t('userProfile.newPasswordRequired')));
          return;
        }
        if (!passwordEvaluation.value.lengthOk) {
          callback(new Error(t('userProfile.passwordRuleLength')));
          return;
        }
        if (!passwordEvaluation.value.mixOk) {
          callback(new Error(t('userProfile.passwordRuleMix')));
          return;
        }
        if (!passwordEvaluation.value.distinctOk) {
          callback(new Error(t('userProfile.passwordRuleDistinct')));
          return;
        }
        callback();
      },
      trigger: ['blur', 'change'],
    },
  ],
  confirmation: [
    {
      required: true,
      validator: (_rule, value: string, callback) => {
        if (!value) {
          callback(new Error(t('userProfile.confirmPasswordRequired')));
          return;
        }
        if (value !== password.value.newPassword) {
          callback(new Error(t('userProfile.passwordMismatch')));
          return;
        }
        callback();
      },
      trigger: ['blur', 'change'],
    },
  ],
}));

watch(
  () => password.value.newPassword,
  () => {
    if (password.value.confirmation) {
      void passwordRef.value?.validateField('confirmation').catch(() => {});
    }
  }
);

const applyProfile = async (record: UserRecord) => {
  const seq = ++avatarPreviewSeq;
  const generation = userStore.sessionGeneration;
  avatarLoadError.value = false;
  retriedAvatarRaw.value = '';
  savedRecord.value = record;
  profileId.value = record.id;
  profileStatus.value = record.status;
  profileForm.value = {
    tenantId: record.tenantId,
    account: record.account,
    name: record.name,
    realName: record.realName,
    avatar: record.avatar || '',
    phone: record.phone,
  };
  if (record.avatar) {
    try {
      const resolved = await resolveResourceLink(record.avatar, { silentError: true });
      if (seq !== avatarPreviewSeq || generation !== userStore.sessionGeneration) return;
      avatarPreview.value = resolved;
    } catch {
      if (seq !== avatarPreviewSeq || generation !== userStore.sessionGeneration) return;
      avatarPreview.value = '';
    }
  } else {
    avatarPreview.value = '';
  }
  savedAvatarPreview.value = avatarPreview.value;
};

const handleAvatarLoadError = async () => {
  const currentRaw = profileForm.value.avatar;
  const failedUrl = avatarPreview.value;
  if (!currentRaw || retriedAvatarRaw.value === currentRaw || !isPrivateAvatarResource(currentRaw)) {
    avatarLoadError.value = true;
    return;
  }
  retriedAvatarRaw.value = currentRaw;
  const seq = ++avatarPreviewSeq;
  const generation = userStore.sessionGeneration;
  try {
    const refreshed = await resolveResourceLink(currentRaw, { silentError: true });
    if (
      seq !== avatarPreviewSeq ||
      generation !== userStore.sessionGeneration ||
      profileForm.value.avatar !== currentRaw
    ) {
      return;
    }
    if (!refreshed || refreshed === failedUrl || refreshed === currentRaw) {
      avatarLoadError.value = true;
      return;
    }
    avatarPreview.value = refreshed;
    avatarLoadError.value = false;
    if ((savedRecord.value?.avatar || '') === currentRaw) {
      savedAvatarPreview.value = refreshed;
    }
  } catch {
    if (
      seq === avatarPreviewSeq &&
      generation === userStore.sessionGeneration &&
      profileForm.value.avatar === currentRaw
    ) {
      avatarLoadError.value = true;
    }
  }
};

const resetProfileForm = () => {
  if (!savedRecord.value) return;
  avatarPreviewSeq += 1;
  avatarLoadError.value = false;
  retriedAvatarRaw.value = '';
  profileForm.value = {
    tenantId: savedRecord.value.tenantId,
    account: savedRecord.value.account,
    name: savedRecord.value.name,
    realName: savedRecord.value.realName,
    avatar: savedRecord.value.avatar || '',
    phone: savedRecord.value.phone,
  };
  avatarPreview.value = savedAvatarPreview.value;
  profileRef.value?.clearValidate();
};

const load = async () => {
  if (loading.value) return;
  loading.value = true;
  try {
    const record = (await getUserInfo()).data.data;
    await applyProfile(record);
    profileRef.value?.clearValidate();
  } catch {
    /* 统一显示接口错误，可刷新重试。 */
  } finally {
    loading.value = false;
  }
};

const loadEmailBinding = async () => {
  const request = ++emailBindingRequest;
  const generation = userStore.sessionGeneration;
  emailBindingLoading.value = true;
  emailBindingFailed.value = false;
  try {
    const response = await getEmailBinding();
    if (request !== emailBindingRequest || generation !== userStore.sessionGeneration) return;
    if (typeof response.data.data?.email !== 'string') {
      emailBindingFailed.value = true;
      return;
    }
    boundEmail.value = response.data.data.email;
  } catch {
    if (request === emailBindingRequest && generation === userStore.sessionGeneration) {
      emailBindingFailed.value = true;
    }
  } finally {
    if (request === emailBindingRequest) emailBindingLoading.value = false;
  }
};

const loadAll = async () => {
  await Promise.all([load(), loadEmailBinding()]);
};

const handleAvatarUpload = async (rawFile: UploadRawFile) => {
  if (uploading.value || saving.value) return false;
  if (!/^image\/(png|jpeg|jpg|webp|gif)$/i.test(rawFile.type)) {
    showWarningMessage(t('userProfile.avatarFormatWarning'));
    return false;
  }
  uploading.value = true;
  try {
    const uploaded = await uploadFile(rawFile);
    avatarPreviewSeq += 1;
    avatarLoadError.value = false;
    retriedAvatarRaw.value = '';
    profileForm.value.avatar = uploaded.link;
    avatarPreview.value = uploaded.previewLink;
    showSuccessMessage(t('userProfile.avatarUploaded'));
  } catch (error) {
    if (error instanceof Error && error.name !== 'BladeBusinessError') {
      showErrorMessage(error.message);
    }
  } finally {
    uploading.value = false;
  }
  return false;
};

const saveProfile = async () => {
  if (
    saving.value ||
    uploading.value ||
    loading.value ||
    !(await profileRef.value?.validate().catch(() => false))
  ) {
    return;
  }
  saving.value = true;
  try {
    await updateUserInfo({
      name: profileForm.value.name.trim(),
      realName: profileForm.value.realName.trim(),
      avatar: profileForm.value.avatar,
      phone: profileForm.value.phone.trim(),
    });
    const refreshed = (await getUserInfo()).data.data;
    await applyProfile(refreshed);
    await userStore.GetUserInfo();
    showSuccessMessage(t('userProfile.profileSaved'));
  } catch {
    /* 保存失败保留已上传头像引用与表单输入供用户重试。 */
  } finally {
    saving.value = false;
  }
};

const revertAvatar = () => {
  if (!savedRecord.value || saving.value || uploading.value) return;
  avatarPreviewSeq += 1;
  avatarLoadError.value = false;
  retriedAvatarRaw.value = '';
  profileForm.value.avatar = savedRecord.value.avatar || '';
  avatarPreview.value = savedAvatarPreview.value;
  showInfoMessage(t('userProfile.avatarReverted'));
};

const saveAvatarOnly = async () => {
  if (saving.value || uploading.value || loading.value || !savedRecord.value || !avatarDirty.value) {
    return;
  }
  const draftName = profileForm.value.name;
  const draftRealName = profileForm.value.realName;
  const draftPhone = profileForm.value.phone;
  const keepFieldDrafts = fieldsDirty.value;
  saving.value = true;
  try {
    await updateUserInfo({
      name: savedRecord.value.name,
      realName: savedRecord.value.realName,
      avatar: profileForm.value.avatar,
      phone: savedRecord.value.phone,
    });
    const refreshed = (await getUserInfo()).data.data;
    await applyProfile(refreshed);
    if (keepFieldDrafts) {
      profileForm.value.name = draftName;
      profileForm.value.realName = draftRealName;
      profileForm.value.phone = draftPhone;
    }
    await userStore.GetUserInfo();
    showSuccessMessage(t('userProfile.avatarSaved'));
  } catch {
    /* 保存失败保留已上传头像引用供用户重试。 */
  } finally {
    saving.value = false;
  }
};

const confirmDiscardUnsaved = async () =>
  await confirmAction({
    title: t('userProfile.unsavedProfileTitle'),
    message: t('userProfile.unsavedProfileConfirm'),
    type: 'warning',
    confirmText: t('userProfile.unsavedProfileDiscard'),
    cancelText: t('userProfile.unsavedProfileStay'),
  });

const selectSection = async (key: UserSectionKey) => {
  if (key === activeSection.value) return;
  if (activeSection.value === 'profile' && fieldsDirty.value) {
    const confirmed = await confirmDiscardUnsaved();
    if (!confirmed) return;
    if (savedRecord.value) {
      profileForm.value.name = savedRecord.value.name;
      profileForm.value.realName = savedRecord.value.realName;
      profileForm.value.phone = savedRecord.value.phone;
      profileRef.value?.clearValidate();
    }
  }
  activeSection.value = key;
};

const savePassword = async () => {
  if (savingPassword.value || !(await passwordRef.value?.validate().catch(() => false))) return;
  savingPassword.value = true;
  try {
    await updatePassword(
      password.value.oldPassword,
      password.value.newPassword,
      password.value.confirmation
    );
    password.value = { oldPassword: '', newPassword: '', confirmation: '' };
    passwordRef.value?.clearValidate();
    showSuccessMessage(t('userProfile.passwordChanged'));
  } catch {
    /* 失败保留输入，不记录密码。 */
  } finally {
    savingPassword.value = false;
  }
};

const openEmailDialog = () => {
  emailDialogVisible.value = true;
};

const handleEmailDialogClosed = () => {
  emailBusy.value = false;
  void loadEmailBinding();
};

const handleEmailBound = () => {
  emailDialogVisible.value = false;
  void loadEmailBinding();
};

const copyValue = (value: string) =>
  copyWithToast(value, {
    successMessage: t('userProfile.copySuccess'),
    errorMessage: t('userProfile.copyFailed'),
  });

const normalizedColorPrimary = computed(() => normalizePrimaryColor(setting.value.colorPrimary));
const isPrimaryColorActive = (item: PrimaryColorOption) =>
  normalizedColorPrimary.value === item.value || normalizedColorPrimary.value === item.darkValue;

const setThemeMode = (theme: ThemeMode) => {
  commonStore.setSetting({ theme });
  applyTheme(setting.value, { transition: true });
};

const setPrimaryColor = (colorPrimary: string) => {
  commonStore.setSetting({ colorPrimary });
  applyTheme(setting.value, { transition: true });
};

const setSidebarTheme = (enabled: string | number | boolean) => {
  const sidebarTheme: SidebarThemeMode = enabled ? 'dark' : 'auto';
  commonStore.setSetting({ sidebarTheme });
  applyTheme(setting.value, { transition: true });
};

const setLanguage = (lang: AppLanguage) => {
  void commonStore.setLanguage(lang);
};

const handleSignOut = async () => {
  if (signingOut.value) return;
  const confirmed = await confirmAction({
    title: t('userProfile.signOutConfirmTitle'),
    message: t('userProfile.signOutConfirmMessage'),
    type: 'warning',
    confirmText: t('userProfile.signOut'),
    cancelText: t('common.cancel'),
  });
  if (!confirmed) return;

  signingOut.value = true;
  try {
    await userStore.LogOut();
  } catch (error) {
    if (!(error instanceof StaleSessionError) && !getAuthSession()) {
      showWarningMessage(t('logoutUnconfirmed'));
    }
  } finally {
    signingOut.value = false;
    if (!getAuthSession()) {
      bypassLeaveGuard = true;
      await router.replace('/login');
    }
  }
};

onBeforeRouteLeave(async () => {
  if (bypassLeaveGuard || !profileDirty.value) return true;
  return await confirmDiscardUnsaved();
});

onMounted(() => {
  unsubscribeAuthSession = subscribeAuthSession(session => {
    authSession.value = session;
  });
  void loadAll();
});

onBeforeUnmount(() => {
  avatarPreviewSeq += 1;
  unsubscribeAuthSession?.();
});
</script>

<style scoped lang="scss">
.user-center {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-5);
}

.user-hero {
  padding: var(--saber-space-5);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
  box-shadow: var(--saber-shadow);
}

.user-hero__identity {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-4);
}

.user-hero__avatar-wrap {
  position: relative;
  width: 72px;
  height: 72px;
  flex: none;
}

.user-hero__avatar {
  display: inline-flex;

  &.user-avatar--image {
    --avatar-border: var(--saber-border-strong);
  }
}

.user-hero__avatar-trigger {
  position: absolute;
  inset: 0;
}

.user-hero__avatar-overlay {
  display: flex;
  width: 72px;
  height: 72px;
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: var(--saber-radius-round);
  color: var(--saber-text-on-accent);
  font-size: var(--saber-font-size-xl);
  background: var(--saber-backdrop);
  opacity: 0;
  cursor: pointer;
  transition: opacity var(--saber-motion-fast);

  &:hover,
  &:focus-visible {
    opacity: 1;
  }

  &:disabled {
    cursor: not-allowed;
  }
}

.user-hero__summary {
  display: flex;
  min-width: 0;
  flex: 1 1 auto;
  flex-direction: column;
  gap: var(--saber-space-2);
}

.user-hero__name-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.user-hero__name {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-xl);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.user-hero__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.user-hero__actions {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: var(--saber-space-1);
}

.user-chip {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-1);
  padding: var(--saber-space-1) var(--saber-space-2);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  background: var(--saber-surface-muted);
  cursor: pointer;
  transition: border-color var(--saber-motion-fast), color var(--saber-motion-fast);

  &:hover {
    border-color: var(--el-color-primary);
    color: var(--saber-text-primary);
  }

  &--static {
    cursor: default;

    &:hover {
      border-color: var(--saber-border);
      color: var(--saber-text-secondary);
    }
  }

  &.is-verified {
    color: var(--saber-text-primary);

    .user-chip__mail-icon {
      color: var(--saber-status-success-text);
    }
  }
}

.user-chip__label {
  color: var(--saber-text-tertiary);
}

.user-chip__value {
  font-variant-numeric: tabular-nums;
}

.user-layout {
  display: grid;
  grid-template-columns: 240px minmax(0, 1fr);
  align-items: start;
  gap: var(--saber-space-5);
}

.user-nav {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
}

.user-nav__item {
  display: flex;
  width: 100%;
  align-items: flex-start;
  gap: var(--saber-space-3);
  padding: var(--saber-space-3);
  border: 1px solid transparent;
  border-radius: var(--saber-radius-surface);
  text-align: left;
  color: var(--saber-text-secondary);
  background: transparent;
  cursor: pointer;
  transition:
    background-color var(--saber-motion-fast),
    border-color var(--saber-motion-fast),
    color var(--saber-motion-fast);

  &:hover {
    background: var(--saber-surface-muted);
    color: var(--saber-text-primary);
  }

  &.is-active {
    border-color: var(--el-color-primary-light-7);
    background: var(--saber-surface);
    color: var(--saber-accent-text);
    box-shadow: var(--saber-shadow);
  }
}

.user-nav__icon {
  margin-top: var(--saber-space-1);
  font-size: var(--saber-font-size-base);
}

.user-nav__text {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: var(--saber-space-1);

  strong {
    font-size: var(--saber-font-size-sm);
    font-weight: 600;
    line-height: var(--saber-line-height-tight);
  }

  span {
    color: var(--saber-text-tertiary);
    font-size: var(--saber-font-size-xs);
    line-height: var(--saber-line-height-tight);
  }
}

.user-content {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: var(--saber-space-5);
}

.user-card {
  padding: var(--saber-space-5);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
  box-shadow: var(--saber-shadow);
}

.user-card__header {
  padding-bottom: var(--saber-space-4);
  margin-bottom: var(--saber-space-4);
  border-bottom: 1px solid var(--saber-border);

  h3 {
    margin: 0;
    color: var(--saber-text-primary);
    font-size: var(--saber-font-size-md);
    font-weight: 600;
    line-height: var(--saber-line-height-tight);
  }

  p {
    margin: var(--saber-space-1) 0 0;
    color: var(--saber-text-secondary);
    font-size: var(--saber-font-size-sm);
    line-height: var(--saber-line-height-normal);
  }
}

.user-hero__pending {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
  margin-top: var(--saber-space-4);
  padding-top: var(--saber-space-3);
  border-top: 1px solid var(--saber-border);
}

.user-hero__pending-actions {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.security-email-disabled {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
  margin-top: var(--saber-space-3);
}

.avatar-hint {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

.user-form {
  &--narrow {
    max-width: 520px;
  }
}

.user-form__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  column-gap: var(--saber-space-5);
  row-gap: var(--saber-space-1);
}

.user-form__span-2 {
  grid-column: span 2;
}

.user-form__footer {
  display: flex;
  justify-content: flex-end;
  gap: var(--saber-space-2);
  padding-top: var(--saber-space-4);
  margin-top: var(--saber-space-2);
  border-top: 1px solid var(--saber-border);
}

.user-form__actions {
  margin-top: var(--saber-space-2);
}

.security-strip {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--saber-space-4);
}

.security-strip__item {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
  padding: var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
  box-shadow: var(--saber-shadow);
}

.security-strip__label {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

.security-strip__value {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 600;

  &.is-ok {
    color: var(--saber-status-success-text);
  }
}

.security-email-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-4);
}

.security-email-row__info {
  min-width: 0;
  flex: 1 1 280px;

  h3 {
    margin: 0;
    color: var(--saber-text-primary);
    font-size: var(--saber-font-size-md);
    font-weight: 600;
  }

  p {
    margin: var(--saber-space-1) 0 0;
    color: var(--saber-text-secondary);
    font-size: var(--saber-font-size-sm);
  }
}

.security-email-row__status {
  display: flex;
  align-items: center;
  gap: var(--saber-space-2);
  margin-top: var(--saber-space-3);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);

  &.is-error {
    color: var(--saber-status-danger-text);
  }
}

.security-email-row__bound {
  margin-top: var(--saber-space-3);
}

.security-email-row__unbound {
  margin-top: var(--saber-space-3);
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

.password-rules {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
  margin: var(--saber-space-2) 0 0;
  padding: 0;
  list-style: none;

  li {
    display: inline-flex;
    align-items: center;
    gap: var(--saber-space-2);
    color: var(--saber-text-tertiary);
    font-size: var(--saber-font-size-xs);
    line-height: 1.5;

    &.is-met {
      color: var(--saber-status-success-text);
    }
  }
}

.session-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-4);
}

.session-row__meta {
  display: flex;
  align-items: center;
  gap: var(--saber-space-3);

  strong {
    display: block;
    color: var(--saber-text-primary);
    font-size: var(--saber-font-size-sm);
    font-weight: 600;
  }

  span {
    display: block;
    margin-top: var(--saber-space-1);
    color: var(--saber-text-tertiary);
    font-size: var(--saber-font-size-xs);
  }
}

.session-row__icon {
  padding: var(--saber-space-2);
  border-radius: var(--saber-radius-control);
  color: var(--saber-accent-text);
  font-size: var(--saber-font-size-lg);
  background: var(--saber-accent-soft);
}

.theme-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--saber-space-4);
}

.theme-option {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--saber-space-1);
  padding: var(--saber-space-4);
  border: 2px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  text-align: left;
  background: var(--saber-surface-muted);
  cursor: pointer;
  transition: border-color var(--saber-motion-fast), background-color var(--saber-motion-fast);

  &.is-active {
    border-color: var(--el-color-primary);
    background: var(--saber-accent-soft);
  }

  strong {
    color: var(--saber-text-primary);
    font-size: var(--saber-font-size-sm);
    font-weight: 600;
  }

  span {
    color: var(--saber-text-secondary);
    font-size: var(--saber-font-size-xs);
    line-height: 1.5;
  }
}

.theme-option__preview {
  position: relative;
  display: block;
  width: 100%;
  height: 64px;
  margin-bottom: var(--saber-space-2);
  overflow: hidden;
  border-radius: var(--saber-radius-control);

  &--light {
    border: 1px solid var(--saber-preview-light-border);
    background: var(--saber-preview-light-bg);

    .theme-option__sidebar,
    .theme-option__header,
    .theme-option__body {
      background: var(--saber-preview-light-surface);
    }

    .theme-option__sidebar {
      border-right: 1px solid var(--saber-preview-light-border);
    }

    .theme-option__header {
      border-bottom: 1px solid var(--saber-preview-light-border);
    }
  }

  &--dark {
    border: 1px solid var(--saber-border-strong);
    background: var(--saber-preview-dark-bg);

    .theme-option__sidebar {
      background: var(--saber-preview-dark-surface);
    }

    .theme-option__header {
      background: var(--saber-preview-dark-header);
    }

    .theme-option__body {
      background: var(--saber-preview-dark-card);
    }
  }

  &--system {
    border: 1px solid var(--saber-border-strong);
    background: var(--saber-preview-system-bg);

    .theme-option__sidebar {
      background: var(--saber-sidebar-bg);
      border-right: 1px solid var(--saber-border);
    }

    .theme-option__header {
      background: var(--saber-header-bg);
      border-bottom: 1px solid var(--saber-border);
    }

    .theme-option__body {
      background: var(--saber-surface);
      border: 1px solid var(--saber-border);
    }
  }
}

.theme-option__sidebar,
.theme-option__header,
.theme-option__body {
  position: absolute;
  display: block;
}

.theme-option__sidebar {
  top: 0;
  bottom: 0;
  left: 0;
  width: 24%;
}

.theme-option__header {
  top: 0;
  right: 0;
  left: 24%;
  height: 22%;
}

.theme-option__body {
  top: 32%;
  right: 8%;
  bottom: 12%;
  left: 30%;
  border-radius: var(--saber-radius-xs);
}

.sidebar-tone-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-4);
  margin-top: var(--saber-space-4);
  padding-top: var(--saber-space-4);
  border-top: 1px solid var(--saber-border);
}

.sidebar-tone-row__info {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
  min-width: 0;

  strong {
    color: var(--saber-text-primary);
    font-size: var(--saber-font-size-sm);
    font-weight: 600;
  }

  span {
    color: var(--saber-text-secondary);
    font-size: var(--saber-font-size-xs);
    line-height: 1.5;
  }
}

.accent-swatches {
  display: flex;
  flex-wrap: wrap;
  gap: var(--saber-space-3);
}

.accent-swatch {
  display: inline-flex;
  width: 30px;
  height: 30px;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: 0;
  border-radius: var(--saber-radius-round);
  color: var(--saber-text-on-primary);
  background: var(--swatch-color);
  cursor: pointer;
  transition: transform var(--saber-motion-fast), box-shadow var(--saber-motion-fast);

  &:hover {
    transform: translateY(-1px);
  }

  &.is-active {
    box-shadow: var(--saber-auth-swatch-ring);
  }
}

.auth-preview {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  height: 168px;
  margin-top: var(--saber-space-4);
  overflow: hidden;
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-auth-canvas-bg);
}

.auth-preview__float {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  width: 248px;
  height: 132px;
  overflow: hidden;
  border: 1px solid var(--saber-border-strong);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
  box-shadow: var(--saber-shadow);
}

.auth-preview__visual {
  position: relative;
  overflow: hidden;
  background: var(--saber-auth-visual-bg);
}

.auth-preview__photo {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.auth-preview__scrim {
  position: absolute;
  inset: 0;
  background: var(--saber-auth-visual-scrim);
}

.auth-preview__brand {
  position: relative;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  margin: var(--saber-space-2);
  border: 1px solid var(--saber-auth-glass-border);
  border-radius: var(--saber-radius-control);
  color: var(--saber-auth-visual-accent);
  background: var(--saber-auth-glass-bg);
}

.auth-preview__mark {
  display: block;
  width: 12px;
  height: 12px;
}

.auth-preview__form {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: var(--saber-space-2);
  padding: var(--saber-space-3);
}

.auth-preview__line {
  width: 100%;
  height: 7px;
  border-radius: var(--saber-radius-round);
  background: var(--saber-auth-preview-bar);

  &--short {
    width: 58%;
  }
}

.auth-preview__btn {
  width: 100%;
  height: 16px;
  margin-top: var(--saber-space-1);
  border-radius: var(--saber-radius-xs);
  color: var(--saber-text-on-primary);
  background: var(--el-color-primary);
}

.auth-preview__badge {
  position: absolute;
  bottom: var(--saber-space-2);
  left: var(--saber-space-3);
  z-index: 2;
  padding: var(--saber-space-1) var(--saber-space-3);
  border: 1px solid var(--saber-auth-glass-border);
  border-radius: var(--saber-radius-round);
  color: var(--saber-auth-visual-text);
  font-size: var(--saber-font-size-xs);
  background: var(--saber-auth-glass-bg);
}

.lang-choices {
  display: flex;
  flex-wrap: wrap;
  gap: var(--saber-space-3);
}

.email-dialog-fallback {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--saber-space-3);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
}

@media (max-width: 960px) {
  .user-layout {
    grid-template-columns: minmax(0, 1fr);
  }

  .user-nav {
    flex-direction: row;
    overflow-x: auto;
    padding-bottom: var(--saber-space-1);
  }

  .user-nav__item {
    width: auto;
    flex: none;
  }

  .user-nav__text span {
    display: none;
  }
}

@media (max-width: 640px) {
  .user-hero__actions {
    align-items: flex-start;
  }

  .user-form__grid,
  .security-strip,
  .theme-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .user-form__span-2 {
    grid-column: auto;
  }
}
</style>
