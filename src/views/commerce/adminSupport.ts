import { computed, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { BladeBusinessError } from '@/axios';
import { t } from '@/lang';
import { useUserStore } from '@/store/user';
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
      await ElMessageBox.confirm(prompt, t('commerce.common.confirmAction'), { type: 'warning' });
      if (!isSessionCurrent(generation)) return;
      await action();
      if (isSessionCurrent(generation)) ElMessage.success(t('common.operationSuccess'));
    } catch {
      // 取消不写入；服务端错误由 Axios 提示。
    } finally {
      busy.value = false;
    }
  };
  return { busy, run };
};
