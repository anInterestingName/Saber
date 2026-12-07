import { computed, ref } from 'vue';
import { BladeBusinessError } from '@/axios';
import { t } from '@/lang';
import { useUserStore } from '@/store/user';
import { confirmAction, showSuccessMessage } from '@/utils/feedback';
import { hasActionPermission } from '@/utils/permission';
import { getAuthSession, isSessionCurrent } from '@/utils/session';

export const useCommerceAction = (action: string) => {
  const user = useUserStore();
  return computed(() => hasActionPermission(user.permission, `commerce:${action}`, user.isAdmin));
};

export const versionConflict = (error: object) =>
  error instanceof BladeBusinessError && error.code === 48205;

export const useConfirmedAction = () => {
  const busy = ref(false);
  const run = async (prompt: string, action: () => Promise<void>) => {
    const generation = getAuthSession()?.generation;
    if (!generation || busy.value) return;
    busy.value = true;
    try {
      const accepted = await confirmAction({
        title: t('commerce.common.confirmAction'),
        message: prompt,
        type: 'warning',
      });
      if (!accepted || !isSessionCurrent(generation)) return;
      await action();
      if (isSessionCurrent(generation)) showSuccessMessage(t('common.operationSuccess'));
    } catch {
      // 取消不写入；服务端错误由 Axios 提示。
    } finally {
      busy.value = false;
    }
  };
  return { busy, run };
};
