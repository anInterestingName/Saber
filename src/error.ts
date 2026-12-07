import type { App } from 'vue';
import type { Pinia } from 'pinia';
import {
  BladeBusinessError,
  getLastTraceContext,
  setTraceObserver,
  type TraceContext,
} from '@/axios';
import { t } from '@/lang';
import { useLogsStore } from '@/store/logs';

interface TraceableErrorLike {
  name?: string;
  message?: string;
  stack?: string;
  code?: number;
  traceId?: string;
}

type ErrorInput =
  | Error
  | TraceableErrorLike
  | object
  | string
  | number
  | boolean
  | null
  | undefined;

interface NormalizedErrorInfo {
  message: string;
  stack: string;
  reasonType: string;
  code?: number;
}

const RECENT_TRACE_WINDOW_MS = 30_000;

let listenersRegistered = false;
let activeLogsStore: ReturnType<typeof useLogsStore> | null = null;
let latestTraceContext: TraceContext | null = null;

/** 过滤浏览器无害的 ResizeObserver loop 布局观测噪声。 */
export const isIgnoredRuntimeError = (message: string): boolean =>
  /\bResizeObserver loop\b/i.test(message);

const safeSerializeObject = (value: object): string => {
  const seen = new WeakSet<object>();
  try {
    return JSON.stringify(value, (_key, current) => {
      if (typeof current === 'object' && current !== null) {
        if (seen.has(current)) return '[Circular]';
        seen.add(current);
      }
      return current;
    });
  } catch {
    return String(value);
  }
};

const getDirectTraceId = (err: ErrorInput): string | undefined => {
  if (err instanceof BladeBusinessError) {
    return err.traceId?.trim() || undefined;
  }
  if (err && typeof err === 'object' && 'traceId' in err) {
    const candidate = (err as TraceableErrorLike).traceId;
    if (typeof candidate === 'string' && candidate.trim()) {
      return candidate.trim();
    }
  }
  return undefined;
};

const getErrorCode = (err: ErrorInput): number | undefined => {
  if (err instanceof BladeBusinessError) return err.code;
  if (err && typeof err === 'object' && 'code' in err) {
    const candidate = (err as TraceableErrorLike).code;
    if (typeof candidate === 'number' && Number.isFinite(candidate)) {
      return candidate;
    }
  }
  return undefined;
};

const getFreshRecentTrace = (): TraceContext | null => {
  const now = Date.now();
  const polled = getLastTraceContext(RECENT_TRACE_WINDOW_MS);
  const observed =
    latestTraceContext && now - latestTraceContext.timestamp <= RECENT_TRACE_WINDOW_MS
      ? latestTraceContext
      : null;
  if (observed && polled) {
    return observed.timestamp >= polled.timestamp ? observed : polled;
  }
  return observed ?? polled;
};

const resolveTraceId = (err?: ErrorInput): string | undefined => {
  const direct = getDirectTraceId(err);
  if (direct) return direct;
  const recent = getFreshRecentTrace();
  return recent?.traceId || undefined;
};

const normalizeErrorReason = (
  reason: ErrorInput,
  fallbackMessage: string
): NormalizedErrorInfo => {
  if (reason instanceof BladeBusinessError) {
    return {
      message: reason.message || fallbackMessage,
      stack: reason.stack || '',
      reasonType: reason.name || 'BladeBusinessError',
      code: reason.code,
    };
  }
  if (reason instanceof Error) {
    return {
      message: reason.message || reason.name || fallbackMessage,
      stack: reason.stack || '',
      reasonType: reason.name || 'Error',
      code: getErrorCode(reason),
    };
  }
  if (typeof reason === 'string') {
    return {
      message: reason.trim() || fallbackMessage,
      stack: '',
      reasonType: 'string',
    };
  }
  if (reason && typeof reason === 'object') {
    const candidate = reason as TraceableErrorLike;
    const message =
      typeof candidate.message === 'string' && candidate.message.trim()
        ? candidate.message.trim()
        : safeSerializeObject(reason) || fallbackMessage;
    return {
      message,
      stack: typeof candidate.stack === 'string' ? candidate.stack : '',
      reasonType: typeof candidate.name === 'string' && candidate.name ? candidate.name : 'object',
      code: getErrorCode(reason),
    };
  }
  return {
    message: reason == null ? fallbackMessage : String(reason),
    stack: '',
    reasonType: reason === null ? 'null' : typeof reason,
  };
};

const onWindowError = (event: ErrorEvent) => {
  if (!activeLogsStore) return;
  const rawError: ErrorInput =
    event.error instanceof Error ||
    (typeof event.error === 'object' && event.error !== null) ||
    typeof event.error === 'string' ||
    typeof event.error === 'number' ||
    typeof event.error === 'boolean'
      ? event.error
      : undefined;
  const normalized = rawError ? normalizeErrorReason(rawError, '') : null;
  const message = (event.message || normalized?.message || '').trim();
  if (!message && !rawError) return;
  if (isIgnoredRuntimeError(message) || (normalized && isIgnoredRuntimeError(normalized.message))) {
    return;
  }

  const info: {
    source: string;
    filename?: string;
    lineno?: number;
    colno?: number;
    code?: number;
  } = {
    source: 'window.error',
  };
  if (event.filename) {
    info.filename = event.filename;
  }
  const hasLocation =
    Boolean(event.filename) ||
    (typeof event.lineno === 'number' && event.lineno > 0) ||
    (typeof event.colno === 'number' && event.colno > 0);
  if (hasLocation && typeof event.lineno === 'number' && Number.isFinite(event.lineno)) {
    info.lineno = event.lineno;
  }
  if (hasLocation && typeof event.colno === 'number' && Number.isFinite(event.colno)) {
    info.colno = event.colno;
  }
  if (typeof normalized?.code === 'number') {
    info.code = normalized.code;
  }

  const stack =
    normalized?.stack ||
    (event.filename ? `${event.filename}:${event.lineno ?? 0}:${event.colno ?? 0}` : '');

  activeLogsStore.addLog({
    type: 'error',
    message: message || 'Runtime error',
    stack,
    info,
    traceId: resolveTraceId(rawError),
  });
};

const onUnhandledRejection = (event: PromiseRejectionEvent) => {
  if (!activeLogsStore) return;
  const rawReason: ErrorInput =
    event.reason instanceof Error ||
    (typeof event.reason === 'object' && event.reason !== null) ||
    typeof event.reason === 'string' ||
    typeof event.reason === 'number' ||
    typeof event.reason === 'boolean'
      ? event.reason
      : undefined;
  const normalized = normalizeErrorReason(rawReason, 'Unhandled promise rejection');
  if (isIgnoredRuntimeError(normalized.message)) return;

  const info: {
    source: string;
    reasonType: string;
    code?: number;
  } = {
    source: 'unhandledrejection',
    reasonType: normalized.reasonType,
  };
  if (typeof normalized.code === 'number') {
    info.code = normalized.code;
  }

  activeLogsStore.addLog({
    type: 'error',
    message: normalized.message,
    stack: normalized.stack,
    info,
    traceId: resolveTraceId(rawReason),
  });
};

/** 卸载全局运行时错误监听器并重置幂等标记（用于应用卸载、HMR 及测试清理）。 */
export const uninstallGlobalErrorHandlers = () => {
  if (typeof window !== 'undefined' && listenersRegistered) {
    window.removeEventListener('error', onWindowError);
    window.removeEventListener('unhandledrejection', onUnhandledRejection);
  }
  listenersRegistered = false;
  activeLogsStore = null;
  latestTraceContext = null;
  setTraceObserver(undefined);
};

export const createErrorPlugin = (pinia: Pinia) => ({
  install: (app: App) => {
    const logsStore = useLogsStore(pinia);
    activeLogsStore = logsStore;
    latestTraceContext = getLastTraceContext(RECENT_TRACE_WINDOW_MS);
    setTraceObserver(context => {
      latestTraceContext = context;
    });

    app.config.errorHandler = (err, _vm, info) => {
      const narrowed: ErrorInput =
        err instanceof Error ||
        (typeof err === 'object' && err !== null) ||
        typeof err === 'string' ||
        typeof err === 'number' ||
        typeof err === 'boolean'
          ? err
          : undefined;
      const normalized = normalizeErrorReason(narrowed, 'Vue component error');
      const error = err instanceof Error ? err : new Error(normalized.message);
      const structuredInfo: {
        source: string;
        detail: string;
        code?: number;
      } = {
        source: 'vue',
        detail: info,
      };
      if (typeof normalized.code === 'number') {
        structuredInfo.code = normalized.code;
      }
      logsStore.addLog({
        type: 'error',
        message: normalized.message,
        stack: normalized.stack || error.stack,
        info: structuredInfo,
        traceId: resolveTraceId(narrowed),
      });
      if (import.meta.env?.DEV) {
        console.group(t('errors.consoleGroup'));
        console.log(info);
        console.log(error);
        console.groupEnd();
      }
    };

    if (typeof window !== 'undefined' && !listenersRegistered) {
      window.addEventListener('error', onWindowError);
      window.addEventListener('unhandledrejection', onUnhandledRejection);
      listenersRegistered = true;
    }

    if (typeof app.onUnmount === 'function') {
      app.onUnmount(() => {
        if (activeLogsStore === logsStore) {
          uninstallGlobalErrorHandlers();
        }
      });
    }
  },
});

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    uninstallGlobalErrorHandlers();
  });
}
