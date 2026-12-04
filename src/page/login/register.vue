<template>
  <el-form
    ref="registerForm"
    class="login-form register-form"
    inline-message
    :disabled="submitting || sending"
    :rules="registerRules"
    :model="registerForm"
    label-position="top"
    @submit.prevent="handleRegister"
  >
    <el-form-item v-if="website.tenantMode && website.loginTenantVisible" prop="tenantId">
      <el-input
        v-model="registerForm.tenantId"
        :placeholder="t('login.tenantIdOptional')"
        autocomplete="off"
      >
        <template #prefix><i class="icon-quanxian"></i></template>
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
      />
      <p
        v-if="availability.fields.email.status === 'checking'"
        class="register-field-hint"
        role="status"
      >
        {{ t('login.registrationChecking') }}
      </p>
    </el-form-item>
    <el-form-item prop="name">
      <el-input
        v-model="registerForm.name"
        :placeholder="t('login.nicknameOptional')"
        autocomplete="off"
      >
        <template #prefix><i class="icon-yonghu"></i></template>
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
        <template #prefix><i class="icon-mima"></i></template>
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
        @keyup.enter="handleRegister"
      >
        <template #prefix><i class="icon-mima"></i></template>
      </el-input>
    </el-form-item>
    <el-form-item prop="captchaCode" class="login-code">
      <el-input
        v-model="registerForm.captchaCode"
        maxlength="4"
        inputmode="numeric"
        :placeholder="t('login.code')"
        autocomplete="off"
      >
        <template #prefix><i class="icon-yanzhengma"></i></template>
        <template #append>
          <CaptchaImage
            :src="registerForm.image"
            :loading="captchaLoading"
            :disabled="submitting || sending"
            @refresh="refreshCode"
          />
        </template>
      </el-input>
    </el-form-item>
    <el-form-item prop="emailCode" :label="t('login.emailCodePlaceholder')">
      <el-input
        v-model="registerForm.emailCode"
        name="one-time-code"
        autocomplete="one-time-code"
        inputmode="numeric"
        maxlength="6"
        :placeholder="t('login.emailCodePlaceholder')"
      >
        <template #append>
          <el-button
            :loading="sending"
            :disabled="submitting || cooldown > 0 || captchaLoading"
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
      <p v-if="registerForm.transaction" class="register-field-hint" role="status">
        {{ t('login.registrationCodeAccepted') }}
      </p>
    </el-form-item>
    <el-form-item>
      <el-button
        type="primary"
        :loading="submitting"
        :disabled="sending || checking || !registerForm.transaction"
        class="login-submit"
        @click.prevent="handleRegister"
      >
        {{ t('login.registerSubmit') }}
      </el-button>
    </el-form-item>
    <el-button
      class="register-back"
      link
      type="primary"
      :disabled="submitting || sending"
      @click="$emit('back')"
    >
      {{ t('login.backToLogin') }}
    </el-button>
  </el-form>
</template>

<script lang="ts">
import { ElMessage, type FormInstance } from 'element-plus';
import { defineComponent, type PropType } from 'vue';
import { useI18n } from 'vue-i18n';
import CaptchaImage from '@/components/captcha-image/main.vue';
import {
  getCaptcha,
  registerUser,
  sendRegistrationCode,
  type RegisterConfig,
  type RegisterPayload,
  type RegistrationField,
} from '@/api/user';
import website from '@/config/website';
import { useRegistrationAvailability } from '@/composables/useRegistrationAvailability';
import { BladeBusinessError } from '@/axios';

const DEFAULT_TENANT_ID = '000000';
type ValidationCallback = (error?: Error) => void;

const normalizeTenantId = (tenantId?: string | null) => String(tenantId || '').trim();

export default defineComponent({
  name: 'registerForm',
  components: { CaptchaImage },
  emits: ['back', 'success', 'submitting-change'],
  props: {
    config: {
      type: Object as PropType<RegisterConfig>,
      required: true,
    },
  },
  setup() {
    const { t } = useI18n();
    return { t, website, availability: useRegistrationAvailability() };
  },
  data() {
    return {
      submitting: false,
      sending: false,
      alive: true,
      identityVersion: 0,
      now: Date.now(),
      deadlines: new Map<string, number>(),
      timer: undefined as ReturnType<typeof setInterval> | undefined,
      captchaLoading: false,
      captchaRequest: 0,
      registerForm: {
        tenantId: normalizeTenantId(this.config.defaultTenantId) || DEFAULT_TENANT_ID,
        email: '',
        emailCode: '',
        transaction: '',
        name: '',
        password: '',
        confirmPassword: '',
        captchaKey: '',
        captchaCode: '',
        image: '',
      },
      registerRules: {
        tenantId: [{ max: 12, message: this.t('login.tenantIdRule'), trigger: 'blur' }],
        email: [
          { required: true, message: this.t('login.emailPlaceholder'), trigger: 'blur' },
          { type: 'email', max: 254, message: this.t('login.emailInvalid'), trigger: 'blur' },
        ],
        emailCode: [
          {
            required: true,
            pattern: /^\d{6}$/,
            message: this.t('login.emailCodePlaceholder'),
            trigger: 'blur',
          },
        ],
        name: [{ max: 20, message: this.t('login.nicknameRule'), trigger: 'blur' }],
        password: [
          {
            required: true,
            validator: (rule, value, callback) => this.validatePassword(value, callback),
            trigger: 'blur',
          },
        ],
        confirmPassword: [
          {
            required: true,
            validator: (rule, value, callback) => this.validateConfirmPassword(value, callback),
            trigger: 'blur',
          },
        ],
        captchaCode: [
          {
            validator: (_rule, value, callback) => this.validateCaptcha(value, callback),
            trigger: 'blur',
          },
        ],
      },
    };
  },
  computed: {
    checking(): boolean {
      return this.availability.fields.email.status === 'checking';
    },
    cooldown(): number {
      return Math.max(0, Math.ceil(((this.deadlines.get(this.emailKey()) || 0) - this.now) / 1000));
    },
  },
  watch: {
    'registerForm.tenantId'() {
      this.identityChanged('email');
      this.registerForm.password = '';
      this.registerForm.confirmPassword = '';
    },
  },
  created() {
    this.refreshCode();
    this.timer = setInterval(() => {
      this.now = Date.now();
    }, 1000);
  },
  beforeUnmount() {
    this.alive = false;
    ++this.captchaRequest;
    ++this.identityVersion;
    this.availability.invalidate('email');
    if (this.timer) clearInterval(this.timer);
    this.clearSensitive();
  },
  methods: {
    emailKey(): string {
      return JSON.stringify([
        this.registerForm.tenantId,
        this.registerForm.email.trim().toLowerCase(),
      ]);
    },
    identityChanged(field: RegistrationField) {
      ++this.identityVersion;
      this.availability.invalidate(field);
      this.registerForm.transaction = '';
      this.registerForm.emailCode = '';
    },
    availabilityError(): string {
      const status = this.availability.fields.email.status;
      if (status === 'occupied') return this.t('login.registrationEmailTaken');
      return status === 'failed' ? this.t('login.registrationCheckFailed') : '';
    },
    async checkField(field: RegistrationField): Promise<boolean> {
      const form = this.$refs.registerForm as FormInstance;
      if (!(await form.validateField(field).catch(() => false))) return false;
      return await this.availability.check(
        normalizeTenantId(this.registerForm.tenantId),
        field,
        this.registerForm.email
      );
    },
    async sendCode() {
      if (
        this.sending ||
        this.submitting ||
        this.cooldown > 0 ||
        this.captchaLoading ||
        !this.registerForm.captchaKey
      )
        return;
      this.sending = true;
      this.$emit('submitting-change', true);
      const version = this.identityVersion;
      const form = this.$refs.registerForm as FormInstance;
      let requested = false;
      try {
        if (!(await form.validateField(['email', 'captchaCode']).catch(() => false)))
          return;
        if (!(await this.checkField('email'))) return;
        if (!this.alive || version !== this.identityVersion) return;
        requested = true;
        const response = await sendRegistrationCode({ ...this.registerForm });
        if (!this.alive || version !== this.identityVersion) return;
        const result = response.data.data;
        if (!result?.accepted || result.transaction?.length !== 64)
          throw new Error(this.t('login.emailOperationFailed'));
        this.registerForm.transaction = result.transaction;
        this.registerForm.emailCode = '';
        this.now = Date.now();
        this.deadlines.set(
          this.emailKey(),
          this.now + Math.max(0, Math.min(60, result.retryAfterSeconds ?? 60)) * 1000
        );
      } catch (error) {
        if (this.alive && version === this.identityVersion)
          ElMessage.error(
            error instanceof Error ? error.message : this.t('login.emailOperationFailed')
          );
      } finally {
        if (this.alive) {
          this.sending = false;
          this.$emit('submitting-change', false);
          if (requested) void this.refreshCode();
        }
      }
    },
    validateCaptcha(value: string, callback: ValidationCallback) {
      if ((!this.registerForm.transaction || this.sending) && !/^\d{4}$/.test(value))
        callback(new Error(this.t('login.captchaRule')));
      else callback();
    },
    validatePassword(value: string, callback: ValidationCallback) {
      const password = String(value || '');
      const min = this.config.passwordMinLength || 8;
      const max = this.config.passwordMaxLength || 64;
      if (
        password.length < min ||
        password.length > max ||
        !/[A-Za-z]/.test(password) ||
        !/\d/.test(password) ||
        password.toLowerCase() ===
          String(this.registerForm.email || '')
            .trim()
            .toLowerCase()
      ) {
        callback(new Error(this.t('login.passwordRule', { min, max })));
        return;
      }
      callback();
    },
    validateConfirmPassword(value: string, callback: ValidationCallback) {
      if (value !== this.registerForm.password) {
        callback(new Error(this.t('login.confirmPasswordRule')));
        return;
      }
      callback();
    },
    async refreshCode() {
      const request = ++this.captchaRequest;
      this.captchaLoading = true;
      this.registerForm.captchaKey = '';
      this.registerForm.captchaCode = '';
      this.registerForm.image = '';
      try {
        const response = await getCaptcha();
        if (!this.alive || request !== this.captchaRequest) return;
        const data = response.data.data;
        if (!data?.captcha_key || !data.image) return;
        this.registerForm.captchaKey = data.captcha_key;
        this.registerForm.image = data.image;
      } catch {
        // 请求错误由统一拦截器提示，保留原位刷新入口。
      } finally {
        if (request === this.captchaRequest) this.captchaLoading = false;
      }
    },
    clearSensitive(refresh = false) {
      this.registerForm.password = '';
      this.registerForm.confirmPassword = '';
      this.registerForm.captchaCode = '';
      this.registerForm.emailCode = '';
      this.registerForm.transaction = '';
      if (refresh) this.refreshCode();
    },
    async handleRegister() {
      if (this.submitting || this.sending) return;
      this.submitting = true;
      this.$emit('submitting-change', true);
      const version = this.identityVersion;
      const form = this.$refs.registerForm as FormInstance;
      try {
        if (!(await form.validate().catch(() => false))) return;
        if (!(await this.checkField('email'))) return;
        if (!this.registerForm.transaction || !this.alive || version !== this.identityVersion)
          return;
        const payload: RegisterPayload = {
          tenantId: normalizeTenantId(this.registerForm.tenantId),
          name: this.registerForm.name.trim(),
          password: this.registerForm.password,
          confirmPassword: this.registerForm.confirmPassword,
          email: this.registerForm.email.trim().toLowerCase(),
          emailCode: this.registerForm.emailCode,
          transaction: this.registerForm.transaction,
          captchaKey: '',
          captchaCode: '',
        };
        const response = await registerUser(payload);
        if (!this.alive || version !== this.identityVersion) return;
        if (!response.data.success)
          throw new Error(response.data.msg || this.t('login.registerFailed'));
        this.clearSensitive();
        ElMessage.success(this.t('login.registerSuccess'));
        this.$emit('success', response.data.data);
      } catch (error) {
        if (this.alive && version === this.identityVersion) {
          if (error instanceof BladeBusinessError && error.code === 40008) {
            this.availability.invalidate('email');
            await this.checkField('email');
          }
          if (!(error instanceof BladeBusinessError))
            ElMessage.error(
              error instanceof Error ? error.message : this.t('login.registerFailed')
            );
          this.registerForm.emailCode = '';
        }
      } finally {
        if (this.alive) {
          this.submitting = false;
          this.$emit('submitting-change', false);
        }
      }
    },
  },
});
</script>
