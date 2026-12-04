import website from '@/config/website';
import { logoutBrowserSession } from '@/api/session';
import { t } from '@/lang';
import { logoutIntent, setLogoutIntent } from '@/utils/session';

/** 登录、轮换、恢复、退出共享同一把跨标签锁；无锁时仅允许明确的普通登录/退出。 */
export const withBrowserSessionLock = async <T>(
  operation: () => Promise<T>,
  explicit = false
): Promise<T> => {
  if (navigator.locks)
    return await navigator.locks.request(`${website.key}-go-blade-session`, operation);
  if (explicit) return operation();
  return Promise.reject(new Error(t('errors.auth.browserLockUnsupported')));
};

export const finishPendingLogout = async () => {
  if (logoutIntent() !== 'pending') return;
  const response = await logoutBrowserSession();
  if (!response.data.data.revoked) throw new Error(t('errors.auth.serverRevokeUnconfirmed'));
  setLogoutIntent('confirmed');
};

window.addEventListener('online', () => {
  if (logoutIntent() === 'pending')
    void withBrowserSessionLock(finishPendingLogout).catch(() => {});
});
