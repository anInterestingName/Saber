import request from '@/axios';
import type { AuthResponse, CaptchaResult, TokenResult, UserContext } from '@/types/auth';
import type { BladeResponse } from '@/types/option';

interface RegisterResponse<T> extends BladeResponse<T> {
  success: boolean;
}

export interface RegisterConfig {
  enabled: boolean;
  defaultTenantId: string;
  captchaEnabled: boolean;
  accountMinLength: number;
  accountMaxLength: number;
  passwordMinLength: number;
  passwordMaxLength: number;
}

export interface RegisterPayload {
  email: string;
  emailCode: string;
  transaction: string;
  tenantId: string;
  name: string;
  password: string;
  confirmPassword: string;
  captchaKey: string;
  captchaCode: string;
}

export interface RegisterResult {
  tenantId: string;
  account: string;
  nextAction: 'LOGIN' | 'ENROLL_EMAIL';
}

// 保留既有调用签名，传输契约以后端JSON字段为准。
export const loginByUsername = (
  tenantId: string,
  account: string,
  password?: string,
  _type?: string,
  key?: string,
  code?: string
) =>
  request<AuthResponse<TokenResult>>({
    url: '/blade-auth/oauth/token',
    method: 'post',
    data: {
      tenant_id: tenantId,
      account,
      password,
      captcha_key: key,
      captcha_code: code,
    },
    meta: { isToken: false, skipUnauthorized: true },
  });

export const loginBySocial = (tenantId, source, code, state) =>
  request({
    url: '/blade-auth/token',
    method: 'post',
    headers: {
      'Tenant-Id': tenantId,
    },
    params: {
      tenantId,
      source,
      code,
      state,
      grantType: 'social',
      scope: 'all',
    },
  });

export const getButtons = () =>
  request({
    url: '/blade-system/menu/routes',
    method: 'get',
  });

export const getUserInfo = () =>
  request<AuthResponse<UserContext>>({
    url: '/blade-system/user/info',
    method: 'get',
  });

export const refreshToken = (token: string) =>
  request<AuthResponse<TokenResult>>({
    url: '/blade-auth/oauth/refresh-token',
    method: 'post',
    data: { refresh_token: token },
    meta: { isToken: false, skipRefresh: true, skipUnauthorized: true },
  });

export const registerGuest = (form, oauthId) =>
  request({
    url: '/blade-system/user/register-guest',
    method: 'post',
    params: {
      tenantId: form.tenantId,
      name: form.name,
      account: form.account,
      password: form.password,
      oauthId,
    },
  });

export const getCaptcha = () =>
  request<AuthResponse<CaptchaResult>>({
    url: '/blade-auth/oauth/captcha',
    method: 'get',
    meta: { isToken: false, skipUnauthorized: true },
  });

export const getRegisterConfig = (tenantId?: string) =>
  request<RegisterResponse<RegisterConfig>>({
    url: '/blade-auth/register/config',
    method: 'get',
    params: tenantId?.trim() ? { tenantId: tenantId.trim() } : undefined,
    meta: { isToken: false, skipUnauthorized: true, silentError: true },
  });

export const registerUser = (data: RegisterPayload) =>
  request<RegisterResponse<RegisterResult>>({
    url: '/blade-auth/register',
    method: 'post',
    data: {
      email: data.email,
      email_code: data.emailCode,
      transaction: data.transaction,
      tenant_id: data.tenantId,
      name: data.name,
      password: data.password,
      confirm_password: data.confirmPassword,
      captcha_key: data.captchaKey,
      captcha_code: data.captchaCode,
    },
    meta: { isToken: false, skipUnauthorized: true },
  });

export type RegistrationField = 'account' | 'email';
export const checkRegistration = (tenantId: string, field: RegistrationField, value: string) =>
  request<AuthResponse<{ available: boolean }>>({
    url: '/blade-auth/register/check',
    method: 'post',
    data: { tenant_id: tenantId, field, value },
    meta: { isToken: false, skipUnauthorized: true, silentError: true },
  });

export const sendRegistrationCode = (data: {
  tenantId: string;
  email: string;
  captchaKey: string;
  captchaCode: string;
}) =>
  request<AuthResponse<{ accepted: boolean; transaction: string; retryAfterSeconds: number }>>({
    url: '/blade-auth/register/email/send',
    method: 'post',
    data: {
      tenant_id: data.tenantId,
      email: data.email,
      captcha_key: data.captchaKey,
      captcha_code: data.captchaCode,
    },
    meta: { isToken: false, skipUnauthorized: true, silentError: true },
  });

export const sendLogs = (
  list: Array<{
    type?: string;
    message?: string;
    stack?: string;
    info?: unknown;
    url?: string;
    time?: string;
  }>
) =>
  request<BladeResponse<{ accepted: number }>>({
    url: '/blade-system/log/usual/report',
    method: 'post',
    data: { logs: list },
  });

export const logout = (accessToken: string, refreshToken: string) =>
  request<AuthResponse<{ revoked: boolean }>>({
    url: '/blade-auth/oauth/logout',
    method: 'post',
    data: { access_token: accessToken, refresh_token: refreshToken },
    meta: { isToken: false, skipRefresh: true, skipUnauthorized: true },
  });
