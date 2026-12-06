import type { StatusTone } from '@/types/primitives';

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
