import axios, { type AxiosRequestConfig } from 'axios';
import { serialize } from '@/utils/util';
import { ElMessage } from 'element-plus';
import website from '@/config/website';
import NProgress from 'nprogress';
import 'nprogress/nprogress.css';
import { isURL } from '@/utils/validate';
import { baseUrl } from '@/config/env';
import { getCurrentLocale, t } from '@/lang';
import { toAcceptLanguage } from '@/lang/locale';
import { getAuthSession, isSessionCurrent, StaleSessionError } from '@/utils/session';

type UnauthorizedHandler = () => Promise<void>;
type SessionRefreshHandler = () => Promise<void>;

interface ErrorBody {
  code?: number;
  msg?: string;
  data?: object;
}

export class BladeBusinessError extends Error {
  constructor(public readonly code: number, message: string, public readonly payload?: object) {
    super(message);
    this.name = 'BladeBusinessError';
  }
}

let unauthorizedHandler: UnauthorizedHandler | undefined;
let refreshHandler: SessionRefreshHandler | undefined;
let unauthorizedTask: Promise<void> | null = null;

export const setUnauthorizedHandler = (handler: UnauthorizedHandler) => {
  unauthorizedHandler = handler;
};

export const setSessionRefreshHandler = (handler: SessionRefreshHandler) => {
  refreshHandler = handler;
};

export const notifySessionExpired = () => {
  if (!unauthorizedHandler) return Promise.resolve();
  if (!unauthorizedTask) {
    unauthorizedTask = unauthorizedHandler().finally(() => {
      unauthorizedTask = null;
    });
  }
  return unauthorizedTask;
};

const assertCurrentRequest = (config?: AxiosRequestConfig) => {
  if (config?.sessionGeneration && !isSessionCurrent(config.sessionGeneration)) {
    throw new StaleSessionError();
  }
};

const rejectResponse = async (
  config: AxiosRequestConfig,
  httpStatus: number,
  code: number,
  message: string,
  payload?: object
) => {
  assertCurrentRequest(config);
  const authFailure = httpStatus === 401 || [401, 40001, 40002].includes(code);
  if (authFailure && !config.meta?.skipUnauthorized) {
    // 网关在转发业务写入前拒绝过期Token，因此仅对明确过期响应重放一次。
    if (code === 40001 && !config.authRetried && !config.meta?.skipRefresh && refreshHandler) {
      try {
        await refreshHandler();
      } catch (error) {
        if (error instanceof StaleSessionError) throw error;
        assertCurrentRequest(config);
        await notifySessionExpired();
        throw error;
      }
      assertCurrentRequest(config);
      return axios.request({ ...config, authRetried: true });
    }
    await notifySessionExpired();
    throw new BladeBusinessError(code || 401, message, payload);
  }
  if (!config.meta?.silentError && !(website.statusWhiteList || []).includes(code))
    ElMessage.error(message);
  throw new BladeBusinessError(code || httpStatus, message, payload);
};

// Blob 下载也必须识别 JSON 业务失败，以便统一处理鉴权和错误提示。
const decodeBlobError = async (
  data: Blob | ErrorBody | ReadableStream<Uint8Array>,
  contentType?: string
) => {
  if (data instanceof ReadableStream && /json/i.test(contentType || '')) {
    try {
      return JSON.parse(await new Response(data).text()) as ErrorBody;
    } catch {
      return { code: 500, msg: t('errors.http.streamFormatInvalid') };
    }
  }
  if (data instanceof Blob && /json/i.test(contentType || data.type)) {
    try {
      return JSON.parse(await data.text()) as ErrorBody;
    } catch {
      return { code: 500, msg: t('errors.http.downloadFormatInvalid') };
    }
  }
  return data;
};

axios.defaults.timeout = 10000;
axios.defaults.validateStatus = status => status >= 200 && status < 300;
axios.defaults.withCredentials = true;
NProgress.configure({ showSpinner: false });

axios.interceptors.request.use(
  async config => {
    NProgress.start();
    const apiBase = (baseUrl || '').replace(/\/$/, '');
    if (!isURL(config.url) && config.url !== apiBase && !config.url.startsWith(`${apiBase}/`)) {
      config.url = apiBase + config.url;
    }
    const meta = config.meta || {};
    let session = getAuthSession();
    if (meta.isToken !== false && session) {
      // 已标记的重放请求不能被新登录/新租户重新绑定。
      assertCurrentRequest(config);
      config.sessionGeneration = session.generation;
      const advance =
        session.authMethod === 'browser' &&
        navigator.locks &&
        (session.absoluteExpiresAt || 0) - Date.now() > 30000
          ? 30000
          : 0;
      if (!meta.skipRefresh && session.expiresAt <= Date.now() + advance && refreshHandler) {
        try {
          await refreshHandler();
        } catch (error) {
          if (!(error instanceof StaleSessionError)) {
            assertCurrentRequest(config);
            await notifySessionExpired();
          }
          throw error;
        }
        assertCurrentRequest(config);
        session = getAuthSession();
      }
    }
    // 新网关使用原始Bearer Token，不发送旧Basic或crypto包装。
    config.headers.delete('Authorization');
    config.headers.delete(website.Authorization);
    config.headers.delete('Blade-Tenant-Id');
    config.headers.set('Accept-Language', toAcceptLanguage(getCurrentLocale()));
    if (meta.browserSessionAccessToken && config.url === `${apiBase}/blade-auth/session/logout`) {
      config.headers.set(website.Authorization, `bearer ${meta.browserSessionAccessToken}`);
    }
    if (meta.isToken !== false && session) {
      config.headers.set(website.Authorization, `bearer ${session.accessToken}`);
      config.headers.set('Blade-Tenant-Id', session.tenantId);
    } else if (
      meta.isToken === false &&
      config.method?.toLowerCase() === 'post' &&
      [
        '/blade-auth/email/code/send',
        '/blade-auth/email/code/verify',
        '/blade-auth/email/enrollment/send',
        '/blade-auth/email/enrollment/verify',
        '/blade-auth/password/reset/send',
        '/blade-auth/password/reset/confirm',
      ].some(path => config.url === `${apiBase}${path}`)
    ) {
      // 匿名邮箱认证使用表单指定的租户上下文。
      const tenantId = meta.anonymousTenantId?.trim();
      if (!tenantId || tenantId.length > 12) throw new Error(t('errors.http.invalidTenantId'));
      config.headers.set('Blade-Tenant-Id', tenantId);
    }
    if (config.method === 'post' && meta.isSerialize === true) {
      config.data = serialize(config.data);
    }
    return config;
  },
  error => {
    NProgress.done();
    return Promise.reject(error);
  }
);

axios.interceptors.response.use(
  async response => {
    NProgress.done();
    assertCurrentRequest(response.config);
    response.data = await decodeBlobError(
      response.data,
      String(response.headers['content-type'] || '')
    );
    assertCurrentRequest(response.config);
    if (response.config.meta?.oidcProtocol) return response;
    const code = Number(response.data?.code ?? 200);
    if (code !== 200) {
      return rejectResponse(
        response.config,
        response.status,
        code,
        response.data?.msg || t('errors.http.requestFailed'),
        response.data?.data
      );
    }
    return response;
  },
  async error => {
    NProgress.done();
    if (axios.isCancel(error)) throw error;
    if (error instanceof StaleSessionError) throw error;
    if (!axios.isAxiosError<ErrorBody>(error)) throw error;
    assertCurrentRequest(error.config);
    const response = error.response;
    if (response && error.config) {
      const body = (await decodeBlobError(
        response.data,
        String(response.headers['content-type'] || '')
      )) as ErrorBody;
      return rejectResponse(
        error.config,
        response.status,
        Number(body?.code ?? response.status),
        body?.msg || error.message || t('errors.http.requestFailed'),
        body?.data
      );
    }
    if (!error.config?.meta?.silentError)
      ElMessage.error(error.message || t('errors.http.networkFailed'));
    throw error;
  }
);

export default axios;
