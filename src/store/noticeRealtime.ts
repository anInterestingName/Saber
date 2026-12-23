import { defineStore, storeToRefs } from 'pinia';
import { useRealtimeStore } from '@/store/realtime';

export type {
  NoticeDeletedPayload,
  PaymentUpdatedPayload,
  PublishedNotice,
  RealtimeConnectedPayload,
  RealtimeConnectionStatus,
  RealtimeEventListener,
  RealtimeEventMeta,
  RealtimeEventName,
  RealtimeInboxMessagePayload,
  RealtimeInboxResolvedPayload,
  ResyncPayload,
  SessionRevokedPayload,
} from '@/store/realtime';

/**
 * 兼容外观 Store：复用 useRealtimeStore 同一底层单连接实例，
 * 保留既有 noticeRealtime 全部属性与方法供调用方零改动复用。
 */
export const useNoticeRealtimeStore = defineStore('noticeRealtime', () => {
  const realtime = useRealtimeStore();
  const { enabled, status, label, revision, noticeRevision, latest, isLeader } =
    storeToRefs(realtime);
  return {
    enabled,
    status,
    label,
    revision,
    noticeRevision,
    latest,
    isLeader,
    start: realtime.start,
    stop: realtime.stop,
    retry: realtime.retry,
    setEnabled: realtime.setEnabled,
    onEvent: realtime.onEvent,
  };
});
