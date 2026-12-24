import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import { getMyAsset, type Account } from '@/api/commerce/selfService';
import {
  useRealtimeStore,
  type PaymentUpdatedPayload,
  type RealtimeConnectedPayload,
} from '@/store/realtime';
import { useUserStore } from '@/store/user';
import { formatBalanceMoney } from '@/utils/money';
import {
  getAuthSession,
  isSessionCurrent,
  subscribeAuthSession,
  type AuthSession,
} from '@/utils/session';
import { collectAuthorizedRoutePaths, shouldShowNavBalance } from '@/utils/workspaceView';

const CACHE_TTL_MS = 5000;

interface JwtUserClaims {
  user_id?: string | number;
  sub?: string;
}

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
    const claims = JSON.parse(decoded) as JwtUserClaims;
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

export const useMyAssetStore = defineStore('myAsset', () => {
  const account = ref<Account | null>(null);
  const loading = ref(false);
  const failed = ref(false);

  const isFrozen = computed(() => Boolean(account.value?.id && account.value.status !== 1));
  const isUnopened = computed(() => Boolean(account.value && !account.value.id));
  const displayAmount = computed(() =>
    account.value ? formatBalanceMoney(account.value.available) : '—'
  );

  let sessionEpoch = 0;
  let requestSeq = 0;
  let inFlight: Promise<Account | null> | null = null;
  let inFlightEpoch = 0;
  let lastFetchedAt = 0;
  let currentIdentity = sessionIdentity(getAuthSession());
  let unsubscribeSession: (() => void) | undefined;
  let realtimeCleanups: Array<() => void> = [];
  let realtimeStarted = false;

  const hasGatePermission = (): boolean => {
    const userStore = useUserStore();
    const menus = userStore.menuAll?.length ? userStore.menuAll : userStore.menu ?? [];
    return shouldShowNavBalance({
      permission: userStore.permission,
      authorizedPaths: collectAuthorizedRoutePaths(menus),
    });
  };

  const resolveCurrentUserId = (session: AuthSession | null): string => {
    const fromUserInfo: string | number | undefined = useUserStore().userInfo?.userId;
    if (typeof fromUserInfo === 'string' && fromUserInfo.trim()) {
      return fromUserInfo.trim();
    }
    if (typeof fromUserInfo === 'number' && Number.isFinite(fromUserInfo)) {
      return String(fromUserInfo);
    }
    return extractLocalUserId(session);
  };

  const reset = (): void => {
    ++sessionEpoch;
    ++requestSeq;
    inFlight = null;
    inFlightEpoch = sessionEpoch;
    account.value = null;
    loading.value = false;
    failed.value = false;
    lastFetchedAt = 0;
  };

  const ensureLoaded = (options?: { force?: boolean }): Promise<Account | null> => {
    const session = getAuthSession();
    if (!session) return Promise.resolve(null);
    if (!hasGatePermission()) return Promise.resolve(null);

    const force = Boolean(options?.force);
    if (!force && account.value !== null && Date.now() - lastFetchedAt < CACHE_TTL_MS) {
      return Promise.resolve(account.value);
    }
    if (!force && inFlight && inFlightEpoch === sessionEpoch) {
      return inFlight;
    }

    const epoch = sessionEpoch;
    const seq = ++requestSeq;
    const generation = session.generation;
    loading.value = true;

    const task = (async (): Promise<Account | null> => {
      try {
        const next = await getMyAsset(true);
        if (epoch !== sessionEpoch || seq !== requestSeq || !isSessionCurrent(generation)) {
          return null;
        }
        account.value = next;
        failed.value = false;
        lastFetchedAt = Date.now();
        return next;
      } catch {
        if (epoch === sessionEpoch && seq === requestSeq && isSessionCurrent(generation)) {
          failed.value = true;
        }
        return null;
      } finally {
        if (inFlight === task) {
          inFlight = null;
        }
        if (epoch === sessionEpoch && seq === requestSeq) {
          loading.value = false;
        }
      }
    })();

    inFlight = task;
    inFlightEpoch = epoch;
    return task;
  };

  const refresh = (): Promise<Account | null> => ensureLoaded({ force: true });

  const syncFromAccount = (next: Account | null): void => {
    ++requestSeq;
    inFlight = null;
    loading.value = false;
    if (next) {
      account.value = next;
      failed.value = false;
      lastFetchedAt = Date.now();
      return;
    }
    account.value = null;
    lastFetchedAt = 0;
  };

  const handlePaymentUpdated = (payload: PaymentUpdatedPayload) => {
    const session = getAuthSession();
    if (!session) return;
    const buyerId =
      payload?.buyer_id !== undefined && payload?.buyer_id !== null
        ? String(payload.buyer_id).trim()
        : '';
    if (buyerId) {
      const currentUserId = resolveCurrentUserId(session);
      if (!currentUserId || buyerId !== currentUserId) return;
    }
    void refresh();
  };

  const handleResync = () => {
    void refresh();
  };

  const handleConnected = (payload?: RealtimeConnectedPayload) => {
    if (payload?.reconnect !== true) return;
    void refresh();
  };

  const ensureSessionSubscription = () => {
    if (unsubscribeSession) return;
    currentIdentity = sessionIdentity(getAuthSession());
    unsubscribeSession = subscribeAuthSession(session => {
      const nextIdentity = sessionIdentity(session);
      if (!session) {
        currentIdentity = '';
        reset();
        return;
      }
      if (nextIdentity !== currentIdentity) {
        currentIdentity = nextIdentity;
        reset();
      }
    });
  };

  const startRealtimeSync = (): void => {
    ensureSessionSubscription();
    if (realtimeStarted) return;
    const realtimeStore = useRealtimeStore();
    realtimeCleanups = [
      realtimeStore.onEvent<PaymentUpdatedPayload>('payment.updated', handlePaymentUpdated),
      realtimeStore.onEvent('resync', handleResync),
      realtimeStore.onEvent<RealtimeConnectedPayload>('connected', handleConnected),
    ];
    realtimeStarted = true;
  };

  const stopRealtimeEvents = (): void => {
    realtimeCleanups.forEach(cleanup => cleanup());
    realtimeCleanups = [];
    realtimeStarted = false;
  };

  const stopRealtimeSync = (): void => {
    unsubscribeSession?.();
    unsubscribeSession = undefined;
    stopRealtimeEvents();
    currentIdentity = '';
  };

  const deactivate = (): void => {
    stopRealtimeEvents();
    reset();
  };

  ensureSessionSubscription();

  return {
    account,
    loading,
    failed,
    isFrozen,
    isUnopened,
    displayAmount,
    startRealtimeSync,
    stopRealtimeSync,
    deactivate,
    ensureLoaded,
    refresh,
    syncFromAccount,
    reset,
  };
});
