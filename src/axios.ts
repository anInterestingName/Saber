import axios, { type AxiosRequestConfig, type AxiosResponse } from 'axios';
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

export interface TraceContext {
  traceId: string;
  timestamp: number;
  url?: string;
  status?: number;
}

type TraceObserver = (context: TraceContext) => void;
type TraceHeaderPrimitive = string | string[] | number | boolean | null | undefined;
type TraceHeadersGetter = {
  get?: (name: string) => TraceHeaderPrimitive | object;
  forEach?: (callback: (value: TraceHeaderPrimitive | object, key: string) => void) => void;
};
export type TraceHeadersLike =
  | AxiosResponse['headers']
  | TraceHeadersGetter
  | object
  | null
  | undefined;

interface ErrorBody {
  code?: number;
  msg?: string;
  data?: object;
}

export class BladeBusinessError extends Error {
  constructor(
    public readonly code: number,
    message: string,
    public readonly payload?: object,
    public readonly traceId?: string
  ) {
    super(message);
    this.name = 'BladeBusinessError';
  }
}

/** 判断异常是否属于服务端明确的会话失效或未认证拒绝。 */
export const isSessionAuthRejection = (error: unknown): error is BladeBusinessError =>
  error instanceof BladeBusinessError && [401, 40001, 40002].includes(error.code);

let unauthorizedHandler: UnauthorizedHandler | undefined;
let refreshHandler: SessionRefreshHandler | undefined;
let unauthorizedTask: Promise<void> | null = null;
let lastTraceContext: TraceContext | null = null;
let traceObserver: TraceObserver | undefined;

const MAX_TRACE_ID_LEN = 128;
const MAX_TOAST_MESSAGE_LEN = 160;

const normalizeHeaderValue = (value: TraceHeaderPrimitive | object): string | undefined => {
  if (typeof value === 'string') {
    const cleaned = value.replace(/[\r\n\t]+/g, ' ').trim();
    return cleaned ? cleaned.slice(0, MAX_TRACE_ID_LEN) : undefined;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const normalized = normalizeHeaderValue(item);
      if (normalized) return normalized;
    }
  }
  return undefined;
};

const extractHeaderValue = (
  headers: TraceHeadersLike,
  headerName: string
): string | undefined => {
  if (!headers || typeof headers !== 'object') return undefined;
  const target = headerName.toLowerCase();
  const getterHeaders = headers as TraceHeadersGetter;
  if (typeof getterHeaders.get === 'function') {
    const direct =
      normalizeHeaderValue(getterHeaders.get(target)) ??
      normalizeHeaderValue(getterHeaders.get(headerName));
    if (direct) return direct;
  }
  if (typeof getterHeaders.forEach === 'function') {
    let matched: string | undefined;
    getterHeaders.forEach((value, key) => {
      if (!matched && typeof key === 'string' && key.toLowerCase() === target) {
        matched = normalizeHeaderValue(value);
      }
    });
    if (matched) return matched;
  }
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === target) {
      const normalized = normalizeHeaderValue(value);
      if (normalized) return normalized;
    }
  }
  return undefined;
};

/** 大小写兼容提取响应头中的 X-Trace-Id。 */
export const extractTraceId = (headers?: TraceHeadersLike): string | undefined =>
  extractHeaderValue(headers, 'X-Trace-Id');

export const setTraceObserver = (observer?: TraceObserver) => {
  traceObserver = observer;
};

export const getLastTraceContext = (maxAgeMs?: number): TraceContext | null => {
  if (!lastTraceContext) return null;
  if (
    typeof maxAgeMs === 'number' &&
    maxAgeMs >= 0 &&
    Date.now() - lastTraceContext.timestamp > maxAgeMs
  ) {
    return null;
  }
  return { ...lastTraceContext };
};

export const clearLastTraceContext = () => {
  lastTraceContext = null;
};

const recordResponseTrace = (
  headers?: TraceHeadersLike,
  config?: AxiosRequestConfig,
  status?: number
): string | undefined => {
  const traceId = extractTraceId(headers);
  if (!traceId) return undefined;
  const context: TraceContext = {
    traceId,
    timestamp: Date.now(),
    url: config?.url,
    status,
  };
  lastTraceContext = context;
  if (traceObserver) {
    try {
      traceObserver(context);
    } catch {
      // 观测回调异常不影响正常请求链路
    }
  }
  return traceId;
};

const isServerErrorStatus = (status: number) => status >= 500 && status < 600;

const looksLikeRawErrorDump = (text: string) =>
  /[\r\n]/.test(text) ||
  /<(?:!doctype|html|head|body)\b/i.test(text) ||
  /\b(?:goroutine\s+\d+|stack\s*trace|panic:|at\s+[\w$.<>]+\s*\([^)]*:\d+:\d+\))/i.test(text);

const formatReadableErrorMessage = (
  rawMessage: string,
  httpStatus: number,
  code: number,
  fallback: string,
  traceId?: string
) => {
  const text = String(rawMessage || '').trim();
  const isInternalOr5xx = isServerErrorStatus(httpStatus) || isServerErrorStatus(code);
  let readable = text || fallback;
  if (isInternalOr5xx) {
    if (!text || looksLikeRawErrorDump(text) || /^Request failed with status code 5\d{2}$/i.test(text)) {
      readable = fallback;
    } else if (text.length > MAX_TOAST_MESSAGE_LEN) {
      readable = `${text.slice(0, MAX_TOAST_MESSAGE_LEN)}…`;
    }
    if (traceId && !readable.includes(traceId)) {
      return `${readable} (Trace ID: ${traceId})`;
    }
    return readable;
  }
  if (looksLikeRawErrorDump(readable)) {
    const firstLine = readable.split(/\r?\n/)[0]?.trim() || '';
    if (!firstLine || looksLikeRawErrorDump(firstLine)) return fallback;
    return firstLine.length > MAX_TOAST_MESSAGE_LEN
      ? `${firstLine.slice(0, MAX_TOAST_MESSAGE_LEN)}…`
      : firstLine;
  }
  return readable;
};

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

const handleRefreshFailure = async (config: AxiosRequestConfig, error: unknown): Promise<never> => {
  if (error instanceof StaleSessionError) throw error;
  const current = getAuthSession();
  if (current && config.sessionGeneration && current.generation !== config.sessionGeneration) {
    throw new StaleSessionError();
  }
  if (isSessionAuthRejection(error) || !current) {
    await notifySessionExpired();
  }
  throw error;
};

const rejectResponse = async (
  config: AxiosRequestConfig,
  httpStatus: number,
  code: number,
  message: string,
  payload?: object,
  traceId?: string
) => {
  assertCurrentRequest(config);
  const authFailure = httpStatus === 401 || [401, 40001, 40002].includes(code);
  if (authFailure && !config.meta?.skipUnauthorized) {
    // 网关在转发业务写入前拒绝过期Token，因此仅对明确过期响应重放一次。
    if (code === 40001 && !config.authRetried && !config.meta?.skipRefresh && refreshHandler) {
      try {
        await refreshHandler();
      } catch (error) {
        await handleRefreshFailure(config, error);
      }
      assertCurrentRequest(config);
      return axios.request({ ...config, authRetried: true });
    }
    await notifySessionExpired();
    throw new BladeBusinessError(code || 401, message, payload, traceId);
  }
  if (!config.meta?.silentError && !(website.statusWhiteList || []).includes(code)) {
    ElMessage.error(
      formatReadableErrorMessage(
        message,
        httpStatus,
        code,
        t('errors.http.requestFailed'),
        traceId
      )
    );
  }
  throw new BladeBusinessError(code || httpStatus, message, payload, traceId);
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
    if (config?.meta?.skipProgress !== true) {
      NProgress.start();
    }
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
        typeof navigator !== 'undefined' &&
        navigator.locks &&
        (session.absoluteExpiresAt || 0) - Date.now() > 30000
          ? 30000
          : 0;
      if (!meta.skipRefresh && session.expiresAt <= Date.now() + advance && refreshHandler) {
        try {
          await refreshHandler();
        } catch (error) {
          await handleRefreshFailure(config, error);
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
      ((config.method?.toLowerCase() === 'post' &&
        [
          '/blade-auth/email/code/send',
          '/blade-auth/email/code/verify',
          '/blade-auth/email/enrollment/send',
          '/blade-auth/email/enrollment/verify',
          '/blade-auth/password/reset/send',
          '/blade-auth/password/reset/confirm',
        ].some(path => config.url === `${apiBase}${path}`)) ||
        ((!config.method || config.method.toLowerCase() === 'get') &&
          config.url === `${apiBase}/blade-auth/email/config` &&
          Boolean(meta.anonymousTenantId?.trim())))
    ) {
      // 匿名邮箱认证及公开邮箱能力探测使用表单/调用方指定的租户上下文。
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
    if (!axios.isAxiosError(error) || error.config?.meta?.skipProgress !== true) {
      NProgress.done();
    }
    return Promise.reject(error);
  }
);

axios.interceptors.response.use(
  async response => {
    if (response.config?.meta?.skipProgress !== true) {
      NProgress.done();
    }
    assertCurrentRequest(response.config);
    const traceId = recordResponseTrace(response.headers, response.config, response.status);
    response.data = await decodeBlobError(
      response.data,
      extractHeaderValue(response.headers, 'Content-Type') || ''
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
        response.data?.data,
        traceId
      );
    }
    return response;
  },
  async error => {
    if (!axios.isAxiosError(error) || error.config?.meta?.skipProgress !== true) {
      NProgress.done();
    }
    if (axios.isCancel(error)) throw error;
    if (error instanceof StaleSessionError) throw error;
    if (!axios.isAxiosError<ErrorBody>(error)) throw error;
    assertCurrentRequest(error.config);
    const response = error.response;
    const traceId = response
      ? recordResponseTrace(response.headers, error.config, response.status)
      : undefined;
    if (response && error.config) {
      const body = (await decodeBlobError(
        response.data,
        extractHeaderValue(response.headers, 'Content-Type') || ''
      )) as ErrorBody;
      return rejectResponse(
        error.config,
        response.status,
        Number(body?.code ?? response.status),
        body?.msg || error.message || t('errors.http.requestFailed'),
        body?.data,
        traceId
      );
    }
    if (!error.config?.meta?.silentError) {
      ElMessage.error(
        formatReadableErrorMessage(
          error.message || t('errors.http.networkFailed'),
          0,
          0,
          t('errors.http.networkFailed')
        )
      );
    }
    throw error;
  }
);

export default axios;
