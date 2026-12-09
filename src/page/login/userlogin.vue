<template>
  <el-form
    id="password-login-form"
    ref="formRef"
    class="login-form auth-login-form"
    :rules="rules"
    :model="form"
    :disabled="submitting || oidcStarting || active === false"
    hide-required-asterisk
    label-position="top"
    @submit.prevent="handleLogin"
  >
    <el-form-item prop="username" :label="t('login.emailAddress')">
      <el-input
        id="login-username"
        name="username"
        v-model.trim="form.username"
        @change="bindAccountChoice"
        autocomplete="username"
        inputmode="email"
        autocapitalize="none"
        maxlength="254"
        :placeholder="t('login.emailPlaceholder')"
      >
        <template #prefix
          ><el-icon><User /></el-icon
        ></template>
      </el-input>
    </el-form-item>
    <el-form-item prop="password" :label="t('login.passwordLabel')">
      <el-input
        v-model="form.password"
        id="login-password"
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
    <BrowserSessionChoice
      v-if="!loginChallenge"
      v-model="rememberLogin"
      :disabled="submitting || active === false"
    />
    <p v-if="loginChallenge" class="auth-field-hint">{{ t('login.passwordManagerHint') }}</p>
    <el-form-item>
      <el-button
        type="primary"
        native-type="submit"
        :loading="submitting"
        :disabled="oidcStarting"
        class="login-submit"
      >
        {{ t('login.submit') }}
      </el-button>
    </el-form-item>
    <el-form-item v-if="oidcEnabled && !loginChallenge">
      <el-button
        :loading="oidcStarting"
        :disabled="submitting"
        class="login-submit"
        @click="startOidc"
      >
        {{ t('login.oidcLogin') }}
      </el-button>
    </el-form-item>
  </el-form>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { Lock, User } from '@element-plus/icons-vue';
import { ElForm, ElMessage, type FormRules } from 'element-plus';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import website from '@/config/website';
import BrowserSessionChoice from '@/components/browser-session-choice/main.vue';
import { useRememberLoginPreference } from '@/composables/useRememberLoginPreference';
import { useTagsStore } from '@/store/tags';
import { useUserStore } from '@/store/user';
import { StaleSessionError } from '@/utils/session';
import { getRememberedLoginAccount } from '@/utils/rememberLogin';
import { BladeBusinessError } from '@/axios';
import { oidcEnabled } from '@/config/oidc';
import { acceptLoginChallenge } from '@/api/oidc';

const props = withDefaults(
  defineProps<{
    prefill?: { tenantId?: string; account?: string };
    loginChallenge?: string;
    active?: boolean;
  }>(),
  { active: true }
);
const emit = defineEmits<{ 'busy-change': [busy: boolean] }>();
let alive = true;
const isActive = () => props.active !== false;

const { t } = useI18n();
const router = useRouter();
const userStore = useUserStore();
const tagsStore = useTagsStore();
const formRef = ref<InstanceType<typeof ElForm>>();
const initialTenantId = props.prefill?.tenantId || website.defaultTenantId;
const form = ref({
  tenantId: initialTenantId,
  username:
    props.prefill?.account ||
    (props.loginChallenge ? '' : getRememberedLoginAccount(initialTenantId)),
  password: '',
});
const { rememberLogin, bindAccountChoice, linkAccount } = useRememberLoginPreference(
  () => form.value.tenantId,
  () => form.value.username,
  () => isActive() && !props.loginChallenge
);

// 跨租户或认证挑战时清理密码，修改邮箱时允许保留已输入的密码。
watch(
  () => [form.value.tenantId, props.loginChallenge],
  (next, previous) => {
    if (next[0] !== previous[0] || next[1] !== previous[1]) form.value.password = '';
  },
  { flush: 'sync' }
);

watch(
  () => props.prefill,
  next => {
    if (!next) return;
    if (next.tenantId) form.value.tenantId = next.tenantId;
    if (next.account) form.value.username = next.account;
  },
  { deep: true }
);
const submitting = ref(false);
const oidcStarting = ref(false);
const startOidc = async () => {
  if (oidcStarting.value || submitting.value) return;
  oidcStarting.value = true;
  try {
    const { beginOidcLogin } = await import('@/utils/oidc');
    await beginOidcLogin(form.value.tenantId);
  } catch {
    ElMessage.error(t('login.oidcStartFailed'));
  } finally {
    oidcStarting.value = false;
  }
};
watch(
  () => submitting.value || oidcStarting.value,
  value => emit('busy-change', value),
  { flush: 'sync' }
);
watch(() => props.active, () => {
  form.value.password = '';
});

const rules = computed<FormRules>(() => ({
  username: [
    { required: true, message: t('login.emailPlaceholder'), trigger: 'blur' },
    { type: 'email', max: 254, message: t('login.emailInvalid'), trigger: 'blur' },
  ],
  password: [{ required: true, message: t('login.password'), trigger: 'blur' }],
}));

const handleLogin = async () => {
  if (!isActive() || submitting.value || oidcStarting.value) return;
  submitting.value = true;
  try {
    if (!(await formRef.value?.validate().catch(() => false)) || !alive || !isActive()) return;
    const credentials = { ...form.value, username: form.value.username.toLowerCase() };
    if (props.loginChallenge) {
      const response = await acceptLoginChallenge(props.loginChallenge, credentials);
      form.value.password = '';
      const { followOidcRedirect } = await import('@/utils/oidc');
      if (alive && isActive()) followOidcRedirect(response.data.data.redirect_to);
      return;
    }
    bindAccountChoice();
    const payload = { ...credentials, rememberLogin: rememberLogin.value };
    await userStore.LoginByUsername(payload);
    if (
      alive &&
      isActive() &&
      !props.loginChallenge &&
      form.value.tenantId === payload.tenantId &&
      form.value.username.toLowerCase() === payload.username
    ) {
      linkAccount(userStore.userInfo?.account);
    }
    form.value.password = '';
    if (alive && isActive()) await router.replace(tagsStore.homeTag.path || website.firstPage.path);
  } catch (error) {
    if (alive && isActive() && !(error instanceof StaleSessionError)) {
      if (error instanceof BladeBusinessError && error.code === 48312) {
        rememberLogin.value = false;
      }
      if (error instanceof Error && !(error instanceof BladeBusinessError))
        ElMessage.error(error.message);
    }
  } finally {
    submitting.value = false;
  }
};

onBeforeUnmount(() => {
  alive = false;
  form.value.password = '';
  emit('busy-change', false);
});
</script>
