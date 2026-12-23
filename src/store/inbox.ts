import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import {
  getMyInboxSummary,
  getNotificationPreferences,
  listMyInbox,
  markInboxRead,
  saveNotificationPreference,
  syncMyInbox,
  type InboxActionStatus,
  type InboxEventType,
  type InboxHandleResult,
  type InboxItem,
  type InboxSummary,
  type InboxSyncResult,
  type MyInboxQuery,
  type NotificationPreference,
  type SaveNotificationPreferenceInput,
} from '@/api/desk/inbox';
import { getAuthSession, isSessionCurrent, subscribeAuthSession, type AuthSession } from '@/utils/session';

export interface InboxRealtimeMessage {
  id?: string;
  tenant_id: string;
  recipient_user_id?: string;
  event_type: InboxEventType;
  biz_type: string;
  biz_id: string;
  title: string;
  summary?: string;
  action_url?: string;
  action_status?: InboxActionStatus;
  is_read?: boolean;
  create_time?: string;
  sync_seq?: number | string;
}

export interface InboxRealtimeResolved {
  tenant_id: string;
  biz_type: string;
  biz_id: string;
  handled_by?: string;
  handled_by_name?: string;
  handled_at?: string;
  handle_result?: InboxHandleResult;
  item_ids?: string[];
  sync_seq?: number | string;
  sync_seqs?: Record<string, number | string>;
}

type InboxMessageListener = (item: InboxItem) => void;
type InboxResolvedListener = (resolved: InboxRealtimeResolved) => void;

const toCount = (value: string | number | undefined): number => {
  const num = Number(value ?? 0);
  return Number.isFinite(num) && num > 0 ? Math.trunc(num) : 0;
};

const toSeq = (value: string | number | undefined): number => {
  const num = Number(value ?? 0);
  return Number.isFinite(num) && num > 0 ? Math.trunc(num) : 0;
};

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

const extractLocalUserId = (session: AuthSession | null): string => {
  const token = session?.accessToken;
  if (!token) return '';
  const parts = token.split('.');
  if (parts.length !== 3) return '';
  const decoded = decodeBase64Url(parts[1]);
  if (!decoded) return '';
  try {
    const claims = JSON.parse(decoded) as { user_id?: string | number; sub?: string };
    const rawId = claims.user_id ?? claims.sub;
    if (typeof rawId === 'string' && rawId.trim()) return rawId.trim();
    if (typeof rawId === 'number' && Number.isFinite(rawId)) return String(rawId);
  } catch {
    /* 忽略非标准 JWT 载荷 */
  }
  return '';
};

const sessionIdentity = (session: AuthSession | null): string =>
  session ? `${session.generation}:${session.tenantId}` : '';

const matchesResolvedItem = (item: InboxItem, ev: InboxRealtimeResolved): boolean => {
  if (item.action_status !== 'OPEN') return false;
  if (Array.isArray(ev.item_ids) && ev.item_ids.length > 0 && ev.item_ids.includes(item.id)) {
    return true;
  }
  return item.biz_type === ev.biz_type && item.biz_id === ev.biz_id;
};

const normalizeRealtimeItem = (msg: InboxRealtimeMessage): InboxItem => ({
  id: msg.id && msg.id.trim() ? msg.id : `${msg.event_type}:${msg.biz_type}:${msg.biz_id}`,
  recipient_user_id: msg.recipient_user_id ?? '',
  event_type: msg.event_type,
  biz_type: msg.biz_type,
  biz_id: msg.biz_id,
  title: msg.title,
  summary: msg.summary ?? '',
  action_url: msg.action_url ?? '',
  action_status:
    msg.action_status || (msg.event_type === 'PAYMENT_REFUND_PENDING' ? 'OPEN' : 'INFO'),
  handled_by: '',
  handled_by_name: '',
  handled_at: '',
  handle_result: '',
  is_read: Boolean(msg.is_read),
  read_time: '',
  create_time: msg.create_time || new Date().toISOString(),
  ...(msg.sync_seq !== undefined ? { sync_seq: msg.sync_seq } : {}),
});

export const useInboxStore = defineStore('inbox', () => {
  const items = ref<InboxItem[]>([]);
  const total = ref(0);
  const current = ref(1);
  const pageSize = ref(20);
  const unreadCount = ref(0);
  const openCount = ref(0);
  const preferences = ref<NotificationPreference[]>([]);
  const loading = ref(false);
  const summaryLoading = ref(false);
  const preferencesLoading = ref(false);
  const activeFilter = ref<MyInboxQuery>({});
  const latestMessage = ref<InboxItem | null>(null);
  const latestResolved = ref<InboxRealtimeResolved | null>(null);
  const lastSyncSeq = ref(0);

  const openItems = computed(() => items.value.filter(item => item.action_status === 'OPEN'));
  const hasUnread = computed(() => unreadCount.value > 0);

  const messageListeners = new Set<InboxMessageListener>();
  const resolvedListeners = new Set<InboxResolvedListener>();

  const SUMMARY_TTL_MS = 5000;
  const MAX_SYNC_PAGES = 5;
  let sessionEpoch = 0;
  let summarySeq = 0;
  let listSeq = 0;
  let prefSeq = 0;
  let summaryTask: Promise<InboxSummary | null> | null = null;
  let summaryTaskEpoch = 0;
  let syncTask: Promise<InboxSyncResult | null> | null = null;
  let syncTaskEpoch = 0;
  let summaryFetchedAt = 0;
  let listLoaded = false;
  let started = false;
  let currentIdentity = sessionIdentity(getAuthSession());
  let unsubscribeSession: (() => void) | undefined;

  const advanceSyncSeq = (value: string | number | undefined) => {
    const next = toSeq(value);
    if (next > lastSyncSeq.value) {
      lastSyncSeq.value = next;
    }
  };

  const resolveSyncSeqFromResolved = (payload: InboxRealtimeResolved): number => {
    let best = toSeq(payload.sync_seq);
    if (payload.sync_seqs && typeof payload.sync_seqs === 'object') {
      const recipientId =
        items.value.find(item => item.recipient_user_id)?.recipient_user_id ||
        extractLocalUserId(getAuthSession());
      if (recipientId && recipientId in payload.sync_seqs) {
        const userSeq = toSeq(payload.sync_seqs[recipientId]);
        if (userSeq > best) best = userSeq;
      }
    }
    return best;
  };

  const matchesActiveFilter = (item: InboxItem): boolean => {
    const filterStatus = activeFilter.value.action_status;
    return (
      (!filterStatus || filterStatus === item.action_status) &&
      (!activeFilter.value.unread_only || !item.is_read)
    );
  };

  const resetState = () => {
    ++sessionEpoch;
    ++summarySeq;
    ++listSeq;
    ++prefSeq;
    summaryTask = null;
    summaryTaskEpoch = sessionEpoch;
    syncTask = null;
    syncTaskEpoch = sessionEpoch;
    summaryFetchedAt = 0;
    listLoaded = false;
    items.value = [];
    total.value = 0;
    current.value = 1;
    pageSize.value = 20;
    unreadCount.value = 0;
    openCount.value = 0;
    preferences.value = [];
    loading.value = false;
    summaryLoading.value = false;
    preferencesLoading.value = false;
    activeFilter.value = {};
    latestMessage.value = null;
    latestResolved.value = null;
    lastSyncSeq.value = 0;
  };

  /** 由已拉取的全量收件箱分页响应同步未读与待办计数，避免首页重复并发摘要接口。 */
  const syncSummaryCounts = (counts: Partial<InboxSummary>) => {
    summarySeq += 1;
    summaryTask = null;
    summaryLoading.value = false;
    if (counts.unread_count !== undefined) {
      unreadCount.value = toCount(counts.unread_count);
    }
    if (counts.open_action_count !== undefined) {
      openCount.value = toCount(counts.open_action_count);
    }
    summaryFetchedAt = Date.now();
  };

  const fetchSummary = async (
    silentOrOptions: boolean | { silent?: boolean; force?: boolean } = true,
    forceOrOptions: boolean | { force?: boolean } = false
  ): Promise<InboxSummary | null> => {
    const session = getAuthSession();
    if (!session) return null;
    const silent =
      typeof silentOrOptions === 'boolean' ? silentOrOptions : (silentOrOptions?.silent ?? true);
    const shouldForce =
      typeof silentOrOptions === 'boolean'
        ? typeof forceOrOptions === 'boolean'
          ? forceOrOptions
          : Boolean(forceOrOptions?.force)
        : Boolean(silentOrOptions?.force);
    if (!shouldForce && summaryFetchedAt > 0 && Date.now() - summaryFetchedAt < SUMMARY_TTL_MS) {
      return {
        unread_count: unreadCount.value,
        open_action_count: openCount.value,
      };
    }
    if (!shouldForce && summaryTask && summaryTaskEpoch === sessionEpoch) {
      return summaryTask;
    }
    const epoch = sessionEpoch;
    const seq = ++summarySeq;
    const generation = session.generation;
    summaryLoading.value = true;
    const task = (async (): Promise<InboxSummary | null> => {
      try {
        const res = await getMyInboxSummary(silent);
        if (epoch !== sessionEpoch || seq !== summarySeq || !isSessionCurrent(generation)) {
          return null;
        }
        unreadCount.value = toCount(res.unread_count);
        openCount.value = toCount(res.open_action_count);
        summaryFetchedAt = Date.now();
        return res;
      } catch {
        return null;
      } finally {
        if (summaryTask === task) {
          summaryTask = null;
        }
        if (epoch === sessionEpoch && seq === summarySeq) {
          summaryLoading.value = false;
        }
      }
    })();
    summaryTask = task;
    summaryTaskEpoch = epoch;
    return task;
  };

  const fetchInbox = async (
    page = 1,
    size = pageSize.value,
    query: MyInboxQuery = activeFilter.value,
    silent = false
  ) => {
    const session = getAuthSession();
    if (!session) return null;
    const epoch = sessionEpoch;
    const seq = ++listSeq;
    const generation = session.generation;
    activeFilter.value = { ...query };
    loading.value = true;
    try {
      const res = await listMyInbox(page, size, query, silent);
      if (epoch !== sessionEpoch || seq !== listSeq || !isSessionCurrent(generation)) {
        return null;
      }
      items.value = Array.isArray(res.records) ? res.records : [];
      total.value = toCount(res.total);
      current.value = toCount(res.current) || page;
      pageSize.value = toCount(res.size) || size;
      listLoaded = true;
      for (const item of items.value) {
        advanceSyncSeq(item.sync_seq);
      }
      syncSummaryCounts(res);
      return res;
    } finally {
      if (epoch === sessionEpoch && seq === listSeq) {
        loading.value = false;
      }
    }
  };

  const markRead = async (id: string) => {
    const session = getAuthSession();
    if (!session || !id) return null;
    const epoch = sessionEpoch;
    const generation = session.generation;
    const res = await markInboxRead({ id });
    if (epoch !== sessionEpoch || !isSessionCurrent(generation)) return null;
    syncSummaryCounts(res);
    const nowIso = new Date().toISOString();
    if (activeFilter.value.unread_only) {
      items.value = items.value.filter(item => item.id !== id);
      total.value = Math.max(0, total.value - 1);
    } else {
      items.value = items.value.map(item =>
        item.id === id ? { ...item, is_read: true, read_time: item.read_time || nowIso } : item
      );
    }
    return res;
  };

  const markAllRead = async () => {
    const session = getAuthSession();
    if (!session) return null;
    const epoch = sessionEpoch;
    const generation = session.generation;
    const res = await markInboxRead({ mark_all: true });
    if (epoch !== sessionEpoch || !isSessionCurrent(generation)) return null;
    syncSummaryCounts(res);
    const nowIso = new Date().toISOString();
    if (activeFilter.value.unread_only) {
      items.value = [];
      total.value = 0;
    } else {
      items.value = items.value.map(item =>
        item.is_read ? item : { ...item, is_read: true, read_time: item.read_time || nowIso }
      );
    }
    return res;
  };

  const fetchPreferences = async (silent = false) => {
    const session = getAuthSession();
    if (!session) return null;
    const epoch = sessionEpoch;
    const seq = ++prefSeq;
    const generation = session.generation;
    preferencesLoading.value = true;
    try {
      const res = await getNotificationPreferences(silent);
      if (epoch !== sessionEpoch || seq !== prefSeq || !isSessionCurrent(generation)) {
        return null;
      }
      preferences.value = Array.isArray(res.records) ? res.records : [];
      return preferences.value;
    } finally {
      if (epoch === sessionEpoch && seq === prefSeq) {
        preferencesLoading.value = false;
      }
    }
  };

  const savePreference = async (input: SaveNotificationPreferenceInput) => {
    const session = getAuthSession();
    if (!session) return null;
    const epoch = sessionEpoch;
    const generation = session.generation;
    const res = await saveNotificationPreference(input);
    if (epoch !== sessionEpoch || !isSessionCurrent(generation)) return null;
    const saved = res.preference;
    const index = preferences.value.findIndex(item => item.event_type === saved.event_type);
    if (index >= 0) {
      preferences.value = preferences.value.map((item, idx) => (idx === index ? saved : item));
    } else {
      preferences.value = [...preferences.value, saved];
    }
    return saved;
  };

  const handleRealtimeMessage = (payload: InboxRealtimeMessage): InboxItem | null => {
    advanceSyncSeq(payload.sync_seq);
    const item = normalizeRealtimeItem(payload);
    const duplicate = items.value.some(
      existing =>
        existing.id === item.id ||
        (existing.event_type === item.event_type &&
          existing.biz_type === item.biz_type &&
          existing.biz_id === item.biz_id)
    );
    if (duplicate) return null;

    summarySeq += 1;
    summaryTask = null;
    summaryLoading.value = false;
    if (!item.is_read) {
      unreadCount.value += 1;
    }
    if (item.action_status === 'OPEN') {
      openCount.value += 1;
    }
    summaryFetchedAt = Date.now();

    if (matchesActiveFilter(item) && current.value === 1) {
      items.value = [item, ...items.value];
      total.value += 1;
    }

    latestMessage.value = item;
    messageListeners.forEach(listener => listener(item));
    return item;
  };

  const handleRealtimeResolved = (payload: InboxRealtimeResolved) => {
    advanceSyncSeq(resolveSyncSeqFromResolved(payload));
    latestResolved.value = payload;
    let matchedCount = 0;
    let matchedUnread = 0;
    const resolvedAt = payload.handled_at || new Date().toISOString();

    const nextItems: InboxItem[] = [];
    for (const item of items.value) {
      if (matchesResolvedItem(item, payload)) {
        matchedCount += 1;
        if (!item.is_read) matchedUnread += 1;
        if (activeFilter.value.action_status === 'OPEN' || activeFilter.value.unread_only) {
          continue;
        }
        nextItems.push({
          ...item,
          action_status: 'HANDLED',
          is_read: true,
          read_time: item.read_time || resolvedAt,
          handled_by: payload.handled_by || item.handled_by,
          handled_by_name: payload.handled_by_name ?? item.handled_by_name,
          handled_at: payload.handled_at || item.handled_at || resolvedAt,
          handle_result: payload.handle_result ?? item.handle_result,
        });
      } else {
        nextItems.push(item);
      }
    }
    items.value = nextItems;

    summarySeq += 1;
    summaryTask = null;
    summaryLoading.value = false;
    if (matchedCount > 0) {
      if (activeFilter.value.action_status === 'OPEN' || activeFilter.value.unread_only) {
        total.value = Math.max(0, total.value - matchedCount);
      }
      openCount.value = Math.max(0, openCount.value - matchedCount);
      unreadCount.value = Math.max(0, unreadCount.value - matchedUnread);
      summaryFetchedAt = Date.now();
    } else {
      openCount.value = Math.max(0, openCount.value - 1);
      unreadCount.value = Math.max(0, unreadCount.value - 1);
      summaryFetchedAt = Date.now();
      if (getAuthSession()) {
        void fetchSummary({ force: true });
      }
    }

    resolvedListeners.forEach(listener => listener(payload));
  };

  const applySyncDelta = (deltaItems: InboxItem[], tenantId: string) => {
    if (!deltaItems.length) return;
    const byId = new Map(items.value.map((item, idx) => [item.id, idx]));
    const nextItems = [...items.value];
    const prependItems: InboxItem[] = [];
    const newItems: InboxItem[] = [];
    const resolvedEvents: InboxRealtimeResolved[] = [];

    for (const rawItem of deltaItems) {
      if (!rawItem || !rawItem.id) continue;
      const existingIdx = byId.get(rawItem.id);
      if (existingIdx !== undefined) {
        const existing = nextItems[existingIdx];
        if (existing && existing.action_status === 'OPEN' && rawItem.action_status === 'HANDLED') {
          resolvedEvents.push({
            tenant_id: tenantId,
            biz_type: rawItem.biz_type,
            biz_id: rawItem.biz_id,
            handled_by: rawItem.handled_by,
            handled_by_name: rawItem.handled_by_name,
            handled_at: rawItem.handled_at,
            handle_result: rawItem.handle_result,
            item_ids: [rawItem.id],
            ...(rawItem.sync_seq !== undefined ? { sync_seq: rawItem.sync_seq } : {}),
          });
        }
        nextItems[existingIdx] = { ...existing, ...rawItem };
      } else {
        if (rawItem.action_status === 'HANDLED') {
          resolvedEvents.push({
            tenant_id: tenantId,
            biz_type: rawItem.biz_type,
            biz_id: rawItem.biz_id,
            handled_by: rawItem.handled_by,
            handled_by_name: rawItem.handled_by_name,
            handled_at: rawItem.handled_at,
            handle_result: rawItem.handle_result,
            item_ids: [rawItem.id],
            ...(rawItem.sync_seq !== undefined ? { sync_seq: rawItem.sync_seq } : {}),
          });
          continue;
        }
        if (!rawItem.is_read) {
          newItems.push(rawItem);
          if (matchesActiveFilter(rawItem) && current.value === 1) {
            prependItems.push(rawItem);
          }
        }
      }
    }

    const filteredExisting = nextItems.filter(matchesActiveFilter);
    const removedCount = nextItems.length - filteredExisting.length;
    const merged =
      prependItems.length > 0 ? [...prependItems.reverse(), ...filteredExisting] : filteredExisting;
    items.value = merged;
    if (prependItems.length > 0 || removedCount > 0) {
      total.value = Math.max(merged.length, total.value + prependItems.length - removedCount);
    }

    if (newItems.length > 0) {
      const latestNew = newItems[newItems.length - 1];
      latestMessage.value = latestNew;
      newItems.forEach(item => {
        messageListeners.forEach(listener => listener(item));
      });
    }
    if (resolvedEvents.length > 0) {
      const latestRes = resolvedEvents[resolvedEvents.length - 1];
      latestResolved.value = latestRes;
      resolvedEvents.forEach(ev => {
        resolvedListeners.forEach(listener => listener(ev));
      });
    }
  };

  const fallbackFullRefresh = async () => {
    if (listLoaded || items.value.length > 0) {
      await fetchInbox(1, pageSize.value, activeFilter.value, true).catch(() => null);
      return;
    }
    await fetchSummary(true, { force: true });
  };

  const syncIncremental = async (limit = 50): Promise<InboxSyncResult | null> => {
    const session = getAuthSession();
    if (!session) return null;
    if (syncTask && syncTaskEpoch === sessionEpoch) {
      return syncTask;
    }
    const epoch = sessionEpoch;
    const generation = session.generation;

    if (lastSyncSeq.value <= 0) {
      const fallbackTask = (async (): Promise<InboxSyncResult | null> => {
        await fallbackFullRefresh();
        return null;
      })();
      syncTask = fallbackTask;
      syncTaskEpoch = epoch;
      try {
        return await fallbackTask;
      } finally {
        if (syncTask === fallbackTask) syncTask = null;
      }
    }

    const task = (async (): Promise<InboxSyncResult | null> => {
      let cursor = lastSyncSeq.value;
      let lastRes: InboxSyncResult | null = null;
      for (let pageIdx = 0; pageIdx < MAX_SYNC_PAGES; pageIdx += 1) {
        let res: InboxSyncResult;
        try {
          res = await syncMyInbox(cursor, limit, true);
        } catch {
          return lastRes;
        }
        if (epoch !== sessionEpoch || !isSessionCurrent(generation)) {
          return null;
        }
        lastRes = res;
        if (res.full_resync_required) {
          lastSyncSeq.value = 0;
          syncSummaryCounts(res);
          await fetchInbox(1, pageSize.value, activeFilter.value, true).catch(() => null);
          return res;
        }
        const deltaItems = Array.isArray(res.items) ? res.items : [];
        applySyncDelta(deltaItems, session.tenantId);
        for (const item of deltaItems) {
          advanceSyncSeq(item.sync_seq);
        }
        const nextSeq = toSeq(res.next_seq);
        if (nextSeq > 0) {
          advanceSyncSeq(nextSeq);
        }
        syncSummaryCounts(res);
        if (!res.has_more || nextSeq <= cursor) {
          break;
        }
        cursor = nextSeq;
      }
      return lastRes;
    })();
    syncTask = task;
    syncTaskEpoch = epoch;
    try {
      return await task;
    } finally {
      if (syncTask === task) syncTask = null;
    }
  };

  const handleRealtimeConnected = (payload?: { reconnect?: boolean }) => {
    if (!payload?.reconnect) return;
    void syncIncremental();
  };

  const handleRealtimeResync = () => {
    void syncIncremental();
  };

  const onMessage = (listener: InboxMessageListener) => {
    messageListeners.add(listener);
    return () => {
      messageListeners.delete(listener);
    };
  };

  const onResolved = (listener: InboxResolvedListener) => {
    resolvedListeners.add(listener);
    return () => {
      resolvedListeners.delete(listener);
    };
  };

  const ensureSessionSubscription = () => {
    if (unsubscribeSession) return;
    currentIdentity = sessionIdentity(getAuthSession());
    unsubscribeSession = subscribeAuthSession(session => {
      const nextIdentity = sessionIdentity(session);
      if (!session) {
        currentIdentity = '';
        started = false;
        resetState();
        return;
      }
      if (nextIdentity !== currentIdentity) {
        currentIdentity = nextIdentity;
        resetState();
        started = true;
        void fetchSummary(true);
      }
    });
  };

  const start = () => {
    ensureSessionSubscription();
    if (started) return;
    const session = getAuthSession();
    if (!session) return;
    started = true;
    currentIdentity = sessionIdentity(session);
    void fetchSummary(true);
  };

  const stop = () => {
    started = false;
    unsubscribeSession?.();
    unsubscribeSession = undefined;
    currentIdentity = '';
    resetState();
  };

  ensureSessionSubscription();

  return {
    items,
    openItems,
    total,
    current,
    pageSize,
    unreadCount,
    openCount,
    hasUnread,
    preferences,
    loading,
    summaryLoading,
    preferencesLoading,
    activeFilter,
    latestMessage,
    latestResolved,
    lastSyncSeq,
    start,
    stop,
    resetState,
    syncSummaryCounts,
    fetchSummary,
    fetchInbox,
    syncIncremental,
    markRead,
    markAllRead,
    fetchPreferences,
    savePreference,
    handleRealtimeMessage,
    handleRealtimeResolved,
    handleRealtimeConnected,
    handleRealtimeResync,
    onMessage,
    onResolved,
  };
});
