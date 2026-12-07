import { defineStore } from 'pinia';
import dayjs from 'dayjs';
import { sendLogs } from '@/api/user';
import { t } from '@/lang';
import { getStore, setStore } from '@/utils/store';

export interface LogItem {
  type?: string;
  message?: string;
  stack?: string;
  info: string;
  traceId?: string;
  url: string;
  time: string;
}

export interface LogPayload {
  type?: string;
  message?: string;
  stack?: string;
  info?: object | string | number | boolean | null;
  traceId?: string;
}

const MAX_LOCAL_LOGS = 50;
const MAX_REPORT_BATCH = 50;
const MAX_INFO_LEN = 500;
const MAX_TRACE_ID_LEN = 128;

export const LOG_DEDUP_WINDOW_MS = 3000;

const dedupCacheByStore = new WeakMap<object, Map<string, number>>();

const getStoreDedupCache = (storeKey: object): Map<string, number> => {
  let cache = dedupCacheByStore.get(storeKey);
  if (!cache) {
    cache = new Map<string, number>();
    dedupCacheByStore.set(storeKey, cache);
  }
  return cache;
};

const sanitizeRawText = (raw: string) => {
  if (!raw) return '';
  return raw
    .replace(/\bbearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer ******')
    .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, '******')
    .replace(
      /([?&](?:access_token|refresh_token|token|password|secret|signature)=)[^&#\s"'}\]]*/gi,
      '$1******'
    )
    .replace(
      /([?&](?:code|state|nonce|id_token|id_token_hint|client_secret|code_verifier|code_challenge|login_challenge|consent_challenge|logout_challenge)=)[^&#\s"'}\]]*/gi,
      '$1******'
    )
    .replace(
      /("(?:password|old_password|new_password|confirm_password|access_token|refresh_token|blade-auth|authorization|secret|client_secret|id_token|token)"\s*:\s*")([^"]*)(")/gi,
      '$1******$3'
    )
    .replace(
      /\b(password|old_password|new_password|confirm_password|access_token|refresh_token|blade-auth|authorization|secret|client_secret|id_token)\s*([:=])\s*([^\s,;"'}&#]+)/gi,
      '$1$2******'
    );
};

export const sanitizeText = (raw: string, maxLen: number) => sanitizeRawText(raw).slice(0, maxLen);

const sanitizeTraceId = (raw?: string): string | undefined => {
  if (typeof raw !== 'string') return undefined;
  const cleaned = sanitizeText(raw.replace(/[\r\n\t]+/g, ' ').trim(), MAX_TRACE_ID_LEN);
  return cleaned || undefined;
};

const isPlainObject = (
  value: object | string | number | boolean | null | undefined
): value is object => typeof value === 'object' && value !== null && !Array.isArray(value);

const safeJsonStringify = (value: object | string | number | boolean | null): string => {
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

const parsePlainJsonObject = (raw: string): object | null => {
  const trimmed = raw.trim();
  if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) return null;
  try {
    const parsed = JSON.parse(trimmed);
    return isPlainObject(parsed) ? parsed : null;
  } catch {
    return null;
  }
};

const extractTraceIdFromObject = (value: object): string | undefined => {
  if (!('traceId' in value)) return undefined;
  const candidate = (value as { traceId?: string }).traceId;
  return sanitizeTraceId(candidate);
};

const extractTraceIdFromInfo = (info?: string): string | undefined => {
  if (!info || !info.includes('traceId')) return undefined;
  const parsed = parsePlainJsonObject(info);
  if (parsed) return extractTraceIdFromObject(parsed);
  const match = info.trimStart().match(/^\{\s*"traceId"\s*:\s*"([^"\\]+)"/);
  return match ? sanitizeTraceId(match[1]) : undefined;
};

const resolvePayloadTraceId = (payload: LogPayload): string | undefined => {
  const direct = sanitizeTraceId(payload.traceId);
  if (direct) return direct;
  if (isPlainObject(payload.info)) {
    return extractTraceIdFromObject(payload.info);
  }
  if (typeof payload.info === 'string') {
    return extractTraceIdFromInfo(payload.info);
  }
  return undefined;
};

type StructuredEntryValue = string | number | boolean | object | null;

const buildEntryMap = (
  source: object,
  traceId?: string
): { [key: string]: StructuredEntryValue } => {
  const merged: { [key: string]: StructuredEntryValue } = {};
  if (traceId) {
    merged.traceId = traceId;
  }
  for (const [key, value] of Object.entries(source)) {
    if (key === 'traceId' && traceId) continue;
    if (value === undefined) continue;
    merged[key] =
      typeof value === 'string'
        ? sanitizeRawText(value)
        : (value as StructuredEntryValue);
  }
  return merged;
};

const serializeStructuredObject = (source: object, traceId?: string): string => {
  const entries = buildEntryMap(source, traceId);
  const encode = (obj: { [key: string]: StructuredEntryValue }) =>
    sanitizeRawText(safeJsonStringify(obj));

  let serialized = encode(entries);
  if (serialized.length <= MAX_INFO_LEN) return serialized;

  // 1) 优先压缩超长非 traceId 字段（如长脚本 URL filename / detail），尽量保留完整合法 JSON 与行列号等短字段
  for (let round = 0; round < 16 && serialized.length > MAX_INFO_LEN; round += 1) {
    let targetKey = '';
    let targetLen = 0;
    for (const [key, value] of Object.entries(entries)) {
      if (key === 'traceId') continue;
      if (typeof value === 'string') {
        if (value.length > targetLen && value.length > 16) {
          targetKey = key;
          targetLen = value.length;
        }
      } else if (typeof value === 'object' && value !== null) {
        const asText = sanitizeRawText(safeJsonStringify(value));
        if (asText.length > targetLen) {
          entries[key] = asText;
          targetKey = key;
          targetLen = asText.length;
        }
      }
    }
    if (!targetKey) break;
    const current = String(entries[targetKey]);
    const excess = serialized.length - MAX_INFO_LEN;
    const nextLen = Math.max(16, current.length - Math.max(excess, Math.ceil(current.length / 4)));
    entries[targetKey] = `${current.slice(0, nextLen)}…`;
    serialized = encode(entries);
  }
  if (serialized.length <= MAX_INFO_LEN) return serialized;

  // 2) 若字段过多仍超限，保留 traceId 与核心定位字段并按预算裁剪尾部冗余字段
  const kept: { [key: string]: StructuredEntryValue } = {};
  const priorityKeys = ['traceId', 'source', 'code', 'reasonType', 'lineno', 'colno'];
  const orderedKeys = [
    ...priorityKeys.filter(key => key in entries),
    ...Object.keys(entries).filter(key => !priorityKeys.includes(key)),
  ];
  for (const key of orderedKeys) {
    const candidate = { ...kept, [key]: entries[key] };
    if (encode(candidate).length <= MAX_INFO_LEN) {
      kept[key] = entries[key];
    }
  }
  const compact = encode(kept);
  if (compact.length <= MAX_INFO_LEN && Object.keys(kept).length > 0) {
    return compact;
  }
  return traceId ? sanitizeText(safeJsonStringify({ traceId }), MAX_INFO_LEN) : serialized.slice(0, MAX_INFO_LEN);
};

const hasStructuredTracePrefix = (rawInfo: string, traceId: string): boolean => {
  const trimmed = rawInfo.trimStart();
  const prefix = `{"traceId":${JSON.stringify(traceId)}`;
  if (!trimmed.startsWith(prefix)) return false;
  const boundary = trimmed.charAt(prefix.length);
  return boundary === '' || boundary === ',' || boundary === '}';
};

const buildStructuredInfo = (rawInfo: LogPayload['info'], traceId?: string): string => {
  if (!traceId) {
    if (isPlainObject(rawInfo)) {
      return serializeStructuredObject(rawInfo);
    }
    const plain =
      typeof rawInfo === 'object' && rawInfo !== null
        ? safeJsonStringify(rawInfo)
        : String(rawInfo ?? '');
    return sanitizeText(plain, MAX_INFO_LEN);
  }

  if (rawInfo === undefined || rawInfo === null || rawInfo === '') {
    return sanitizeText(safeJsonStringify({ traceId }), MAX_INFO_LEN);
  }

  if (isPlainObject(rawInfo)) {
    return serializeStructuredObject(rawInfo, traceId);
  }

  if (typeof rawInfo === 'string') {
    const parsed = parsePlainJsonObject(rawInfo);
    if (parsed) {
      return serializeStructuredObject(parsed, traceId);
    }
    if (hasStructuredTracePrefix(rawInfo, traceId)) {
      return sanitizeText(rawInfo, MAX_INFO_LEN);
    }
    return serializeStructuredObject({ detail: rawInfo }, traceId);
  }

  return serializeStructuredObject({ detail: rawInfo }, traceId);
};

const ensureInfoIncludesTraceId = (info?: string, traceId?: string): string => {
  const safeTraceId = sanitizeTraceId(traceId);
  const rawInfo = String(info || '');
  if (!safeTraceId) return sanitizeText(rawInfo, MAX_INFO_LEN);
  const parsed = parsePlainJsonObject(rawInfo);
  if (parsed && extractTraceIdFromObject(parsed) === safeTraceId) {
    return sanitizeText(rawInfo, MAX_INFO_LEN);
  }
  if (hasStructuredTracePrefix(rawInfo, safeTraceId)) {
    return sanitizeText(rawInfo, MAX_INFO_LEN);
  }
  return buildStructuredInfo(rawInfo, safeTraceId);
};

const getStoredLogs = (): LogItem[] => {
  const value = getStore({ name: 'logsList' });
  if (!Array.isArray(value)) return [];
  return (value as LogItem[]).map(item => {
    const traceId = sanitizeTraceId(item.traceId) ?? extractTraceIdFromInfo(item.info);
    return traceId ? { ...item, traceId } : item;
  });
};

export const useLogsStore = defineStore('logs', {
  state: () => ({
    logsList: getStoredLogs(),
    sending: false,
    lastSendError: '',
  }),
  getters: {
    logCount: state => state.logsList.length,
    isEmpty(): boolean {
      return this.logCount === 0;
    },
  },
  actions: {
    addLog(payload: LogPayload): boolean {
      // 上报自身期间发生的异常不再递归追加，防止上报风暴
      if (this.sending) return false;
      const type = sanitizeText(String(payload.type || 'error'), 32);
      const message = sanitizeText(String(payload.message || ''), 500);
      const stack = sanitizeText(String(payload.stack || ''), 2000);
      const traceId = resolvePayloadTraceId(payload);
      const info = buildStructuredInfo(payload.info, traceId);

      // 3 秒短窗口去重节流：相同 type + message + info 不重复压入本地缓存
      const now = Date.now();
      const dedupCache = getStoreDedupCache(this.$state);
      for (const [key, seenAt] of dedupCache.entries()) {
        if (now - seenAt >= LOG_DEDUP_WINDOW_MS) {
          dedupCache.delete(key);
        }
      }
      const fingerprint = `${type}\u0000${message}\u0000${info}`;
      const previousSeenAt = dedupCache.get(fingerprint);
      if (previousSeenAt !== undefined && now - previousSeenAt < LOG_DEDUP_WINDOW_MS) {
        return false;
      }
      dedupCache.set(fingerprint, now);

      const item: LogItem = {
        type,
        message,
        stack,
        info,
        ...(traceId ? { traceId } : {}),
        url: sanitizeText(typeof window !== 'undefined' ? window.location.href : '', 500),
        time: dayjs().format('YYYY-MM-DD HH:mm:ss'),
      };
      this.logsList.push(item);
      if (this.logsList.length > MAX_LOCAL_LOGS) {
        this.logsList.splice(0, this.logsList.length - MAX_LOCAL_LOGS);
      }
      setStore({ name: 'logsList', content: this.logsList });
      return true;
    },
    clearLogs() {
      this.logsList = [];
      this.lastSendError = '';
      getStoreDedupCache(this.$state).clear();
      setStore({ name: 'logsList', content: this.logsList });
    },
    async SendLogs() {
      if (this.sending || this.logsList.length === 0) return;
      this.sending = true;
      this.lastSendError = '';
      try {
        const batch = this.logsList.slice(0, MAX_REPORT_BATCH).map(item => ({
          type: sanitizeText(String(item.type || 'info'), 32),
          message: sanitizeText(String(item.message || ''), 500),
          stack: sanitizeText(String(item.stack || ''), 2000),
          info: ensureInfoIncludesTraceId(item.info, item.traceId),
          url: sanitizeText(String(item.url || ''), 500),
          time: sanitizeText(String(item.time || ''), 64),
        }));
        await sendLogs(batch);
        this.clearLogs();
      } catch (error) {
        this.lastSendError = error instanceof Error ? error.message : t('errors.auth.logSendFailed');
        throw error;
      } finally {
        this.sending = false;
      }
    },
  },
});
