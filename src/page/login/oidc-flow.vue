<template>
  <auth-layout>
    <div class="auth-form-header">
      <h1>{{ t('login.oidcTitle') }}</h1>
    </div>
    <p v-if="loading" role="status">{{ t('login.oidcProcessing') }}</p>
    <template v-else-if="failed">
      <el-alert :title="t('login.oidcFailed')" type="error" :closable="false" show-icon />
      <el-button class="flow-action" @click="router.replace('/login')">{{
        t('login.oidcReturn')
      }}</el-button>
    </template>
    <user-login v-else-if="step === 'login'" :login-challenge="challenge" :prefill="{ tenantId }" />
    <template v-else-if="consent">
      <p>{{ t('login.oidcConsent', { client: consent.client_name || consent.client_id }) }}</p>
      <ul>
        <li v-for="scope in consent.requested_scope" :key="scope">{{ scope }}</li>
      </ul>
      <div class="flow-actions">
        <el-button :disabled="submitting" @click="decide(true)">{{
          t('login.oidcDeny')
        }}</el-button>
        <el-button type="primary" :loading="submitting" @click="decide(false)">{{
          t('login.oidcAllow')
        }}</el-button>
      </div>
    </template>
    <template v-else-if="step === 'logout'">
      <p>{{ t('login.oidcLogoutConfirm') }}</p>
      <el-button :loading="submitting" @click="confirmLogout">{{
        t('login.oidcLogout')
      }}</el-button>
    </template>
    <template v-else-if="step === 'signed-out'">
      <p>{{ t('login.oidcSignedOut') }}</p>
      <el-button @click="router.replace('/login')">{{ t('login.oidcReturn') }}</el-button>
    </template>
  </auth-layout>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';
import AuthLayout from '@/components/auth-layout/main.vue';
import UserLogin from './userlogin.vue';
import { useUserStore } from '@/store/user';
import { getAuthSession } from '@/utils/session';
import { oidcEnabled, getOidcConfig } from '@/config/oidc';
import {
  getLoginChallenge,
  getConsentChallenge,
  decideConsent,
  acceptLogoutChallenge,
  type ConsentInfo,
} from '@/api/oidc';
import {
  finishOidcLogin,
  finishOidcLogout,
  getOidcLoginTenant,
  followOidcRedirect,
} from '@/utils/oidc';

const route = useRoute();
const router = useRouter();
const userStore = useUserStore();
const { t } = useI18n();
const step = String(route.name).replace('oidc-', '');
const challenge = ref('');
const tenantId = ref('');
const consent = ref<ConsentInfo>();
const loading = ref(true);
const submitting = ref(false);
const failed = ref(false);
const singleChallenge = (name: string) => {
  const values = new URL(window.location.href).searchParams.getAll(name);
  if (values.length !== 1 || !values[0] || values[0].length > 8192)
    throw new Error(t('login.oidcInvalidChallenge'));
  return values[0];
};
const decide = async (reject: boolean) => {
  if (submitting.value || !consent.value) return;
  submitting.value = true;
  try {
    const response = await decideConsent(challenge.value, consent.value.requested_scope, reject);
    followOidcRedirect(response.data.data.redirect_to);
  } catch {
    failed.value = true;
  } finally {
    submitting.value = false;
  }
};
const confirmLogout = async () => {
  if (submitting.value) return;
  submitting.value = true;
  try {
    if (getAuthSession()) throw new Error(t('login.oidcIdentityMismatch'));
    const response = await acceptLogoutChallenge(challenge.value);
    if (getAuthSession()) throw new Error(t('login.oidcIdentityMismatch'));
    userStore.clearSession();
    followOidcRedirect(response.data.data.redirect_to);
  } catch {
    failed.value = true;
  } finally {
    submitting.value = false;
  }
};
onMounted(async () => {
  try {
    if (!oidcEnabled) throw new Error(t('login.oidcNotEnabled'));
    if (step === 'callback') {
      const result = await finishOidcLogin(window.location.href);
      await userStore.CompleteOidcLogin(result.token, result.tenantId, result.idToken);
      await router.replace('/');
    } else if (step === 'signed-out') {
      finishOidcLogout();
      userStore.clearSession();
    } else if (step === 'login') {
      tenantId.value = getOidcLoginTenant();
      if (!tenantId.value) throw new Error(t('login.oidcTxMissing'));
      challenge.value = singleChallenge('login_challenge');
      const response = await getLoginChallenge(challenge.value);
      if (response.data.data.client_id !== getOidcConfig().clientId)
        throw new Error(t('login.oidcClientMismatch'));
      if (response.data.data.skip) followOidcRedirect(response.data.data.redirect_to);
    } else if (step === 'consent') {
      if (!getOidcLoginTenant()) throw new Error(t('login.oidcTxMissing'));
      challenge.value = singleChallenge('consent_challenge');
      const response = await getConsentChallenge(challenge.value);
      if (response.data.data.client_id !== getOidcConfig().clientId)
        throw new Error(t('login.oidcClientMismatch'));
      consent.value = response.data.data;
    } else if (step === 'logout') {
      challenge.value = singleChallenge('logout_challenge');
    }
  } catch {
    failed.value = true;
  } finally {
    loading.value = false;
  }
});
</script>

<style scoped>
.flow-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: var(--saber-space-3);
  margin-top: var(--saber-space-6);
}
.flow-action {
  margin-top: var(--saber-space-6);
}
li {
  overflow-wrap: anywhere;
}
</style>
