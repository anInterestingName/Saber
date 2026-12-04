import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import { BladeBusinessError } from '@/axios';
import { openNoticeStream } from '@/api/desk/noticeStream';
import { t } from '@/lang';
import { consumeNoticeFrames, noticeRetryDelay } from '@/utils/noticeStream';
import { getAuthSession, subscribeAuthSession } from '@/utils/session';

interface PublishedNotice {
  id: string;
  tenant_id: string;
  title: string;
}
type ConnectionStatus = 'off' | 'connecting' | 'online' | 'retrying' | 'unavailable' | 'paused';

export const useNoticeRealtimeStore = defineStore('noticeRealtime', () => {
  const enabled = ref(import.meta.env.VITE_APP_NOTICE_SSE !== 'false');
  const status = ref<ConnectionStatus>('off');
  const revision = ref(0);
  const latest = ref<PublishedNotice | null>(null);
  const label = computed(() => t(`common.noticeRealtime.${status.value}`));
  let controller: AbortController | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let unsubscribe: (() => void) | undefined;
  let attempt = 0;
  let sequence = 0;
  let active = false;
  const seen = new Set<string>();
  const stopConnection = () => {
    ++sequence;
    controller?.abort();
    controller = undefined;
    if (timer) clearTimeout(timer);
    timer = undefined;
  };
  const connect = async () => {
    stopConnection();
    const session = getAuthSession();
    if (!active || !enabled.value || !session) {
      status.value = 'off';
      return;
    }
    const current = sequence;
    const streamController = new AbortController();
    controller = streamController;
    const signal = streamController.signal;
    let connectedAt = 0;
    let stalled = false;
    let idleTimer: ReturnType<typeof setTimeout>;
    const activity = () => {
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        stalled = true;
        streamController.abort();
      }, 45000);
    };
    activity();
    status.value = attempt ? 'retrying' : 'connecting';
    try {
      const res = await openNoticeStream(signal);
      if (current !== sequence || signal.aborted) {
        await res.data?.cancel?.();
        return;
      }
      if (
        !(res.data instanceof ReadableStream) ||
        !String(res.headers['content-type']).includes('text/event-stream')
      ) {
        status.value = 'unavailable';
        return;
      }
      await consumeNoticeFrames(
        res.data,
        signal,
        frame => {
          if (current !== sequence || signal.aborted) return;
          if (frame.event === 'connected') {
            connectedAt = Date.now();
            status.value = 'online';
            ++revision.value;
            return;
          }
          if (frame.event === 'resync') {
            ++revision.value;
            return;
          }
          if (frame.event !== 'notice.published' || (frame.id && seen.has(frame.id))) return;
          try {
            const item: PublishedNotice = JSON.parse(frame.data);
            if (
              typeof item.id !== 'string' ||
              typeof item.title !== 'string' ||
              item.tenant_id !== session.tenantId
            )
              return;
            if (frame.id) {
              seen.add(frame.id);
              if (seen.size > 256) seen.delete(seen.values().next().value);
            }
            latest.value = item;
            ++revision.value;
          } catch {
            /* 无效帧丢弃，不渲染原始内容 */
          }
        },
        activity
      );
    } catch (error) {
      if (current !== sequence || (signal.aborted && !stalled)) return;
      if (error instanceof BladeBusinessError && [403, 404, 405, 501, 503].includes(error.code)) {
        status.value = 'unavailable';
        return;
      }
    } finally {
      clearTimeout(idleTimer);
    }
    if (current !== sequence || (signal.aborted && !stalled) || !getAuthSession()) return;
    // 稳定流正常轮换不耗尽预算；连续短连接/网络失败最多退避六次。
    if (connectedAt && Date.now() - connectedAt >= 30000) attempt = 0;
    if (attempt >= 6) {
      status.value = 'paused';
      return;
    }
    status.value = 'retrying';
    timer = setTimeout(() => {
      void connect();
    }, noticeRetryDelay(attempt++));
  };
  const retry = () => {
    attempt = 0;
    void connect();
  };
  const setEnabled = (value: boolean) => {
    enabled.value = value;
    retry();
  };
  const start = () => {
    if (active) return;
    active = true;
    let identity = getAuthSession()?.generation;
    unsubscribe = subscribeAuthSession(session => {
      // 刷新、更换租户或退出时先取消旧流，旧响应不再消费。
      if (identity !== session?.generation) {
        seen.clear();
        latest.value = null;
        ++revision.value;
      }
      identity = session?.generation;
      if (!session) {
        seen.clear();
        latest.value = null;
      }
      retry();
    });
    retry();
  };
  const stop = () => {
    active = false;
    unsubscribe?.();
    unsubscribe = undefined;
    stopConnection();
    status.value = 'off';
    latest.value = null;
    seen.clear();
  };
  return { enabled, status, label, revision, latest, start, stop, retry, setEnabled };
});
