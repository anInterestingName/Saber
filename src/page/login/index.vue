<template>
  <auth-layout>
    <div class="auth-form-header">
      <h1>{{ t(copy[mode].title) }}</h1>
      <p>{{ t(copy[mode].hint) }}</p>
    </div>
    <div class="auth-form-stage">
      <user-login
        v-if="mode === 'login'"
        :prefill="loginPrefill"
        @busy-change="loginBusy = $event"
      />
      <register-form
        v-if="mode === 'register' && registerConfig.enabled && emailEnabled"
        :config="registerConfig"
        :email-enabled="emailEnabled"
        @back="mode = 'login'"
        @success="handleRegisterSuccess"
      />
      <forgot-password
        v-if="mode === 'forgot' && emailEnabled"
        :tenant-id="loginPrefill?.tenantId || website.defaultTenantId"
        :initial-email="loginPrefill?.account"
        :email-enabled="emailEnabled"
        @back="mode = 'login'"
        @success="handleResetSuccess"
      />
      <div v-if="mode === 'login'" class="auth-login-links auth-register-entry">
        <el-button
          link
          type="primary"
          :disabled="loginBusy || emailConfigLoading || !emailEnabled"
          aria-describedby="password-reset-availability"
          @click="mode = 'forgot'"
        >
          {{ t('login.forgotPassword') }}
        </el-button>
        <span class="auth-register-entry__signup">
          <span>{{ t('login.noAccount') }}</span>
          <el-button
            link
            type="primary"
            :disabled="
              loginBusy ||
              registerConfigLoading ||
              !registerConfig.enabled ||
              emailConfigLoading ||
              !emailEnabled
            "
            aria-describedby="register-availability"
            @click="mode = 'register'"
          >
            {{ t('login.register') }}
          </el-button>
        </span>
      </div>
      <p
        v-if="mode === 'login' && (emailConfigLoading || !emailEnabled)"
        id="password-reset-availability"
        class="auth-field-hint"
        role="status"
      >
        {{
          t(
            emailConfigLoading
              ? 'login.forgotConfigLoading'
              : emailConfigFailed
              ? 'login.emailConfigFailed'
              : 'login.forgotUnavailable'
          )
        }}
      </p>
      <p
        v-if="
          mode === 'login' &&
          (!registerConfig.enabled || (!emailConfigLoading && !emailEnabled && !emailConfigFailed))
        "
        id="register-availability"
        class="auth-field-hint"
        role="status"
      >
        {{
          t(
            registerConfigLoading
              ? 'login.registerConfigLoading'
              : registerConfigFailed
              ? 'login.registerConfigUnavailable'
              : !registerConfig.enabled
              ? 'login.registerNotEnabled'
              : 'login.emailDisabled'
          )
        }}
      </p>
    </div>
  </auth-layout>
</template>

<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import website from '@/config/website';
import { getRegisterConfig, type RegisterConfig, type RegisterResult } from '@/api/user';
import AuthLayout from '@/components/auth-layout/main.vue';
import UserLogin from './userlogin.vue';
import RegisterForm from './register.vue';
import ForgotPassword from './forgot-password.vue';
import { useEmailLoginConfig } from '@/composables/useEmailLoginConfig';
import { useUserStore } from '@/store/user';
import { showWarningMessage } from '@/utils/feedback';

const { t } = useI18n();
const userStore = useUserStore();
const mode = ref<'login' | 'register' | 'forgot'>('login');
const copy = {
  login: { title: 'login.welcome', hint: 'login.welcomeHint' },
  register: { title: 'login.registerTitle', hint: 'login.registerHint' },
  forgot: { title: 'login.forgotTitle', hint: 'login.forgotHint' },
};
const {
  enabled: emailEnabled,
  loading: emailConfigLoading,
  failed: emailConfigFailed,
} = useEmailLoginConfig();
const loginBusy = ref(false);
const loginPrefill = ref<{ tenantId?: string; account?: string }>();
const registerConfigLoading = ref(true);
const registerConfigFailed = ref(false);
const registerConfig = ref<RegisterConfig>({
  enabled: false,
  defaultTenantId: website.defaultTenantId || '000000',
  captchaEnabled: true,
  accountMinLength: 4,
  accountMaxLength: 32,
  passwordMinLength: 8,
  passwordMaxLength: 64,
});

const loadRegisterConfig = async () => {
  registerConfigLoading.value = true;
  registerConfigFailed.value = false;
  try {
    const response = await getRegisterConfig(website.defaultTenantId);
    const data = response.data?.data;
    if (response.data?.success && data && typeof data.enabled === 'boolean') {
      registerConfig.value = {
        enabled: data.enabled === true,
        defaultTenantId: data.defaultTenantId || website.defaultTenantId || '000000',
        captchaEnabled: data.captchaEnabled !== false,
        accountMinLength: Number(data.accountMinLength) || 4,
        accountMaxLength: Number(data.accountMaxLength) || 32,
        passwordMinLength: Number(data.passwordMinLength) || 8,
        passwordMaxLength: Number(data.passwordMaxLength) || 64,
      };
    } else {
      registerConfig.value.enabled = false;
      registerConfigFailed.value = true;
    }
  } catch {
    // 配置查询失败默认关闭注册入口，绝不因异常误开启。
    registerConfig.value.enabled = false;
    registerConfigFailed.value = true;
  } finally {
    registerConfigLoading.value = false;
  }
};

const handleRegisterSuccess = (result?: RegisterResult) => {
  if (result) {
    loginPrefill.value = {
      tenantId: result.tenantId,
      account: result.account,
    };
  }
  mode.value = 'login';
};

const handleResetSuccess = (account: string) => {
  loginPrefill.value = { ...loginPrefill.value, account };
  mode.value = 'login';
};

const consumeSessionNotice = () => {
  const notice = userStore.sessionNotice;
  if (!notice) return;
  userStore.sessionNotice = '';
  showWarningMessage(
    t(notice === 'expired' ? 'login.sessionExpired' : 'login.sessionUnavailable')
  );
};

watch(
  () => userStore.sessionNotice,
  notice => {
    if (notice) consumeSessionNotice();
  }
);

onMounted(() => {
  consumeSessionNotice();
  void loadRegisterConfig();
});
</script>

<style scoped>
.auth-register-entry {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
  margin-top: var(--saber-space-4);
  font-size: var(--saber-font-size-xs);
}
.auth-register-entry__signup {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-1);
}
</style>
