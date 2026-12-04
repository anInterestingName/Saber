import { ElMessage } from 'element-plus';
import { t } from '@/lang';

const writeClipboard = async (value: string) => {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(value);
    return;
  }

  const textarea = document.createElement('textarea');
  textarea.value = value;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  const copied = document.execCommand('copy');
  textarea.remove();
  if (!copied) throw new Error('copy failed');
};

/** 写入文本到剪贴板，返回是否成功（不自动提示）。 */
export const copyRawText = async (value?: string | number | null): Promise<boolean> => {
  if (value === undefined || value === null || value === '') return false;
  try {
    await writeClipboard(String(value));
    return true;
  } catch {
    return false;
  }
};

/** 复制商城文本并在界面提示结果，支持自定义成功与失败文案。 */
export const copyCommerceText = async (
  value?: string | number | null,
  successMessage?: string,
  errorMessage?: string
): Promise<boolean> => {
  if (value === undefined || value === null || value === '') return false;
  const ok = await copyRawText(value);
  if (ok) {
    ElMessage.success(successMessage || t('common.fieldValue.copied'));
  } else {
    ElMessage.error(errorMessage || t('common.fieldValue.copyFailed'));
  }
  return ok;
};
