<template>
  <div class="email-code-form">
    <template v-if="anonymous">
      <div class="auth-steps" :aria-label="t('login.stepsLabel')">
        <span :class="{ 'is-current': !accepted, 'is-complete': accepted }">
          <span class="auth-steps__number">1</span>{{ t('login.stepsCredentials') }}
        </span>
        <span class="auth-steps__connector" aria-hidden="true"></span>
        <span :class="{ 'is-current': accepted }">
          <span class="auth-steps__number">2</span>{{ t('login.stepsEmail') }}
        </span>
      </div>
      <div class="auth-form-header" aria-live="polite">
        <h1>
          {{
            accepted
              ? t(purpose === 'enroll' ? 'login.verifyEnrollmentTitle' : 'login.verifyEmailTitle')
              : t(purpose === 'enroll' ? 'login.enrollTitle' : 'login.signInTitle')
          }}
        </h1>
        <p>
          {{
            accepted
              ? t('login.verifyEmailHint')
              : t(
                  purpose === 'enroll'
                    ? 'login.enrollHint'
                    : strict
                    ? 'login.credentialsHint'
                    : 'login.emailWelcomeHint'
                )
          }}
        </p>
      </div>
      <el-form
        id="email-login-form"
        ref="formRef"
        class="login-form auth-email-form"
        :model="form"
        :rules="rules"
        :validate-on-rule-change="false"
        label-position="top"
        :disabled="busy || !active"
        @submit.prevent="accepted ? verify() : openCaptcha()"
      >
        <div v-show="!accepted">
          <el-form-item
            v-if="website.tenantMode && website.loginTenantVisible"
            :label="t('login.tenantLabel')"
            prop="tenantId"
          >
            <el-input
              v-model.trim="form.tenantId"
              maxlength="12"
              autocomplete="organization"
              :placeholder="t('login.tenantId')"
            />
          </el-form-item>
          <el-form-item v-if="strict" :label="t('login.accountLabel')" prop="account">
            <el-input
              v-model.trim="form.account"
              @change="bindAccountChoice"
              id="email-login-username"
              name="username"
              maxlength="254"
              autocomplete="username"
              :placeholder="t(purpose === 'enroll' ? 'login.username' : 'login.jointAccount')"
            />
          </el-form-item>
          <el-form-item v-if="strict" :label="t('login.passwordLabel')" prop="password">
            <el-input
              v-model="form.password"
              id="email-login-password"
              name="password"
              type="password"
              show-password
              autocomplete="current-password"
              :placeholder="t('login.password')"
              ref="passwordInput"
              @input="credentialError = ''"
            />
          </el-form-item>
          <el-form-item
            v-if="!strict || purpose === 'enroll'"
            :label="t('login.emailAddress')"
            prop="email"
          >
            <el-input
              v-model.trim="form.email"
              maxlength="254"
              autocomplete="email"
              inputmode="email"
              :placeholder="t('login.emailPlaceholder')"
            />
            <p v-if="purpose === 'enroll'" class="auth-field-hint">
              {{ t('login.enrollEmailHint') }}
            </p>
          </el-form-item>
          <BrowserSessionChoice
            v-if="hasSessionChoice"
            v-model="rememberLogin"
            :disabled="busy || !active"
          />
          <p v-else-if="strict" class="auth-field-hint">{{ t('login.passwordManagerHint') }}</p>
          <el-button
            type="primary"
            class="login-submit"
            native-type="submit"
            :loading="operation === 'prepare'"
          >
            {{
              t(
                strict && form.transaction
                  ? 'login.continueEmailVerification'
                  : 'login.getEmailCode'
              )
            }}<el-icon class="auth-action-icon"><ArrowRight /></el-icon>
          </el-button>
          <p v-if="credentialError" class="auth-captcha-error auth-credential-error" role="alert">
            {{ credentialError }}
          </p>
          <p class="auth-field-hint auth-send-hint">
            {{
              strict && form.transaction
                ? t('login.resumeEmailHint')
                : t(purpose === 'enroll' ? 'login.enrollBeforeSend' : 'login.beforeSend')
            }}
          </p>
        </div>
        <div v-show="accepted">
          <p class="auth-verification-complete" role="status">
            <el-icon><CircleCheck /></el-icon>{{ t('login.securityComplete') }}
          </p>
          <p class="auth-email-delivery">
            {{
              t(
                reusedCode
                  ? 'login.reusedEmailHint'
                  : purpose === 'enroll'
                  ? 'login.enrollDeliveryHint'
                  : 'login.emailDeliveryHint'
              )
            }}
          </p>
          <el-form-item :label="t('login.emailCode')" prop="code">
            <el-input
              ref="emailCodeInput"
              v-model.trim="form.code"
              id="email-login-code"
              name="email-code"
              class="auth-email-code"
              inputmode="numeric"
              autocomplete="one-time-code"
              maxlength="6"
              :placeholder="t('login.emailCodePlaceholder')"
            />
          </el-form-item>
          <div class="auth-email-resend">
            <span>{{ t('login.emailCodeValidity') }}</span>
            <el-button link type="primary" :disabled="busy || cooldown > 0" @click="openCaptcha">
              {{
                cooldown > 0
                  ? t('login.emailResend', { seconds: cooldown })
                  : t('login.resendEmailCode')
              }}
            </el-button>
          </div>
          <el-button
            type="primary"
            class="login-submit"
            :loading="operation === 'verify'"
            native-type="submit"
          >
            {{ t(purpose === 'enroll' ? 'login.emailBind' : 'login.verifyAndLogin')
            }}<el-icon class="auth-action-icon"><ArrowRight /></el-icon>
          </el-button>
          <p class="auth-field-hint auth-send-hint">{{ t('login.emailNotReceived') }}</p>
          <el-button class="auth-back" link :disabled="busy" @click="returnToCredentials">
            <el-icon><ArrowLeft /></el-icon
            >{{ t(purpose === 'enroll' ? 'login.editEnrollment' : 'login.editCredentials') }}
          </el-button>
        </div>
        <el-button
          v-if="!accepted && strict && purpose === 'login' && oidcEnabled && !loginChallenge"
          class="auth-sso"
          :disabled="busy"
          @click="startOidc"
        >
          {{ t('login.oidcLogin') }}
        </el-button>
      </el-form>
      <app-dialog
        v-model="captchaVisible"
        :title="t('login.securityTitle')"
        :subtitle="t('login.securityHint')"
        size="sm"
        :submitting="busy"
        destroy-on-close
        @close="handleCaptchaClosed"
      >
        <el-form
          ref="captchaFormRef"
          :model="form"
          :rules="captchaRules"
          label-position="top"
          :disabled="busy || captchaLoading"
          @submit.prevent="send"
        >
          <CaptchaImage
            class="auth-captcha-preview"
            large
            :src="image"
            :loading="captchaLoading"
            :disabled="busy"
            @refresh="loadCaptcha"
          />
          <el-form-item :label="t('login.securityCodeLabel')" prop="captchaCode">
            <el-input
              ref="captchaInput"
              v-model.trim="form.captchaCode"
              maxlength="4"
              inputmode="numeric"
              autocomplete="off"
              :placeholder="t('login.emailCaptcha')"
              @input="captchaError = ''"
            />
          </el-form-item>
          <p v-if="captchaError" class="auth-captcha-error" role="alert">{{ captchaError }}</p>
          <p class="auth-field-hint">{{ t('login.securityNextHint') }}</p>
          <button type="submit" hidden></button>
        </el-form>
        <template #footer>
          <el-button :disabled="busy" @click="captchaVisible = false">{{
            t('login.securityCancel')
          }}</el-button>
          <el-button
            type="primary"
            class="auth-captcha-submit"
            :loading="operation === 'send'"
            :disabled="busy || captchaLoading || !form.captchaKey"
            @click="send"
            >{{ t('login.securitySend') }}</el-button
          >
        </template>
      </app-dialog>
    </template>
    <div
      v-if="purpose === 'bind' && (bindingLoading || bindingFailed)"
      class="email-binding-status"
      aria-live="polite"
    >
      <p v-if="bindingLoading" class="auth-field-hint" role="status">
        {{ t('login.emailBindingLoading') }}
      </p>
      <el-result
        v-else-if="bindingFailed"
        status="error"
        :title="t('login.emailBindingFailed')"
      >
        <template #extra>
          <el-button type="primary" :disabled="busy" @click="loadBinding">
            {{ t('login.emailRetry') }}
          </el-button>
        </template>
      </el-result>
    </div>
    <el-form
      v-if="!anonymous"
      ref="formRef"
      :class="{ 'login-form': purpose === 'login', 'auth-bind-form': purpose === 'bind' }"
      :model="form"
      :rules="rules"
      :validate-on-rule-change="false"
      label-position="top"
      :disabled="busy || bindingLoading || !bindingReady || !active"
      @submit.prevent="verify"
    >
      <el-form-item
        v-if="purpose !== 'bind' && website.tenantMode"
        :label="t('login.tenantLabel')"
        prop="tenantId"
      >
        <el-input
          v-model.trim="form.tenantId"
          maxlength="12"
          autocomplete="organization"
          :placeholder="t('login.tenantId')"
          :aria-label="t('login.tenantId')"
        >
          <template #prefix
            ><el-icon><OfficeBuilding /></el-icon
          ></template>
        </el-input>
      </el-form-item>
      <el-form-item v-if="strict && purpose !== 'bind'" prop="account">
        <el-input
          v-model.trim="form.account"
          id="binding-username"
          name="username"
          maxlength="254"
          autocomplete="username"
          :placeholder="t(purpose === 'enroll' ? 'login.username' : 'login.jointAccount')"
          :aria-label="t(purpose === 'enroll' ? 'login.username' : 'login.jointAccount')"
        />
      </el-form-item>
      <el-form-item
        v-if="!strict || purpose !== 'login'"
        :label="purpose === 'bind' ? t('login.emailAddress') : undefined"
        prop="email"
      >
        <el-input
          v-model.trim="form.email"
          maxlength="254"
          autocomplete="email"
          inputmode="email"
          :placeholder="t('login.emailPlaceholder')"
          :aria-label="t('login.emailAddress')"
        >
          <template #prefix
            ><el-icon><Message /></el-icon
          ></template>
        </el-input>
      </el-form-item>
      <el-form-item
        v-if="strict || purpose === 'bind'"
        :label="t('login.emailCurrentPassword')"
        prop="password"
      >
        <el-input
          v-model="form.password"
          id="binding-current-password"
          name="password"
          type="password"
          show-password
          autocomplete="current-password"
          :placeholder="t('login.password')"
        >
          <template #prefix
            ><el-icon><Lock /></el-icon
          ></template>
        </el-input>
      </el-form-item>
      <el-form-item
        prop="captchaCode"
        :label="purpose === 'bind' ? t('login.securityCodeLabel') : undefined"
        :class="{ 'login-code': purpose === 'login', 'auth-bind-code': purpose === 'bind' }"
      >
        <el-input
          v-model.trim="form.captchaCode"
          maxlength="4"
          inputmode="numeric"
          autocomplete="off"
          :placeholder="t('login.emailCaptcha')"
          :aria-label="t('login.emailCaptcha')"
        >
          <template #prefix
            ><el-icon><Key /></el-icon
          ></template>
          <template #append>
            <CaptchaImage
              :src="image"
              :loading="captchaLoading"
              :disabled="busy || !bindingReady"
              @refresh="loadCaptcha"
            />
          </template>
        </el-input>
      </el-form-item>
      <el-form-item prop="code" :label="purpose === 'bind' ? t('login.emailCode') : undefined">
        <div class="email-code-row">
          <el-input
            v-model.trim="form.code"
            inputmode="numeric"
            autocomplete="one-time-code"
            maxlength="6"
            :placeholder="t('login.emailCodePlaceholder')"
            :aria-label="t('login.emailCode')"
          >
            <template #prefix
              ><el-icon><Key /></el-icon
            ></template>
          </el-input>
          <el-button
            class="email-send"
            :disabled="busy || !form.captchaKey || captchaLoading || cooldown > 0"
            :loading="operation === 'send'"
            @click="send"
          >
            {{ cooldown > 0 ? t('login.emailResend', { seconds: cooldown }) : t('login.emailSend') }}
          </el-button>
        </div>
      </el-form-item>
      <button v-if="hideFooterActions" type="submit" hidden aria-hidden="true" tabindex="-1"></button>
      <el-form-item v-if="!hideFooterActions">
        <el-button
          type="primary"
          :class="{ 'login-submit': purpose === 'login' }"
          :loading="operation === 'verify'"
          native-type="submit"
        >
          {{
            purpose === 'login'
              ? t('login.submit')
              : nextAction === 'verify_original'
              ? t('login.jointVerifyOriginalButton')
              : t('login.emailBind')
          }}
        </el-button>
      </el-form-item>
      <el-button
        v-if="!hideFooterActions && purpose === 'bind' && binding && !strict"
        type="danger"
        :loading="operation === 'unbind'"
        @click="unbind"
        >{{ t('login.emailUnbind') }}</el-button
      >
      <p v-if="purpose === 'login'" class="auth-field-hint">
        {{ strict ? t('login.jointHint') : t('login.emailLoginHint') }}
      </p>
      <p v-if="accepted" class="auth-field-hint auth-send-hint" role="status">
        {{
          nextAction === 'verify_original'
            ? t('login.jointVerifyOriginal')
            : t('login.emailAccepted')
        }}
      </p>
      <el-form-item v-if="strict && purpose === 'login' && oidcEnabled && !loginChallenge">
        <el-button :disabled="busy" @click="startOidc">{{ t('login.oidcLogin') }}</el-button>
      </el-form-item>
    </el-form>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { ElForm, ElInput, ElMessage, type FormRules } from 'element-plus';
import { ArrowLeft, ArrowRight, CircleCheck, Key, Lock, Message, OfficeBuilding } from '@element-plus/icons-vue';
import { isAxiosError } from 'axios';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import website from '@/config/website';
import { getCaptcha } from '@/api/user';
import { getEmailBinding, sendEmailCode, verifyEmailCode, removeEmailBinding } from '@/api/email';
import { oidcEnabled } from '@/config/oidc';
import { acceptLoginChallenge } from '@/api/oidc';
import { BladeBusinessError } from '@/axios';
import { StaleSessionError } from '@/utils/session';
import { useUserStore } from '@/store/user';
import { useTagsStore } from '@/store/tags';
import AppDialog from '@/components/app-dialog/main.vue';
import CaptchaImage from '@/components/captcha-image/main.vue';
import BrowserSessionChoice from '@/components/browser-session-choice/main.vue';
import { useRememberLoginPreference } from '@/composables/useRememberLoginPreference';
import { confirmAction } from '@/utils/feedback';
import { getRememberedLoginAccount } from '@/utils/rememberLogin';

const props = withDefaults(
  defineProps<{
    purpose: 'login' | 'bind' | 'enroll';
    active?: boolean;
    strict?: boolean;
    hideFooterActions?: boolean;
    loginChallenge?: string;
    prefill?: { tenantId?: string; account?: string };
  }>(),
  {
    active: true,
    hideFooterActions: false,
  }
);
const emit = defineEmits<{
  'busy-change': [busy: boolean];
  bound: [];
  enrolled: [account: string, tenantId: string];
  'enrollment-required': [account: string, tenantId: string];
}>();
const { t } = useI18n();
const user = useUserStore();
const tags = useTagsStore();
const router = useRouter();
const formRef = ref<InstanceType<typeof ElForm>>();
const captchaFormRef = ref<InstanceType<typeof ElForm>>();
const captchaInput = ref<InstanceType<typeof ElInput>>();
const emailCodeInput = ref<InstanceType<typeof ElInput>>();
const passwordInput = ref<InstanceType<typeof ElInput>>();
const credentialError = ref('');
const reusedCode = ref(false);
const anonymous = computed(() => props.purpose !== 'bind');
const captchaVisible = ref(false);
const captchaError = ref('');
const initialTenantId =
  props.purpose === 'bind' ? user.tenantId : props.prefill?.tenantId || website.defaultTenantId;
const hasSessionChoice = computed(
  () => !!props.strict && props.purpose === 'login' && !props.loginChallenge
);
const form = ref({
  tenantId: initialTenantId,
  account:
    props.prefill?.account || (hasSessionChoice.value ? getRememberedLoginAccount(initialTenantId) : ''),
  email: '',
  password: '',
  captchaKey: '',
  captchaCode: '',
  code: '',
  transaction: '',
});
const { rememberLogin, bindAccountChoice, linkAccount } = useRememberLoginPreference(
  () => form.value.tenantId,
  () => form.value.account,
  () => props.active && hasSessionChoice.value
);
type Operation = 'prepare' | 'send' | 'verify' | 'unbind';
const operation = ref<Operation | ''>('');
const validationStep = ref<Operation>('verify');
const busy = computed(() => operation.value !== '');
const captchaLoading = ref(false);
const image = ref('');
const binding = ref('');
const bindingLoading = ref(props.purpose === 'bind');
const bindingFailed = ref(false);
const bindingReady = ref(props.purpose !== 'bind');
const accepted = ref(false);
const nextAction = ref('');
// 登录方式以 v-show 切换，倒计时仅保存在组件内存，不写入浏览器存储。
const deadlines = ref(new Map<string, number>());
const now = ref(Date.now());
const contextKey = computed(() =>
  JSON.stringify([
    props.purpose,
    form.value.tenantId,
    form.value.email.toLowerCase(),
    form.value.account,
    props.loginChallenge,
  ])
);
const cooldown = computed(() =>
  Math.max(0, Math.ceil(((deadlines.value.get(contextKey.value) || 0) - now.value) / 1000))
);
const rules = computed<FormRules>(() => ({
  tenantId: [{ required: true, whitespace: true, max: 12, message: t('login.tenantId') }],
  account:
    props.strict && props.purpose !== 'bind'
      ? [{ required: true, message: t('login.jointAccount') }]
      : [],
  email:
    validationStep.value === 'unbind' || (props.strict && props.purpose === 'login')
      ? []
      : [
          { required: true, message: t('login.emailPlaceholder') },
          { type: 'email', message: t('login.emailInvalid') },
        ],
  password:
    props.strict || (props.purpose === 'bind' && validationStep.value !== 'verify')
      ? [{ required: true, message: t('login.password') }]
      : [],
  captchaCode:
    !anonymous.value && validationStep.value === 'send'
      ? [{ required: true, pattern: /^\d{4}$/, message: t('login.emailCaptchaRule') }]
      : [],
  code:
    validationStep.value === 'verify'
      ? [{ required: true, pattern: /^\d{6}$/, message: t('login.emailCodePlaceholder') }]
      : [],
}));
const captchaRules = computed<FormRules>(() => ({
  captchaCode: [{ required: true, pattern: /^\d{4}$/, message: t('login.emailCaptchaRule') }],
}));
let revision = 0;
let captchaRequest = 0;
let bindingRequest = 0;
let alive = true;
let timer: ReturnType<typeof setInterval> | undefined;
const isCurrent = (version: number) => alive && props.active && version === revision;
const showLocalError = (error: Error) => {
  if (
    !(error instanceof BladeBusinessError) &&
    !(error instanceof StaleSessionError) &&
    !isAxiosError(error)
  )
    ElMessage.error(error.message || t('login.emailOperationFailed'));
};
const validate = async (step: Operation) => {
  validationStep.value = step;
  if (props.purpose === 'bind') form.value.tenantId = user.tenantId;
  else if (!website.tenantMode) form.value.tenantId = website.defaultTenantId;
  if (!form.value.tenantId?.trim()) {
    ElMessage.warning(t('login.tenantId'));
    return false;
  }
  formRef.value?.clearValidate();
  await nextTick();
  return (await formRef.value?.validate().catch(() => false)) === true;
};
const loadCaptcha = async () => {
  const request = ++captchaRequest;
  captchaLoading.value = true;
  form.value.captchaKey = '';
  form.value.captchaCode = '';
  image.value = '';
  try {
    const response = await getCaptcha();
    if (!alive || !props.active || request !== captchaRequest) return;
    const captcha = response.data.data;
    if (!captcha?.captcha_key || !captcha.image) throw new Error(t('login.emailCaptchaFailed'));
    form.value.captchaKey = captcha.captcha_key;
    image.value = captcha.image;
  } catch (error) {
    if (alive && request === captchaRequest && error instanceof Error) showLocalError(error);
  } finally {
    if (alive && request === captchaRequest) {
      captchaLoading.value = false;
      if (captchaVisible.value && !busy.value) {
        await nextTick();
        if (alive && request === captchaRequest && captchaVisible.value)
          captchaInput.value?.focus();
      }
    }
  }
};
const clearCaptcha = () => {
  ++captchaRequest;
  captchaLoading.value = false;
  form.value.captchaKey = '';
  form.value.captchaCode = '';
  image.value = '';
  captchaError.value = '';
  captchaFormRef.value?.clearValidate();
};
const handleCaptchaClosed = () => {
  if (!captchaVisible.value) clearCaptcha();
};
const openCaptcha = async () => {
  if (busy.value || !props.active || (cooldown.value > 0 && accepted.value) || !bindingReady.value)
    return;
  const version = revision;
  let valid = false;
  operation.value = 'prepare';
  try {
    valid = await validate('prepare');
  } finally {
    if (alive && version === revision) operation.value = '';
  }
  if (!valid || !isCurrent(version)) return;
  captchaError.value = '';
  captchaVisible.value = true;
  void loadCaptcha();
};
const returnToCredentials = () => {
  if (busy.value) return;
  const transaction = props.strict && anonymous.value ? form.value.transaction : '';
  resetContext(false);
  form.value.transaction = transaction;
};
const loadBinding = async () => {
  if (props.purpose !== 'bind') return;
  const request = ++bindingRequest;
  const generation = user.sessionGeneration;
  binding.value = '';
  bindingReady.value = false;
  bindingLoading.value = true;
  bindingFailed.value = false;
  try {
    const response = await getEmailBinding();
    if (!alive || request !== bindingRequest || generation !== user.sessionGeneration) return;
    if (typeof response.data.data?.email !== 'string')
      throw new Error(t('login.emailBindingFailed'));
    binding.value = response.data.data.email;
    bindingReady.value = true;
  } catch {
    if (alive && request === bindingRequest && generation === user.sessionGeneration)
      bindingFailed.value = true;
  } finally {
    if (alive && request === bindingRequest) bindingLoading.value = false;
  }
};
const send = async () => {
  if (
    busy.value ||
    !props.active ||
    !bindingReady.value ||
    (cooldown.value > 0 && (!anonymous.value || accepted.value)) ||
    captchaLoading.value
  )
    return;
  operation.value = 'send';
  let version = revision;
  let requested = false;
  try {
    if (!(await validate('send')) || !isCurrent(version) || !form.value.captchaKey) return;
    if (
      anonymous.value &&
      (!(await captchaFormRef.value?.validate().catch(() => false)) || !isCurrent(version))
    )
      return;
    version = revision;
    const key = contextKey.value;
    requested = true;
    const response = await sendEmailCode(props.purpose, form.value.tenantId, {
      email: form.value.email,
      password: props.strict || props.purpose === 'bind' ? form.value.password : undefined,
      account: form.value.account,
      loginChallenge: props.loginChallenge,
      transaction:
        props.strict && anonymous.value && !accepted.value
          ? form.value.transaction || undefined
          : undefined,
      captchaKey: form.value.captchaKey,
      captchaCode: form.value.captchaCode,
    });
    if (!isCurrent(version)) return;
    if (response.data.data?.accepted !== true) throw new Error(t('login.emailOperationFailed'));
    if (response.data.data.nextAction === 'enroll') {
      requested = false;
      form.value.transaction = '';
      accepted.value = false;
      captchaVisible.value = false;
      clearCaptcha();
      ElMessage.info(t('login.jointEnrollHint'));
      emit('enrollment-required', form.value.account, form.value.tenantId);
      return;
    }
    if (props.strict && response.data.data.transaction?.length !== 64)
      throw new Error(t('login.emailOperationFailed'));
    now.value = Date.now();
    const seconds = response.data.data.retryAfterSeconds ?? (response.data.data.reused ? 0 : 60);
    deadlines.value.set(key, now.value + Math.max(0, Math.min(60, seconds)) * 1000);
    reusedCode.value = response.data.data.reused === true;
    form.value.transaction = response.data.data.transaction || '';
    nextAction.value = response.data.data.nextAction || '';
    accepted.value = true;
    form.value.code = '';
    if (anonymous.value) {
      captchaVisible.value = false;
      clearCaptcha();
    }
  } catch (error) {
    if (isCurrent(version) && error instanceof Error) {
      if (anonymous.value && error instanceof BladeBusinessError && error.code === 40005) {
        credentialError.value = t('login.invalidCredentials');
        accepted.value = false;
        captchaVisible.value = false;
        clearCaptcha();
      } else if (anonymous.value && !(error instanceof StaleSessionError)) {
        if (error instanceof BladeBusinessError && error.code === 400) form.value.transaction = '';
        captchaError.value =
          error instanceof BladeBusinessError ? error.message : t('login.securitySendFailed');
      } else showLocalError(error);
    }
  } finally {
    if (alive && version === revision) {
      if (!props.strict) form.value.password = '';
      operation.value = '';
      if (requested && isCurrent(version) && (!anonymous.value || captchaVisible.value))
        void loadCaptcha();
      if (anonymous.value && accepted.value && !captchaVisible.value) {
        await nextTick();
        if (isCurrent(version)) emailCodeInput.value?.focus();
      } else if (anonymous.value && credentialError.value) {
        await nextTick();
        if (isCurrent(version)) passwordInput.value?.focus();
      }
    }
  }
};
const verify = async () => {
  if (busy.value || !props.active || !bindingReady.value) return;
  operation.value = 'verify';
  let version = revision;
  let requested = false;
  try {
    if (!(await validate('verify')) || !isCurrent(version)) return;
    version = revision;
    requested = true;
    if (props.purpose === 'login' && props.loginChallenge) {
      const response = await acceptLoginChallenge(props.loginChallenge, {
        tenantId: form.value.tenantId,
        username: form.value.account,
        password: form.value.password,
        key: '',
        code: '',
        transaction: form.value.transaction,
        emailCode: form.value.code,
      });
      if (isCurrent(version)) {
        form.value.password = '';
        const { followOidcRedirect } = await import('@/utils/oidc');
        if (isCurrent(version)) followOidcRedirect(response.data.data.redirect_to);
      }
    } else if (props.purpose === 'login') {
      bindAccountChoice();
      await user.LoginByEmail(
        { ...form.value, rememberLogin: rememberLogin.value },
        () => isCurrent(version)
      );
      if (isCurrent(version)) {
        linkAccount(user.userInfo?.account);
        form.value.password = '';
        await router.replace(tags.homeTag.path || website.firstPage.path);
      }
    } else {
      const response = await verifyEmailCode(
        props.purpose,
        form.value.tenantId,
        form.value.email,
        form.value.code,
        {
          account: form.value.account,
          password: form.value.password,
          transaction: form.value.transaction,
        }
      );
      if (!isCurrent(version)) return;
      if (response.data.data?.accepted !== true) throw new Error(t('login.emailOperationFailed'));
      if (response.data.data.nextAction === 'verify_target' && response.data.data.transaction) {
        form.value.transaction = response.data.data.transaction;
        nextAction.value = 'verify_target';
        ElMessage.info(t('login.jointTargetSent'));
        return;
      }
      ElMessage.success(t('login.emailBindSuccess'));
      if (anonymous.value) {
        form.value.password = '';
        form.value.transaction = '';
      }
      if (props.purpose === 'enroll') emit('enrolled', form.value.account, form.value.tenantId);
      if (props.purpose === 'bind') emit('bound');
      accepted.value = false;
      await loadBinding();
    }
  } catch (error) {
    if (isCurrent(version)) {
      if (error instanceof BladeBusinessError && error.code === 48312) {
        rememberLogin.value = false;
      }
      if (error instanceof Error) showLocalError(error);
    }
  } finally {
    if (alive && version === revision) {
      if (!anonymous.value) form.value.password = '';
      if (requested) form.value.code = '';
      operation.value = '';
      if (anonymous.value && accepted.value) {
        await nextTick();
        if (isCurrent(version)) emailCodeInput.value?.focus();
      }
    }
  }
};
const unbind = async () => {
  if (busy.value || !bindingReady.value || !binding.value) return;
  operation.value = 'unbind';
  const version = revision;
  try {
    if (!(await validate('unbind')) || !isCurrent(version)) return;
    const confirmed = await confirmAction({
      title: t('login.emailUnbindConfirm'),
      message: t('login.emailUnbindWarning'),
      type: 'warning',
      confirmText: t('login.emailUnbind'),
      cancelText: t('common.cancel'),
      danger: true,
    });
    if (!confirmed || !isCurrent(version)) return;
    await removeEmailBinding(form.value.password);
    if (!isCurrent(version)) return;
    form.value.code = '';
    accepted.value = false;
    ElMessage.success(t('login.emailUnbindSuccess'));
    await loadBinding();
  } catch (error) {
    if (isCurrent(version) && error instanceof Error) showLocalError(error);
  } finally {
    if (alive && version === revision) {
      form.value.password = '';
      operation.value = '';
    }
  }
};
const resetContext = (clearPassword = true) => {
  ++revision;
  operation.value = '';
  if (clearPassword) form.value.password = '';
  form.value.code = '';
  form.value.transaction = '';
  nextAction.value = '';
  credentialError.value = '';
  reusedCode.value = false;
  accepted.value = false;
  if (anonymous.value) {
    captchaVisible.value = false;
    clearCaptcha();
  }
  formRef.value?.clearValidate();
};
watch(busy, value => emit('busy-change', value), { flush: 'sync' });
watch(
  contextKey,
  (next, previous) => {
    const current = JSON.parse(next) as string[];
    const prior = JSON.parse(previous) as string[];
    resetContext(current[0] !== prior[0] || current[1] !== prior[1] || current[4] !== prior[4]);
  },
  { flush: 'sync' }
);
watch(
  () => props.prefill,
  value => {
    if (value?.tenantId) form.value.tenantId = value.tenantId;
    if (value?.account) form.value.account = value.account;
  },
  { deep: true }
);
watch(
  () => props.active,
  active => {
    resetContext();
    ++captchaRequest;
    form.value.captchaKey = '';
    form.value.captchaCode = '';
    image.value = '';
    captchaLoading.value = false;
    if (active && !anonymous.value) void loadCaptcha();
  }
);
watch(
  () => user.sessionGeneration,
  () => {
    if (props.purpose !== 'bind') return;
    resetContext();
    operation.value = '';
    form.value.tenantId = user.tenantId;
    void loadBinding();
  }
);
const startOidc = async () => {
  if (busy.value) return;
  operation.value = 'verify';
  try {
    const { beginOidcLogin } = await import('@/utils/oidc');
    await beginOidcLogin(form.value.tenantId);
  } catch {
    ElMessage.error(t('login.oidcStartFailed'));
  } finally {
    operation.value = '';
  }
};
const submitLabel = computed(() =>
  props.purpose === 'login'
    ? t('login.submit')
    : nextAction.value === 'verify_original'
    ? t('login.jointVerifyOriginalButton')
    : t('login.emailBind')
);
const canSubmit = computed(() => !busy.value && bindingReady.value && !bindingLoading.value);
defineExpose({
  verify,
  unbind,
  submitLabel,
  canSubmit,
  operation,
  binding,
  bindingReady,
  bindingLoading,
});
onMounted(() => {
  if (props.active && !anonymous.value) void loadCaptcha();
  void loadBinding();
  timer = setInterval(() => {
    now.value = Date.now();
    deadlines.value.forEach((deadline, key) => {
      if (deadline <= now.value) deadlines.value.delete(key);
    });
  }, 1000);
});
onBeforeUnmount(() => {
  alive = false;
  ++revision;
  ++captchaRequest;
  ++bindingRequest;
  if (timer) clearInterval(timer);
  form.value.password = '';
  form.value.code = '';
  form.value.transaction = '';
  emit('busy-change', false);
});
</script>

<style scoped lang="scss">
.email-code-form {
  width: 100%;
  min-width: 0;
}
.auth-steps {
  display: flex;
  align-items: center;
  gap: var(--saber-space-3);
  margin-bottom: var(--saber-space-7);
  color: var(--el-text-color-secondary);
  font-size: 12px;
}
.auth-steps > span:not(.auth-steps__connector) {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);
}
.auth-steps .is-current {
  color: var(--saber-accent-text);
}
.auth-steps .is-complete {
  color: var(--saber-status-success-text);
}
.auth-steps__number {
  display: inline-flex;
  width: 22px;
  height: 22px;
  flex: none;
  align-items: center;
  justify-content: center;
  border: 1px solid currentColor;
  border-radius: var(--saber-radius-round);
  font-size: 11px;
}
.auth-steps__connector {
  width: 36px;
  height: 1px;
  background: var(--saber-border);
}
.auth-action-icon {
  margin-left: var(--saber-space-2);
}
.auth-verification-complete {
  display: flex;
  align-items: center;
  gap: var(--saber-space-2);
  margin: 0 0 var(--saber-space-3);
  color: var(--saber-status-success-text);
  font-size: 12px;
}
.auth-email-delivery {
  margin: 0 0 var(--saber-space-6);
  color: var(--el-text-color-regular);
  font-size: 13px;
  line-height: 1.8;
}
.auth-email-resend {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: var(--saber-space-2);
  color: var(--el-text-color-regular);
  font-size: 12px;
}
.auth-email-resend .el-button {
  margin: 0;
  color: var(--saber-accent-text);
  font-size: 12px;
}
.auth-email-resend .el-button.is-disabled {
  color: var(--el-text-color-secondary);
}
.auth-back,
.auth-sso {
  margin-top: var(--saber-space-5);
}
.auth-back .el-icon {
  margin-right: var(--saber-space-2);
}
.auth-captcha-preview {
  margin-bottom: var(--saber-space-5);
}
.auth-captcha-error {
  margin: 0 0 var(--saber-space-3);
  color: var(--saber-status-danger-text);
  font-size: 13px;
  line-height: 1.7;
}
.auth-credential-error {
  margin-top: var(--saber-space-3);
}
.auth-captcha-submit {
  --el-button-bg-color: var(--saber-auth-accent);
  --el-button-border-color: var(--saber-auth-accent);
  --el-button-hover-bg-color: var(--saber-auth-accent-hover);
  --el-button-hover-border-color: var(--saber-auth-accent-hover);
}
.email-binding-status {
  margin-bottom: var(--saber-space-4);
}
.email-binding-status .el-button {
  margin-top: var(--saber-space-2);
}
.email-code-row {
  display: flex;
  width: 100%;
  align-items: center;
  gap: var(--saber-space-3);
  min-width: 0;
}
.email-code-row .el-input {
  flex: 1;
  min-width: 0;
}
.email-send {
  flex: none;
  min-height: 36px;
}
.login-form .email-send {
  min-height: 48px;
  border-radius: var(--saber-radius-control);
}
.auth-field-hint {
  margin: var(--saber-space-2) 0 0;
  color: var(--auth-muted, var(--saber-text-secondary));
  font-size: var(--saber-font-size-xs);
  line-height: 1.6;
  overflow-wrap: anywhere;
}
.login-form > .auth-field-hint {
  margin: 0 0 var(--saber-space-4);
}
.auth-send-hint {
  margin-top: var(--saber-space-3);
}
.auth-bind-form :deep(.el-form-item) {
  margin-bottom: var(--saber-space-4);
}
.auth-bind-form .auth-bind-code {
  width: 100%;

  :deep(.el-input-group > :last-child) {
    width: 132px;
    padding: 0;
    overflow: hidden;
    background: var(--saber-surface-muted);
  }
}
@media screen and (max-width: 400px) {
  .email-code-row {
    flex-direction: column;
    align-items: stretch;
  }
  .email-send {
    width: 100%;
  }
}
</style>
