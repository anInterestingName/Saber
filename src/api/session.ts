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
export const getBrowserSessionConfig = () =>
  request<AuthResponse<BrowserSessionConfig>>({
    url: '/blade-auth/session/config',
    method: 'get',
    meta,
  });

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
