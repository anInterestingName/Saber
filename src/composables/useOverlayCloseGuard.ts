import { readonly, ref } from 'vue';
import { t } from '@/lang';
import { confirmAction } from '@/utils/feedback';

export interface OverlayCloseGuardOptions {
  submitting: () => boolean;
  dirty: () => boolean;
  title?: string | (() => string | undefined);
  message?: string | (() => string | undefined);
}

const resolveText = (value?: string | (() => string | undefined)) =>
  typeof value === 'function' ? value() : value;

export const useOverlayCloseGuard = (options: OverlayCloseGuardOptions) => {
  const confirming = ref(false);

  const canClose = async () => {
    if (options.submitting() || confirming.value) return false;
    if (!options.dirty()) return true;

    confirming.value = true;
    try {
      return await confirmAction({
        title: resolveText(options.title) || t('common.overlayGuard.title'),
        message: resolveText(options.message) || t('common.overlayGuard.message'),
        type: 'warning',
        confirmText: t('common.overlayGuard.confirm'),
        cancelText: t('common.overlayGuard.cancel'),
      });
    } finally {
      confirming.value = false;
    }
  };

  return {
    confirming: readonly(confirming),
    canClose,
  };
};
