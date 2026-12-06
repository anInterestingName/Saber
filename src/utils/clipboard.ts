import { ElMessage } from 'element-plus';
import { t } from '@/lang';

export interface CopyToastOptions {
  successMessage?: string;
  errorMessage?: string;
}

const writeClipboard = async (value: string) => {
  if (typeof navigator !== 'undefined' && navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(value);
    return;
  }

  if (typeof document === 'undefined') {
    throw new Error('clipboard unavailable');
  }

  const textarea = document.createElement('textarea');
  textarea.value = value;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  const copied = document.execCommand('copy');
  textarea.remove();
  if (!copied) throw new Error('copy failed');
};

/** 写入文本到剪贴板，自动兼容非安全上下文降级，不弹窗提示。 */
export const copyText = async (value?: string | number | null): Promise<boolean> => {
  if (value === undefined || value === null || value === '') return false;
  try {
    await writeClipboard(String(value));
    return true;
  } catch {
    return false;
  }
};

/** 复制文本到剪贴板并弹出统一的成功或失败提示。 */
export const copyWithToast = async (
  value?: string | number | null,
  options?: string | CopyToastOptions,
  errorMessage?: string
): Promise<boolean> => {
  if (value === undefined || value === null || value === '') return false;
  const resolvedSuccess =
    typeof options === 'string' ? options : options?.successMessage;
  const resolvedError =
    typeof options === 'string' ? errorMessage : options?.errorMessage;

  const ok = await copyText(value);
  if (ok) {
    ElMessage.success(resolvedSuccess || t('common.fieldValue.copied'));
  } else {
    ElMessage.error(resolvedError || t('common.fieldValue.copyFailed'));
  }
  return ok;
};
