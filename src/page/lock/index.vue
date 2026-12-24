<template>
  <auth-layout>
    <div class="auth-form-header auth-form-header--lock">
      <user-avatar
        class="lock-avatar"
        :src="avatarUrl"
        :load-error="avatarLoadError"
        :real-name="userInfo?.realName"
        :nick-name="userInfo?.userName"
        :account="userInfo?.account"
        size="lg"
        @error="handleAvatarError"
      />
      <span class="lock-user">{{ userInfo?.userName }}</span>
      <h1>{{ t('login.locked') }}</h1>
      <p>{{ t('login.unlockHint') }}</p>
    </div>

    <el-form
      class="login-form lock-form"
      :class="{ 'is-error': passwdError, 'is-leaving': pass }"
      :disabled="unlocking"
      @submit.prevent="handleLogin"
    >
      <el-form-item>
        <el-input
          v-model="passwd"
          type="password"
          show-password
          autocomplete="current-password"
          :placeholder="t('login.password')"
        >
          <template #prefix>
            <el-icon><Lock /></el-icon>
          </template>
        </el-input>
      </el-form-item>
      <div class="lock-actions">
        <el-button
          type="primary"
          class="login-submit"
          native-type="submit"
          :loading="unlocking"
        >
          <el-icon><Unlock /></el-icon>
          <span>{{ t('login.unlock') }}</span>
        </el-button>
        <el-button class="lock-exit" :disabled="unlocking" @click="handleLogout">
          <el-icon><SwitchButton /></el-icon>
          <span>{{ t('login.exit') }}</span>
        </el-button>
      </div>
    </el-form>
  </auth-layout>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { storeToRefs } from 'pinia';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { Lock, SwitchButton, Unlock } from '@element-plus/icons-vue';
import AuthLayout from '@/components/auth-layout/main.vue';
import UserAvatar from '@/components/user-avatar/main.vue';
import { useCommonStore } from '@/store/common';
import { useTagsStore } from '@/store/tags';
import { useUserStore } from '@/store/user';
import { confirmAction, showErrorMessage, showWarningMessage } from '@/utils/feedback';
import { getAuthSession, StaleSessionError } from '@/utils/session';

const { t } = useI18n();
const router = useRouter();
const userStore = useUserStore();
const tagsStore = useTagsStore();
const commonStore = useCommonStore();

const { userInfo } = storeToRefs(userStore);
const { currentTag } = storeToRefs(tagsStore);
const { lockPassword } = storeToRefs(commonStore);

const avatarUrl = computed(() => userInfo.value?.avatar || '');
const rawAvatar = computed(() => userStore.rawAvatar || '');
const avatarLoadError = ref(false);
const retriedRawAvatar = ref('');
let avatarRetrySeq = 0;

watch(avatarUrl, () => {
  avatarLoadError.value = false;
});

watch(rawAvatar, next => {
  avatarRetrySeq += 1;
  avatarLoadError.value = false;
  if (retriedRawAvatar.value && retriedRawAvatar.value !== next) {
    retriedRawAvatar.value = '';
  }
});

const handleAvatarError = async () => {
  const currentRaw = rawAvatar.value;
  const failedUrl = avatarUrl.value;
  if (
    !currentRaw ||
    retriedRawAvatar.value === currentRaw ||
    typeof userStore.refreshAvatarLink !== 'function'
  ) {
    avatarLoadError.value = true;
    return;
  }
  retriedRawAvatar.value = currentRaw;
  const seq = ++avatarRetrySeq;
  try {
    const refreshed = await userStore.refreshAvatarLink();
    if (seq !== avatarRetrySeq || rawAvatar.value !== currentRaw) return;
    if (
      !avatarUrl.value ||
      refreshed === failedUrl ||
      (!refreshed && avatarUrl.value === failedUrl)
    ) {
      avatarLoadError.value = true;
    }
  } catch {
    if (seq === avatarRetrySeq && rawAvatar.value === currentRaw) {
      avatarLoadError.value = true;
    }
  }
};

const passwd = ref('');
const passwdError = ref(false);
const pass = ref(false);
const unlocking = ref(false);
let errorTimer: ReturnType<typeof setTimeout> | undefined;

const handleLogout = async () => {
  if (unlocking.value) return;
  const confirmed = await confirmAction({
    title: t('navbar.logOut'),
    message: t('layout.lockLogoutConfirm'),
    type: 'warning',
    confirmText: t('login.exit'),
    cancelText: t('common.cancel'),
  });
  if (!confirmed) return;

  unlocking.value = true;
  try {
    await userStore.LogOut();
  } catch (error) {
    if (!(error instanceof StaleSessionError) && !getAuthSession()) {
      showWarningMessage(t('logoutUnconfirmed'));
    }
  } finally {
    unlocking.value = false;
    if (!getAuthSession()) {
      passwd.value = '';
      await router.replace('/login');
    }
  }
};

const handleLogin = async () => {
  if (unlocking.value) return;
  if (passwd.value !== lockPassword.value) {
    passwd.value = '';
    showErrorMessage(t('layout.lockPasswordMismatch'));
    passwdError.value = false;
    if (errorTimer) clearTimeout(errorTimer);
    passwdError.value = true;
    errorTimer = setTimeout(() => {
      passwdError.value = false;
    }, 350);
    return;
  }

  unlocking.value = true;
  pass.value = true;
  try {
    passwd.value = '';
    commonStore.clearLock();
    await router.push({
      path: currentTag.value?.path || '/',
    });
  } finally {
    unlocking.value = false;
  }
};

onBeforeUnmount(() => {
  avatarRetrySeq += 1;
  if (errorTimer) clearTimeout(errorTimer);
  passwd.value = '';
});
</script>
