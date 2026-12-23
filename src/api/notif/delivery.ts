import request from '@/axios';
import type { BladeResponse } from '@/types/option';

export type DeliveryChannel = 'INBOX' | 'EMAIL' | 'WEBHOOK' | 'NOTICE';
export type DeliveryStatus = 'PENDING' | 'SENT' | 'SUPPRESSED' | 'FAILED' | 'DEAD_LETTER';
export type DeliveryTargetType = 'USER' | 'WEBHOOK_CHANNEL' | (string & {});

export const MAX_REPLAY_BATCH_SIZE = 50;

export interface DeliveryLog {
  id: string;
  event_record_id: string;
  event_code: string;
  channel: DeliveryChannel | (string & {});
  target_type: DeliveryTargetType;
  target_id: string;
  target_masked: string;
  delivery_status: DeliveryStatus | (string & {});
  suppress_reason: string;
  retry_count: number;
  error_code: string;
  error_message: string;
  provider_receipt: string;
  latency_ms: number;
  trace_id: string;
  last_attempt_at: string;
  create_time: string;
}

export interface ListDeliveryLogsQuery {
  event_code?: string;
  channel?: DeliveryChannel | '';
  delivery_status?: DeliveryStatus | '';
  start_time?: string;
  end_time?: string;
}

export interface ListDeliveryLogsPage {
  records: DeliveryLog[];
  total: number;
  current: number;
  size: number;
}

export interface ReplayDeliveryItem {
  id: string;
  ok: boolean;
  status: string;
  error_message: string;
}

export interface ReplayDeliveriesResponse {
  succeeded: number;
  failed: number;
  results: ReplayDeliveryItem[];
}

interface RequestOptions {
  silentError?: boolean;
  signal?: AbortSignal;
}

interface DeliveryLogDTO extends Omit<DeliveryLog, 'retry_count' | 'latency_ms'> {
  retry_count?: string | number;
  latency_ms?: string | number;
}

interface ListDeliveryLogsDTO {
  records?: DeliveryLogDTO[];
  total?: string | number;
  current?: string | number;
  size?: string | number;
}

interface ReplayDeliveriesDTO {
  succeeded?: string | number;
  failed?: string | number;
  results?: Array<{
    id?: string | number;
    ok?: boolean;
    status?: string;
    error_message?: string;
  }>;
}

const toNonNegativeInt = (value: string | number | undefined, fallback = 0): number => {
  const num = Number(value ?? fallback);
  return Number.isFinite(num) && num >= 0 ? Math.trunc(num) : fallback;
};

export const normalizeDeliveryLog = (raw: DeliveryLogDTO): DeliveryLog => ({
  id: String(raw?.id ?? ''),
  event_record_id: String(raw?.event_record_id ?? ''),
  event_code: String(raw?.event_code ?? ''),
  channel: String(raw?.channel ?? ''),
  target_type: String(raw?.target_type ?? ''),
  target_id: String(raw?.target_id ?? ''),
  target_masked: String(raw?.target_masked ?? ''),
  delivery_status: String(raw?.delivery_status ?? ''),
  suppress_reason: String(raw?.suppress_reason ?? ''),
  retry_count: toNonNegativeInt(raw?.retry_count, 0),
  error_code: String(raw?.error_code ?? ''),
  error_message: String(raw?.error_message ?? ''),
  provider_receipt: String(raw?.provider_receipt ?? ''),
  latency_ms: toNonNegativeInt(raw?.latency_ms, 0),
  trace_id: String(raw?.trace_id ?? ''),
  last_attempt_at: String(raw?.last_attempt_at ?? ''),
  create_time: String(raw?.create_time ?? ''),
});

export const normalizeReplayResponse = (
  raw: ReplayDeliveriesDTO
): ReplayDeliveriesResponse => ({
  succeeded: toNonNegativeInt(raw?.succeeded, 0),
  failed: toNonNegativeInt(raw?.failed, 0),
  results: Array.isArray(raw?.results)
    ? raw.results.map(item => ({
        id: String(item?.id ?? ''),
        ok: Boolean(item?.ok),
        status: String(item?.status ?? ''),
        error_message: String(item?.error_message ?? ''),
      }))
    : [],
});

export const isReplayableDeliveryStatus = (status?: string): boolean =>
  status === 'FAILED' || status === 'DEAD_LETTER';

const base = '/blade-notif/delivery';

export const listDeliveryLogs = async (
  current: number,
  size: number,
  query: ListDeliveryLogsQuery = {},
  options: RequestOptions = {}
): Promise<ListDeliveryLogsPage> => {
  const res = await request.get<BladeResponse<ListDeliveryLogsDTO>>(`${base}/list`, {
    params: {
      current,
      size,
      ...(query.event_code?.trim() ? { event_code: query.event_code.trim() } : {}),
      ...(query.channel ? { channel: query.channel } : {}),
      ...(query.delivery_status ? { delivery_status: query.delivery_status } : {}),
      ...(query.start_time ? { start_time: query.start_time } : {}),
      ...(query.end_time ? { end_time: query.end_time } : {}),
    },
    signal: options.signal,
    meta: { silentError: options.silentError ?? false },
  });
  const data = res.data.data ?? {};
  return {
    records: Array.isArray(data.records) ? data.records.map(normalizeDeliveryLog) : [],
    total: toNonNegativeInt(data.total, 0),
    current: toNonNegativeInt(data.current, current) || current,
    size: toNonNegativeInt(data.size, size) || size,
  };
};

export const getDeliveryLog = async (
  id: string,
  options: RequestOptions = {}
): Promise<DeliveryLog> => {
  const res = await request.get<BladeResponse<DeliveryLogDTO>>(`${base}/detail`, {
    params: { id },
    signal: options.signal,
    meta: { silentError: options.silentError ?? false },
  });
  return normalizeDeliveryLog(res.data.data);
};

export const replayDeliveries = async (
  ids: string[],
  options: RequestOptions = {}
): Promise<ReplayDeliveriesResponse> => {
  const res = await request.post<BladeResponse<ReplayDeliveriesDTO>>(
    `${base}/replay`,
    { ids },
    {
      signal: options.signal,
      meta: { silentError: options.silentError ?? false },
    }
  );
  return normalizeReplayResponse(res.data.data ?? {});
};
