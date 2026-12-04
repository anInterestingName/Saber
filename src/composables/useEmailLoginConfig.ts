import { onBeforeUnmount, onMounted, ref } from 'vue';
import { getEmailConfig } from '@/api/email';
import { t } from '@/lang';

/** 登录页与个人中心共用邮箱开关的加载、失败和重试状态。 */
export const useEmailLoginConfig = () => {
  const enabled = ref(false);
  const passwordEmailRequired = ref(false);
  const loading = ref(true);
  const failed = ref(false);
  let sequence = 0;
  let alive = true;

  const load = async () => {
    const current = ++sequence;
    loading.value = true;
    failed.value = false;
    enabled.value = false;
    try {
      const response = await getEmailConfig();
      if (!alive || current !== sequence) return;
      const config = response.data.data;
      if (typeof config?.enabled !== 'boolean') throw new Error(t('errors.auth.emailConfigInvalid'));
      passwordEmailRequired.value = config.passwordEmailRequired === true;
      enabled.value = config.enabled;
    } catch {
      if (alive && current === sequence) failed.value = true;
    } finally {
      if (alive && current === sequence) loading.value = false;
    }
  };

  onMounted(() => void load());
  onBeforeUnmount(() => {
    alive = false;
    ++sequence;
  });

  return { enabled, passwordEmailRequired, loading, failed, load };
};
