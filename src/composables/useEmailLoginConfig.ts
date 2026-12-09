import { onBeforeUnmount, onMounted, ref } from 'vue';
import {
  emailLoginEnabled,
  getEmailConfig,
  isEmailLoginAllowedByEnv,
  isMailUnavailableError,
} from '@/api/email';
import { t } from '@/lang';

export interface UseEmailLoginConfigOptions {
  /** 仅用于测试或显式覆写；默认跟随 `emailLoginEnabled`。 */
  envFlag?: string;
  envEnabled?: boolean;
}

/** 登录页与个人中心共用邮箱开关的加载、失败和重试状态。 */
export const useEmailLoginConfig = (options?: UseEmailLoginConfigOptions) => {
  const envEnabled =
    options?.envEnabled !== undefined
      ? options.envEnabled
      : options && 'envFlag' in options
      ? isEmailLoginAllowedByEnv(options.envFlag)
      : emailLoginEnabled;
  const enabled = ref(false);
  const passwordEmailRequired = ref(false);
  const passwordResetEnabled = ref(envEnabled);
  const loading = ref(envEnabled);
  const failed = ref(false);
  let sequence = 0;
  let alive = true;

  const load = async () => {
    const current = ++sequence;
    if (!envEnabled) {
      enabled.value = false;
      passwordEmailRequired.value = false;
      passwordResetEnabled.value = false;
      failed.value = false;
      loading.value = false;
      return;
    }
    loading.value = true;
    failed.value = false;
    enabled.value = false;
    passwordEmailRequired.value = false;
    passwordResetEnabled.value = false;
    try {
      const response = await getEmailConfig();
      if (!alive || current !== sequence) return;
      const config = response.data?.data;
      if (typeof config?.enabled !== 'boolean') throw new Error(t('errors.auth.emailConfigInvalid'));
      passwordEmailRequired.value = config.passwordEmailRequired === true;
      passwordResetEnabled.value = config.enabled && config.passwordResetEnabled !== false;
      enabled.value = config.enabled;
    } catch (error) {
      if (!alive || current !== sequence) return;
      passwordResetEnabled.value = false;
      if (typeof error === 'object' && error !== null && isMailUnavailableError(error)) {
        enabled.value = false;
        failed.value = false;
      } else {
        failed.value = true;
      }
    } finally {
      if (alive && current === sequence) loading.value = false;
    }
  };

  onMounted(() => {
    if (envEnabled) void load();
  });
  onBeforeUnmount(() => {
    alive = false;
    ++sequence;
  });

  return {
    enabled,
    passwordEmailRequired,
    passwordResetEnabled,
    loading,
    failed,
    load,
    envEnabled,
  };
};
