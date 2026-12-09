<template>
  <el-form
    ref="formRef"
    class="login-form register-form"
    inline-message
    :disabled="submitting || sending"
    :rules="registerRules"
    :model="registerForm"
    label-position="top"
    @submit.prevent="handleRegister"
  >
    <el-form-item
      v-if="website.tenantMode && website.loginTenantVisible"
      prop="tenantId"
      :label="t('login.tenantLabel')"
    >
      <el-input
        v-model="registerForm.tenantId"
        :placeholder="t('login.tenantIdOptional')"
        autocomplete="off"
      >
        <template #prefix
          ><el-icon><OfficeBuilding /></el-icon
        ></template>
      </el-input>
      <div class="register-field-hint">
        {{ t('login.tenantHint', { tenant: config.defaultTenantId || '000000' }) }}
      </div>
    </el-form-item>
    <el-form-item prop="email" :label="t('login.emailAddress')" :error="availabilityError()">
      <el-input
        v-model.trim="registerForm.email"
        id="register-email"
        name="email"
        type="email"
        autocomplete="email"
        :placeholder="t('login.emailPlaceholder')"
        @input="identityChanged('email')"
        @blur="checkField('email')"
      >
        <template #prefix
          ><el-icon><Message /></el-icon
        ></template>
      </el-input>
      <p
        v-if="availability.fields.email.status === 'checking'"
        class="register-field-hint"
        role="status"
      >
        {{ t('login.registrationChecking') }}
      </p>
    </el-form-item>
    <el-form-item prop="name" :label="t('login.nicknameLabel')">
      <el-input
        v-model="registerForm.name"
        :placeholder="t('login.nicknameOptional')"
        autocomplete="off"
      >
        <template #prefix
          ><el-icon><User /></el-icon
        ></template>
      </el-input>
    </el-form-item>
    <el-form-item prop="password" :label="t('login.passwordLabel')">
      <el-input
        v-model="registerForm.password"
        id="register-password"
        name="new-password"
        type="password"
        show-password
        :placeholder="t('login.registerPassword')"
        autocomplete="new-password"
      >
        <template #prefix
          ><el-icon><Lock /></el-icon
        ></template>
      </el-input>
    </el-form-item>
    <el-form-item prop="confirmPassword" :label="t('login.confirmPassword')">
      <el-input
        v-model="registerForm.confirmPassword"
        id="register-password-confirm"
        name="confirm-password"
        type="password"
        show-password
        :placeholder="t('login.confirmPassword')"
        autocomplete="new-password"
      >
        <template #prefix
          ><el-icon><Lock /></el-icon
        ></template>
      </el-input>
    </el-form-item>
    <el-form-item prop="captchaCode" :label="t('login.securityCodeLabel')" class="login-code">
      <el-input
        v-model="registerForm.captchaCode"
        maxlength="4"
        inputmode="numeric"
        :placeholder="t('login.code')"
        autocomplete="off"
      >
        <template #prefix
          ><el-icon><Key /></el-icon
        ></template>
        <template #append>
          <CaptchaImage
            :src="registerForm.image"
            :loading="captchaLoading"
            :disabled="submitting || sending || !emailServiceAvailable"
            @refresh="refreshCode"
          />
        </template>
      </el-input>
    </el-form-item>
    <el-form-item prop="emailCode" :label="t('login.emailCode')">
      <el-input
        v-model="registerForm.emailCode"
        name="one-time-code"
        autocomplete="one-time-code"
        inputmode="numeric"
        maxlength="6"
        :placeholder="t('login.emailCodePlaceholder')"
      >
        <template #prefix
          ><el-icon><Key /></el-icon
        ></template>
        <template #append>
          <el-button
            :loading="sending"
            :disabled="submitting || cooldown > 0 || captchaLoading || !emailServiceAvailable"
            @click="sendCode"
          >
            {{
              cooldown > 0
                ? t('login.registrationResend', { seconds: cooldown })
                : t('login.registrationSendCode')
            }}
          </el-button>
        </template>
      </el-input>
      <p v-if="!emailServiceAvailable" class="register-field-hint" role="status">
        {{ t('login.emailDisabled') }}
      </p>
      <p v-else-if="registerForm.transaction" class="register-field-hint" role="status">
        {{ t('login.registrationCodeAccepted') }}
      </p>
    </el-form-item>
    <el-form-item
      v-if="requireLegalCheckbox"
      class="register-legal-item"
      :error="legalConsentError"
    >
      <div class="register-legal-row">
        <el-checkbox v-model="legalAgreed" @change="legalConsentError = ''">
          <span>{{ t('login.legalAgreePrefix') }}</span>
        </el-checkbox>
        <button
          type="button"
          class="register-legal-link"
          @click="emit('open-legal', 'terms')"
        >
          {{ termsTitle }}
        </button>
        <span>{{ t('login.legalAnd') }}</span>
        <button
          type="button"
          class="register-legal-link"
          @click="emit('open-legal', 'privacy')"
        >
          {{ privacyTitle }}
        </button>
      </div>
    </el-form-item>
    <p v-else-if="showLegalLinks" class="register-legal-links">
      <button
        type="button"
        class="register-legal-link"
        @click="emit('open-legal', 'terms')"
      >
        {{ termsTitle }}
      </button>
      <span aria-hidden="true">·</span>
      <button
        type="button"
        class="register-legal-link"
        @click="emit('open-legal', 'privacy')"
      >
        {{ privacyTitle }}
      </button>
    </p>
    <el-form-item>
      <el-button
        type="primary"
        native-type="submit"
        :loading="submitting"
        :disabled="sending || checking || !emailServiceAvailable || !registerForm.transaction"
        class="login-submit"
      >
        {{ t('login.registerSubmit') }}
      </el-button>
    </el-form-item>
    <el-button
      class="register-back"
      link
      type="primary"
      :disabled="submitting || sending"
      @click="emit('back')"
    >
      {{ t('login.backToLogin') }}
    </el-button>
  </el-form>
</template>

<script setup lang="ts">
import { Key, Lock, Message, OfficeBuilding, User } from '@element-plus/icons-vue';
import { ElMessage, type FormInstance, type FormRules } from 'element-plus';
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import type { LegalSettingDoc } from '@/api/system/settingsCenter';
import CaptchaImage from '@/components/captcha-image/main.vue';
import {
  getCaptcha,
  registerUser,
  sendRegistrationCode,
  type RegisterConfig,
  type RegisterPayload,
  type RegisterResult,
  type RegistrationField,
} from '@/api/user';
import website from '@/config/website';
import { useRegistrationAvailability } from '@/composables/useRegistrationAvailability';
import { BladeBusinessError } from '@/axios';

const DEFAULT_TENANT_ID = '000000';
type ValidationCallback = (error?: Error) => void;

const normalizeTenantId = (tenantId?: string | null) => String(tenantId || '').trim();

const props = defineProps<{
  config: RegisterConfig;
  emailEnabled?: boolean;
  legal?: LegalSettingDoc;
}>();

const emit = defineEmits<{
  back: [];
  success: [result: RegisterResult];
  'submitting-change': [busy: boolean];
  'open-legal': [kind: 'terms' | 'privacy'];
}>();

const { t } = useI18n();
const availability = useRegistrationAvailability();
const formRef = ref<FormInstance>();

const submitting = ref(false);
const sending = ref(false);
const emailUnavailable = ref(false);
const emailServiceAvailable = computed(
  () => props.emailEnabled !== false && !emailUnavailable.value
);
const passwordMinLength = computed(() => Math.max(8, Number(props.config.passwordMinLength) || 8));
const passwordMaxLength = computed(() => Math.max(passwordMinLength.value, Number(props.config.passwordMaxLength) || 64));
const showLegalLinks = computed(() => props.legal?.showLinks === true);
const requireLegalCheckbox = computed(
  () => showLegalLinks.value && props.legal?.requireCheckboxOnRegister === true
);
const legalAgreed = ref(false);
const legalConsentError = ref('');
const termsTitle = computed(
  () => props.legal?.terms?.title?.trim() || t('login.legalTermsDefaultTitle')
);
const privacyTitle = computed(
  () => props.legal?.privacy?.title?.trim() || t('login.legalPrivacyDefaultTitle')
);
let alive = true;
let identityVersion = 0;
const now = ref(Date.now());
const deadlines = new Map<string, number>();
let timer: ReturnType<typeof setInterval> | undefined;
const captchaLoading = ref(false);
let captchaRequest = 0;

const registerForm = reactive({
  tenantId: normalizeTenantId(props.config.defaultTenantId) || DEFAULT_TENANT_ID,
  email: '',
  emailCode: '',
  transaction: '',
  name: '',
  password: '',
  confirmPassword: '',
  captchaKey: '',
  captchaCode: '',
  image: '',
});

const checking = computed(() => availability.fields.email.status === 'checking');

const emailKey = () =>
  JSON.stringify([registerForm.tenantId, registerForm.email.trim().toLowerCase()]);

const cooldown = computed(() =>
  Math.max(0, Math.ceil(((deadlines.get(emailKey()) || 0) - now.value) / 1000))
);

const validateCaptcha = (value: string, callback: ValidationCallback) => {
  if ((!registerForm.transaction || sending.value) && !/^\d{4}$/.test(value)) {
    callback(new Error(t('login.captchaRule')));
    return;
  }
  callback();
};

const validatePassword = (value: string, callback: ValidationCallback) => {
  const password = String(value || '');
  const min = passwordMinLength.value;
  const max = passwordMaxLength.value;
  if (
    password.length < min ||
    password.length > max ||
    !/[A-Za-z]/.test(password) ||
    !/\d/.test(password) ||
    password.toLowerCase() ===
      String(registerForm.email || '')
        .trim()
        .toLowerCase()
  ) {
    callback(new Error(t('login.passwordRule', { min, max })));
    return;
  }
  callback();
};

const validateConfirmPassword = (value: string, callback: ValidationCallback) => {
  if (value !== registerForm.password) {
    callback(new Error(t('login.confirmPasswordRule')));
    return;
  }
  callback();
};

const registerRules: FormRules = {
  tenantId: [{ max: 12, message: t('login.tenantIdRule'), trigger: 'blur' }],
  email: [
    { required: true, message: t('login.emailPlaceholder'), trigger: 'blur' },
    { type: 'email', max: 254, message: t('login.emailInvalid'), trigger: 'blur' },
  ],
  emailCode: [
    {
      required: true,
      pattern: /^\d{6}$/,
      message: t('login.emailCodePlaceholder'),
      trigger: 'blur',
    },
  ],
  name: [{ max: 20, message: t('login.nicknameRule'), trigger: 'blur' }],
  password: [
    {
      required: true,
      validator: (_rule, value, callback) => validatePassword(value, callback),
      trigger: 'blur',
    },
  ],
  confirmPassword: [
    {
      required: true,
      validator: (_rule, value, callback) => validateConfirmPassword(value, callback),
      trigger: 'blur',
    },
  ],
  captchaCode: [
    {
      validator: (_rule, value, callback) => validateCaptcha(value, callback),
      trigger: 'blur',
    },
  ],
};

const identityChanged = (field: RegistrationField) => {
  ++identityVersion;
  availability.invalidate(field);
  registerForm.transaction = '';
  registerForm.emailCode = '';
};

const availabilityError = (): string => {
  const status = availability.fields.email.status;
  if (status === 'occupied') return t('login.registrationEmailTaken');
  return status === 'failed' ? t('login.registrationCheckFailed') : '';
};

const checkField = async (field: RegistrationField): Promise<boolean> => {
  if (!(await formRef.value?.validateField(field).catch(() => false))) return false;
  return await availability.check(
    normalizeTenantId(registerForm.tenantId),
    field,
    registerForm.email
  );
};

const refreshCode = async () => {
  const request = ++captchaRequest;
  captchaLoading.value = true;
  registerForm.captchaKey = '';
  registerForm.captchaCode = '';
  registerForm.image = '';
  try {
    const response = await getCaptcha();
    if (!alive || request !== captchaRequest) return;
    const data = response.data.data;
    if (!data?.captcha_key || !data.image) return;
    registerForm.captchaKey = data.captcha_key;
    registerForm.image = data.image;
  } catch {
    // 请求错误由统一拦截器提示，保留原位刷新入口。
  } finally {
    if (request === captchaRequest) captchaLoading.value = false;
  }
};

const clearSensitive = (refresh = false) => {
  registerForm.password = '';
  registerForm.confirmPassword = '';
  registerForm.captchaCode = '';
  registerForm.emailCode = '';
  registerForm.transaction = '';
  if (refresh) void refreshCode();
};

const sendCode = async () => {
  if (
    !emailServiceAvailable.value ||
    sending.value ||
    submitting.value ||
    cooldown.value > 0 ||
    captchaLoading.value ||
    !registerForm.captchaKey
  ) {
    return;
  }
  sending.value = true;
  emit('submitting-change', true);
  const version = identityVersion;
  let requested = false;
  try {
    if (!(await formRef.value?.validateField(['email', 'captchaCode']).catch(() => false))) {
      return;
    }
    if (!(await checkField('email'))) return;
    if (!alive || version !== identityVersion) return;
    requested = true;
    const response = await sendRegistrationCode({ ...registerForm });
    if (!alive || version !== identityVersion) return;
    const result = response.data.data;
    if (!result?.accepted || result.transaction?.length !== 64) {
      throw new Error(t('login.emailOperationFailed'));
    }
    registerForm.transaction = result.transaction;
    registerForm.emailCode = '';
    now.value = Date.now();
    deadlines.set(
      emailKey(),
      now.value + Math.max(0, Math.min(60, result.retryAfterSeconds ?? 60)) * 1000
    );
  } catch (error) {
    if (alive && version === identityVersion) {
      if (error instanceof BladeBusinessError && error.code === 48401) {
        emailUnavailable.value = true;
        registerForm.transaction = '';
        registerForm.emailCode = '';
        registerForm.captchaKey = '';
        registerForm.captchaCode = '';
        registerForm.image = '';
      } else {
        ElMessage.error(
          error instanceof Error ? error.message : t('login.emailOperationFailed')
        );
      }
    }
  } finally {
    if (alive) {
      sending.value = false;
      emit('submitting-change', false);
      if (requested && emailServiceAvailable.value) void refreshCode();
    }
  }
};

const handleRegister = async () => {
  if (!emailServiceAvailable.value || submitting.value || sending.value) return;
  if (requireLegalCheckbox.value && !legalAgreed.value) {
    legalConsentError.value = t('login.legalCheckboxRequired');
    ElMessage.error(legalConsentError.value);
    return;
  }
  legalConsentError.value = '';
  submitting.value = true;
  emit('submitting-change', true);
  const version = identityVersion;
  try {
    if (!(await formRef.value?.validate().catch(() => false))) return;
    if (!(await checkField('email'))) return;
    if (!registerForm.transaction || !alive || version !== identityVersion) return;
    const payload: RegisterPayload = {
      tenantId: normalizeTenantId(registerForm.tenantId),
      name: registerForm.name.trim(),
      password: registerForm.password,
      confirmPassword: registerForm.confirmPassword,
      email: registerForm.email.trim().toLowerCase(),
      emailCode: registerForm.emailCode,
      transaction: registerForm.transaction,
      captchaKey: '',
      captchaCode: '',
    };
    const response = await registerUser(payload);
    if (!alive || version !== identityVersion) return;
    if (!response.data.success) {
      throw new Error(response.data.msg || t('login.registerFailed'));
    }
    clearSensitive();
    ElMessage.success(t('login.registerSuccess'));
    emit('success', response.data.data);
  } catch (error) {
    if (alive && version === identityVersion) {
      if (error instanceof BladeBusinessError && error.code === 40008) {
        availability.invalidate('email');
        await checkField('email');
      }
      if (!(error instanceof BladeBusinessError)) {
        ElMessage.error(error instanceof Error ? error.message : t('login.registerFailed'));
      }
      registerForm.emailCode = '';
    }
  } finally {
    if (alive) {
      submitting.value = false;
      emit('submitting-change', false);
    }
  }
};

watch(
  () => registerForm.tenantId,
  () => {
    identityChanged('email');
    registerForm.password = '';
    registerForm.confirmPassword = '';
  }
);

watch(
  () => registerForm.password,
  () => {
    if (registerForm.confirmPassword) {
      void formRef.value?.validateField('confirmPassword').catch(() => {});
    }
  }
);

onMounted(() => {
  if (emailServiceAvailable.value) void refreshCode();
  timer = setInterval(() => {
    now.value = Date.now();
  }, 1000);
});

onBeforeUnmount(() => {
  alive = false;
  ++captchaRequest;
  ++identityVersion;
  availability.invalidate('email');
  if (timer) clearInterval(timer);
  clearSensitive();
});
</script>

<style scoped>
.register-legal-row,
.register-legal-links {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-1);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

.register-legal-links {
  justify-content: center;
  margin: 0 0 var(--saber-space-3);
}

.register-legal-link {
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--saber-accent-text);
  font: inherit;
  cursor: pointer;
  text-decoration: underline;
  text-underline-offset: 2px;
}
</style>
