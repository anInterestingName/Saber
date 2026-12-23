import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import { BladeBusinessError, notifySessionExpired } from '@/axios';
import { openRealtimeStream } from '@/api/realtime';
import { t } from '@/lang';
import {
  useInboxStore,
  type InboxRealtimeMessage,
  type InboxRealtimeResolved,
} from '@/store/inbox';
import {
  consumeNoticeFrames,
  noticeRetryDelay,
  REALTIME_HIDDEN_GRACE_MS,
  REALTIME_IDLE_TIMEOUT_MS,
  REALTIME_MAX_RETRY_ATTEMPTS,
  REALTIME_PEER_HEARTBEAT_MS,
  REALTIME_PEER_TTL_MS,
  shouldResetRealtimeAttempt,
} from '@/utils/noticeStream';
import { getAuthSession, subscribeAuthSession, type AuthSession } from '@/utils/session';

export type RealtimeConnectionStatus =
  | 'off'
  | 'connecting'
  | 'online'
  | 'retrying'
  | 'unavailable'
  | 'paused';

export type RealtimeEventName =
  | 'connected'
  | 'resync'
  | 'notice.published'
  | 'notice.deleted'
  | 'inbox.message'
  | 'inbox.resolved'
  | 'payment.updated'
  | 'session.revoked';

export interface RealtimeEventMeta {
  id?: string;
  event: string;
  fromBroadcast?: boolean;
}

export type RealtimeEventListener<T = unknown> = (payload: T, meta: RealtimeEventMeta) => void;

export interface RealtimeConnectedPayload {
  reconnect: boolean;
  server_time?: string;
}

export interface ResyncPayload {
  reason?: string;
}

export interface PublishedNotice {
  id: string;
  tenant_id: string;
  title: string;
  category?: number;
  release_time?: string;
}

export interface NoticeDeletedPayload {
  tenant_id: string;
  notice_ids: string[];
  deleted_at?: string;
}

export interface PaymentUpdatedPayload {
  tenant_id: string;
  buyer_id?: string;
  biz_type: string;
  biz_id: string;
  state: string;
  credit_state?: string;
  order_id?: string;
  updated_at?: string;
}

export interface SessionRevokedPayload {
  tenant_id?: string;
  user_id?: string;
  session_id?: string;
  reason?: string;
  revoked_at?: string;
}

export type RealtimeInboxMessagePayload = InboxRealtimeMessage & {
  sync_seq?: number | string;
};

export type RealtimeInboxResolvedPayload = InboxRealtimeResolved & {
  sync_seq?: number | string;
  sync_seqs?: Record<string, number | string>;
};

type RealtimeBroadcastPayload =
  | RealtimeConnectedPayload
  | ResyncPayload
  | PublishedNotice
  | NoticeDeletedPayload
  | RealtimeInboxMessagePayload
  | RealtimeInboxResolvedPayload
  | PaymentUpdatedPayload
  | SessionRevokedPayload
  | object;

interface BroadcastStatusMessage {
  type: 'status';
  senderId: string;
  scopeKey: string;
  status: RealtimeConnectionStatus;
  revision: number;
  noticeRevision: number;
  latest: PublishedNotice | null;
}

interface BroadcastEventMessage {
  type: 'event';
  senderId: string;
  scopeKey: string;
  event: string;
  id?: string;
  payload: RealtimeBroadcastPayload;
}

interface BroadcastPresenceMessage {
  type: 'presence';
  senderId: string;
  scopeKey: string;
  visible: boolean;
  online: boolean;
  ts: number;
}

interface BroadcastByeMessage {
  type: 'bye';
  senderId: string;
  scopeKey: string;
}

interface BroadcastRetryMessage {
  type: 'retry';
  senderId: string;
  scopeKey: string;
}

type RealtimeChannelMessage =
  | BroadcastStatusMessage
  | BroadcastEventMessage
  | BroadcastPresenceMessage
  | BroadcastByeMessage
  | BroadcastRetryMessage;

interface PeerState {
  visible: boolean;
  online: boolean;
  ts: number;
}

interface JwtUserClaims {
  user_id?: string | number;
  sub?: string;
}

type InboxStoreCompat = ReturnType<typeof useInboxStore> & {
  handleRealtimeConnected?: (payload: RealtimeConnectedPayload) => void;
  handleRealtimeResync?: () => void;
};

const isPageVisible = () => typeof document === 'undefined' || document.visibilityState !== 'hidden';
const isBrowserOnline = () => typeof navigator === 'undefined' || navigator.onLine !== false;
const hasWebLocks = () =>
  typeof navigator !== 'undefined' &&
  Boolean(navigator.locks && typeof navigator.locks.request === 'function');

const createChannel = (name: string): BroadcastChannel | null => {
  if (typeof BroadcastChannel !== 'function') return null;
  try {
    return new BroadcastChannel(name);
  } catch {
    return null;
  }
};

const createTabId = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `tab-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
};

const sanitizeKeySegment = (value: string): string =>
  String(value || 'anon')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 64) || 'anon';

const decodeBase64Url = (input: string): string | null => {
  if (typeof atob !== 'function') return null;
  try {
    const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), '=');
    return atob(padded);
  } catch {
    return null;
  }
};

/** 仅在本地解析 JWT payload 中的用户标识以生成选主键，绝不向外广播令牌内容。 */
const extractLocalUserKey = (session: AuthSession): string => {
  const token = session.accessToken || '';
  const parts = token.split('.');
  if (parts.length === 3) {
    const decoded = decodeBase64Url(parts[1]);
    if (decoded) {
      try {
        const claims = JSON.parse(decoded) as JwtUserClaims;
        const userId = claims.user_id ?? claims.sub;
        if (typeof userId === 'string' && userId.trim()) return userId.trim();
        if (typeof userId === 'number' && Number.isFinite(userId)) return String(userId);
      } catch {
        /* 非标准 JWT 载荷安全回退 */
      }
    }
  }
  return session.sessionId || session.generation || 'anon';
};

const buildScopeKey = (session: AuthSession): string =>
  `${sanitizeKeySegment(session.tenantId)}:${sanitizeKeySegment(extractLocalUserKey(session))}`;

const leaderLockName = (scopeKey: string) => `saber-realtime-leader:${scopeKey}`;
const broadcastChannelName = (scopeKey: string) => `saber-realtime:${scopeKey}`;

const parseObjectData = (raw: string): object | null => {
  if (!raw || !raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
};

const toStringIdList = (value: object): string[] | null => {
  const record = value as { notice_ids?: Array<string | number>; ids?: Array<string | number> };
  const list = Array.isArray(record.notice_ids)
    ? record.notice_ids
    : Array.isArray(record.ids)
      ? record.ids
      : null;
  if (!list) return null;
  return list
    .filter(item => typeof item === 'string' || (typeof item === 'number' && Number.isFinite(item)))
    .map(item => String(item))
    .filter(item => item.length > 0);
};

const sanitizeNoticePublished = (
  data: object,
  tenantId: string
): PublishedNotice | null => {
  const raw = data as Partial<PublishedNotice>;
  if (typeof raw.id !== 'string' || typeof raw.title !== 'string' || raw.tenant_id !== tenantId) {
    return null;
  }
  const result: PublishedNotice = {
    id: raw.id,
    tenant_id: raw.tenant_id,
    title: raw.title,
  };
  if (typeof raw.category === 'number') result.category = raw.category;
  if (typeof raw.release_time === 'string') result.release_time = raw.release_time;
  return result;
};

const sanitizeNoticeDeleted = (
  data: object,
  tenantId: string
): NoticeDeletedPayload | null => {
  const raw = data as { tenant_id?: string; deleted_at?: string };
  if (raw.tenant_id !== tenantId) return null;
  const noticeIds = toStringIdList(data);
  if (!noticeIds || noticeIds.length === 0) return null;
  const result: NoticeDeletedPayload = {
    tenant_id: raw.tenant_id,
    notice_ids: noticeIds,
  };
  if (typeof raw.deleted_at === 'string') result.deleted_at = raw.deleted_at;
  return result;
};

const sanitizeInboxMessage = (
  data: object,
  tenantId: string
): RealtimeInboxMessagePayload | null => {
  const raw = data as Partial<RealtimeInboxMessagePayload>;
  if (
    raw.tenant_id !== tenantId ||
    typeof raw.title !== 'string' ||
    typeof raw.event_type !== 'string' ||
    typeof raw.biz_type !== 'string' ||
    typeof raw.biz_id !== 'string'
  ) {
    return null;
  }
  const result: RealtimeInboxMessagePayload = {
    tenant_id: raw.tenant_id,
    event_type: raw.event_type,
    biz_type: raw.biz_type,
    biz_id: raw.biz_id,
    title: raw.title,
  };
  if (typeof raw.id === 'string') result.id = raw.id;
  if (typeof raw.recipient_user_id === 'string') result.recipient_user_id = raw.recipient_user_id;
  if (typeof raw.summary === 'string') result.summary = raw.summary;
  if (typeof raw.action_url === 'string') result.action_url = raw.action_url;
  if (typeof raw.action_status === 'string') result.action_status = raw.action_status;
  if (typeof raw.is_read === 'boolean') result.is_read = raw.is_read;
  if (typeof raw.create_time === 'string') result.create_time = raw.create_time;
  if (typeof raw.sync_seq === 'number' || typeof raw.sync_seq === 'string') {
    result.sync_seq = raw.sync_seq;
  }
  return result;
};

const sanitizeInboxResolved = (
  data: object,
  tenantId: string
): RealtimeInboxResolvedPayload | null => {
  const raw = data as Partial<RealtimeInboxResolvedPayload>;
  if (
    raw.tenant_id !== tenantId ||
    typeof raw.biz_type !== 'string' ||
    typeof raw.biz_id !== 'string'
  ) {
    return null;
  }
  const result: RealtimeInboxResolvedPayload = {
    tenant_id: raw.tenant_id,
    biz_type: raw.biz_type,
    biz_id: raw.biz_id,
  };
  if (typeof raw.handled_by === 'string') result.handled_by = raw.handled_by;
  if (typeof raw.handled_by_name === 'string') result.handled_by_name = raw.handled_by_name;
  if (typeof raw.handled_at === 'string') result.handled_at = raw.handled_at;
  if (typeof raw.handle_result === 'string') result.handle_result = raw.handle_result;
  if (Array.isArray(raw.item_ids)) {
    result.item_ids = raw.item_ids.filter(id => typeof id === 'string');
  }
  if (typeof raw.sync_seq === 'number' || typeof raw.sync_seq === 'string') {
    result.sync_seq = raw.sync_seq;
  }
  if (raw.sync_seqs && typeof raw.sync_seqs === 'object' && !Array.isArray(raw.sync_seqs)) {
    const seqs: Record<string, number | string> = {};
    for (const [key, val] of Object.entries(raw.sync_seqs)) {
      if (typeof val === 'number' || typeof val === 'string') {
        seqs[key] = val;
      }
    }
    if (Object.keys(seqs).length > 0) {
      result.sync_seqs = seqs;
    }
  }
  return result;
};

const sanitizePaymentUpdated = (
  data: object,
  tenantId: string
): PaymentUpdatedPayload | null => {
  const raw = data as Partial<PaymentUpdatedPayload> & {
    biz_id?: string | number;
    buyer_id?: string | number;
    order_id?: string | number;
  };
  if (
    raw.tenant_id !== tenantId ||
    typeof raw.biz_type !== 'string' ||
    !raw.biz_type ||
    (typeof raw.biz_id !== 'string' && typeof raw.biz_id !== 'number') ||
    typeof raw.state !== 'string'
  ) {
    return null;
  }
  const bizId = String(raw.biz_id).trim();
  if (!bizId) return null;
  const result: PaymentUpdatedPayload = {
    tenant_id: raw.tenant_id,
    biz_type: raw.biz_type,
    biz_id: bizId,
    state: raw.state,
  };
  if (typeof raw.buyer_id === 'string' || typeof raw.buyer_id === 'number') {
    result.buyer_id = String(raw.buyer_id);
  }
  if (typeof raw.credit_state === 'string') result.credit_state = raw.credit_state;
  if (typeof raw.order_id === 'string' || typeof raw.order_id === 'number') {
    result.order_id = String(raw.order_id);
  }
  if (typeof raw.updated_at === 'string') result.updated_at = raw.updated_at;
  return result;
};

const sanitizeSessionRevoked = (
  data: object,
  tenantId: string
): SessionRevokedPayload | null => {
  const raw = data as Partial<SessionRevokedPayload> & { user_id?: string | number };
  if (raw.tenant_id && raw.tenant_id !== tenantId) return null;
  // 严禁透传 token_digest 或任何凭据字段。
  const result: SessionRevokedPayload = {};
  if (typeof raw.tenant_id === 'string') result.tenant_id = raw.tenant_id;
  if (typeof raw.user_id === 'string' || typeof raw.user_id === 'number') {
    result.user_id = String(raw.user_id);
  }
  if (typeof raw.session_id === 'string') result.session_id = raw.session_id;
  if (typeof raw.reason === 'string') result.reason = raw.reason;
  if (typeof raw.revoked_at === 'string') result.revoked_at = raw.revoked_at;
  return result;
};

const sanitizeBroadcastEvent = (
  event: string,
  payload: RealtimeBroadcastPayload,
  tenantId: string
): RealtimeBroadcastPayload | null => {
  if (!payload || typeof payload !== 'object') return null;
  switch (event) {
    case 'connected': {
      const raw = payload as Partial<RealtimeConnectedPayload>;
      const result: RealtimeConnectedPayload = { reconnect: Boolean(raw.reconnect) };
      if (typeof raw.server_time === 'string') result.server_time = raw.server_time;
      return result;
    }
    case 'resync': {
      const raw = payload as Partial<ResyncPayload>;
      return typeof raw.reason === 'string' ? { reason: raw.reason } : {};
    }
    case 'notice.published':
      return sanitizeNoticePublished(payload, tenantId);
    case 'notice.deleted':
      return sanitizeNoticeDeleted(payload, tenantId);
    case 'inbox.message':
      return sanitizeInboxMessage(payload, tenantId);
    case 'inbox.resolved':
      return sanitizeInboxResolved(payload, tenantId);
    case 'payment.updated':
      return sanitizePaymentUpdated(payload, tenantId);
    case 'session.revoked':
      return sanitizeSessionRevoked(payload, tenantId);
    default:
      return null;
  }
};

export const useRealtimeStore = defineStore('realtime', () => {
  const enabled = ref(import.meta.env.VITE_APP_NOTICE_SSE !== 'false');
  const status = ref<RealtimeConnectionStatus>('off');
  const revision = ref(0);
  const noticeRevision = ref(0);
  const latest = ref<PublishedNotice | null>(null);
  const isLeader = ref(false);
  const label = computed(() => t(`common.noticeRealtime.${status.value}`));

  const tabId = createTabId();
  const listeners = new Map<string, Set<RealtimeEventListener<unknown>>>();
  const peerPresence = new Map<string, PeerState>();
  const seen = new Set<string>();

  let controller: AbortController | undefined;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let hiddenGraceTimer: ReturnType<typeof setTimeout> | undefined;
  let presenceTimer: ReturnType<typeof setInterval> | undefined;
  let channel: BroadcastChannel | undefined;
  let lockAbortController: AbortController | undefined;
  let releaseLeader: (() => void) | undefined;
  let unsubscribeSession: (() => void) | undefined;
  let handleVisibilityChange: (() => void) | undefined;
  let handleOnline: (() => void) | undefined;
  let handleOffline: (() => void) | undefined;
  let handlePageHide: (() => void) | undefined;

  let active = false;
  let revoked = false;
  let revokedGeneration = '';
  let attempt = 0;
  let connectionSeq = 0;
  let scopeEpoch = 0;
  let activeScopeKey = '';
  let activeGeneration = '';
  let hasConnectedOnce = false;

  const clearRetryTimer = () => {
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = undefined;
  };

  const clearHiddenGraceTimer = () => {
    if (hiddenGraceTimer) clearTimeout(hiddenGraceTimer);
    hiddenGraceTimer = undefined;
  };

  const clearPresenceTimer = () => {
    if (presenceTimer) clearInterval(presenceTimer);
    presenceTimer = undefined;
  };

  const stopConnection = () => {
    ++connectionSeq;
    controller?.abort();
    controller = undefined;
    clearRetryTimer();
    clearHiddenGraceTimer();
  };

  const hasVisibleActivePeer = (): boolean => {
    const now = Date.now();
    let hasVisible = false;
    for (const [id, peer] of peerPresence.entries()) {
      if (now - peer.ts >= REALTIME_PEER_TTL_MS) {
        peerPresence.delete(id);
        continue;
      }
      if (peer.visible && peer.online) {
        hasVisible = true;
      }
    }
    return hasVisible;
  };

  const postChannelMessage = (message: RealtimeChannelMessage) => {
    if (!channel || !activeScopeKey) return;
    try {
      channel.postMessage(message);
    } catch {
      /* 频道已关闭时静默忽略 */
    }
  };

  const postStatusSnapshot = () => {
    if (!isLeader.value || !activeScopeKey) return;
    postChannelMessage({
      type: 'status',
      senderId: tabId,
      scopeKey: activeScopeKey,
      status: status.value,
      revision: revision.value,
      noticeRevision: noticeRevision.value,
      latest: latest.value,
    });
  };

  const setStatus = (next: RealtimeConnectionStatus) => {
    if (status.value === next) return;
    status.value = next;
    postStatusSnapshot();
  };

  const postPresence = () => {
    if (!active || !activeScopeKey || revoked) return;
    postChannelMessage({
      type: 'presence',
      senderId: tabId,
      scopeKey: activeScopeKey,
      visible: isPageVisible(),
      online: isBrowserOnline(),
      ts: Date.now(),
    });
  };

  const postBye = () => {
    if (!activeScopeKey) return;
    postChannelMessage({
      type: 'bye',
      senderId: tabId,
      scopeKey: activeScopeKey,
    });
  };

  const recordFrameId = (id?: string): boolean => {
    if (!id) return true;
    if (seen.has(id)) return false;
    seen.add(id);
    if (seen.size > 256) {
      const oldest = seen.values().next().value;
      if (oldest !== undefined) seen.delete(oldest);
    }
    return true;
  };

  const emitLocal = (event: string, payload: RealtimeBroadcastPayload, meta: RealtimeEventMeta) => {
    const bucket = listeners.get(event);
    if (!bucket || bucket.size === 0) return;
    bucket.forEach(listener => {
      try {
        listener(payload, meta);
      } catch {
        /* 单个订阅方异常不得中断事件分发 */
      }
    });
  };

  const releaseLeadership = () => {
    lockAbortController?.abort();
    lockAbortController = undefined;
    const release = releaseLeader;
    releaseLeader = undefined;
    release?.();
    isLeader.value = false;
  };

  const teardownScope = (nextStatus: RealtimeConnectionStatus = 'off') => {
    ++scopeEpoch;
    stopConnection();
    clearPresenceTimer();
    postBye();
    if (channel) {
      try {
        channel.close();
      } catch {
        /* 忽略关闭异常 */
      }
      channel = undefined;
    }
    releaseLeadership();
    peerPresence.clear();
    seen.clear();
    activeScopeKey = '';
    activeGeneration = '';
    hasConnectedOnce = false;
    attempt = 0;
    latest.value = null;
    status.value = nextStatus;
  };

  const handleSessionRevoked = (
    payload: SessionRevokedPayload,
    meta: RealtimeEventMeta,
    shouldBroadcast: boolean
  ) => {
    if (revoked) return;
    revoked = true;
    revokedGeneration = activeGeneration || getAuthSession()?.generation || '';
    if (shouldBroadcast) {
      postChannelMessage({
        type: 'event',
        senderId: tabId,
        scopeKey: activeScopeKey,
        event: 'session.revoked',
        id: meta.id,
        payload,
      });
    }
    emitLocal('session.revoked', payload, meta);
    teardownScope('off');
    void notifySessionExpired();
  };

  const dispatchEvent = (
    event: string,
    payload: RealtimeBroadcastPayload,
    meta: { id?: string; fromBroadcast?: boolean }
  ) => {
    const fromBroadcast = Boolean(meta.fromBroadcast);
    const fullMeta: RealtimeEventMeta = {
      event,
      fromBroadcast,
      ...(meta.id ? { id: meta.id } : {}),
    };

    if (event === 'session.revoked') {
      handleSessionRevoked(payload as SessionRevokedPayload, fullMeta, !fromBroadcast);
      return;
    }

    if (event === 'connected') {
      hasConnectedOnce = true;
      status.value = 'online';
      ++revision.value;
      const connectedPayload = payload as RealtimeConnectedPayload;
      if (connectedPayload.reconnect === true) {
        const inbox = useInboxStore() as InboxStoreCompat;
        if (typeof inbox.handleRealtimeConnected === 'function') {
          void inbox.handleRealtimeConnected(connectedPayload);
        }
      }
      if (!fromBroadcast) {
        postChannelMessage({
          type: 'event',
          senderId: tabId,
          scopeKey: activeScopeKey,
          event,
          id: meta.id,
          payload,
        });
        postStatusSnapshot();
      }
      emitLocal(event, payload, fullMeta);
      return;
    }

    if (event === 'resync') {
      ++revision.value;
      ++noticeRevision.value;
      const inbox = useInboxStore() as InboxStoreCompat;
      if (typeof inbox.handleRealtimeResync === 'function') {
        void inbox.handleRealtimeResync();
      } else {
        void inbox.fetchSummary(true, { force: true });
      }
      if (!fromBroadcast) {
        postChannelMessage({
          type: 'event',
          senderId: tabId,
          scopeKey: activeScopeKey,
          event,
          id: meta.id,
          payload,
        });
        postStatusSnapshot();
      }
      emitLocal(event, payload, fullMeta);
      return;
    }

    if (!recordFrameId(meta.id)) return;

    if (event === 'inbox.message') {
      useInboxStore().handleRealtimeMessage(payload as RealtimeInboxMessagePayload);
      ++revision.value;
    } else if (event === 'inbox.resolved') {
      useInboxStore().handleRealtimeResolved(payload as RealtimeInboxResolvedPayload);
      ++revision.value;
    } else if (event === 'notice.published') {
      latest.value = payload as PublishedNotice;
      ++revision.value;
      ++noticeRevision.value;
    } else if (event === 'notice.deleted') {
      ++revision.value;
      ++noticeRevision.value;
    } else if (event === 'payment.updated') {
      ++revision.value;
    }

    if (!fromBroadcast) {
      postChannelMessage({
        type: 'event',
        senderId: tabId,
        scopeKey: activeScopeKey,
        event,
        id: meta.id,
        payload,
      });
      postStatusSnapshot();
    }
    emitLocal(event, payload, fullMeta);
  };

  const handleChannelMessage = (rawEvent: MessageEvent<RealtimeChannelMessage>) => {
    const message = rawEvent.data;
    if (!message || typeof message !== 'object') return;
    if (message.senderId === tabId || message.scopeKey !== activeScopeKey) return;
    const session = getAuthSession();
    if (!session || revoked) return;

    if (message.type === 'presence') {
      peerPresence.set(message.senderId, {
        visible: Boolean(message.visible),
        online: Boolean(message.online),
        ts: typeof message.ts === 'number' ? message.ts : Date.now(),
      });
      if (isLeader.value) {
        if (message.visible && message.online) {
          clearHiddenGraceTimer();
          if (status.value === 'paused' && isBrowserOnline() && enabled.value) {
            attempt = 0;
            void connect();
          }
        } else if (!isPageVisible() && !hasVisibleActivePeer()) {
          scheduleHiddenPause();
        }
        postStatusSnapshot();
      }
      return;
    }

    if (message.type === 'bye') {
      peerPresence.delete(message.senderId);
      if (isLeader.value && !isPageVisible() && !hasVisibleActivePeer()) {
        scheduleHiddenPause();
      }
      return;
    }

    if (message.type === 'retry') {
      if (isLeader.value && enabled.value && !revoked) {
        attempt = 0;
        void connect();
      }
      return;
    }

    if (message.type === 'status') {
      if (isLeader.value) return;
      if (message.status === 'online') {
        hasConnectedOnce = true;
      }
      status.value = message.status;
      revision.value = Math.max(revision.value, message.revision || 0);
      noticeRevision.value = Math.max(noticeRevision.value, message.noticeRevision || 0);
      if (message.latest && message.latest.tenant_id === session.tenantId) {
        if (
          latest.value?.id !== message.latest.id ||
          latest.value?.tenant_id !== message.latest.tenant_id ||
          latest.value?.title !== message.latest.title
        ) {
          latest.value = message.latest;
        }
      } else if (message.latest === null && latest.value !== null) {
        latest.value = null;
      }
      return;
    }

    if (message.type === 'event') {
      if (message.event === 'session.revoked') {
        const sanitized = sanitizeBroadcastEvent(message.event, message.payload, session.tenantId);
        if (!sanitized) return;
        dispatchEvent('session.revoked', sanitized, { id: message.id, fromBroadcast: true });
        return;
      }
      if (isLeader.value) return;
      const sanitized = sanitizeBroadcastEvent(message.event, message.payload, session.tenantId);
      if (!sanitized) return;
      dispatchEvent(message.event, sanitized, { id: message.id, fromBroadcast: true });
    }
  };

  const scheduleHiddenPause = () => {
    if (!active || !isLeader.value || revoked || isPageVisible() || hasVisibleActivePeer()) {
      clearHiddenGraceTimer();
      return;
    }
    if (!controller && status.value === 'paused') return;
    if (hiddenGraceTimer) return;
    hiddenGraceTimer = setTimeout(() => {
      hiddenGraceTimer = undefined;
      if (!active || !isLeader.value || revoked) return;
      if (isPageVisible() || hasVisibleActivePeer()) return;
      stopConnection();
      setStatus('paused');
    }, REALTIME_HIDDEN_GRACE_MS);
  };

  const connect = async () => {
    stopConnection();
    const session = getAuthSession();
    if (!active || revoked || !enabled.value || !session) {
      setStatus('off');
      return;
    }
    if (!isLeader.value) {
      return;
    }
    if (!isBrowserOnline()) {
      setStatus('paused');
      return;
    }
    if (!isPageVisible() && !hasVisibleActivePeer()) {
      setStatus('paused');
      return;
    }

    const current = connectionSeq;
    const currentScope = scopeEpoch;
    const streamController = new AbortController();
    controller = streamController;
    const signal = streamController.signal;
    let connectedAt = 0;
    let receivedFrames = 0;
    let stalled = false;
    let idleTimer: ReturnType<typeof setTimeout> | undefined;
    const clearIdleTimer = () => {
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = undefined;
    };
    const activity = () => {
      clearIdleTimer();
      idleTimer = setTimeout(() => {
        stalled = true;
        streamController.abort();
      }, REALTIME_IDLE_TIMEOUT_MS);
    };
    signal.addEventListener('abort', clearIdleTimer, { once: true });
    activity();
    setStatus(attempt ? 'retrying' : 'connecting');

    try {
      const res = await openRealtimeStream(signal);
      if (current !== connectionSeq || currentScope !== scopeEpoch || signal.aborted) {
        await res.data?.cancel?.();
        return;
      }
      if (
        !(res.data instanceof ReadableStream) ||
        !String(res.headers['content-type']).includes('text/event-stream')
      ) {
        setStatus('unavailable');
        return;
      }
      await consumeNoticeFrames(
        res.data,
        signal,
        frame => {
          if (current !== connectionSeq || currentScope !== scopeEpoch || signal.aborted) return;
          receivedFrames += 1;

          if (frame.event === 'connected') {
            connectedAt = Date.now();
            const parsed = parseObjectData(frame.data) as { server_time?: string } | null;
            const payload: RealtimeConnectedPayload = { reconnect: hasConnectedOnce };
            if (parsed && typeof parsed.server_time === 'string') {
              payload.server_time = parsed.server_time;
            }
            hasConnectedOnce = true;
            dispatchEvent('connected', payload, { id: frame.id || undefined });
            return;
          }

          if (frame.event === 'resync') {
            const parsed = parseObjectData(frame.data) as Partial<ResyncPayload> | null;
            const payload: ResyncPayload =
              parsed && typeof parsed.reason === 'string' ? { reason: parsed.reason } : {};
            dispatchEvent('resync', payload, { id: frame.id || undefined });
            return;
          }

          const parsed = parseObjectData(frame.data);
          if (!parsed) return;

          if (frame.event === 'session.revoked') {
            const sanitized = sanitizeSessionRevoked(parsed, session.tenantId);
            if (!sanitized) return;
            dispatchEvent('session.revoked', sanitized, { id: frame.id || undefined });
            return;
          }

          if (frame.event === 'inbox.message') {
            const sanitized = sanitizeInboxMessage(parsed, session.tenantId);
            if (!sanitized) return;
            dispatchEvent('inbox.message', sanitized, { id: frame.id || undefined });
            return;
          }

          if (frame.event === 'inbox.resolved') {
            const sanitized = sanitizeInboxResolved(parsed, session.tenantId);
            if (!sanitized) return;
            dispatchEvent('inbox.resolved', sanitized, { id: frame.id || undefined });
            return;
          }

          if (frame.event === 'notice.published') {
            const sanitized = sanitizeNoticePublished(parsed, session.tenantId);
            if (!sanitized) return;
            dispatchEvent('notice.published', sanitized, { id: frame.id || undefined });
            return;
          }

          if (frame.event === 'notice.deleted') {
            const sanitized = sanitizeNoticeDeleted(parsed, session.tenantId);
            if (!sanitized) return;
            dispatchEvent('notice.deleted', sanitized, { id: frame.id || undefined });
            return;
          }

          if (frame.event === 'payment.updated') {
            const sanitized = sanitizePaymentUpdated(parsed, session.tenantId);
            if (!sanitized) return;
            dispatchEvent('payment.updated', sanitized, { id: frame.id || undefined });
          }
        },
        activity,
        () => {
          if (current !== connectionSeq || currentScope !== scopeEpoch || signal.aborted) return;
          receivedFrames += 1;
        }
      );
    } catch (error) {
      if (current !== connectionSeq || currentScope !== scopeEpoch || (signal.aborted && !stalled)) {
        return;
      }
      if (error instanceof BladeBusinessError && [403, 404, 405, 501, 503].includes(error.code)) {
        setStatus('unavailable');
        return;
      }
    } finally {
      signal.removeEventListener('abort', clearIdleTimer);
      clearIdleTimer();
      if (controller === streamController) {
        controller = undefined;
      }
    }

    if (
      revoked ||
      current !== connectionSeq ||
      currentScope !== scopeEpoch ||
      (signal.aborted && !stalled) ||
      !getAuthSession()
    ) {
      return;
    }
    if (!isBrowserOnline() || (!isPageVisible() && !hasVisibleActivePeer())) {
      setStatus('paused');
      return;
    }

    // 仅当连接稳定存活 ≥ 120s 且收到 ≥ 2 帧后才清零退避计数；超过 6 次进入 paused。
    if (shouldResetRealtimeAttempt(connectedAt, Date.now(), receivedFrames)) {
      attempt = 0;
    }
    if (attempt >= REALTIME_MAX_RETRY_ATTEMPTS) {
      setStatus('paused');
      return;
    }
    setStatus('retrying');
    retryTimer = setTimeout(() => {
      void connect();
    }, noticeRetryDelay(attempt++));
  };

  const setupScope = (session: AuthSession) => {
    const nextScopeKey = buildScopeKey(session);
    const generationChanged = activeGeneration !== session.generation;
    if (activeScopeKey === nextScopeKey && !generationChanged) {
      if (isLeader.value) {
        void connect();
      } else {
        postPresence();
      }
      return;
    }

    if (activeScopeKey || (activeGeneration && generationChanged)) {
      ++revision.value;
    }
    teardownScope(enabled.value ? 'connecting' : 'off');
    revoked = false;
    activeScopeKey = nextScopeKey;
    activeGeneration = session.generation;
    const currentScope = scopeEpoch;

    if (!enabled.value) {
      status.value = 'off';
      return;
    }

    const nextChannel = createChannel(broadcastChannelName(nextScopeKey));
    if (nextChannel) {
      channel = nextChannel;
      channel.onmessage = handleChannelMessage;
      postPresence();
      presenceTimer = setInterval(() => {
        postPresence();
        if (isLeader.value && !isPageVisible() && !hasVisibleActivePeer()) {
          scheduleHiddenPause();
        }
      }, REALTIME_PEER_HEARTBEAT_MS);
    }

    if (!hasWebLocks()) {
      isLeader.value = true;
      void connect();
      return;
    }

    const abortController = new AbortController();
    lockAbortController = abortController;
    void navigator.locks
      .request(leaderLockName(nextScopeKey), { signal: abortController.signal }, async () => {
        if (!active || revoked || currentScope !== scopeEpoch || abortController.signal.aborted) {
          return;
        }
        isLeader.value = true;
        postStatusSnapshot();
        void connect();
        await new Promise<void>(resolve => {
          releaseLeader = resolve;
        });
      })
      .catch(() => {
        /* AbortError 或环境异常时由 finally 清理状态 */
      })
      .finally(() => {
        if (currentScope === scopeEpoch) {
          isLeader.value = false;
          releaseLeader = undefined;
          if (lockAbortController === abortController) {
            lockAbortController = undefined;
          }
        }
      });
  };

  const syncScopeWithSession = () => {
    const session = getAuthSession();
    if (!active || !session) {
      teardownScope('off');
      return;
    }
    setupScope(session);
  };

  const retry = () => {
    if (!active || revoked) return;
    const session = getAuthSession();
    if (!session || !enabled.value) {
      teardownScope('off');
      return;
    }
    if (!activeScopeKey || activeGeneration !== session.generation) {
      setupScope(session);
      return;
    }
    if (!isLeader.value) {
      postChannelMessage({ type: 'retry', senderId: tabId, scopeKey: activeScopeKey });
      return;
    }
    attempt = 0;
    void connect();
  };

  const setEnabled = (value: boolean) => {
    enabled.value = value;
    useInboxStore().start();
    if (!value) {
      teardownScope('off');
      return;
    }
    revoked = false;
    syncScopeWithSession();
  };

  const onEvent = <T = unknown>(
    eventName: string,
    listener: RealtimeEventListener<T>
  ): (() => void) => {
    let bucket = listeners.get(eventName);
    if (!bucket) {
      bucket = new Set();
      listeners.set(eventName, bucket);
    }
    const wrapped = listener as RealtimeEventListener<unknown>;
    bucket.add(wrapped);
    return () => {
      bucket?.delete(wrapped);
      if (bucket && bucket.size === 0) {
        listeners.delete(eventName);
      }
    };
  };

  const start = () => {
    if (active) return;
    active = true;
    revoked = false;

    unsubscribeSession = subscribeAuthSession(session => {
      if (!active) return;
      if (!session) {
        revoked = false;
        revokedGeneration = '';
        teardownScope('off');
        return;
      }
      if (revoked && session.generation === revokedGeneration) {
        return;
      }
      if (revokedGeneration && session.generation !== revokedGeneration) {
        revoked = false;
        revokedGeneration = '';
      }
      setupScope(session);
    });

    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      handleVisibilityChange = () => {
        if (!active || revoked) return;
        postPresence();
        if (!isPageVisible()) {
          if (isLeader.value) {
            scheduleHiddenPause();
          }
          return;
        }
        clearHiddenGraceTimer();
        if (isLeader.value && isBrowserOnline() && getAuthSession() && !controller) {
          attempt = 0;
          void connect();
        }
      };
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      handleOnline = () => {
        if (!active || revoked) return;
        postPresence();
        if (isLeader.value && getAuthSession() && (isPageVisible() || hasVisibleActivePeer())) {
          attempt = 0;
          void connect();
        }
      };
      handleOffline = () => {
        if (!active || revoked) return;
        postPresence();
        if (isLeader.value) {
          stopConnection();
          setStatus('paused');
        }
      };
      handlePageHide = () => {
        if (!active) return;
        postBye();
      };
      window.addEventListener('online', handleOnline);
      window.addEventListener('offline', handleOffline);
      window.addEventListener('pagehide', handlePageHide);
    }

    useInboxStore().start();
    syncScopeWithSession();
  };

  const stop = () => {
    active = false;
    revoked = false;
    revokedGeneration = '';
    unsubscribeSession?.();
    unsubscribeSession = undefined;
    if (
      handleVisibilityChange &&
      typeof document !== 'undefined' &&
      typeof document.removeEventListener === 'function'
    ) {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    }
    handleVisibilityChange = undefined;
    if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
      if (handleOnline) window.removeEventListener('online', handleOnline);
      if (handleOffline) window.removeEventListener('offline', handleOffline);
      if (handlePageHide) window.removeEventListener('pagehide', handlePageHide);
    }
    handleOnline = undefined;
    handleOffline = undefined;
    handlePageHide = undefined;
    teardownScope('off');
  };

  return {
    enabled,
    status,
    label,
    revision,
    noticeRevision,
    latest,
    isLeader,
    start,
    stop,
    retry,
    setEnabled,
    onEvent,
  };
});
