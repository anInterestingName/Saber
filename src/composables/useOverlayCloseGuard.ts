import { readonly, ref } from 'vue';
import { ElMessageBox } from 'element-plus';
import { t } from '@/lang';

interface OverlayCloseGuardOptions {
  submitting: () => boolean;
  dirty: () => boolean;
  title?: string;
  message?: string;
}

export const useOverlayCloseGuard = (options: OverlayCloseGuardOptions) => {
  const confirming = ref(false);

  const canClose = async () => {
    if (options.submitting() || confirming.value) return false;
    if (!options.dirty()) return true;

    confirming.value = true;
    try {
      await ElMessageBox.confirm(
        options.message || t('common.overlayGuard.message'),
        options.title || t('common.overlayGuard.title'),
        {
          type: 'warning',
          confirmButtonText: t('common.overlayGuard.confirm'),
          cancelButtonText: t('common.overlayGuard.cancel'),
        }
      );
      return true;
    } catch {
      return false;
    } finally {
      confirming.value = false;
    }
  };

  return {
    confirming: readonly(confirming),
    canClose,
  };
};
