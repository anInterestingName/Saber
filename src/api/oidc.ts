import request from '@/axios';
import type { AuthResponse } from '@/types/auth';

export interface ConsentInfo {
  client_id: string;
  client_name: string;
  requested_scope: string[];
}
export interface ChallengeRedirect {
  redirect_to: string;
}
export interface LoginChallenge extends ChallengeRedirect {
  skip: boolean;
  client_id: string;
}

const publicMeta = { isToken: false, skipUnauthorized: true, skipRefresh: true };
export const getLoginChallenge = (challenge: string) =>
  request.get<AuthResponse<LoginChallenge>>('/blade-auth/oauth/login', {
    params: { login_challenge: challenge },
    meta: publicMeta,
  });
export const acceptLoginChallenge = (
  challenge: string,
  form: {
    tenantId: string;
    username: string;
    password: string;
    key?: string;
    code?: string;
    transaction?: string;
    emailCode?: string;
  }
) =>
  request.post<AuthResponse<ChallengeRedirect>>(
    '/blade-auth/oauth/login',
    {
      login_challenge: challenge,
      tenant_id: form.tenantId,
      account: form.username,
      password: form.password,
      captcha_key: form.key,
      captcha_code: form.code,
      transaction: form.transaction,
      emailCode: form.emailCode,
    },
    { meta: publicMeta }
  );
export const getConsentChallenge = (challenge: string) =>
  request.get<AuthResponse<ConsentInfo>>('/blade-auth/oauth/consent', {
    params: { consent_challenge: challenge },
    meta: publicMeta,
  });
export const decideConsent = (challenge: string, scope: string[], reject = false) =>
  request.post<AuthResponse<ChallengeRedirect>>(
    '/blade-auth/oauth/consent',
    { consent_challenge: challenge, grant_scope: scope, reject },
    { meta: publicMeta }
  );
export const acceptLogoutChallenge = (challenge: string) =>
  request.post<AuthResponse<ChallengeRedirect>>(
    '/blade-auth/oauth/logout',
    { logout_challenge: challenge },
    { meta: publicMeta }
  );

/** 标准协议仍复用统一 HTTP 实例，但不带 Blade 身份、Cookie 或业务响应包装。 */
export const oidcProtocolRequest = async <T>(url: string, form?: URLSearchParams): Promise<T> => {
  const response = await request<T>({
    url,
    method: form ? 'post' : 'get',
    data: form?.toString(),
    withCredentials: false,
    headers: form ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {},
    meta: { ...publicMeta, silentError: true, oidcProtocol: true },
  });
  return response.data;
};
