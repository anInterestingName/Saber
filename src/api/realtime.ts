import type { AxiosResponse } from 'axios';
import request, { BladeBusinessError } from '@/axios';

export const REALTIME_STREAM_URL = '/blade-realtime/stream';
export const LEGACY_NOTICE_STREAM_URL = '/blade-desk/notice/stream';

const openStreamAt = (url: string, signal: AbortSignal) =>
  request<ReadableStream<Uint8Array>>({
    url,
    method: 'get',
    adapter: 'fetch',
    responseType: 'stream',
    headers: { Accept: 'text/event-stream' },
    timeout: 0,
    signal,
    meta: { silentError: true, skipProgress: true },
  });

/** 打开历史兼容的通知公告 SSE 流。 */
export const openLegacyNoticeStream = (signal: AbortSignal) =>
  openStreamAt(LEGACY_NOTICE_STREAM_URL, signal);

/**
 * 打开统一实时 SSE 流。
 * 优先请求 /blade-realtime/stream；仅当旧网关返回 404 时单次降级回退 /blade-desk/notice/stream。
 */
export const openRealtimeStream = async (
  signal: AbortSignal
): Promise<AxiosResponse<ReadableStream<Uint8Array>>> => {
  try {
    return await openStreamAt(REALTIME_STREAM_URL, signal);
  } catch (error) {
    if (!signal.aborted && error instanceof BladeBusinessError && error.code === 404) {
      return openStreamAt(LEGACY_NOTICE_STREAM_URL, signal);
    }
    throw error;
  }
};
