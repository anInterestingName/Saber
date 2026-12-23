import { t } from '@/lang';

export interface NoticeFrame {
  id: string;
  event: string;
  data: string;
}

/** 适配服务端 25s 心跳，留足 2.5 个周期容错的停滞超时（65s）。 */
export const REALTIME_IDLE_TIMEOUT_MS = 65_000;
/** 切后台宽限期（60s），短时切页不断流；期间若存在可见 Follower 则持续保活。 */
export const REALTIME_HIDDEN_GRACE_MS = 60_000;
/** 退避清零要求的最短稳定存活时长（120s）。 */
export const REALTIME_STABLE_DURATION_MS = 120_000;
/** 退避清零要求的最少有效帧数。 */
export const REALTIME_STABLE_MIN_FRAMES = 2;
/** 连续短连接或网络失败最大退避次数，达到后进入 paused。 */
export const REALTIME_MAX_RETRY_ATTEMPTS = 6;
/** 同源标签页可见性轻心跳周期（20s）与过期阈值（60s）。 */
export const REALTIME_PEER_HEARTBEAT_MS = 20_000;
export const REALTIME_PEER_TTL_MS = 60_000;

/** 增量处理 UTF-8、CRLF/CR/LF、多行 data；限制单个未完成帧，防止慢消费无限占用内存。 */
export const consumeNoticeFrames = async (
  stream: ReadableStream<Uint8Array>,
  signal: AbortSignal,
  onFrame: (frame: NoticeFrame) => void,
  onActivity: () => void = () => {},
  onHeartbeat: () => void = () => {}
) => {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let frame: NoticeFrame = { id: '', event: '', data: '' };
  let lines: string[] = [];
  let frameSize = 0;
  const limit = 256 * 1024;
  const line = (value: string) => {
    frameSize += value.length;
    if (frameSize > limit) throw new Error(t('errors.auth.noticeFrameTooLarge'));
    if (!value) {
      if (lines.length)
        onFrame({ ...frame, event: frame.event || 'message', data: lines.join('\n') });
      frame = { id: '', event: '', data: '' };
      lines = [];
      frameSize = 0;
      return;
    }
    if (value.startsWith(':')) {
      onHeartbeat();
      return;
    }
    const index = value.indexOf(':');
    const field = index < 0 ? value : value.slice(0, index);
    let data = index < 0 ? '' : value.slice(index + 1);
    if (data.startsWith(' ')) data = data.slice(1);
    if (field === 'data') lines.push(data);
    if (field === 'event') frame.event = data;
    if (field === 'id' && !data.includes('\0')) frame.id = data;
  };
  const cancel = () => {
    void reader.cancel().catch(() => {});
  };
  signal.addEventListener('abort', cancel, { once: true });
  try {
    while (!signal.aborted) {
      const { value, done } = await reader.read();
      if (signal.aborted) return;
      if (done) {
        buffer += decoder.decode();
        let ending: RegExpExecArray | null;
        while ((ending = /\r\n|\r|\n/.exec(buffer))) {
          line(buffer.slice(0, ending.index));
          buffer = buffer.slice(ending.index + ending[0].length);
        }
        return;
      }
      onActivity();
      buffer += decoder.decode(value, { stream: true });
      let match: RegExpExecArray | null;
      while ((match = /\r\n|\r|\n/.exec(buffer))) {
        if (match[0] === '\r' && match.index === buffer.length - 1) break;
        line(buffer.slice(0, match.index));
        buffer = buffer.slice(match.index + match[0].length);
      }
      if (buffer.length > limit) throw new Error(t('errors.auth.noticeFrameTooLarge'));
    }
  } finally {
    signal.removeEventListener('abort', cancel);
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
};

export const noticeRetryDelay = (attempt: number) =>
  Math.min(30000, 1000 * 2 ** Math.min(attempt, 5)) + Math.floor(Math.random() * 500);

/** 仅当连接稳定存活 ≥ 120s 且收到 ≥ 2 帧后才允许清零退避计数。 */
export const shouldResetRealtimeAttempt = (
  connectedAt: number,
  now: number,
  receivedFrames: number
): boolean =>
  connectedAt > 0 &&
  now - connectedAt >= REALTIME_STABLE_DURATION_MS &&
  receivedFrames >= REALTIME_STABLE_MIN_FRAMES;
