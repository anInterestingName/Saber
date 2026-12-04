import request from '@/axios';

/** 复用统一鉴权与单次 Token 刷新；fetch adapter 支持携带请求头的可取消字节流。 */
export const openNoticeStream = (signal: AbortSignal) =>
  request<ReadableStream<Uint8Array>>({
    url: '/blade-desk/notice/stream',
    method: 'get',
    adapter: 'fetch',
    responseType: 'stream',
    headers: { Accept: 'text/event-stream' },
    timeout: 0,
    signal,
    meta: { silentError: true },
  });
