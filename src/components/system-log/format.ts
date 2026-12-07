import dayjs from 'dayjs';
import type { StatusTone } from '@/types/primitives';

const ISO_OR_DATE_TIME_PATTERN =
  /^\d{4}-\d{2}-\d{2}(?:[T\s]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/i;

/** 尝试将字符串解析并格式化为 2 空格缩进的 JSON；非 JSON 内容原样返回。 */
export const formatJsonPretty = (raw?: string | null): string => {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (typeof parsed === 'object' && parsed !== null) {
      return JSON.stringify(parsed, null, 2);
    }
    return raw;
  } catch {
    return raw;
  }
};

/** 将 RFC3339/ISO 或常规时间字符串格式化为本地可读时间；空值返回占位符，非法时间原样降级。 */
export const formatLogTime = (raw?: string | null, fallback = '—'): string => {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  if (!ISO_OR_DATE_TIME_PATTERN.test(trimmed)) return trimmed;
  const parsed = dayjs(trimmed);
  return parsed.isValid() ? parsed.format('YYYY-MM-DD HH:mm:ss') : trimmed;
};

/** 将日期时间选择器值规范化为标准 UTC RFC3339（ISO 8601）查询参数。 */
export const toLogQueryTime = (value?: Date | string | null): string | undefined => {
  if (!value) return undefined;
  const parsed = dayjs(value);
  return parsed.isValid() ? parsed.toISOString() : undefined;
};

export const getHttpMethodTone = (method?: string): StatusTone => {
  const upper = (method ?? '').toUpperCase();
  if (upper === 'GET') return 'info';
  if (upper === 'POST') return 'primary';
  if (upper === 'PUT' || upper === 'PATCH') return 'warning';
  if (upper === 'DELETE') return 'danger';
  return 'neutral';
};

export const getStatusCodeTone = (code?: number): StatusTone => {
  if (typeof code !== 'number' || Number.isNaN(code)) return 'neutral';
  if (code >= 500) return 'danger';
  if (code >= 400) return 'warning';
  if (code >= 300) return 'info';
  if (code >= 200) return 'success';
  return 'neutral';
};

export const getDurationTone = (ms?: number): StatusTone => {
  if (typeof ms !== 'number' || Number.isNaN(ms)) return 'neutral';
  if (ms >= 1000) return 'danger';
  if (ms >= 300) return 'warning';
  return 'success';
};

export const getLogLevelTone = (level?: string): StatusTone => {
  const upper = (level ?? '').toUpperCase();
  if (upper === 'ERROR' || upper === 'FATAL') return 'danger';
  if (upper === 'WARN' || upper === 'WARNING') return 'warning';
  if (upper === 'INFO') return 'info';
  return 'neutral';
};
