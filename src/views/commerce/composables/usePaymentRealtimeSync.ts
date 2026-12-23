import {
  computed,
  getCurrentInstance,
  getCurrentScope,
  onActivated,
  onDeactivated,
  onScopeDispose,
  onUnmounted,
  ref,
  watch,
} from 'vue';
import {
  useRealtimeStore,
  type PaymentUpdatedPayload,
  type RealtimeConnectedPayload,
  type RealtimeConnectionStatus,
  type RealtimeEventMeta,
  type ResyncPayload,
} from '@/store/realtime';

export type PaymentRealtimeBizType = 'RECHARGE' | 'DIRECT_PURCHASE';

export interface PaymentRealtimeClient {
  readonly status: RealtimeConnectionStatus;
  onEvent<T = PaymentUpdatedPayload>(
    eventName: 'payment.updated' | 'connected' | 'resync',
    listener: (payload: T, meta: RealtimeEventMeta) => void
  ): () => void;
}

export interface PaymentRealtimeTimerApi {
  setInterval(handler: () => void, timeout: number): number;
  clearInterval(id: number): void;
}

export interface PaymentRealtimeDocumentTarget {
  hidden?: boolean;
  addEventListener?(type: string, listener: () => void): void;
  removeEventListener?(type: string, listener: () => void): void;
}

export interface UsePaymentRealtimeSyncOptions {
  /** 当前收银台监听的业务类型。 */
  bizType: PaymentRealtimeBizType;
  /** 当前收银台正在展示的业务单号（recharge_id / direct_purchase_id）。 */
  bizId: () => string;
  /** 当前会话租户 ID（传入后强校验事件租户匹配）。 */
  tenantId?: () => string;
  /** 收银台是否处于打开/可见的激活态；关闭时注销监听与定时器。 */
  active: () => boolean;
  /** 是否仍处于需要自动更新的状态（如待支付/处理中，且未达上限或过期）。 */
  shouldPoll?: () => boolean;
  /** 当前详情权威请求是否正在进行中；进行中命中事件会排队补刷 1 次。 */
  isLoading?: () => boolean;
  /** 命中 payment.updated 或切回前台时触发的单次权威详情刷新。 */
  onRefresh: () => void | Promise<unknown>;
  /** 仅在 SSE 离线/降级时按间隔触发的兜底轮询回调。 */
  onPoll?: () => void;
  /** SSE 离线/降级轮询间隔，默认 8s。 */
  fallbackIntervalMs?: number;
  /** 可注入实时客户端（默认 useRealtimeStore()），便于单元测试。 */
  realtime?: PaymentRealtimeClient;
  /** 可注入定时器 API（默认 window），便于单元测试。 */
  timerApi?: PaymentRealtimeTimerApi;
  /** 可注入 document 目标（默认全局 document），便于单元测试。 */
  docTarget?: PaymentRealtimeDocumentTarget;
}

export const PAYMENT_FALLBACK_POLL_INTERVAL_MS = 8000;
const RECOVERY_DEDUPE_MS = 100;

const FALLBACK_POLL_STATUSES = new Set<RealtimeConnectionStatus>([
  'off',
  'retrying',
  'paused',
  'unavailable',
]);

/** 仅在连接关闭、重试中、暂停或不可用时启用低频兜底轮询。 */
export const isFallbackPollingStatus = (status: RealtimeConnectionStatus): boolean =>
  FALLBACK_POLL_STATUSES.has(status);

/** 严格比对业务类型、单号与租户，安全忽略跨订单/跨类型/跨租户帧。 */
export const matchesPaymentUpdatedEvent = (
  payload: PaymentUpdatedPayload | null | undefined,
  expected: {
    bizType: PaymentRealtimeBizType;
    bizId: string;
    tenantId?: string;
  }
): boolean => {
  if (!payload || typeof payload !== 'object') return false;
  const expectedBizId = String(expected.bizId ?? '').trim();
  if (!expectedBizId) return false;
  const rawBizId: string | number | undefined = payload.biz_id;
  const payloadBizId =
    typeof rawBizId === 'string' || typeof rawBizId === 'number' ? String(rawBizId).trim() : '';
  if (!payloadBizId || payloadBizId !== expectedBizId) return false;
  if (payload.biz_type !== expected.bizType) return false;
  const expectedTenantId = String(expected.tenantId ?? '').trim();
  if (expectedTenantId && payload.tenant_id !== expectedTenantId) return false;
  return true;
};

const defaultTimerApi = (): PaymentRealtimeTimerApi | undefined => {
  if (
    typeof window !== 'undefined' &&
    typeof window.setInterval === 'function' &&
    typeof window.clearInterval === 'function'
  ) {
    return window;
  }
  if (typeof globalThis.setInterval === 'function' && typeof globalThis.clearInterval === 'function') {
    return {
      setInterval: (handler, timeout) => Number(globalThis.setInterval(handler, timeout)),
      clearInterval: id => globalThis.clearInterval(id),
    };
  }
  return undefined;
};

const defaultDocTarget = (): PaymentRealtimeDocumentTarget | undefined =>
  typeof document !== 'undefined' ? document : undefined;

/**
 * 支付与直购收银台统一实时同步与离线兜底轮询控制器：
 * - online 时仅依赖 payment.updated 触发单次权威详情刷新，0 定时网络轮询；
 * - off/retrying/paused/unavailable 时自动启用 8s 低频兜底轮询，恢复 online 立即停表；
 * - 切回前台时做单次权威校验；弹窗关闭或组件卸载时严格注销监听与定时器。
 */
export const usePaymentRealtimeSync = (options: UsePaymentRealtimeSyncOptions) => {
  const client = options.realtime ?? useRealtimeStore();
  const intervalMs = options.fallbackIntervalMs ?? PAYMENT_FALLBACK_POLL_INTERVAL_MS;
  const deactivated = ref(false);
  const fallbackPollingActive = ref(false);

  let unsubscribePayment: (() => void) | undefined;
  let unsubscribeConnected: (() => void) | undefined;
  let unsubscribeResync: (() => void) | undefined;
  let fallbackTimer: number | undefined;
  let visibilityAttached = false;
  let queuedBizId = '';
  let lastRecoveryBizId = '';
  let lastRecoveryAt = 0;

  const currentBizId = computed(() => String(options.bizId() ?? '').trim());
  const currentTenantId = computed(() => String(options.tenantId?.() ?? '').trim());
  const effectivelyActive = computed(() => Boolean(options.active() && !deactivated.value));
  const pollingAllowed = computed(() =>
    Boolean(effectivelyActive.value && (options.shouldPoll ? options.shouldPoll() : true))
  );
  const connectionStatus = computed<RealtimeConnectionStatus>(() => client.status);
  const isOnline = computed(() => connectionStatus.value === 'online');

  const stopFallbackTimer = () => {
    if (fallbackTimer !== undefined) {
      const api = options.timerApi ?? defaultTimerApi();
      api?.clearInterval(fallbackTimer);
      fallbackTimer = undefined;
    }
    fallbackPollingActive.value = false;
  };

  const startFallbackTimer = () => {
    if (fallbackTimer !== undefined) return;
    const api = options.timerApi ?? defaultTimerApi();
    if (!api) return;
    fallbackPollingActive.value = true;
    fallbackTimer = api.setInterval(() => {
      const doc = options.docTarget ?? defaultDocTarget();
      if (!pollingAllowed.value || doc?.hidden) return;
      if (options.onPoll) {
        options.onPoll();
      } else {
        void options.onRefresh();
      }
    }, intervalMs);
  };

  const reconcileFallbackTimer = () => {
    if (pollingAllowed.value && isFallbackPollingStatus(connectionStatus.value)) {
      startFallbackTimer();
    } else {
      stopFallbackTimer();
    }
  };

  const triggerAuthoritativeRefresh = (targetBizId: string) => {
    if (!effectivelyActive.value || !targetBizId || targetBizId !== currentBizId.value) return;
    if (options.isLoading?.()) {
      queuedBizId = targetBizId;
      return;
    }
    queuedBizId = '';
    void options.onRefresh();
  };

  /** 短断重连 / resync / 状态恢复 online 时做单次去重权威补查（不跳过真实 payment.updated）。 */
  const triggerRecoveryRefresh = () => {
    if (!pollingAllowed.value || !currentBizId.value) return;
    const targetBizId = currentBizId.value;
    const now = Date.now();
    if (lastRecoveryBizId === targetBizId && now - lastRecoveryAt < RECOVERY_DEDUPE_MS) {
      return;
    }
    lastRecoveryBizId = targetBizId;
    lastRecoveryAt = now;
    triggerAuthoritativeRefresh(targetBizId);
  };

  const handlePaymentUpdated = (payload: PaymentUpdatedPayload) => {
    if (!effectivelyActive.value) return;
    if (
      !matchesPaymentUpdatedEvent(payload, {
        bizType: options.bizType,
        bizId: currentBizId.value,
        tenantId: currentTenantId.value || undefined,
      })
    ) {
      return;
    }
    triggerAuthoritativeRefresh(currentBizId.value);
  };

  const handleConnected = (payload: RealtimeConnectedPayload) => {
    if (!payload?.reconnect) return;
    triggerRecoveryRefresh();
  };

  const handleResync = (_payload: ResyncPayload) => {
    triggerRecoveryRefresh();
  };

  const handleVisibilityChange = () => {
    const doc = options.docTarget ?? defaultDocTarget();
    if (!effectivelyActive.value || doc?.hidden) return;
    if (options.shouldPoll && !options.shouldPoll()) return;
    if (!currentBizId.value) return;
    triggerAuthoritativeRefresh(currentBizId.value);
  };

  const attachEventListener = () => {
    if (!unsubscribePayment) {
      unsubscribePayment = client.onEvent<PaymentUpdatedPayload>(
        'payment.updated',
        handlePaymentUpdated
      );
    }
    if (!unsubscribeConnected) {
      unsubscribeConnected = client.onEvent<RealtimeConnectedPayload>(
        'connected',
        handleConnected
      );
    }
    if (!unsubscribeResync) {
      unsubscribeResync = client.onEvent<ResyncPayload>('resync', handleResync);
    }
  };

  const detachEventListener = () => {
    if (unsubscribePayment) {
      unsubscribePayment();
      unsubscribePayment = undefined;
    }
    if (unsubscribeConnected) {
      unsubscribeConnected();
      unsubscribeConnected = undefined;
    }
    if (unsubscribeResync) {
      unsubscribeResync();
      unsubscribeResync = undefined;
    }
  };

  const attachVisibilityListener = () => {
    if (visibilityAttached) return;
    const doc = options.docTarget ?? defaultDocTarget();
    if (doc && typeof doc.addEventListener === 'function') {
      doc.addEventListener('visibilitychange', handleVisibilityChange);
      visibilityAttached = true;
    }
  };

  const detachVisibilityListener = () => {
    if (!visibilityAttached) return;
    const doc = options.docTarget ?? defaultDocTarget();
    if (doc && typeof doc.removeEventListener === 'function') {
      doc.removeEventListener('visibilitychange', handleVisibilityChange);
    }
    visibilityAttached = false;
  };

  const stop = () => {
    queuedBizId = '';
    lastRecoveryBizId = '';
    lastRecoveryAt = 0;
    detachEventListener();
    detachVisibilityListener();
    stopFallbackTimer();
  };

  watch(
    effectivelyActive,
    isActive => {
      if (isActive) {
        attachEventListener();
        attachVisibilityListener();
        reconcileFallbackTimer();
      } else {
        stop();
      }
    },
    { immediate: true }
  );

  watch(
    [pollingAllowed, connectionStatus],
    ([allowed, status], prev) => {
      reconcileFallbackTimer();
      const prevStatus = prev?.[1];
      if (isFallbackPollingStatus(status)) {
        // 进入降级态时清空上次恢复去重标记，确保下一次恢复 online 必然立即补刷。
        lastRecoveryBizId = '';
        lastRecoveryAt = 0;
        return;
      }
      if (
        allowed &&
        status === 'online' &&
        prevStatus !== undefined &&
        isFallbackPollingStatus(prevStatus)
      ) {
        triggerRecoveryRefresh();
      }
    },
    { immediate: true }
  );

  watch(currentBizId, nextId => {
    if (queuedBizId && queuedBizId !== nextId) {
      queuedBizId = '';
    }
  });

  if (options.isLoading) {
    watch(options.isLoading, (loading, prevLoading) => {
      if (prevLoading && !loading && queuedBizId) {
        const pendingId = queuedBizId;
        queuedBizId = '';
        if (effectivelyActive.value && pendingId === currentBizId.value) {
          void options.onRefresh();
        }
      }
    });
  }

  if (getCurrentInstance()) {
    onActivated(() => {
      deactivated.value = false;
    });

    onDeactivated(() => {
      deactivated.value = true;
      stop();
    });

    onUnmounted(stop);
  }
  if (getCurrentScope()) {
    onScopeDispose(stop);
  }

  return {
    isOnline,
    isFallbackPolling: fallbackPollingActive,
    stop,
    reconcileFallbackTimer,
  };
};
