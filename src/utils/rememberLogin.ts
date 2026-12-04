import website from '@/config/website';

const prefix = `${website.key}-remember-login:`;
const accountKey = (tenantId: string) => `${website.key}-remembered-account:${tenantId.trim()}`;
const preferenceKey = (tenantId: string, account: string) =>
  prefix + JSON.stringify([tenantId.trim(), account.trim().toLowerCase()]);

export const readRememberLoginPreference = (tenantId: string, account: string) => {
  if (!tenantId.trim()) return false;
  try {
    return Boolean(localStorage.getItem(preferenceKey(tenantId, account)));
  } catch {
    return false;
  }
};

// 旧版仅保存逐账号的保持登录标记。存在多个候选时等待用户选择账号。
const getLegacyRememberedAccount = (tenantId: string) => {
  const tenantPrefix = prefix + JSON.stringify([tenantId.trim()]).slice(0, -1) + ',';
  let candidate = '';
  for (let index = 0; index < localStorage.length; index++) {
    const key = localStorage.key(index);
    if (!key?.startsWith(tenantPrefix) || !localStorage.getItem(key)) continue;
    const [, account] = JSON.parse(key.slice(prefix.length)) as [string, string];
    if (typeof account !== 'string' || !account.trim()) continue;
    if (candidate) return '';
    candidate = account;
  }
  return candidate;
};

export const getRememberedLoginAccount = (tenantId: string) => {
  if (!tenantId.trim()) return '';
  try {
    const account =
      localStorage.getItem(accountKey(tenantId)) ?? getLegacyRememberedAccount(tenantId);
    return account && readRememberLoginPreference(tenantId, account) ? account : '';
  } catch {
    return '';
  }
};

export const clearRememberLoginPreference = (tenantId: string, account: string) => {
  if (!tenantId.trim()) return;
  const key = preferenceKey(tenantId, account);
  try {
    if (!account.trim()) {
      localStorage.removeItem(key);
      return;
    }
    const current = localStorage.getItem(key);
    const owner = current?.startsWith(prefix) ? current : key;
    for (let index = localStorage.length - 1; index >= 0; index--) {
      const entry = localStorage.key(index);
      if (
        entry?.startsWith(prefix) &&
        (entry === key || entry === owner || localStorage.getItem(entry) === owner)
      ) {
        localStorage.removeItem(entry);
      }
    }
    const lastAccount = localStorage.getItem(accountKey(tenantId));
    if (lastAccount && !readRememberLoginPreference(tenantId, lastAccount))
      localStorage.setItem(accountKey(tenantId), '');
  } catch {
    // 浏览器禁用存储时，当前表单仍可独立提交选择。
  }
};

export const writeRememberLoginPreference = (
  tenantId: string,
  account: string,
  checked: boolean
) => {
  if (!tenantId.trim()) return;
  if (!checked) {
    clearRememberLoginPreference(tenantId, account);
    return;
  }
  const key = preferenceKey(tenantId, account);
  try {
    if (localStorage.getItem(key) === null) localStorage.setItem(key, '1');
    localStorage.setItem(accountKey(tenantId), account.trim());
  } catch {
    // 偏好写入失败时仍允许登录。
  }
};

/** 登录成功后，将已选择的别名关联到服务端确认的规范账号。 */
export const linkRememberLoginAccount = (tenantId: string, account: string, owner: string) => {
  if (!tenantId.trim() || !account.trim() || !owner.trim()) return;
  const key = preferenceKey(tenantId, account);
  const ownerKey = preferenceKey(tenantId, owner);
  if (key === ownerKey) return;
  try {
    if (localStorage.getItem(key) !== null) localStorage.setItem(key, ownerKey);
  } catch {
    // 关联记录仅用于清理本地偏好。
  }
};
