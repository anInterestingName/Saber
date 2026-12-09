import request, { BladeBusinessError } from '@/axios';
import type { BladeResponse } from '@/types/option';
import type { TokenResult } from '@/types/auth';

export const MAIL_UNAVAILABLE_CODE = 48401;
export const PASSWORD_RESET_DISABLED_CODE = 48311;

export interface EmailLoginConfig {
  enabled: boolean;
  passwordEmailRequired: boolean;
  passwordResetEnabled?: boolean;
}

/** 仅当构建环境变量显式声明为 `'false'` 时强制禁用前端邮箱能力；未设置或为 `'true'` 时跟随后端实时探测。 */
export const isEmailLoginAllowedByEnv = (value?: string) => value !== 'false';
export const emailLoginEnabled = isEmailLoginAllowedByEnv(import.meta.env.VITE_EMAIL_LOGIN_ENABLED);
export const isMailUnavailableError = (error?: object) =>
  error instanceof BladeBusinessError && error.code === MAIL_UNAVAILABLE_CODE;
export const isPasswordResetDisabledError = (error?: object) =>
  error instanceof BladeBusinessError && error.code === PASSWORD_RESET_DISABLED_CODE;
export const getEmailConfig = (tenantId?: string) => {
  const normalizedTenantId = tenantId?.trim();
  return request<BladeResponse<EmailLoginConfig>>({
    url: '/blade-auth/email/config',
    meta: {
      isToken: false,
      skipUnauthorized: true,
      silentError: true,
      ...(normalizedTenantId ? { anonymousTenantId: normalizedTenantId } : {}),
    },
  });
};
export const getEmailBinding = () =>
  request<BladeResponse<{ email: string }>>({ url: '/blade-auth/email/binding' });

export const sendPasswordResetCode = (
  tenantId: string,
  data: { email: string; captchaKey: string; captchaCode: string }
) =>
  request<BladeResponse<{ accepted: boolean; transaction: string; retryAfterSeconds: number }>>({
    url: '/blade-auth/password/reset/send',
    method: 'post',
    data,
    meta: { isToken: false, skipUnauthorized: true, anonymousTenantId: tenantId, silentError: true },
  });

export const confirmPasswordReset = (
  tenantId: string,
  data: { email: string; transaction: string; emailCode: string; newPassword: string; confirmPassword: string }
) =>
  request<BladeResponse<{ reset: boolean }>>({
    url: '/blade-auth/password/reset/confirm',
    method: 'post',
    data,
    meta: { isToken: false, skipUnauthorized: true, anonymousTenantId: tenantId, silentError: true },
  });

export interface EmailSendPayload {
  email: string;
  account?: string;
  loginChallenge?: string;
  transaction?: string;
  password?: string;
  captchaKey: string;
  captchaCode: string;
}
export const sendEmailCode = (
  purpose: 'login' | 'bind' | 'enroll',
  tenantId: string,
  data: EmailSendPayload
) =>
  request<
    BladeResponse<{
      accepted: boolean;
      transaction?: string;
      nextAction?: string;
      reused?: boolean;
      retryAfterSeconds?: number;
    }>
  >({
    url:
      purpose === 'enroll'
        ? '/blade-auth/email/enrollment/send'
        : purpose === 'login'
        ? '/blade-auth/email/code/send'
        : '/blade-auth/email/binding/send',
    method: 'post',
    data,
    meta: {
      isToken: purpose === 'bind',
      skipUnauthorized: purpose !== 'bind',
      anonymousTenantId: purpose !== 'bind' ? tenantId : undefined,
      silentError: purpose !== 'bind',
    },
  });
export const verifyEmailCode = (
  purpose: 'login' | 'bind' | 'enroll',
  tenantId: string,
  email: string,
  code: string,
  proof?: { account?: string; password?: string; transaction?: string }
) =>
  request<
    BladeResponse<{
      accepted: boolean;
      token?: TokenResult;
      transaction?: string;
      nextAction?: string;
    }>
  >({
    url:
      purpose === 'enroll'
        ? '/blade-auth/email/enrollment/verify'
        : purpose === 'login'
        ? '/blade-auth/email/code/verify'
        : '/blade-auth/email/binding/verify',
    method: 'post',
    data: { email, emailCode: code, ...proof },
    meta: {
      isToken: purpose === 'bind',
      skipUnauthorized: purpose !== 'bind',
      anonymousTenantId: purpose !== 'bind' ? tenantId : undefined,
    },
  });
export const removeEmailBinding = (password: string) =>
  request<BladeResponse<{ email: string }>>({
    url: '/blade-auth/email/binding/remove',
    method: 'post',
    data: { password },
  });

/** 管理员先完成人工核验，再以当前密码授予十五分钟恢复窗口。 */
export const recoverEmail = (userId: string, password: string, reference: string) =>
  request<BladeResponse<{ expiresAt: number }>>({
    url: '/blade-auth/email/recovery',
    method: 'post',
    data: { userId, password, reference },
  });
