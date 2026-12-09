<template>
  <el-form class="login-form" label-position="top" :disabled="busy" @submit.prevent="submit">
    <template v-if="!transaction">
      <el-form-item :label="t('login.emailAddress')">
        <el-input
          id="reset-email"
          v-model="email"
          name="username"
          type="email"
          autocomplete="username"
          maxlength="254"
          :placeholder="t('login.emailPlaceholder')"
        />
      </el-form-item>
    </template>
    <template v-else>
      <p class="auth-field-hint" role="status">{{ t('login.forgotAccepted') }}</p>
      <el-form-item :label="t('login.emailCode')">
        <el-input
          id="reset-email-code"
          v-model="emailCode"
          name="one-time-code"
          maxlength="6"
          inputmode="numeric"
          autocomplete="one-time-code"
        />
      </el-form-item>
      <el-form-item :label="t('login.forgotNewPassword')">
        <el-input
          id="reset-new-password"
          v-model="newPassword"
          name="new-password"
          type="password"
          autocomplete="new-password"
          show-password
        />
      </el-form-item>
      <el-form-item :label="t('login.confirmPassword')">
        <el-input
          id="reset-confirm-password"
          v-model="confirmPassword"
          name="confirm-password"
          type="password"
          autocomplete="new-password"
          show-password
        />
      </el-form-item>
    </template>

    <el-form-item v-if="!transaction || resending" :label="t('login.securityCodeLabel')">
      <el-input
        id="reset-captcha"
        v-model="captchaCode"
        maxlength="4"
        inputmode="numeric"
        autocomplete="off"
      >
        <template #append>
          <CaptchaImage
            :src="captchaImage"
            :loading="captchaLoading"
            :disabled="busy"
            @refresh="refreshCaptcha"
          />
        </template>
      </el-input>
    </el-form-item>
    <p v-if="!emailAvailable" class="auth-field-hint" role="status">
      {{ t(isResetDisabledByPolicy ? 'login.forgotDisabledByTenant' : 'login.forgotUnavailable') }}
    </p>
    <p v-else-if="validationError" class="auth-field-error" role="alert">
      {{
        validationError === 'login.forgotPasswordMinLengthRule'
          ? t(validationError, { min: minPasswordLength, max: 64 })
          : t(validationError)
      }}
    </p>
    <el-form-item>
      <el-button
        type="primary"
        native-type="submit"
        class="login-submit"
        :loading="busy"
        :disabled="
          !emailAvailable ||
          ((!transaction || resending) && (captchaLoading || !captchaKey || remaining > 0))
        "
      >
        {{
          !transaction || resending
            ? remaining > 0
              ? t('login.registrationResend', { seconds: remaining })
              : t('login.registrationSendCode')
            : t('login.forgotSubmit')
        }}
      </el-button>
    </el-form-item>
    <div class="auth-login-links reset-links">
      <el-button v-if="transaction" link type="primary" @click="editEmail">
        {{ t('login.forgotEditEmail') }}
      </el-button>
      <el-button
        v-if="transaction && !resending"
        link
        type="primary"
        :disabled="remaining > 0 || !emailAvailable"
        @click="startResending"
      >
        {{ remaining > 0 ? t('login.registrationResend', { seconds: remaining }) : t('login.forgotResend') }}
      </el-button>
      <el-button v-if="resending" link type="primary" @click="cancelResending">
        {{ t('login.forgotCancelResend') }}
      </el-button>
      <el-button link type="primary" @click="leave">{{ t('login.backToLogin') }}</el-button>
    </div>
  </el-form>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { useI18n } from 'vue-i18n';
import { confirmPasswordReset, isMailUnavailableError, sendPasswordResetCode } from '@/api/email';
import { getCaptcha } from '@/api/user';
import CaptchaImage from '@/components/captcha-image/main.vue';

const props = defineProps<{
  tenantId: string;
  initialEmail?: string;
  emailEnabled?: boolean;
  passwordResetEnabled?: boolean;
  passwordMinLength?: number;
}>();
const emit = defineEmits<{ back: []; success: [email: string] }>();
const { t } = useI18n();
const normalizeEmail = (value: string) => value.trim().toLowerCase();
const getBusinessErrorCode = (error: object): number | undefined => {
  if ('code' in error && typeof (error as { code?: number }).code === 'number') {
    return (error as { code?: number }).code;
  }
  return undefined;
};
const email = ref(props.initialEmail || '');
const captchaKey = ref('');
const captchaCode = ref('');
const captchaImage = ref('');
const captchaLoading = ref(false);
const emailCode = ref('');
const newPassword = ref('');
const confirmPassword = ref('');
const transaction = ref('');
const validationError = ref('');
const serviceUnavailable = ref(false);
const resetPolicyDisabled = ref(false);
const isResetDisabledByPolicy = computed(
  () => props.passwordResetEnabled === false || resetPolicyDisabled.value
);
const minPasswordLength = computed(() =>
  Math.max(8, Math.min(32, Number(props.passwordMinLength) || 8))
);
const emailAvailable = computed(
  () =>
    props.emailEnabled !== false &&
    !isResetDisabledByPolicy.value &&
    !serviceUnavailable.value
);
const busy = ref(false);
const resending = ref(false);
const lastSentEmail = ref('');
const deadline = ref(0);
const now = ref(Date.now());
const remaining = computed(() =>
  normalizeEmail(email.value) === lastSentEmail.value
    ? Math.max(0, Math.ceil((deadline.value - now.value) / 1000))
    : 0
);
let timer: ReturnType<typeof setInterval> | undefined;
let captchaRequest = 0;
let alive = true;

function clearCaptcha() {
  ++captchaRequest;
  captchaKey.value = '';
  captchaCode.value = '';
  captchaImage.value = '';
  captchaLoading.value = false;
}

function clearSensitive() {
  clearCaptcha();
  transaction.value = '';
  emailCode.value = '';
  newPassword.value = '';
  confirmPassword.value = '';
  validationError.value = '';
  resending.value = false;
}

async function refreshCaptcha() {
  clearCaptcha();
  const request = captchaRequest;
  captchaLoading.value = true;
  try {
    const response = await getCaptcha();
    if (!alive || request !== captchaRequest) return;
    const data = response.data.data;
    if (data?.captcha_key && data.image) {
      captchaKey.value = data.captcha_key;
      captchaImage.value = data.image;
    }
  } catch {
    // 统一错误提示交给 Axios，图形验证码仍可刷新。
  } finally {
    if (request === captchaRequest) captchaLoading.value = false;
  }
}

function editEmail() {
  if (busy.value) return;
  clearSensitive();
  void refreshCaptcha();
}

function startResending() {
  if (busy.value || remaining.value > 0) return;
  resending.value = true;
  validationError.value = '';
  void refreshCaptcha();
}

function cancelResending() {
  if (busy.value) return;
  resending.value = false;
  validationError.value = '';
  clearCaptcha();
}

function leave() {
  if (busy.value) return;
  clearSensitive();
  emit('back');
}

async function sendCode() {
  if (!emailAvailable.value || captchaLoading.value || !captchaKey.value || remaining.value > 0) return;
  const normalized = normalizeEmail(email.value);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
    validationError.value = 'login.forgotEmailInvalid';
    return;
  }
  if (!/^\d{4}$/.test(captchaCode.value)) {
    validationError.value = 'login.forgotCaptchaInvalid';
    return;
  }
  busy.value = true;
  let accepted = false;
  try {
    const response = await sendPasswordResetCode(props.tenantId, {
      email: normalized,
      captchaKey: captchaKey.value,
      captchaCode: captchaCode.value,
    });
    if (!alive) return;
    const data = response.data.data;
    if (!data?.accepted || data.transaction?.length !== 64) return;
    accepted = true;
    email.value = normalized;
    transaction.value = data.transaction;
    emailCode.value = '';
    resending.value = false;
    lastSentEmail.value = normalized;
    now.value = Date.now();
    const cooldown = data.retryAfterSeconds > 0 ? data.retryAfterSeconds : 60;
    deadline.value = now.value + cooldown * 1000;
    clearCaptcha();
  } catch (error) {
    if (alive && typeof error === 'object' && error !== null && getBusinessErrorCode(error) === 48311) {
      resetPolicyDisabled.value = true;
      clearSensitive();
    } else if (alive && typeof error === 'object' && error !== null && isMailUnavailableError(error)) {
      serviceUnavailable.value = true;
      clearSensitive();
    } else if (alive && error instanceof Error) {
      ElMessage.error?.(error.message);
    }
  } finally {
    busy.value = false;
    if (alive && !accepted && emailAvailable.value) void refreshCaptcha();
  }
}

async function confirmReset() {
  if (!emailAvailable.value) return;
  if (!/^\d{6}$/.test(emailCode.value)) {
    validationError.value = 'login.emailCodePlaceholder';
    return;
  }
  const password = newPassword.value;
  const length = new TextEncoder().encode(password).length;
  const minLength = minPasswordLength.value;
  if (
    length < minLength ||
    length > 64 ||
    !/[a-z]/i.test(password) ||
    !/[0-9]/.test(password) ||
    password.trim().toLowerCase() === email.value
  ) {
    validationError.value =
      minLength > 8 ? 'login.forgotPasswordMinLengthRule' : 'login.forgotPasswordRule';
    return;
  }
  if (password !== confirmPassword.value) {
    validationError.value = 'login.confirmPasswordRule';
    return;
  }
  busy.value = true;
  try {
    const response = await confirmPasswordReset(props.tenantId, {
      email: email.value,
      transaction: transaction.value,
      emailCode: emailCode.value,
      newPassword: password,
      confirmPassword: confirmPassword.value,
    });
    if (alive && response.data.data?.reset === true) {
      clearSensitive();
      ElMessage.success(t('login.forgotSuccess'));
      emit('success', email.value);
    }
  } catch (error) {
    if (alive && typeof error === 'object' && error !== null && getBusinessErrorCode(error) === 48311) {
      resetPolicyDisabled.value = true;
      clearSensitive();
    } else if (alive && typeof error === 'object' && error !== null && isMailUnavailableError(error)) {
      serviceUnavailable.value = true;
      clearSensitive();
    } else if (alive && error instanceof Error) {
      ElMessage.error?.(error.message);
    }
  } finally {
    busy.value = false;
  }
}

function submit() {
  if (!alive || busy.value || !emailAvailable.value) return;
  validationError.value = '';
  return !transaction.value || resending.value ? sendCode() : confirmReset();
}

onMounted(() => {
  if (emailAvailable.value) void refreshCaptcha();
  timer = setInterval(() => { now.value = Date.now(); }, 1000);
});
onBeforeUnmount(() => {
  alive = false;
  clearInterval(timer);
  clearSensitive();
});
</script>

<style scoped>
.reset-links {
  display: flex;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.reset-links .el-button {
  margin-left: 0;
}
</style>
