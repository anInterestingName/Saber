import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import {
  getMyInboxSummary,
  getNotificationPreferences,
  listMyInbox,
  markInboxRead,
  saveNotificationPreference,
  type InboxActionStatus,
  type InboxEventType,
  type InboxHandleResult,
  type InboxItem,
  type InboxSummary,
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
}

type InboxMessageListener = (item: InboxItem) => void;
type InboxResolvedListener = (resolved: InboxRealtimeResolved) => void;

const toCount = (value: string | number | undefined): number => {
  const num = Number(value ?? 0);
  return Number.isFinite(num) && num > 0 ? Math.trunc(num) : 0;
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

  const openItems = computed(() => items.value.filter(item => item.action_status === 'OPEN'));
  const hasUnread = computed(() => unreadCount.value > 0);

  const messageListeners = new Set<InboxMessageListener>();
  const resolvedListeners = new Set<InboxResolvedListener>();

  const SUMMARY_TTL_MS = 5000;
  let sessionEpoch = 0;
  let summarySeq = 0;
  let listSeq = 0;
  let prefSeq = 0;
  let summaryTask: Promise<InboxSummary | null> | null = null;
  let summaryTaskEpoch = 0;
  let summaryFetchedAt = 0;
  let started = false;
  let currentIdentity = sessionIdentity(getAuthSession());
  let unsubscribeSession: (() => void) | undefined;

  const resetState = () => {
    ++sessionEpoch;
    ++summarySeq;
    ++listSeq;
    ++prefSeq;
    summaryTask = null;
    summaryTaskEpoch = sessionEpoch;
    summaryFetchedAt = 0;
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

    const filterStatus = activeFilter.value.action_status;
    const matchesFilter =
      (!filterStatus || filterStatus === item.action_status) &&
      (!activeFilter.value.unread_only || !item.is_read);
    if (matchesFilter && current.value === 1) {
      items.value = [item, ...items.value];
      total.value += 1;
    }

    latestMessage.value = item;
    messageListeners.forEach(listener => listener(item));
    return item;
  };

  const handleRealtimeResolved = (payload: InboxRealtimeResolved) => {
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
    start,
    stop,
    resetState,
    syncSummaryCounts,
    fetchSummary,
    fetchInbox,
    markRead,
    markAllRead,
    fetchPreferences,
    savePreference,
    handleRealtimeMessage,
    handleRealtimeResolved,
    onMessage,
    onResolved,
  };
});
