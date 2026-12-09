import request from '@/axios';
import type { AuthResponse } from '@/types/auth';

export interface BrowserSessionConfig {
  enabled: boolean;
  rememberedDays: number;
  ordinarySeconds: number;
  accessSeconds: number;
}
export interface BrowserSessionResult {
  access_token: string;
  expires_in: number;
  sessionId: string;
  tenantId: string;
  remembered: boolean;
  authenticatedAt: number;
  absoluteExpiresAt: number;
  sessionVersion: number;
}
export interface BrowserLogin {
  tenantId: string;
  account: string;
  password: string;
  captchaKey?: string;
  captchaCode?: string;
  transaction?: string;
  emailCode?: string;
  rememberLogin?: boolean;
}
const meta = { isToken: false, skipRefresh: true, skipUnauthorized: true, silentError: true };
const fetchBrowserSessionConfig = () =>
  request<AuthResponse<BrowserSessionConfig>>({
    url: '/blade-auth/session/config',
    method: 'get',
    meta,
  });

type BrowserSessionConfigResponse = Awaited<ReturnType<typeof fetchBrowserSessionConfig>>;

const SESSION_CONFIG_TTL_MS = 60_000;
let cachedSessionConfig: BrowserSessionConfigResponse | null = null;
let cachedSessionConfigAt = 0;
let sessionConfigTask: Promise<BrowserSessionConfigResponse> | null = null;
let sessionConfigCacheEpoch = 0;

/** 清空浏览器会话配置内存缓存（显式登出时调用）。 */
export const clearBrowserSessionConfigCache = () => {
  sessionConfigCacheEpoch += 1;
  cachedSessionConfig = null;
  cachedSessionConfigAt = 0;
  sessionConfigTask = null;
};

/** 获取浏览器会话配置，复用 60s 短 TTL 内存缓存并归并在途并发请求。 */
export const getBrowserSessionConfig = (): Promise<BrowserSessionConfigResponse> => {
  if (cachedSessionConfig && Date.now() - cachedSessionConfigAt < SESSION_CONFIG_TTL_MS) {
    return Promise.resolve(cachedSessionConfig);
  }
  if (sessionConfigTask) return sessionConfigTask;
  const epoch = sessionConfigCacheEpoch;
  const task = fetchBrowserSessionConfig()
    .then(response => {
      if (epoch === sessionConfigCacheEpoch) {
        cachedSessionConfig = response;
        cachedSessionConfigAt = Date.now();
      }
      return response;
    })
    .finally(() => {
      if (sessionConfigTask === task) {
        sessionConfigTask = null;
      }
    });
  sessionConfigTask = task;
  return task;
};

/** 每次变更先取与最新 Cookie 绑定的 CSRF；调用方必须持有浏览器会话锁。 */
const mutateSession = async <T>(
  action: string,
  data: BrowserLogin | object,
  accessToken?: string
) => {
  const operationMeta = { ...meta, silentError: action !== 'login' };
  const csrf = await request<AuthResponse<{ csrfToken: string }>>({
    url: '/blade-auth/session/csrf',
    method: 'get',
    meta: operationMeta,
  });
  return request<AuthResponse<T>>({
    url: `/blade-auth/session/${action}`,
    method: 'post',
    data,
    meta: { ...operationMeta, browserSessionAccessToken: accessToken },
    headers: {
      'X-CSRF-Token': csrf.data.data.csrfToken,
      ...(accessToken ? { 'Blade-Auth': `bearer ${accessToken}` } : {}),
    },
  });
};
export const loginBrowserSession = (data: BrowserLogin) =>
  mutateSession<BrowserSessionResult>('login', data);
export const refreshBrowserSession = () => mutateSession<BrowserSessionResult>('refresh', {});
export const logoutBrowserSession = (accessToken?: string) =>
  mutateSession<{ revoked: boolean }>('logout', {}, accessToken);
