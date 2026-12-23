import { openRealtimeStream } from '@/api/realtime';

/** 兼容导出：复用统一实时 SSE 流（优先 /blade-realtime/stream，遇 404 单次降级旧路径）。 */
export const openNoticeStream = (signal: AbortSignal) => openRealtimeStream(signal);
